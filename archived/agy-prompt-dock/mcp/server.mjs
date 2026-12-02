#!/usr/bin/env node
/**
 * Zero-dependency stdio MCP Server + SEP-1865 MCP App host for `agy-prompt-dock`.
 * Shares `%USERPROFILE%\.prompt-dock\{presets.json, settings.json}` with DSH,
 * cc-haha, and Codex, and reads the latest Antigravity conversation turn
 * (read-only transcript tail, zero credentials touched) to synthesize M1 choices.
 */

import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractHeuristicSuggestions } from '../lib/core/heuristic.mjs';
import { SharedPromptStore } from '../lib/core/storage.mjs';

export const APP_URI = 'ui://prompt-dock/panel.html';
export const APP_MIME = 'text/html;profile=mcp-app';
export const PLUGIN_VERSION = '0.1.0';
const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const __dirname = dirname(fileURLToPath(import.meta.url));
const PANEL_HTML_PATH = join(__dirname, 'ui', 'panel.html');

function resolveBrainDir(overrideDir) {
  if (typeof overrideDir === 'string' && overrideDir.trim()) return overrideDir.trim();
  if (typeof process.env.AGY_BRAIN_DIR === 'string' && process.env.AGY_BRAIN_DIR.trim()) {
    return process.env.AGY_BRAIN_DIR.trim();
  }
  return join(homedir(), '.gemini', 'antigravity', 'brain');
}

function extractTextField(value) {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  if (value && typeof value === 'object' && typeof value.text === 'string') {
    return value.text.trim();
  }
  return '';
}

const MAX_TAIL_BYTES = 768 * 1024;
const SKIP_AGY_TYPES = new Set(['GENERIC', 'SYSTEM_MESSAGE', 'CHECKPOINT', 'TOOL_CALL', 'TOOL_RESULT']);

function readTailUtf8(filePath, maxBytes = MAX_TAIL_BYTES) {
  const st = statSync(filePath);
  if (st.size <= 0) return '';
  if (st.size <= maxBytes) {
    return readFileSync(filePath, 'utf8');
  }
  const fd = openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(maxBytes);
    const bytesRead = readSync(fd, buf, 0, maxBytes, st.size - maxBytes);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const firstNl = text.indexOf('\n');
    return firstNl >= 0 ? text.slice(firstNl + 1) : text;
  } finally {
    closeSync(fd);
  }
}

function cleanAntigravityUserText(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const reqMatch = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i.exec(str);
  if (reqMatch && reqMatch[1].trim()) {
    return reqMatch[1].trim();
  }
  return str
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .replace(/<EPHEMERAL_MESSAGE>[\s\S]*?<\/EPHEMERAL_MESSAGE>/gi, '')
    .trim();
}

function parseAntigravityTranscript(filePath) {
  const raw = readTailUtf8(filePath);
  if (!raw.trim()) return null;
  const lines = raw.trim().split(/\r?\n/);
  let lastUserText = '';
  let finalAssistantText = '';
  let interimAssistantText = '';

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    let row;
    try {
      row = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!row || typeof row !== 'object') continue;

    const rowType = String(row.type || '').toUpperCase();
    const rowSource = String(row.source || '').toUpperCase();
    const rowRole = String(row.role || row.author || '').toLowerCase();

    // Skip tool outputs, hooks, checkpoints, and SDK system envelopes
    if (SKIP_AGY_TYPES.has(rowType) || rowSource === 'SYSTEM_SDK') continue;

    const isAssistant = rowType === 'PLANNER_RESPONSE'
      || rowType === 'RESPONSE'
      || rowRole === 'assistant'
      || rowRole === 'model';
    const isUser = rowType === 'USER_INPUT' || rowRole === 'user';

    if (isAssistant && !finalAssistantText) {
      // Only visible response content — never row.thinking or tool_calls
      const text = extractTextField(row.content ?? row.text ?? row.message ?? row.response);
      if (text.length >= 2) {
        const hasToolCalls = Array.isArray(row.tool_calls) && row.tool_calls.length > 0;
        if (!hasToolCalls) {
          finalAssistantText = text.slice(-4000);
        } else if (!interimAssistantText) {
          interimAssistantText = text.slice(-4000);
        }
      }
    } else if (isUser && !lastUserText) {
      const rawUser = extractTextField(row.content ?? row.text ?? row.message);
      const cleaned = cleanAntigravityUserText(rawUser);
      if (cleaned.length >= 1) {
        lastUserText = cleaned.slice(-2000);
      }
    }

    if (lastUserText && finalAssistantText) break;
  }

  const lastAssistantText = finalAssistantText || interimAssistantText;
  if (!lastAssistantText && !lastUserText) return null;
  return { lastUserText, lastAssistantText };
}

