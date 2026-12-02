import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  APP_MIME,
  APP_URI,
  createAgyPromptDockServer,
  readLatestAntigravityTurn,
} from '../mcp/server.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgDir = resolve(__dirname, '..');

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('agy-prompt-dock: MCP JSON-RPC initialize, tools/list, resources/read, and shared preset CRUD', () => {
  const dataDir = makeTempDir('agy-pdock-data-');
  const brainDir = makeTempDir('agy-pdock-brain-');
  try {
    // Seed a realistic Antigravity transcript.jsonl
    const logsDir = join(brainDir, 'conv-test-1234', '.system_generated', 'logs');
    mkdirSync(logsDir, { recursive: true });
    writeFileSync(
      join(logsDir, 'transcript.jsonl'),
      [
        JSON.stringify({ role: 'user', content: '帮我检查接口权限漏洞' }),
        JSON.stringify({
          role: 'assistant',
          content: '检查已完成，下一步建议：\n1. 给管理员接口补充强鉴权中间件\n2. 增加未登录 401 负向回归测试\n3. 更新安全审计清单',
        }),
      ].join('\n') + '\n',
      'utf8',
    );

    const turn = readLatestAntigravityTurn(brainDir);
    assert.ok(turn);
    assert.equal(turn.conversationId, 'conv-test-1234');
    assert.match(turn.lastAssistantText, /强鉴权中间件/);

    const server = createAgyPromptDockServer({ dataDir, brainDir });

    const initResp = server.handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } });
    assert.equal(initResp.result.serverInfo.name, 'agy-prompt-dock');
    assert.equal(initResp.result.protocolVersion, '2025-11-25');

    const toolsResp = server.handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const openTool = toolsResp.result.tools.find((t) => t.name === 'prompt_dock_open');
    assert.ok(openTool);
    assert.equal(openTool._meta.ui.resourceUri, APP_URI);
    assert.equal(openTool._meta['com.google.antigravity/ui'].entrypoints.length, 2);

    const resRead = server.handleRpc({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: APP_URI } });
    assert.equal(resRead.result.contents[0].mimeType, APP_MIME);
    assert.ok(resRead.result.contents[0].text.includes('ui/update-model-context'));

    const openCall = server.handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'prompt_dock_open', arguments: {} } });
    assert.equal(openCall.result.structuredContent.ok, true);
    assert.equal(openCall.result.structuredContent.presets.items.length, 6);
    assert.ok(openCall.result.structuredContent.suggestion.options.length >= 3);

    const saveCall = server.handleRpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'app_save_presets',
        arguments: { items: [{ id: 'agy-1', label: '安全复核', prompt: '跑一次安全复核', action: 'fill' }] },
      },
    });
    assert.equal(saveCall.result.structuredContent.presets.items.length, 1);
    assert.equal(saveCall.result.structuredContent.presets.items[0].label, '安全复核');

    // Invalid payload rejected cleanly
    const badSave = server.handleRpc({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'app_save_presets', arguments: { items: 'not-array' } },
    });
    assert.equal(badSave.result.isError, true);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(brainDir, { recursive: true, force: true });
  }
});

test('agy-prompt-dock: plugin.json, mcp_config.json, and panel.html inline script are valid', () => {
  const pluginJson = JSON.parse(readFileSync(join(pkgDir, 'plugin.json'), 'utf8'));
  assert.equal(pluginJson.name, 'agy-prompt-dock');
  const mcpJson = JSON.parse(readFileSync(join(pkgDir, 'mcp_config.json'), 'utf8'));
  assert.equal(mcpJson.mcpServers.dock.command, 'node');

  const html = readFileSync(join(pkgDir, 'mcp', 'ui', 'panel.html'), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'panel.html must have an inline <script>');
  assert.doesNotThrow(() => new vm.Script(match[1], { filename: 'mcp/ui/panel.html' }));
});

test('agy-prompt-dock: parses real Antigravity USER_INPUT / PLANNER_RESPONSE JSONL and skips GENERIC/SYSTEM_MESSAGE', () => {
  const brainDir = makeTempDir('agy-pdock-real-');
  try {
    const logsDir = join(brainDir, 'conv-real-9999', '.system_generated', 'logs');
    mkdirSync(logsDir, { recursive: true });
    writeFileSync(
      join(logsDir, 'transcript.jsonl'),
      [
        JSON.stringify({
          source: 'USER_EXPLICIT',
          type: 'USER_INPUT',
          content: '<USER_REQUEST>\n帮我把这批测试跑完并生成报告\n</USER_REQUEST>\n<ADDITIONAL_METADATA>ignored</ADDITIONAL_METADATA>',
        }),
        JSON.stringify({
          source: 'MODEL',
          type: 'PLANNER_RESPONSE',
          thinking: 'secret chain of thought should never be extracted',
          tool_calls: [{ name: 'run_command' }],
        }),
        JSON.stringify({
          source: 'MODEL',
          type: 'GENERIC',
          content: 'Created At: 2026-12-02\nCommand output: tool noise must be skipped',
        }),
        JSON.stringify({
          source: 'MODEL',
          type: 'PLANNER_RESPONSE',
          thinking: 'final thinking',
          content: '全部 19 项单测已通过，下一步建议：\n1. 启动本地 Companion 界面做浏览器实机验收\n2. 检查隐私与密钥扫描结果\n3. 确认后公开推送到 GitHub',
        }),
        JSON.stringify({
          source: 'SYSTEM_SDK',
          type: 'SYSTEM_MESSAGE',
          content: 'hook notice must be ignored',
        }),
      ].join('\n') + '\n',
      'utf8',
    );

    const turn = readLatestAntigravityTurn(brainDir);
    assert.ok(turn);
    assert.equal(turn.conversationId, 'conv-real-9999');
    assert.equal(turn.lastUserText, '帮我把这批测试跑完并生成报告');
    assert.match(turn.lastAssistantText, /启动本地 Companion 界面/);
    assert.doesNotMatch(turn.lastAssistantText, /tool noise|hook notice|secret chain/);
  } finally {
    rmSync(brainDir, { recursive: true, force: true });
  }
});
