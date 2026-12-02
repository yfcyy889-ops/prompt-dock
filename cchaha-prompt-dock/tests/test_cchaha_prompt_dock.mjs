import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import vm from 'node:vm';

import { CdpPipe } from '../lib/cdp-pipe.mjs';
import {
  createCcHahaPromptDockBridge,
  getRendererSource,
  launchCcHahaWithPromptDock,
  parseBridgeMessage,
} from '../lib/bridge.mjs';
import {
  candidatePaths,
  isCcHahaExecutable,
  parseRegistryInstallLocations,
} from '../lib/locate.mjs';

function makeTempDir() {
  return mkdtempSync(join(tmpdir(), 'cchaha-pdock-test-'));
}

test('cdp-pipe: frames NUL-delimited JSON across split chunks and resolves/dispatches events', async () => {
  const clientToServer = new PassThrough();
  const serverToClient = new PassThrough();
  const pipe = new CdpPipe(clientToServer, serverToClient, { timeoutMs: 2000 });

  const receivedEvents = [];
  pipe.on((ev) => receivedEvents.push(ev));

  const outboundChunks = [];
  clientToServer.on('data', (d) => outboundChunks.push(d));

  const callPromise = pipe.send('Browser.getVersion');
  const rawOut = Buffer.concat(outboundChunks).toString('utf8');
  assert.ok(rawOut.endsWith('\0'));
  const parsedReq = JSON.parse(rawOut.slice(0, -1));
  assert.equal(parsedReq.method, 'Browser.getVersion');

  // Deliver response + event split awkwardly across chunks
  const replyFrame = `${JSON.stringify({ id: parsedReq.id, result: { userAgent: 'claude-code-desktop/0.7.8' } })}\0`;
  const evFrame = `${JSON.stringify({ method: 'Runtime.bindingCalled', sessionId: 's1', params: { name: '__ccHahaPromptDockSend', payload: '{"t":"hello"}' } })}\0`;
  serverToClient.write(replyFrame.slice(0, 12));
  serverToClient.write(replyFrame.slice(12) + evFrame.slice(0, 15));
  serverToClient.write(evFrame.slice(15));

  const result = await callPromise;
  assert.equal(result.userAgent, 'claude-code-desktop/0.7.8');
  assert.equal(receivedEvents.length, 1);
  assert.equal(receivedEvents[0].method, 'Runtime.bindingCalled');

  pipe.close();
  await assert.rejects(() => pipe.send('Browser.getVersion'), /pipe closed/);
});