/**
 * Strictly read-only tail scan of the most recently active Antigravity transcript.jsonl.
 * Prefers `ANTIGRAVITY_CONVERSATION_ID` when set, otherwise picks the newest
 * conversation with visible planner/user content. Never reads auth/config/secret files.
 */
export function readLatestAntigravityTurn(brainDirOverride) {
  const brainDir = resolveBrainDir(brainDirOverride);
  if (!existsSync(brainDir)) return null;

  const candidates = [];
  const preferredConvId = typeof process.env.ANTIGRAVITY_CONVERSATION_ID === 'string'
    ? process.env.ANTIGRAVITY_CONVERSATION_ID.trim()
    : '';

  try {
    for (const entry of readdirSync(brainDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const logPath = join(brainDir, entry.name, '.system_generated', 'logs', 'transcript.jsonl');
      if (!existsSync(logPath)) continue;
      try {
        const st = statSync(logPath);
        if (st.size > 0) {
          candidates.push({ convId: entry.name, path: logPath, mtimeMs: st.mtimeMs });
        }
      } catch {
        // ignore transient file
      }
    }
  } catch {
    return null;
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

  if (preferredConvId) {
    const idx = candidates.findIndex((c) => c.convId === preferredConvId);
    if (idx > 0) {
      const [hit] = candidates.splice(idx, 1);
      candidates.unshift(hit);
    }
  }

  let fallback = null;
  for (const cand of candidates.slice(0, 8)) {
    try {
      const parsed = parseAntigravityTranscript(cand.path);
      if (!parsed) continue;
      if (parsed.lastAssistantText) {
        return {
          conversationId: cand.convId,
          lastUserText: parsed.lastUserText,
          lastAssistantText: parsed.lastAssistantText,
        };
      }
      if (!fallback && parsed.lastUserText) {
        fallback = {
          conversationId: cand.convId,
          lastUserText: parsed.lastUserText,
          lastAssistantText: '',
        };
      }
    } catch {
      // skip unreadable transcript
    }
  }

  return fallback;
}

export function createAgyPromptDockServer({ dataDir, brainDir } = {}) {
  const store = new SharedPromptStore(dataDir);
  store.ensureInitialized();

  function buildSnapshot({ lastUserText = '', lastAssistantText = '' } = {}) {
    const presets = store.getPresets();
    const settings = store.getSettings();
    let userText = String(lastUserText || '').trim();
    let assistantText = String(lastAssistantText || '').trim();
    let sourceLabel = 'manual';

    if (!userText && !assistantText) {
      const turn = readLatestAntigravityTurn(brainDir);
      if (turn) {
        userText = turn.lastUserText;
        assistantText = turn.lastAssistantText;
        sourceLabel = `transcript:${turn.conversationId.slice(0, 8)}`;
      } else {
        sourceLabel = 'none';
      }
    }

    const suggestion = (assistantText.length >= 4 || userText.length >= 4)
      ? extractHeuristicSuggestions({
        sessionId: sourceLabel,
        turn: 1,
        lastUserText: userText,
        lastAssistantText: assistantText,
        maxChoices: settings.maxChoices,
        revision: 1,
        refining: false,
      })
      : null;

    return {
      ok: true,
      version: PLUGIN_VERSION,
      platform: 'antigravity',
      dataDir: store.dir,
      sourceLabel,
      presets,
      settings,
      suggestion,
    };
  }

  function toolSpecs() {
    const paneMeta = {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: '快捷续行' },
          { type: 'global', title: '快捷续行' },
        ],
      },
    };
    const appOnly = { ui: { visibility: ['app'] } };

    return [
      {
        name: 'prompt_dock_open',
        title: '快捷续行 (Prompt Dock)',
        description: '打开或刷新「快捷续行」侧边伴侣面板：查看并编辑跨端共享常用词条（~/.prompt-dock/presets.json），基于最近对话生成 M1「猜你想说」分支并一键附着填入或发送。',
        inputSchema: {
          type: 'object',
          properties: {
            lastUserText: { type: 'string', description: '可选：当前轮用户输入文本' },
            lastAssistantText: { type: 'string', description: '可选：当前轮助手回复文本' },
          },
          additionalProperties: false,
        },
        _meta: paneMeta,
      },
      {
        name: 'prompt_dock_suggest',
        title: '查询共享词条与续行建议',
        description: '只读获取共享常用词条（presets.json）以及基于最近对话或给定回复生成的「猜你想说」续行分支。',
        inputSchema: {
          type: 'object',
          properties: {
            lastUserText: { type: 'string' },
            lastAssistantText: { type: 'string' },
          },
          additionalProperties: false,
        },
      },
      {
        name: 'app_get_state',
        description: '读取共享词条、设置与最近对话续行建议。',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        _meta: appOnly,
      },
      {
        name: 'app_save_presets',
        description: '原子保存共享常用词条列表到 ~/.prompt-dock/presets.json。',
        inputSchema: {
          type: 'object',
          properties: {
            items: { type: 'array', items: { type: 'object' } },
          },
          required: ['items'],
          additionalProperties: false,
        },
        _meta: appOnly,
      },
      {
        name: 'app_reset_presets',
        description: '恢复默认 6 条常用词条。',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        _meta: appOnly,
      },
      {
        name: 'app_save_settings',
        description: '更新共享偏好设置到 ~/.prompt-dock/settings.json。',
        inputSchema: {
          type: 'object',
          properties: {
            patch: { type: 'object' },
          },
          required: ['patch'],
          additionalProperties: false,
        },
        _meta: appOnly,
      },
    ];
  }

  function handleToolCall(name, args = {}) {
    switch (name) {
      case 'prompt_dock_open':
      case 'prompt_dock_suggest':
      case 'app_get_state': {
        const snap = buildSnapshot(args);
        const optLines = (snap.suggestion?.options || []).map((o, i) => `${i + 1}. ${o.title}：${o.prompt}`);
        const presetNames = snap.presets.items.map((p) => p.label).join(' / ');
        const summary = [
          `Prompt Dock 已就绪（共享目录：${snap.dataDir}）`,
          `常用词条（${snap.presets.items.length} 条）：${presetNames || '空'}`,
          optLines.length > 0 ? `猜你想说：\n${optLines.join('\n')}` : '猜你想说：暂无上下文建议',
        ].join('\n');
        return {
          content: [{ type: 'text', text: summary }],
          structuredContent: snap,
        };
      }
      case 'app_save_presets': {
        if (!Array.isArray(args.items)) {
          return { content: [{ type: 'text', text: 'Error: items must be an array' }], isError: true };
        }
        store.savePresets(args.items);
        const snap = buildSnapshot();
        return {
          content: [{ type: 'text', text: `已保存 ${snap.presets.items.length} 条共享词条。` }],
          structuredContent: snap,
        };
      }
      case 'app_reset_presets': {
        store.resetPresets();
        const snap = buildSnapshot();
        return {
          content: [{ type: 'text', text: '已恢复默认词条。' }],
          structuredContent: snap,
        };
      }
      case 'app_save_settings': {
        if (!args.patch || typeof args.patch !== 'object' || Array.isArray(args.patch)) {
          return { content: [{ type: 'text', text: 'Error: patch must be an object' }], isError: true };
        }
        store.saveSettings(args.patch);
        const snap = buildSnapshot();
        return {
          content: [{ type: 'text', text: '已保存偏好设置。' }],
          structuredContent: snap,
        };
      }
      default:
        return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
    }
  }

  function handleRpc(req) {
    if (!req || typeof req !== 'object') return null;
    const { id, method, params = {} } = req;
    if (id === undefined || id === null) {
      // JSON-RPC notification — no reply
      return null;
    }
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

    try {
      if (method === 'initialize') {
        const requested = params.protocolVersion;
        const protocolVersion = SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0];
        return ok({
          protocolVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'agy-prompt-dock', version: PLUGIN_VERSION },
        });
      }
      if (method === 'ping') return ok({});
      if (method === 'tools/list') return ok({ tools: toolSpecs() });
      if (method === 'tools/call') {
        const tname = params.name;
        const targs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        if (typeof tname !== 'string') return err(-32602, 'Invalid tool name');
        return ok(handleToolCall(tname, targs));
      }
      if (method === 'resources/list') {
        return ok({
          resources: [
            {
              uri: APP_URI,
              name: '快捷续行 (Prompt Dock)',
              description: 'M1 猜你想说 + D1 跨端共享常用词条侧边伴侣面板',
              mimeType: APP_MIME,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        });
      }
      if (method === 'resources/read') {
        if (String(params.uri || '') !== APP_URI) {
          return err(-32002, `Resource not found: ${params.uri}`);
        }
        const html = readFileSync(PANEL_HTML_PATH, 'utf8');
        return ok({
          contents: [
            {
              uri: APP_URI,
              mimeType: APP_MIME,
              text: html,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        });
      }
      return err(-32601, `Method not found: ${method}`);
    } catch (e) {
      return err(-32603, `Internal error: ${String(e?.message || e)}`);
    }
  }

  return { store, buildSnapshot, toolSpecs, handleToolCall, handleRpc };
}

function writeFrame(message, useContentLength) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  if (useContentLength) {
    process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
    process.stdout.write(body);
  } else {
    process.stdout.write(body);
    process.stdout.write('\n');
  }
}

