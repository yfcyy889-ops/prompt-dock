/**
 * Safe, non-destructive synchronizer between `%USERPROFILE%\.prompt-dock\presets.json`
 * and Codex's `prompts/` + managed skill catalog.
 *
 * Security invariants:
 * - Only ever creates/updates/deletes files prefixed with `pdock-` containing our
 *   explicit managed marker (`<!-- managed-by: codex-prompt-dock -->`).
 * - Never reads or modifies `auth.json`, `config.toml`, or any credential file.
 */

import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { SharedPromptStore } from './core/storage.mjs';

export const MANAGED_PREFIX = 'pdock-';
export const MANAGED_MARKER = '<!-- managed-by: codex-prompt-dock -->';

export function resolveCodexHome(explicitHome) {
  if (typeof explicitHome === 'string' && explicitHome.trim()) {
    return resolve(explicitHome.trim());
  }
  if (typeof process.env.CODEX_HOME === 'string' && process.env.CODEX_HOME.trim()) {
    return resolve(process.env.CODEX_HOME.trim());
  }
  return join(homedir(), '.codex');
}

function safeSlug(id, idx) {
  const cleaned = String(id || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || `item-${idx + 1}`;
}

function escapeYamlDoubleQuoted(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, ' ')
    .trim();
}

export function renderCodexPromptMarkdown(preset) {
  const desc = escapeYamlDoubleQuoted(`${preset.label} (${preset.category || '常用'})`);
  return [
    '---',
    `description: "${desc}"`,
    '---',
    MANAGED_MARKER,
    '',
    preset.prompt.trim(),
    '',
  ].join('\n');
}

export function renderCodexPresetsSkill(presets, dataDir) {
  const rows = presets.map((p, i) => `- **${i + 1}. ${p.label}**（\`${p.category || '常用'}\`）：${p.prompt}`);
  return [
    '---',
    'name: prompt-dock-presets',
    'description: >-',
    '  Quick catalog of user-defined cross-platform Prompt Dock presets shared with DSH,',
    '  cc-haha, and Antigravity. Use when the user references a short preset name or asks',
    '  to list/apply their saved quick prompts.',
    '---',
    MANAGED_MARKER,
    '',
    '# Prompt Dock 跨端常用词条',
    '',
    `共享数据源：\`${dataDir}\``,
    '',
    ...(rows.length > 0 ? rows : ['- （当前暂无词条）']),
    '',
  ].join('\n');
}

/**
 * Sync shared `~/.prompt-dock/presets.json` into `${CODEX_HOME}/prompts/pdock-*.md`
 * and `${CODEX_HOME}/skills/prompt-dock-presets/SKILL.md` without touching user files.
 */
export function syncPresetsToCodex({ dataDir, codexHome, includeSkill = true } = {}) {
  const store = new SharedPromptStore(dataDir);
  const presetsPayload = store.getPresets();
  const items = presetsPayload.items || [];
  const home = resolveCodexHome(codexHome);
  const promptsDir = join(home, 'prompts');
  mkdirSync(promptsDir, { recursive: true });

  const desiredFiles = new Set();
  const written = [];
  const removed = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const filename = `${MANAGED_PREFIX}${safeSlug(item.id, i)}.md`;
    desiredFiles.add(filename);
    const fullPath = join(promptsDir, filename);
    const content = renderCodexPromptMarkdown(item);
    let existing = '';
    try {
      existing = readFileSync(fullPath, 'utf8');
    } catch {
      existing = '';
    }
    if (existing !== content) {
      writeFileSync(fullPath, content, 'utf8');
      written.push(filename);
    }
  }

  // Clean up only stale files we previously managed (prefix + marker required)
  for (const entry of readdirSync(promptsDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!entry.name.startsWith(MANAGED_PREFIX) || !entry.name.endsWith('.md')) continue;
    if (desiredFiles.has(entry.name)) continue;
    const fullPath = join(promptsDir, entry.name);
    try {
      const content = readFileSync(fullPath, 'utf8');
      if (content.includes(MANAGED_MARKER)) {
        rmSync(fullPath, { force: true });
        removed.push(entry.name);
      }
    } catch {
      // leave untouched on read error
    }
  }

  let skillPath = '';
  if (includeSkill) {
    const skillDir = join(home, 'skills', 'prompt-dock-presets');
    mkdirSync(skillDir, { recursive: true });
    skillPath = join(skillDir, 'SKILL.md');
    const skillContent = renderCodexPresetsSkill(items, store.dir);
    let prevSkill = '';
    try {
      prevSkill = readFileSync(skillPath, 'utf8');
    } catch {
      prevSkill = '';
    }
    if (prevSkill !== skillContent) {
      writeFileSync(skillPath, skillContent, 'utf8');
    }
  }

  return {
    dataDir: store.dir,
    codexHome: home,
    promptsDir,
    skillPath,
    totalPresets: items.length,
    written,
    removed,
  };
}

