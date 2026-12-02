import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import vm from 'node:vm';

import { SharedPromptStore } from '../lib/core/storage.mjs';
import {
  MANAGED_MARKER,
  MANAGED_PREFIX,
  readLatestCodexTurn,
  syncPresetsToCodex,
} from '../lib/sync-codex.mjs';
import { createCodexPromptDockMcp } from '../mcp/server.mjs';
import { startCodexCompanionServer } from '../lib/companion.mjs';
import { validateLoopbackWsUrl } from '../lib/cdp-ws.mjs';
import {
  createCodexDesktopBridge,
  getCodexDesktopRendererSource,
  launchCodexDesktopWithPromptDock,
  parseCodexBridgeMessage,
} from '../lib/desktop-bridge.mjs';

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('sync-codex: syncs managed pdock-*.md & skill without ever touching user-owned prompts', () => {
  const dataDir = makeTempDir('codex-pdock-data-');
  const codexHome = makeTempDir('codex-pdock-home-');
  try {
    const promptsDir = join(codexHome, 'prompts');
    mkdirSync(promptsDir, { recursive: true });
    // Pre-existing user prompt AND unmanaged pdock-named file without marker MUST stay untouched!
    writeFileSync(join(promptsDir, 'my-custom.md'), 'USER_OWNED_DO_NOT_DELETE', 'utf8');
    writeFileSync(join(promptsDir, 'pdock-user-manual.md'), 'NO_MARKER_DO_NOT_DELETE', 'utf8');

    const res1 = syncPresetsToCodex({ dataDir, codexHome });
    assert.equal(res1.totalPresets, 6);
    assert.equal(res1.written.length, 6);
    assert.ok(existsSync(res1.skillPath));
    assert.ok(readFileSync(join(promptsDir, `${MANAGED_PREFIX}preset-continue.md`), 'utf8').includes(MANAGED_MARKER));

    // Delete 5 presets, leaving only 1 -> old managed pdock-* files cleaned, user files preserved!
    const store = new SharedPromptStore(dataDir);
    store.savePresets([{ id: 'only-one', label: '只留一条', prompt: '只保留这一条测试', action: 'fill' }]);
    const res2 = syncPresetsToCodex({ dataDir, codexHome });
    assert.equal(res2.totalPresets, 1);
    assert.equal(res2.removed.length, 6);
    assert.equal(existsSync(join(promptsDir, `${MANAGED_PREFIX}only-one.md`)), true);
    assert.equal(readFileSync(join(promptsDir, 'my-custom.md'), 'utf8'), 'USER_OWNED_DO_NOT_DELETE');
    assert.equal(readFileSync(join(promptsDir, 'pdock-user-manual.md'), 'utf8'), 'NO_MARKER_DO_NOT_DELETE');
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(codexHome, { recursive: true, force: true });
  }
});

test('codex MCP server & session reader: extracts latest rollout turn and serves all 4 MCP tools', () => {
  const dataDir = makeTempDir('codex-mcp-data-');
  const codexHome = makeTempDir('codex-mcp-home-');
  try {
    const sessDir = join(codexHome, 'sessions', '2026', '12', '02');
    mkdirSync(sessDir, { recursive: true });
    writeFileSync(
      join(sessDir, 'rollout-001.jsonl'),
      [
        JSON.stringify({ payload: { role: 'user', content: [{ type: 'input_text', text: '把接口重构一下' }] } }),
        JSON.stringify({ payload: { role: 'assistant', content: [{ type: 'output_text', text: '已完成接口重构并修改了 src/api.ts，测试通过。' }] } }),
      ].join('\n') + '\n',
      'utf8',
    );

    const turn = readLatestCodexTurn(codexHome);
    assert.ok(turn);
    assert.match(turn.lastAssistantText, /已完成接口重构/);

    const mcp = createCodexPromptDockMcp({ dataDir, codexHome });
    const init = mcp.handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    assert.equal(init.result.serverInfo.name, 'codex-prompt-dock');

    const tools = mcp.handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    assert.equal(tools.result.tools.length, 4);

    const sugg = mcp.handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'prompt_dock_suggest_next', arguments: {} } });
    assert.ok(sugg.result.structuredContent.suggestion.options.length >= 3);

    const save = mcp.handleRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'prompt_dock_save_preset', arguments: { label: 'Codex复核', prompt: '独立复核边界风险' } },
    });
    assert.equal(save.result.structuredContent.ok, true);
    assert.equal(save.result.structuredContent.sync.totalPresets, 7);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(codexHome, { recursive: true, force: true });
  }
});