export function serveStdio(options = {}) {
  const server = createAgyPromptDockServer(options);
  let buffer = Buffer.alloc(0);

  function drain() {
    while (buffer.length > 0) {
      // Skip leading blank lines
      let skip = 0;
      while (skip < buffer.length && (buffer[skip] === 10 || buffer[skip] === 13)) skip += 1;
      if (skip > 0) buffer = buffer.subarray(skip);
      if (buffer.length === 0) return;

      const headSlice = buffer.subarray(0, Math.min(buffer.length, 32)).toString('ascii').toLowerCase();
      if (headSlice.startsWith('content-length:')) {
        const sepIdx = buffer.indexOf('\r\n\r\n');
        const altIdx = sepIdx === -1 ? buffer.indexOf('\n\n') : -1;
        const headerEnd = sepIdx !== -1 ? sepIdx : altIdx;
        const sepLen = sepIdx !== -1 ? 4 : 2;
        if (headerEnd === -1) return;
        const headerText = buffer.subarray(0, headerEnd).toString('ascii');
        const m = /content-length:\s*(\d+)/i.exec(headerText);
        if (!m) {
          buffer = buffer.subarray(headerEnd + sepLen);
          continue;
        }
        const length = Number(m[1]);
        if (buffer.length < headerEnd + sepLen + length) return;
        const bodyBuf = buffer.subarray(headerEnd + sepLen, headerEnd + sepLen + length);
        buffer = buffer.subarray(headerEnd + sepLen + length);
        try {
          const req = JSON.parse(bodyBuf.toString('utf8'));
          const resp = server.handleRpc(req);
          if (resp) writeFrame(resp, true);
        } catch {
          writeFrame({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, true);
        }
      } else {
        const nl = buffer.indexOf(10);
        if (nl === -1) return;
        const line = buffer.subarray(0, nl).toString('utf8').trim();
        buffer = buffer.subarray(nl + 1);
        if (!line) continue;
        try {
          const req = JSON.parse(line);
          const resp = server.handleRpc(req);
          if (resp) writeFrame(resp, false);
        } catch {
          writeFrame({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, false);
        }
      }
    }
  }

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    drain();
  });
}

function isDirectEntry(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(metaUrl)).toLowerCase() === realpathSync(resolve(process.argv[1])).toLowerCase();
  } catch {
    return resolve(fileURLToPath(metaUrl)).toLowerCase() === resolve(process.argv[1]).toLowerCase();
  }
}

if (isDirectEntry(import.meta.url)) {
  serveStdio();
}
