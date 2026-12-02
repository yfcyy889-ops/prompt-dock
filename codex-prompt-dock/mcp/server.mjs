#!/usr/bin/env node
/**
 * Zero-dependency stdio MCP Server for Codex (`codex-prompt-dock`).
 * Shares `~/.prompt-dock/presets.json` with DSH, cc-haha, and Antigravity,
 * syncs managed `pdock-*.md` prompts into CODEX_HOME, and generates M1 choices.
 */

import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractHeuristicSuggestions } from '../lib/core/heuristic.mjs';
import { SharedPromptStore } from '../lib/core/storage.mjs';
import { readLatestCodexTurn, syncPresetsToCodex } from '../lib/sync-codex.mjs';

export const SERVER_VERSION = '0.1.0';
const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export function createCodexPromptDockMcp({ dataDir, codexHome } = {}) {
  const store = new SharedPromptStore(dataDir);
  store.ensureInitialized();

  function toolSpecs() {
    return [
      {
        name: 'prompt_dock_list_presets',
        description: '读取跨端共享常用词条（~/.prompt-dock/presets.json）。',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      },
      {
        name: 'prompt_dock_save_preset',
        description: '新增或更新一条跨端共享常用词条，并同步写入 Codex prompts/pdock-*.md。',
        inputSchema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            label: { type: 'string' },
            prompt: { type: 'string' },
            action: { type: 'string', enum: ['fill', 'send'] },
            category: { type: 'string' },
          },
          required: ['label', 'prompt'],
          additionalProperties: false,
        },
      },
      {
        name: 'prompt_dock_suggest_next',
        description: '基于 Codex 最近一轮会话或传入文本生成 3-4 个 M1「猜你想说」下一步分支建议。',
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
        name: 'prompt_dock_sync_codex',
        description: '立即把 ~/.prompt-dock/presets.json 非破坏性同步到 CODEX_HOME/prompts/pdock-*.md 与技能目录。',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      },
    ];
  }

  function handleToolCall(name, args = {}) {
    switch (name) {
      case 'prompt_dock_list_presets': {
        const presets = store.getPresets();
        const text = presets.items.map((p, i) => `${i + 1}. ${p.label}（${p.action}）：${p.prompt}`).join('\n');
        return {
          content: [{ type: 'text', text: text || '暂无共享词条' }],
          structuredContent: { ok: true, dataDir: store.dir, presets },
        };
      }
      case 'prompt_dock_save_preset': {
        const label = String(args.label || '').trim();
        const prompt = String(args.prompt || '').trim();
        if (!label || !prompt) {
          return { content: [{ type: 'text', text: 'Error: label and prompt are required' }], isError: true };
        }
        const cur = store.getPresets().items;
        const id = typeof args.id === 'string' && args.id.trim() ? args.id.trim() : `preset-${Date.now().toString(36)}`;
        const entry = {
          id,
          label,
          prompt,
          action: args.action === 'send' ? 'send' : 'fill',
          category: typeof args.category === 'string' && args.category.trim() ? args.category.trim() : '常用',
        };
        const existsIdx = cur.findIndex((p) => p.id === id);
        const next = existsIdx >= 0 ? cur.map((p, i) => (i === existsIdx ? entry : p)) : [entry, ...cur];
        const saved = store.savePresets(next);
        const sync = syncPresetsToCodex({ dataDir: store.dir, codexHome });
        return {
          content: [{ type: 'text', text: `已保存「${entry.label}」并同步 ${sync.totalPresets} 条词条到 Codex。` }],
          structuredContent: { ok: true, presets: saved, sync },
        };
      }
      case 'prompt_dock_suggest_next': {
        const settings = store.getSettings();
        let userText = String(args.lastUserText || '').trim();
        let assistantText = String(args.lastAssistantText || '').trim();
        if (!userText && !assistantText) {
          const turn = readLatestCodexTurn(codexHome);
          if (turn) {
            userText = turn.lastUserText;
            assistantText = turn.lastAssistantText;
          }
        }
        const suggestion = (assistantText.length >= 4 || userText.length >= 4)
          ? extractHeuristicSuggestions({
            sessionId: 'codex-latest',
            turn: 1,
            lastUserText: userText,
            lastAssistantText: assistantText,
            maxChoices: settings.maxChoices,
            revision: 1,
            refining: false,
          })
          : null;
        const text = suggestion
          ? suggestion.options.map((o, i) => `${i + 1}. ${o.title}：${o.prompt}`).join('\n')
          : '未找到可用的 Codex 最近会话文本。';
        return {
          content: [{ type: 'text', text }],
          structuredContent: { ok: true, suggestion },
        };
      }
      case 'prompt_dock_sync_codex': {
        const sync = syncPresetsToCodex({ dataDir: store.dir, codexHome });
        return {
          content: [{ type: 'text', text: `同步完成：共 ${sync.totalPresets} 条，更新 ${sync.written.length} 个，清理过期 ${sync.removed.length} 个。` }],
          structuredContent: { ok: true, sync },
        };
      }
      default:
        return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
    }
  }

  function handleRpc(req) {
    if (!req || typeof req !== 'object') return null;
    const { id, method, params = {} } = req;
    if (id === undefined || id === null) return null;
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

    try {
      if (method === 'initialize') {
        const reqVer = params.protocolVersion;
        const protocolVersion = SUPPORTED_VERSIONS.includes(reqVer) ? reqVer : SUPPORTED_VERSIONS[0];
        return ok({
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'codex-prompt-dock', version: SERVER_VERSION },
        });
      }
      if (method === 'ping') return ok({});
      if (method === 'tools/list') return ok({ tools: toolSpecs() });
      if (method === 'tools/call') {
        if (typeof params.name !== 'string') return err(-32602, 'Invalid tool name');
        const targs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        return ok(handleToolCall(params.name, targs));
      }
      return err(-32601, `Method not found: ${method}`);
    } catch (e) {
      return err(-32603, `Internal error: ${String(e?.message || e)}`);
    }
  }

  return { store, toolSpecs, handleToolCall, handleRpc };
}