test('locate: recognizes executables and parses Windows uninstall registry output', () => {
  assert.equal(isCcHahaExecutable('C:\\Apps\\Claude Code Haha.exe', 'win32'), true);
  assert.equal(isCcHahaExecutable('C:\\Apps\\notepad.exe', 'win32'), false);
  assert.ok(candidatePaths({ LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, 'win32')[0].includes('Claude Code Haha.exe'));

  const regSample = [
    'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\cc-haha',
    '    DisplayName    REG_SZ    Claude Code Haha 0.7.8',
    '    InstallLocation    REG_SZ    "C:\\Users\\u\\AppData\\Local\\Programs\\Claude Code Haha"',
    'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\other',
    '    DisplayName    REG_SZ    Other App',
    '    InstallLocation    REG_SZ    C:\\Other',
  ].join('\r\n');
  assert.deepEqual(parseRegistryInstallLocations(regSample), [
    'C:\\Users\\u\\AppData\\Local\\Programs\\Claude Code Haha',
  ]);
});

test('bridge: validates messages strictly, shares ~/.prompt-dock store, and computes heuristic suggestions', () => {
  const dir = makeTempDir();
  try {
    assert.equal(parseBridgeMessage('not-json'), null);
    assert.equal(parseBridgeMessage(JSON.stringify({ t: 'exec-shell', cmd: 'calc' })), null);
    assert.equal(parseBridgeMessage(JSON.stringify({ t: 'save-presets', items: 'bad' })), null);
    assert.equal(parseBridgeMessage(JSON.stringify({ t: 'save-settings', patch: [] })), null);

    const bridge = createCcHahaPromptDockBridge({ dataDir: dir });
    const hello = bridge.handleMessage(JSON.stringify({ t: 'hello', reqId: 'r1' }));
    assert.equal(hello.t, 'state');
    assert.equal(hello.reqId, 'r1');
    assert.equal(hello.presets.items.length, 6);
    assert.equal(hello.presets.items.every((p) => p.action === 'fill'), true);

    const saved = bridge.handleMessage(JSON.stringify({
      t: 'save-presets',
      reqId: 'r2',
      items: [{ id: 'cc-1', label: '核对边界', prompt: '请核对所有边界条件', action: 'fill' }],
    }));
    assert.equal(saved.t, 'presets-saved');
    assert.equal(saved.presets.items.length, 1);
    assert.equal(bridge.store.getPresets().items[0].label, '核对边界');

    const settingsReply = bridge.handleMessage(JSON.stringify({
      t: 'save-settings',
      reqId: 'r3',
      patch: { presetsCollapsed: true, tabColorMode: 'vivid' },
    }));
    assert.equal(settingsReply.t, 'settings-saved');
    assert.equal(settingsReply.settings.presetsCollapsed, true);
    assert.equal(settingsReply.settings.tabColorMode, 'vivid');

    const suggReply = bridge.handleMessage(JSON.stringify({
      t: 'suggest',
      reqId: 'r4',
      sessionKey: 'active',
      lastUserText: '跑一下构建',
      lastAssistantText: 'Error: failed to compile src/main.ts with exit code 1',
      revision: 2,
    }));
    assert.equal(suggReply.t, 'suggestion');
    assert.ok(suggReply.suggestion);
    assert.ok(suggReply.suggestion.options.length >= 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('renderer: valid standalone IIFE syntax, initializes with embedded state, and handles optimistic collapse', async () => {
  const src = getRendererSource({
    dataDir: 'C:\\Users\\test\\.prompt-dock',
    presets: { items: [{ id: 'p1', label: '继续', prompt: '继续', action: 'fill', category: '常用' }] },
    settings: { presetsCollapsed: false, choicesCollapsed: false, showGhost: true, showChoices: true, showPresets: true },
  });
  const sent = [];
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Event: class Event { constructor(type) { this.type = type; } },
    KeyboardEvent: class KeyboardEvent { constructor(type, init) { this.type = type; Object.assign(this, init); } },
    __ccHahaPromptDockSend: (payload) => sent.push(JSON.parse(payload)),
    globalThis: {},
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(src, sandbox, { filename: 'cchaha-prompt-dock/lib/renderer.js' });
  assert.equal(sandbox.__ccHahaPromptDockMounted, true);
  assert.equal(typeof sandbox.__ccHahaPromptDockReceive, 'function');
  assert.equal(sandbox.__ccHahaPromptDockInternal.state.presets.length, 1);

  // Verify optimistic 0ms collapse even before host replies
  const p = sandbox.__ccHahaPromptDockInternal.saveSettingsPatch({ presetsCollapsed: true });
  assert.equal(sandbox.__ccHahaPromptDockInternal.state.settings.presetsCollapsed, true);
  assert.equal(sent[0].t, 'save-settings');
  sandbox.__ccHahaPromptDockReceive({ t: 'settings-saved', reqId: sent[0].reqId, settings: { presetsCollapsed: true } });
  await p;

  // Verify React-controlled textarea filler updates value and dispatches input/change events
  const events = [];
  const fakeTextarea = {
    tagName: 'TEXTAREA',
    value: '',
    focus() {},
    setSelectionRange() {},
    dispatchEvent(ev) { events.push(ev.type); },
  };
  const ok = sandbox.__ccHahaPromptDockInternal.fillComposerInput(fakeTextarea, '请检查边界', false);
  assert.equal(ok, true);
  assert.equal(fakeTextarea.value, '请检查边界');
  assert.deepEqual(events, ['input', 'change']);
  assert.ok(src.includes('data-cchaha-pdock-ghost-active'));
  assert.ok(src.includes('cleanupPanelArtifacts'));
});

test('launchCcHahaWithPromptDock: pipelines setupPage commands before awaiting so paused targets never deadlock', async () => {
  const dir = makeTempDir();
  try {
    const appToHost = new PassThrough();
    const hostToApp = new PassThrough();
    const fakeChild = new EventEmitter();
    fakeChild.stdio = [null, null, null, hostToApp, appToHost];
    fakeChild.kill = () => fakeChild.emit('exit', 0);

    const seenForSession = [];
    const heldUntilResume = [];
    let rxBuf = Buffer.alloc(0);

    function sendFrame(obj) {
      appToHost.write(`${JSON.stringify(obj)}\0`);
    }

    hostToApp.on('data', (chunk) => {
      rxBuf = Buffer.concat([rxBuf, chunk]);
      for (let idx = rxBuf.indexOf(0); idx !== -1; idx = rxBuf.indexOf(0)) {
        const msg = JSON.parse(rxBuf.subarray(0, idx).toString('utf8'));
        rxBuf = rxBuf.subarray(idx + 1);
        if (msg.method === 'Browser.getVersion') {
          sendFrame({ id: msg.id, result: { userAgent: 'claude-code-desktop/0.9.3' } });
        } else if (msg.method === 'Target.setAutoAttach') {
          sendFrame({ id: msg.id, result: {} });
          sendFrame({
            method: 'Target.attachedToTarget',
            params: { sessionId: 'sess-paused', targetInfo: { type: 'page', url: 'file:///index.html' }, waitingForDebugger: true },
          });
        } else if (msg.method === 'Target.getTargets') {
          sendFrame({ id: msg.id, result: { targetInfos: [] } });
        } else if (msg.sessionId === 'sess-paused') {
          seenForSession.push(msg.method);
          // Simulate real Electron/Chromium: hold Page.enable & friends until runIfWaitingForDebugger arrives!
          if (msg.method === 'Runtime.runIfWaitingForDebugger') {
            sendFrame({ id: msg.id, result: {} });
            while (heldUntilResume.length > 0) {
              const pendingId = heldUntilResume.shift();
              sendFrame({ id: pendingId, result: { identifier: '1' } });
            }
            setTimeout(() => fakeChild.emit('exit', 0), 20);
          } else {
            heldUntilResume.push(msg.id);
          }
        }
      }
    });

    const result = await launchCcHahaWithPromptDock({
      app: 'C:\\Fake\\Claude Code Haha.exe',
      dataDir: dir,
      log: () => {},
      startTimeoutMs: 2000,
      spawnImpl: () => fakeChild,
    });

    assert.equal(result.status, 'closed');
    assert.ok(seenForSession.includes('Page.enable'));
    assert.ok(seenForSession.includes('Page.addScriptToEvaluateOnNewDocument'));
    assert.ok(seenForSession.includes('Runtime.runIfWaitingForDebugger'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