test('codex companion server: enforces 127.0.0.1 token auth (403 without token, 200 with token)', async () => {
  const dataDir = makeTempDir('codex-comp-data-');
  const codexHome = makeTempDir('codex-comp-home-');
  let inst = null;
  try {
    inst = await startCodexCompanionServer({ port: 0, dataDir, codexHome });
    const baseUrl = `http://127.0.0.1:${inst.port}`;

    // Missing token rejected (fail-closed 403)
    const unauthState = await fetch(`${baseUrl}/api/state`);
    assert.equal(unauthState.status, 403);
    const unauthHtml = await fetch(`${baseUrl}/`);
    assert.equal(unauthHtml.status, 403);

    // Valid token succeeds
    const authState = await fetch(`${baseUrl}/api/state`, { headers: { 'x-pdock-token': inst.token } });
    assert.equal(authState.status, 200);
    const stateJson = await authState.json();
    assert.equal(stateJson.ok, true);
    assert.equal(stateJson.presets.items.length, 6);

    const authHtml = await fetch(inst.url);
    assert.equal(authHtml.status, 200);
    assert.ok((await authHtml.text()).includes('Prompt Dock · Codex 伴侣'));
  } finally {
    if (inst) await inst.close();
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(codexHome, { recursive: true, force: true });
  }
});

test('codex session reader: skips guardian_review subagents and reads real task_complete + user message', () => {
  const codexHome = makeTempDir('codex-real-home-');
  try {
    const sessDir = join(codexHome, 'sessions', '2026', '12', '02');
    mkdirSync(sessDir, { recursive: true });

    // Older primary user session with real task_complete + response_item rows
    const primaryPath = join(sessDir, 'rollout-primary.jsonl');
    writeFileSync(
      primaryPath,
      [
        JSON.stringify({ type: 'session_meta', payload: { originator: 'Codex Desktop', source: 'vscode', thread_source: 'user' } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'developer prompt skip me' }] } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>skip</environment_context>' }] } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '请帮我核查本地构建产物和接口边界' }] } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', input: 'ls' } }),
        JSON.stringify({
          type: 'event_msg',
          payload: {
            type: 'task_complete',
            last_agent_message: '构建产物已核查完成，建议：\n1. 补充异常输入单测\n2. 验证本地回归脚本\n3. 准备提交 PR',
          },
        }),
        JSON.stringify({
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'assistant',
            phase: 'commentary',
            content: [{ type: 'output_text', text: '临时过渡说明不应该覆盖最终回复' }],
          },
        }),
      ].join('\n') + '\n',
      'utf8',
    );

    // Newer guardian_review thread MUST be skipped
    const guardianPath = join(sessDir, 'rollout-guardian.jsonl');
    writeFileSync(
      guardianPath,
      [
        JSON.stringify({
          type: 'session_meta',
          payload: { originator: 'Codex Desktop', source: { subagent: { other: 'guardian' } }, thread_source: 'guardian_review', parent_thread_id: 'parent-1' },
        }),
        JSON.stringify({ type: 'event_msg', payload: { type: 'task_complete', last_agent_message: '{"risk_level":"low"}' } }),
      ].join('\n') + '\n',
      'utf8',
    );

    const turn = readLatestCodexTurn(codexHome);
    assert.ok(turn);
    assert.equal(turn.sessionFile, primaryPath);
    assert.equal(turn.lastUserText, '请帮我核查本地构建产物和接口边界');
    assert.match(turn.lastAssistantText, /补充异常输入单测/);
    assert.doesNotMatch(turn.lastAssistantText, /risk_level/);
  } finally {
    rmSync(codexHome, { recursive: true, force: true });
  }
});