function writeFrame(msg, useContentLength) {
  const raw = Buffer.from(JSON.stringify(msg), 'utf8');
  if (useContentLength) {
    process.stdout.write(`Content-Length: ${raw.length}\r\n\r\n`);
    process.stdout.write(raw);
  } else {
    process.stdout.write(raw);
    process.stdout.write('\n');
  }
}

export function serveCodexStdio(options = {}) {
  const srv = createCodexPromptDockMcp(options);
  let buf = Buffer.alloc(0);

  function drain() {
    while (buf.length > 0) {
      let skip = 0;
      while (skip < buf.length && (buf[skip] === 10 || buf[skip] === 13)) skip += 1;
      if (skip > 0) buf = buf.subarray(skip);
      if (buf.length === 0) return;

      const head = buf.subarray(0, Math.min(buf.length, 32)).toString('ascii').toLowerCase();
      if (head.startsWith('content-length:')) {
        const sep = buf.indexOf('\r\n\r\n');
        const alt = sep === -1 ? buf.indexOf('\n\n') : -1;
        const end = sep !== -1 ? sep : alt;
        const sepLen = sep !== -1 ? 4 : 2;
        if (end === -1) return;
        const m = /content-length:\s*(\d+)/i.exec(buf.subarray(0, end).toString('ascii'));
        if (!m) {
          buf = buf.subarray(end + sepLen);
          continue;
        }
        const len = Number(m[1]);
        if (buf.length < end + sepLen + len) return;
        const body = buf.subarray(end + sepLen, end + sepLen + len);
        buf = buf.subarray(end + sepLen + len);
        try {
          const resp = srv.handleRpc(JSON.parse(body.toString('utf8')));
          if (resp) writeFrame(resp, true);
        } catch {
          writeFrame({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, true);
        }
      } else {
        const nl = buf.indexOf(10);
        if (nl === -1) return;
        const line = buf.subarray(0, nl).toString('utf8').trim();
        buf = buf.subarray(nl + 1);
        if (!line) continue;
        try {
          const resp = srv.handleRpc(JSON.parse(line));
          if (resp) writeFrame(resp, false);
        } catch {
          writeFrame({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, false);
        }
      }
    }
  }

  process.stdin.on('data', (chunk) => {
    buf = Buffer.concat([buf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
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
  serveCodexStdio();
}
