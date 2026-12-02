/**
 * Zero-modification Prompt Dock Desktop bridge for OpenAI Codex Desktop.
 *
 * Dual-mode architecture:
 * 1. Coexistence Attach Mode: if Codex Desktop is already running with loopback CDP
 *    (e.g. port 9335 opened by CodexDreamSkin), attaches into an isolated Chromium world
 *    (`codex-prompt-dock`) over loopback WebSocket with zero restart and zero theme conflict.
 * 2. Direct Pipe Launch Mode: launches official `Codex.exe` over `--remote-debugging-pipe`
 *    (zero open TCP ports) with a dedicated Electron `--user-data-dir` (required by
 *    Chromium 136+, while preserving 100% of real `CODEX_HOME` chats, auth, and MCPs).
 */

import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CdpPipe } from './cdp-pipe.mjs';
import { CdpWebSocket, probeLoopbackCdpPort } from './cdp-ws.mjs';
import { extractHeuristicSuggestions } from './core/heuristic.mjs';
import { SharedPromptStore } from './core/storage.mjs';
import { locateCodexDesktop } from './locate-codex.mjs';
import { readLatestCodexTurn, syncPresetsToCodex } from './sync-codex.mjs';

export const CODEX_WORLD_NAME = 'codex-prompt-dock';
export const CODEX_BINDING_NAME = '__codexPromptDockSend';
export const DEFAULT_DREAM_SKIN_PORT = 9335;
const MAX_PAYLOAD_BYTES = 256 * 1024;

const __dirname = dirname(fileURLToPath(import.meta.url));
let cachedDesktopRenderer = null;

export function defaultCodexProfileDir(env = process.env, platform = process.platform) {
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
    return join(base, 'prompt-dock', 'codex-profile');
  }
  return join(homedir(), '.prompt-dock', 'codex-profile');
}

export function getCodexDesktopRendererSource(initialState = null) {
  if (cachedDesktopRenderer === null) {
    cachedDesktopRenderer = readFileSync(join(__dirname, 'desktop-renderer.js'), 'utf8');
  }
  const safeJson = JSON.stringify(initialState)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return cachedDesktopRenderer.replace('/*INITIAL_STATE*/ null', safeJson);
}

/**
 * Strictly validate messages originating from Codex Desktop's isolated world.
 */
