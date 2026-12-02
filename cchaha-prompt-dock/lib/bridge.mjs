/**
 * Zero-modification Prompt Dock host bridge & pipe launcher for cc-haha.
 *
 * Uses the exact same shared core (`~/.prompt-dock/presets.json` & `settings.json`)
 * and injects the M1 + D1 Prompt Dock renderer into an isolated Chromium world
 * (`cc-haha-prompt-dock`) over `--remote-debugging-pipe` with zero open TCP ports.
 */

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CdpPipe } from './cdp-pipe.mjs';
import { extractHeuristicSuggestions } from './core/heuristic.mjs';
import { SharedPromptStore } from './core/storage.mjs';

export const WORLD_NAME = 'cc-haha-prompt-dock';
export const BINDING_NAME = '__ccHahaPromptDockSend';
const MAX_PAYLOAD_BYTES = 256 * 1024;

const __dirname = dirname(fileURLToPath(import.meta.url));
let cachedRendererSource = null;

export function getRendererSource(initialState = null) {
  if (cachedRendererSource === null) {
    cachedRendererSource = readFileSync(join(__dirname, 'renderer.js'), 'utf8');
  }
  const safeJson = JSON.stringify(initialState)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return cachedRendererSource.replace('/*INITIAL_STATE*/ null', safeJson);
}

/**
 * Strictly validate messages originating from the isolated world.
 * Never accepts filesystem paths or arbitrary commands.
 */
export function parseBridgeMessage(rawPayload) {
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
      const sessionKey = typeof msg.sessionKey === 'string' ? msg.sessionKey.slice(0, 128) : 'default';
      const lastUserText = typeof msg.lastUserText === 'string' ? msg.lastUserText.slice(-2500) : '';
      const lastAssistantText = typeof msg.lastAssistantText === 'string' ? msg.lastAssistantText.slice(-6000) : '';
      const turnEndReason = typeof msg.turnEndReason === 'string' ? msg.turnEndReason.slice(0, 32) : 'stop';
      const revision = Number.isFinite(Number(msg.revision)) ? Math.max(1, Math.round(Number(msg.revision))) : 1;
      return {
        t: 'suggest',
        reqId,
        sessionKey,
        lastUserText,
        lastAssistantText,
        turnEndReason,
        revision,
      };
    }
    default:
      return null;
  }
}