test('codex desktop bridge & cdp-ws: validates loopback WS URL, bridges store + sync, and runs renderer cleanly', async () => {
  assert.equal(
    validateLoopbackWsUrl('ws://127.0.0.1:9335/devtools/browser/abc', 9335),
    'ws://127.0.0.1:9335/devtools/browser/abc',
  );
  assert.throws(() => validateLoopbackWsUrl('ws://192.168.1.5:9335/devtools/browser/abc', 9335), /non-loopback/);
  assert.throws(() => validateLoopbackWsUrl('ws://127.0.0.1:9222/devtools/browser/abc', 9335), /port mismatch/);
  assert.throws(() => validateLoopbackWsUrl('ws://127.0.0.1:9335/other', 9335), /unexpected/);

  assert.equal(parseCodexBridgeMessage(JSON.stringify({ t: 'shell-exec' })), null);

  const dataDir = makeTempDir('codex-desk-data-');
  const codexHome = makeTempDir('codex-desk-home-');
  try {
    const bridge = createCodexDesktopBridge({ dataDir, codexHome });
    const saved = bridge.handleMessage(JSON.stringify({
      t: 'save-presets',
      reqId: 'r1',
      items: [{ id: 'desk-1', label: '桌面核查', prompt: '核查桌面注入状态', action: 'fill' }],
    }));
    assert.equal(saved.t, 'presets-saved');
    assert.equal(saved.presets.items.length, 1);
    assert.equal(existsSync(join(codexHome, 'prompts', 'pdock-desk-1.md')), true);

    const sugg = bridge.handleMessage(JSON.stringify({
      t: 'suggest',
      reqId: 'r2',
      lastAssistantText: '已完成修改，下一步建议：\n1. 跑全量单测\n2. 验证桌面端展示\n3. 推送分支',
    }));
    assert.equal(sugg.t, 'suggestion');
    assert.ok(sugg.suggestion.options.length >= 3);

    const src = getCodexDesktopRendererSource(bridge.buildStatePayload());
    const sent = [];
    const sandbox = {
      console,
      setTimeout,
      clearTimeout,
      Event: class Event { constructor(type) { this.type = type; } },
      KeyboardEvent: class KeyboardEvent { constructor(type, init) { this.type = type; Object.assign(this, init); } },
      __codexPromptDockSend: (payload) => sent.push(JSON.parse(payload)),
      globalThis: {},
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(src, sandbox, { filename: 'codex-prompt-dock/lib/desktop-renderer.js' });
    assert.equal(sandbox.__codexPromptDockMounted, true);
    assert.equal(sandbox.__codexPromptDockInternal.state.presets.length, 1);
    assert.ok(src.includes('data-codex-pdock-ghost-active'));
    assert.ok(src.includes('cleanupPanelArtifacts'));
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(codexHome, { recursive: true, force: true });
  }
});

test('launchCodexDesktopWithPromptDock: pipelines setupPage before awaiting so paused Electron targets never deadlock', async () => {
  const dataDir = makeTempDir('codex-pipe-data-');
  const profileDir = makeTempDir('codex-pipe-prof-');
  try {
    const appToHost = new PassThrough();
    const hostToApp = new PassThrough();
    const fakeChild = new EventEmitter();
    fakeChild.stdio = [null, null, null, hostToApp, appToHost];
    fakeChild.kill = () => fakeChild.emit('exit', 0);

    const seen = [];
    const held = [];
    let rxBuf = Buffer.alloc(0);
    const sendFrame = (obj) => appToHost.write(`${JSON.stringify(obj)}\0`);

    hostToApp.on('data', (chunk) => {
      rxBuf = Buffer.concat([rxBuf, chunk]);
      for (let idx = rxBuf.indexOf(0); idx !== -1; idx = rxBuf.indexOf(0)) {
        const msg = JSON.parse(rxBuf.subarray(0, idx).toString('utf8'));
        rxBuf = rxBuf.subarray(idx + 1);
        if (msg.method === 'Browser.getVersion') {
          sendFrame({ id: msg.id, result: { userAgent: 'Codex/26.1123 Chrome/150.0' } });
        } else if (msg.method === 'Target.setAutoAttach') {
          sendFrame({ id: msg.id, result: {} });
          sendFrame({
            method: 'Target.attachedToTarget',
            params: { sessionId: 'cx-paused', targetInfo: { type: 'page', url: 'app://-/index.html' }, waitingForDebugger: true },
          });
        } else if (msg.method === 'Target.getTargets') {
          sendFrame({ id: msg.id, result: { targetInfos: [] } });
        } else if (msg.sessionId === 'cx-paused') {
          seen.push(msg.method);
          if (msg.method === 'Runtime.runIfWaitingForDebugger') {
            sendFrame({ id: msg.id, result: {} });
            while (held.length > 0) sendFrame({ id: held.shift(), result: { identifier: '1' } });
            setTimeout(() => fakeChild.emit('exit', 0), 20);
          } else {
            held.push(msg.id);
          }
        }
      }
    });

    const result = await launchCodexDesktopWithPromptDock({
      app: 'C:\\Fake\\Codex.exe',
      dataDir,
      userDataDir: profileDir,
      log: () => {},
      startTimeoutMs: 2000,
      spawnImpl: () => fakeChild,
    });
    assert.equal(result.status, 'closed');
    assert.ok(seen.includes('Page.enable'));
    assert.ok(seen.includes('Page.addScriptToEvaluateOnNewDocument'));
    assert.ok(seen.includes('Runtime.runIfWaitingForDebugger'));
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(profileDir, { recursive: true, force: true });
  }
});