export function parseCodexBridgeMessage(rawPayload) {
  if (typeof rawPayload !== 'string' || Buffer.byteLength(rawPayload, 'utf8') > MAX_PAYLOAD_BYTES) {
    return null;
  }
  let msg;
  try {
    msg = JSON.parse(rawPayload);
  } catch {
    return null;
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  const reqId = typeof msg.reqId === 'string' && msg.reqId.length <= 64 ? msg.reqId : '';

  switch (msg.t) {
    case 'hello':
    case 'get-state':
      return { t: msg.t, reqId };
    case 'save-presets': {
      const items = Array.isArray(msg.items) ? msg.items : null;
      if (!items) return null;
      return { t: 'save-presets', reqId, items };
    }
    case 'reset-presets':
      return { t: 'reset-presets', reqId };
    case 'save-settings': {
      if (!msg.patch || typeof msg.patch !== 'object' || Array.isArray(msg.patch)) return null;
      return { t: 'save-settings', reqId, patch: msg.patch };
    }
    case 'suggest': {
      const sessionKey = typeof msg.sessionKey === 'string' ? msg.sessionKey.slice(0, 128) : 'active';
      const lastUserText = typeof msg.lastUserText === 'string' ? msg.lastUserText.slice(-2500) : '';
      const lastAssistantText = typeof msg.lastAssistantText === 'string' ? msg.lastAssistantText.slice(-6000) : '';
      const turnEndReason = typeof msg.turnEndReason === 'string' ? msg.turnEndReason.slice(0, 32) : 'stop';
      const revision = Number.isFinite(Number(msg.revision)) ? Math.max(1, Math.round(Number(msg.revision))) : 1;
      const allowRolloutFallback = msg.allowRolloutFallback !== false;
      return {
        t: 'suggest',
        reqId,
        sessionKey,
        lastUserText,
        lastAssistantText,
        turnEndReason,
        revision,
        allowRolloutFallback,
      };
    }
    default:
      return null;
  }
}

export function createCodexDesktopBridge({ dataDir, codexHome } = {}) {
  const store = new SharedPromptStore(dataDir);
  store.ensureInitialized();

  function buildStatePayload() {
    return {
      t: 'state',
      dataDir: store.dir,
      presets: store.getPresets(),
      settings: store.getSettings(),
    };
  }

  function handleMessage(rawPayload) {
    const parsed = parseCodexBridgeMessage(rawPayload);
    if (!parsed) return { t: 'error', error: 'invalid_message' };
    try {
      switch (parsed.t) {
        case 'hello':
        case 'get-state':
          return { ...buildStatePayload(), reqId: parsed.reqId };
        case 'save-presets': {
          const presets = store.savePresets(parsed.items);
          try { syncPresetsToCodex({ dataDir: store.dir, codexHome }); } catch {}
          return { t: 'presets-saved', reqId: parsed.reqId, presets };
        }
        case 'reset-presets': {
          const presets = store.resetPresets();
          try { syncPresetsToCodex({ dataDir: store.dir, codexHome }); } catch {}
          return { t: 'presets-saved', reqId: parsed.reqId, presets };
        }
        case 'save-settings': {
          const settings = store.saveSettings(parsed.patch);
          return { t: 'settings-saved', reqId: parsed.reqId, settings };
        }
        case 'suggest': {
          const settings = store.getSettings();
          let userText = parsed.lastUserText.trim();
          let assistantText = parsed.lastAssistantText.trim();
          if (assistantText.length < 4 && parsed.allowRolloutFallback) {
            const turn = readLatestCodexTurn(codexHome);
            if (turn) {
              if (!assistantText) assistantText = turn.lastAssistantText;
              if (!userText) userText = turn.lastUserText;
            }
          }
          const hasText = assistantText.length >= 4 || userText.length >= 4;
          const suggestion = hasText
            ? extractHeuristicSuggestions({
              sessionId: parsed.sessionKey,
              turn: parsed.revision,
              lastUserText: userText,
              lastAssistantText: assistantText,
              turnEndReason: parsed.turnEndReason,
              maxChoices: settings.maxChoices,
              revision: parsed.revision,
              refining: false,
            })
            : null;
          return {
            t: 'suggestion',
            reqId: parsed.reqId,
            sessionKey: parsed.sessionKey,
            suggestion,
          };
        }
        default:
          return { t: 'error', reqId: parsed.reqId, error: 'unsupported_message' };
      }
    } catch (err) {
      return { t: 'error', reqId: parsed.reqId, error: String(err?.message || err) };
    }
  }

  return {
    store,
    buildStatePayload,
    handleMessage,
    getRendererSource: () => getCodexDesktopRendererSource(buildStatePayload()),
  };
}

function createCdpPageController(cdp, bridge, log) {
  const pages = new Map();

  async function pushToPage(sessionId, payload) {
    const page = pages.get(sessionId);
    if (!page || cdp.closed) return;
    const serialized = JSON.stringify(payload)
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const expression = `globalThis.__codexPromptDockReceive && globalThis.__codexPromptDockReceive(${serialized});`;
    try {
      await cdp.send(
        'Runtime.evaluate',
        {
          expression,
          ...(page.contextId ? { contextId: page.contextId } : {}),
          silent: true,
        },
        sessionId || undefined,
      );
    } catch {
      // navigated or closed
    }
  }

  async function broadcastState() {
    const statePayload = bridge.buildStatePayload();
    for (const sid of [...pages.keys()]) {
      await pushToPage(sid, statePayload);
    }
  }

  async function setupPage(sessionId, waitingForDebugger) {
    const key = sessionId || '__direct__';
    pages.set(key, { sessionId: sessionId || undefined, contextId: null, mainFrameId: null });
    const source = bridge.getRendererSource();
    const sid = sessionId || undefined;
    const steps = [
      cdp.send('Runtime.addBinding', { name: CODEX_BINDING_NAME, executionContextName: CODEX_WORLD_NAME }, sid),
      cdp.send('Runtime.enable', {}, sid),
      cdp.send('Page.enable', {}, sid),
      cdp.send(
        'Page.addScriptToEvaluateOnNewDocument',
        { source, worldName: CODEX_WORLD_NAME, runImmediately: true },
        sid,
      ),
    ];
    if (waitingForDebugger) {
      steps.push(cdp.send('Runtime.runIfWaitingForDebugger', {}, sid));
    }
    const results = await Promise.allSettled(steps);
    for (const r of results) {
      if (r.status === 'rejected') {
        log(`setupPage warning (${key.slice(0, 8)}): ${r.reason?.message || r.reason}`);
      }
    }
  }

  cdp.on(async (ev) => {
    try {
      const key = ev.sessionId || '__direct__';
      if (ev.method === 'Target.attachedToTarget') {
        const { sessionId, targetInfo, waitingForDebugger } = ev.params || {};
        const url = String(targetInfo?.url || '');
        const isCodexPage = targetInfo?.type === 'page' && (!url || url === 'about:blank' || url.startsWith('app://'));
        if (isCodexPage && sessionId) {
          await setupPage(sessionId, Boolean(waitingForDebugger));
        } else if (waitingForDebugger && sessionId) {
          await cdp.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
        }
      } else if (ev.method === 'Target.detachedFromTarget') {
        const sid = ev.params?.sessionId;
        if (sid) pages.delete(String(sid));
      } else if (ev.method === 'Runtime.executionContextCreated') {
        const ctx = ev.params?.context;
        const page = pages.get(key);
        if (!page || !ctx) return;
        const fid = ctx.auxData?.frameId || null;
        if (ctx.auxData?.isDefault && fid && !page.mainFrameId && String(ctx.origin || '').startsWith('app://')) {
          page.mainFrameId = fid;
        }
        if (ctx.name === CODEX_WORLD_NAME) {
          if (!page.mainFrameId && fid && String(ctx.origin || '').startsWith('app://')) {
            page.mainFrameId = fid;
          }
          if (!page.mainFrameId || !fid || fid === page.mainFrameId) {
            page.contextId = ctx.id;
          }
        }
      } else if (ev.method === 'Runtime.executionContextsCleared') {
        const page = pages.get(key);
        if (page) {
          page.contextId = null;
          page.mainFrameId = null;
        }
      } else if (ev.method === 'Runtime.bindingCalled') {
        const { name, payload, executionContextId } = ev.params || {};
        if (name !== CODEX_BINDING_NAME) return;
        const page = pages.get(key);
        if (!page) return;
        if (executionContextId) page.contextId = executionContextId;
        const reply = bridge.handleMessage(payload);
        await pushToPage(key, reply);
        if (reply.t === 'presets-saved' || reply.t === 'settings-saved') {
          for (const otherKey of [...pages.keys()]) {
            if (otherKey !== key) {
              await pushToPage(otherKey, bridge.buildStatePayload());
            }
          }
        }
      }
    } catch {
      // isolate per-event errors
    }
  });

  return { pages, setupPage, pushToPage, broadcastState };
}

/**
 * Attach harmoniously to an already-running Codex Desktop loopback CDP port
 * (e.g. port 9335 opened by CodexDreamSkin).
 */
export async function attachCodexDesktopViaPort({
  port = DEFAULT_DREAM_SKIN_PORT,
  dataDir,
  codexHome,
  log = (line) => console.log(`[codex-prompt-dock] ${line}`),
} = {}) {
  const probed = await probeLoopbackCdpPort(port);
  if (!probed || (!probed.browserWs && probed.codexPages.length === 0)) {
    return { status: 'no-cdp', message: `No Codex Desktop CDP endpoint found on 127.0.0.1:${port}` };
  }

  const bridge = createCodexDesktopBridge({ dataDir, codexHome });
  const wsUrl = probed.browserWs || probed.codexPages[0].webSocketDebuggerUrl;
  const isBrowserLevel = Boolean(probed.browserWs);

  const cdp = new CdpWebSocket(wsUrl, { expectedPort: port });
  await cdp.open();
  const ctrl = createCdpPageController(cdp, bridge, log);

  log(`attached to Codex Desktop via 127.0.0.1:${port} (coexistence mode, shared store: ${bridge.store.dir})`);

  if (isBrowserLevel) {
    await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    const targets = await cdp.send('Target.getTargets').catch(() => ({ targetInfos: [] }));
    for (const t of targets.targetInfos || []) {
      if (t.type === 'page' && String(t.url || '').startsWith('app://') && !t.attached) {
        const att = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true }).catch(() => null);
        if (att?.sessionId) await ctrl.setupPage(att.sessionId, false);
      }
    }
  } else {
    await ctrl.setupPage('', false);
  }

  let lastPresetsAt = bridge.store.getPresets().updatedAt;
  const syncTimer = setInterval(() => {
    try {
      const latest = bridge.store.getPresets().updatedAt;
      if (latest !== lastPresetsAt) {
        lastPresetsAt = latest;
        void ctrl.broadcastState();
      }
    } catch {}
  }, 4000);
  syncTimer.unref?.();

  await new Promise((done) => cdp.onClose(done));
  clearInterval(syncTimer);
  log('Codex Desktop CDP connection closed');
  return { status: 'closed', mode: 'attach', port };
}