export function createCcHahaPromptDockBridge({ dataDir } = {}) {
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
    const parsed = parseBridgeMessage(rawPayload);
    if (!parsed) {
      return { t: 'error', error: 'invalid_message' };
    }
    try {
      switch (parsed.t) {
        case 'hello':
        case 'get-state':
          return { ...buildStatePayload(), reqId: parsed.reqId };
        case 'save-presets': {
          const presets = store.savePresets(parsed.items);
          return { t: 'presets-saved', reqId: parsed.reqId, presets };
        }
        case 'reset-presets': {
          const presets = store.resetPresets();
          return { t: 'presets-saved', reqId: parsed.reqId, presets };
        }
        case 'save-settings': {
          const settings = store.saveSettings(parsed.patch);
          return { t: 'settings-saved', reqId: parsed.reqId, settings };
        }
        case 'suggest': {
          const settings = store.getSettings();
          const hasText = parsed.lastAssistantText.trim().length >= 4 || parsed.lastUserText.trim().length >= 4;
          const suggestion = hasText
            ? extractHeuristicSuggestions({
              sessionId: parsed.sessionKey,
              turn: parsed.revision,
              lastUserText: parsed.lastUserText,
              lastAssistantText: parsed.lastAssistantText,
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
      return {
        t: 'error',
        reqId: parsed.reqId,
        error: String(err?.message || err),
      };
    }
  }

  return {
    store,
    buildStatePayload,
    handleMessage,
    getRendererSource: () => getRendererSource(buildStatePayload()),
  };
}

/**
 * Launch cc-haha over `--remote-debugging-pipe` and attach Prompt Dock to every page window.
 */
export async function launchCcHahaWithPromptDock({
  app,
  args = [],
  env = process.env,
  dataDir,
  log = (line) => console.log(`[cchaha-prompt-dock] ${line}`),
  startTimeoutMs = 20000,
  spawnImpl = spawn,
} = {}) {
  if (!app) {
    return { status: 'failed', message: 'cc-haha executable not found' };
  }

  const bridge = createCcHahaPromptDockBridge({ dataDir });
  const childEnv = { ...env };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  delete childEnv.NODE_OPTIONS;

  const child = spawnImpl(app, ['--remote-debugging-pipe', ...args], {
    env: childEnv,
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    windowsHide: false,
  });

  const exited = new Promise((resolve) => {
    child.once('exit', (code) => resolve(code));
    child.once('error', (err) => {
      log(`failed to launch cc-haha: ${err.message}`);
      resolve(-1);
    });
  });

  const outStream = child.stdio?.[3];
  const inStream = child.stdio?.[4];
  if (!outStream || !inStream) {
    return { status: 'failed', message: 'missing debugging pipe streams (fd 3/4)' };
  }

  const cdp = new CdpPipe(outStream, inStream);
  const pages = new Map();

  async function pushToPage(sessionId, payload) {
    const page = pages.get(sessionId);
    if (!page || cdp.closed) return;
    const serialized = JSON.stringify(payload)
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const expression = `globalThis.__ccHahaPromptDockReceive && globalThis.__ccHahaPromptDockReceive(${serialized});`;
    try {
      await cdp.send(
        'Runtime.evaluate',
        {
          expression,
          ...(page.contextId ? { contextId: page.contextId } : {}),
          silent: true,
        },
        sessionId,
      );
    } catch {
      // page navigated or closed
    }
  }

  async function broadcastState() {
    const statePayload = bridge.buildStatePayload();
    for (const sessionId of [...pages.keys()]) {
      await pushToPage(sessionId, statePayload);
    }
  }

  /**
   * Chromium targets paused by `waitForDebuggerOnStart: true` will not reply to
   * `Page.enable` until `Runtime.runIfWaitingForDebugger` is sent. Pipeline all
   * setup commands together before awaiting so we never deadlock on startup.
   */
  async function setupPage(sessionId, waitingForDebugger) {
    const page = { sessionId, contextId: null, mainFrameId: null };
    pages.set(sessionId, page);
    const source = bridge.getRendererSource();
    const steps = [
      cdp.send('Runtime.addBinding', { name: BINDING_NAME, executionContextName: WORLD_NAME }, sessionId),
      cdp.send('Runtime.enable', {}, sessionId),
      cdp.send('Page.enable', {}, sessionId),
      cdp.send(
        'Page.addScriptToEvaluateOnNewDocument',
        { source, worldName: WORLD_NAME, runImmediately: true },
        sessionId,
      ),
    ];
    if (waitingForDebugger) {
      steps.push(cdp.send('Runtime.runIfWaitingForDebugger', {}, sessionId));
    }
    const results = await Promise.allSettled(steps);
    for (const r of results) {
      if (r.status === 'rejected') {
        log(`setupPage warning (${sessionId.slice(0, 8)}): ${r.reason?.message || r.reason}`);
      }
    }
  }

  cdp.on(async (ev) => {
    try {
      if (ev.method === 'Target.attachedToTarget') {
        const { sessionId, targetInfo, waitingForDebugger } = ev.params || {};
        if (targetInfo?.type === 'page' && sessionId) {
          await setupPage(sessionId, Boolean(waitingForDebugger));
        } else if (waitingForDebugger && sessionId) {
          await cdp.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
        }
      } else if (ev.method === 'Target.detachedFromTarget') {
        const sid = ev.params?.sessionId;
        if (sid) pages.delete(String(sid));
      } else if (ev.method === 'Runtime.executionContextCreated' && ev.sessionId) {
        const ctx = ev.params?.context;
        const page = pages.get(ev.sessionId);
        if (!page || !ctx) return;
        const fid = ctx.auxData?.frameId || null;
        if (ctx.auxData?.isDefault && fid && !page.mainFrameId && String(ctx.origin || '').startsWith('file://')) {
          page.mainFrameId = fid;
        }
        if (ctx.name === WORLD_NAME) {
          if (!page.mainFrameId && fid && !String(ctx.origin || '').startsWith('about:')) {
            page.mainFrameId = fid;
          }
          if (!page.mainFrameId || !fid || fid === page.mainFrameId) {
            page.contextId = ctx.id;
          }
        }
      } else if (ev.method === 'Runtime.executionContextsCleared' && ev.sessionId) {
        const page = pages.get(ev.sessionId);
        if (page) {
          page.contextId = null;
          page.mainFrameId = null;
        }
      } else if (ev.method === 'Runtime.bindingCalled' && ev.sessionId) {
        const { name, payload, executionContextId } = ev.params || {};
        if (name !== BINDING_NAME) return;
        const page = pages.get(ev.sessionId);
        if (!page) return;
        if (executionContextId) page.contextId = executionContextId;
        const reply = bridge.handleMessage(payload);
        await pushToPage(ev.sessionId, reply);
        if (reply.t === 'presets-saved' || reply.t === 'settings-saved') {
          for (const otherSid of [...pages.keys()]) {
            if (otherSid !== ev.sessionId) {
              await pushToPage(otherSid, bridge.buildStatePayload());
            }
          }
        }
      }
    } catch {
      // isolate per-event errors
    }
  });

  const hello = await Promise.race([
    cdp.send('Browser.getVersion').then((v) => ({ ok: true, v }), (err) => ({ ok: false, err })),
    exited.then((code) => ({ ok: false, exited: code })),
    new Promise((resolve) => setTimeout(() => resolve({ ok: false, timeout: true }), startTimeoutMs)),
  ]);

  if (!hello.ok) {
    const startupExit = 'exited' in hello
      ? hello.exited
      : cdp.closed
        ? await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve(undefined), 800))])
        : undefined;
    if (startupExit === 0 || 'exited' in hello) {
      log(`cc-haha exited immediately (code ${startupExit ?? hello.exited}); close existing cc-haha instances first.`);
      cdp.close();
      return { status: 'already-running' };
    }
    log('cc-haha did not respond on --remote-debugging-pipe');
    cdp.close();
    try {
      child.kill();
    } catch {
      // ignore
    }
    return { status: 'no-pipe' };
  }

  log(`attached to ${hello.v?.userAgent || 'cc-haha'} (shared store: ${bridge.store.dir})`);
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  const targets = await cdp.send('Target.getTargets').catch(() => ({ targetInfos: [] }));
  for (const t of targets.targetInfos || []) {
    if (t.type === 'page' && !t.attached) {
      const attached = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true }).catch(() => null);
      if (attached?.sessionId) {
        await setupPage(attached.sessionId, false);
      }
    }
  }

  // Lightly poll shared store mtime every 4s so edits from DSH / Antigravity / Codex sync live
  let lastPresetsAt = bridge.store.getPresets().updatedAt;
  const syncTimer = setInterval(() => {
    try {
      const latest = bridge.store.getPresets().updatedAt;
      if (latest !== lastPresetsAt) {
        lastPresetsAt = latest;
        void broadcastState();
      }
    } catch {
      // ignore transient read hiccup
    }
  }, 4000);
  syncTimer.unref?.();

  const code = await exited;
  clearInterval(syncTimer);
  cdp.close();
  log(`cc-haha closed (code ${code})`);
  return { status: 'closed', code };
}