const MAX_CODEX_TAIL_BYTES = 1024 * 1024;

function readHeadFirstLine(filePath, maxBytes = 8192) {
  const fd = openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(maxBytes);
    const n = readSync(fd, buf, 0, maxBytes, 0);
    const text = buf.subarray(0, n).toString('utf8');
    const nl = text.indexOf('\n');
    return (nl >= 0 ? text.slice(0, nl) : text).trim();
  } finally {
    closeSync(fd);
  }
}

function readTailUtf8(filePath, maxBytes = MAX_CODEX_TAIL_BYTES) {
  const st = statSync(filePath);
  if (st.size <= 0) return '';
  if (st.size <= maxBytes) {
    return readFileSync(filePath, 'utf8');
  }
  const fd = openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(maxBytes);
    const n = readSync(fd, buf, 0, maxBytes, st.size - maxBytes);
    const text = buf.subarray(0, n).toString('utf8');
    const firstNl = text.indexOf('\n');
    return firstNl >= 0 ? text.slice(firstNl + 1) : text;
  } finally {
    closeSync(fd);
  }
}

function classifyCodexSession(filePath) {
  try {
    const firstLine = readHeadFirstLine(filePath);
    if (!firstLine) return 'primary';
    const obj = JSON.parse(firstLine);
    if (!obj || obj.type !== 'session_meta') return 'primary';
    const pl = obj.payload && typeof obj.payload === 'object' ? obj.payload : {};
    const threadSource = String(pl.thread_source || '').toLowerCase();
    const subOther = String(pl.source?.subagent?.other || '').toLowerCase();
    const subStr = typeof pl.source?.subagent === 'string' ? pl.source.subagent.toLowerCase() : '';
    if (
      threadSource === 'guardian_review'
      || subOther === 'guardian'
      || threadSource === 'memory_consolidation'
      || subStr === 'memory_consolidation'
      || subStr === 'compact'
    ) {
      return 'internal';
    }
    if (threadSource === 'subagent' || pl.parent_thread_id || (pl.source && typeof pl.source === 'object' && pl.source.subagent)) {
      return 'subagent';
    }
    return 'primary';
  } catch {
    return 'primary';
  }
}

function isCodexSystemUserNoise(text) {
  const t = String(text || '').trim();
  if (!t) return true;
  return (
    t.startsWith('<environment_context>')
    || t.startsWith('<AGENTS.md')
    || t.startsWith('<INSTRUCTIONS>')
    || t.startsWith('<permissions instructions>')
    || t.startsWith('<collaboration_mode>')
    || t.startsWith('<user_instructions>')
    || t.startsWith('<turn_aborted>')
    || t.startsWith('<send_user_message_question>')
    || t.startsWith('# Files mentioned by the user')
    || t.startsWith('The following is the Codex')
  );
}