/**
 * Launch Codex Desktop directly over `--remote-debugging-pipe` (zero TCP ports)
 * using a dedicated Electron `--user-data-dir` so Chromium 136+ enables pipe debugging
 * without touching the stock default Electron profile.
 */
export async function launchCodexDesktopWithPromptDock({
  app,
  args = [],
  env = process.env,
  dataDir,
  codexHome,
  userDataDir,
  log = (line) => console.log(`[codex-prompt-dock] ${line}`),
  startTimeoutMs = 25000,
  spawnImpl = spawn,
} = {}) {
  const exe = app || locateCodexDesktop({ env });
  if (!exe) {
    return { status: 'failed', message: 'Could not locate OpenAI Codex Desktop (Codex.exe). Pass --app <path>.' };
  }

  const profileDir = resolve(userDataDir || defaultCodexProfileDir(env));
  mkdirSync(profileDir, { recursive: true });

  const bridge = createCodexDesktopBridge({ dataDir, codexHome });
  const childEnv = { ...env };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  delete childEnv.NODE_OPTIONS;

  const launchArgs = ['--remote-debugging-pipe', `--user-data-dir=${profileDir}`, ...args];
  const child = spawnImpl(exe, launchArgs, {
    env: childEnv,
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    windowsHide: false,
  });

  const exited = new Promise((done) => {
    child.once('exit', (code) => done(code));
    child.once('error', (err) => {
      log(`failed to launch Codex Desktop: ${err.message}`);
      done(-1);
    });
  });

  const outStream = child.stdio?.[3];
  const inStream = child.stdio?.[4];
  if (!outStream || !inStream) {
    return { status: 'failed', message: 'missing debugging pipe streams (fd 3/4)' };
  }

  const cdp = new CdpPipe(outStream, inStream);
  const ctrl = createCdpPageController(cdp, bridge, log);

  const hello = await Promise.race([
    cdp.send('Browser.getVersion').then((v) => ({ ok: true, v }), (err) => ({ ok: false, err })),
    exited.then((code) => ({ ok: false, exited: code })),
    new Promise((done) => setTimeout(() => done({ ok: false, timeout: true }), startTimeoutMs)),
  ]);

  if (!hello.ok) {
    const startupExit = 'exited' in hello
      ? hello.exited
      : cdp.closed
        ? await Promise.race([exited, new Promise((done) => setTimeout(() => done(undefined), 800))])
        : undefined;
    if (startupExit === 0 || 'exited' in hello) {
      log(`Codex Desktop exited immediately (code ${startupExit ?? hello.exited}); another instance with the same profile may already be open.`);
      cdp.close();
      return { status: 'already-running' };
    }
    log('Codex Desktop did not answer on --remote-debugging-pipe');
    cdp.close();
    try { child.kill(); } catch {}
    return { status: 'no-pipe' };
  }

  log(`attached to ${hello.v?.userAgent || 'Codex Desktop'} (shared store: ${bridge.store.dir})`);
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  const targets = await cdp.send('Target.getTargets').catch(() => ({ targetInfos: [] }));
  for (const t of targets.targetInfos || []) {
    if (t.type === 'page' && !t.attached) {
      const att = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true }).catch(() => null);
      if (att?.sessionId) await ctrl.setupPage(att.sessionId, false);
    }
  }

  let lastPresetsAt = bridge.store.getPresets().updatedAt;
  const syncTimer = setInterval(() => {
    try {
      const latest = bridge.store.getPresets().updatedAt;
      if (latest !== lastPresetsAt) {
        lastPresetsAt = latest;
        void ctrl.broadcastState();
      }
    } catch {}
  }, 4000);
  syncTimer.unref?.();

  const code = await exited;
  clearInterval(syncTimer);
  cdp.close();
  log(`Codex Desktop closed (code ${code})`);
  return { status: 'closed', mode: 'pipe', code };
}

/**
 * Smart entry: prefers attaching to an active Codex Desktop CDP port (e.g. Dream Skin 9335)
 * if listening; otherwise launches Codex Desktop directly over zero-port `--remote-debugging-pipe`.
 */
export async function runCodexDesktopPromptDock({
  cdpPort = DEFAULT_DREAM_SKIN_PORT,
  attachOnly = false,
  launchOnly = false,
  app,
  args = [],
  dataDir,
  codexHome,
  userDataDir,
  log = (line) => console.log(`[codex-prompt-dock] ${line}`),
} = {}) {
  if (!launchOnly) {
    const probed = await probeLoopbackCdpPort(cdpPort);
    if (probed && (probed.browserWs || probed.codexPages.length > 0)) {
      return attachCodexDesktopViaPort({ port: cdpPort, dataDir, codexHome, log });
    }
    if (attachOnly) {
      return { status: 'no-cdp', message: `No Codex Desktop CDP endpoint listening on 127.0.0.1:${cdpPort}` };
    }
  }
  return launchCodexDesktopWithPromptDock({
    app,
    args,
    dataDir,
    codexHome,
    userDataDir,
    log,
  });
}