function extractCodexContentBlocks(content) {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((b) => {
        if (typeof b === 'string') return b;
        if (!b || typeof b !== 'object') return '';
        if (b.type === 'encrypted_content') return '';
        return typeof b.text === 'string' ? b.text : '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  return '';
}

function parseCodexRolloutFile(filePath) {
  const raw = readTailUtf8(filePath);
  if (!raw.trim()) return null;
  const lines = raw.trim().split(/\r?\n/);
  let lastUserText = '';
  let finalAssistantText = '';
  let commentaryAssistantText = '';

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    let row;
    try {
      row = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!row || typeof row !== 'object') continue;
    const rowType = String(row.type || '');
    const payload = row.payload && typeof row.payload === 'object' ? row.payload : row;
    const plType = String(payload.type || '');
    const role = String(payload.role || row.role || '').toLowerCase();

    // 1. Official Codex Desktop / CLI final turn answer event
    if (!finalAssistantText && rowType === 'event_msg' && plType === 'task_complete') {
      const msg = typeof payload.last_agent_message === 'string' ? payload.last_agent_message.trim() : '';
      if (msg.length >= 2) {
        finalAssistantText = msg.slice(-4000);
        continue;
      }
    }

    // 2. Classic event_msg agent/user messages
    if (!finalAssistantText && rowType === 'event_msg' && plType === 'agent_message') {
      const msg = extractCodexContentBlocks(payload.message ?? payload.text ?? payload.content);
      if (msg.length >= 2) {
        finalAssistantText = msg.slice(-4000);
        continue;
      }
    }
    if (!lastUserText && rowType === 'event_msg' && plType === 'user_message') {
      const msg = extractCodexContentBlocks(payload.message ?? payload.text ?? payload.content);
      if (msg && !isCodexSystemUserNoise(msg)) {
        lastUserText = msg.slice(-2000);
        continue;
      }
    }

    // 3. Skip tool calls, reasoning traces, inter-agent packets, and developer/system prompts
    if (
      role === 'developer'
      || role === 'system'
      || plType === 'reasoning'
      || plType === 'custom_tool_call'
      || plType === 'custom_tool_call_output'
      || plType === 'function_call'
      || plType === 'function_call_output'
      || plType === 'agent_message'
      || plType === 'token_count'
    ) {
      continue;
    }

    // 4. response_item message (or legacy flat payload with role)
    const isMessageItem = (rowType === 'response_item' && plType === 'message') || (!rowType && (role === 'assistant' || role === 'user'));
    if (!isMessageItem) continue;

    const text = extractCodexContentBlocks(payload.content ?? payload.message ?? payload.text);
    if (!text) continue;
    if (!finalAssistantText && role === 'assistant') {
      const phase = String(payload.phase || '').toLowerCase();
      if (phase === 'commentary') {
        if (!commentaryAssistantText) commentaryAssistantText = text.slice(-4000);
      } else {
        finalAssistantText = text.slice(-4000);
      }
    } else if (!lastUserText && role === 'user' && !isCodexSystemUserNoise(text)) {
      lastUserText = text.slice(-2000);
    }
    if (lastUserText && finalAssistantText) break;
  }

  const lastAssistantText = finalAssistantText || commentaryAssistantText;
  if (!lastAssistantText && !lastUserText) return null;
  return { sessionFile: filePath, lastUserText, lastAssistantText };
}

/**
 * Strictly read-only tail reader for Codex's latest rollout/session JSONL under
 * `${CODEX_HOME}/sessions/`. Prefers primary user threads over subagent threads
 * and skips internal `guardian_review` / `memory_consolidation` threads.
 * Never opens `auth.json` or any credential files.
 */
export function readLatestCodexTurn(codexHomeOverride) {
  const home = resolveCodexHome(codexHomeOverride);
  const sessionsDir = join(home, 'sessions');
  if (!existsSync(sessionsDir)) return null;

  const files = [];

  function scanDir(dir, depth) {
    if (depth > 4) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(full, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        try {
          const st = statSync(full);
          if (st.size > 0) {
            files.push({ path: full, mtimeMs: st.mtimeMs });
          }
        } catch {
          // ignore
        }
      }
    }
  }

  scanDir(sessionsDir, 0);
  if (files.length === 0) return null;
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const recent = files.slice(0, 80);
  const subagentCandidates = [];

  for (const f of recent) {
    const kind = classifyCodexSession(f.path);
    if (kind === 'internal') continue;
    if (kind === 'subagent') {
      subagentCandidates.push(f.path);
      continue;
    }
    try {
      const parsed = parseCodexRolloutFile(f.path);
      if (parsed && parsed.lastAssistantText) return parsed;
    } catch {
      // skip unreadable file
    }
  }

  for (const subPath of subagentCandidates.slice(0, 12)) {
    try {
      const parsed = parseCodexRolloutFile(subPath);
      if (parsed && parsed.lastAssistantText) return parsed;
    } catch {
      // skip
    }
  }

  return null;
}
