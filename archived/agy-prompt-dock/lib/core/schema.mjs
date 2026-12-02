/**
 * Shared schema, defaults, and strict validators for Prompt Dock.
 * Designed to be 100% platform-agnostic so DSH, cc-haha, Antigravity, and Codex
 * can share the exact same presets.json, settings.json, and suggestion payload.
 */

export const SCHEMA_VERSION = 1;
export const MAX_PRESETS = 100;
export const MAX_LABEL_LEN = 48;
export const MAX_PROMPT_LEN = 4000;
export const MAX_OPTIONS = 5;
export const MAX_GHOST_LEN = 240;

export const DEFAULT_PRESETS = Object.freeze([
  {
    id: 'preset-continue',
    label: '继续',
    prompt: '继续',
    action: 'fill',
    category: '常用',
  },
  {
    id: 'preset-ok',
    label: '没问题了吗',
    prompt: '没问题了吗？请把已实测验证的证据、未覆盖盲区与剩余风险分开列清。',
    action: 'fill',
    category: '验收',
  },
  {
    id: 'preset-test',
    label: '跑一下测试',
    prompt: '请运行相关的自动化测试和静态检查，并贴出真实通过/失败结果。',
    action: 'fill',
    category: '验收',
  },
  {
    id: 'preset-plan-first',
    label: '先给方案',
    prompt: '先别改代码，给我清晰方案、改动范围和风险点，等我确认后再动手。',
    action: 'fill',
    category: '协作',
  },
  {
    id: 'preset-review',
    label: '自查挑刺',
    prompt: '请跳出原思路独立挑刺，检查边界情况、静默失败、兼容性和性能隐患。',
    action: 'fill',
    category: '验收',
  },
  {
    id: 'preset-handoff',
    label: '整理交接',
    prompt: '整理当前阶段交接摘要：已完成项、实测证据、未验证项与下一步。',
    action: 'fill',
    category: '协作',
  },
]);

export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  mode: 'hybrid', // 'hybrid' | 'heuristic'
  showGhost: true,
  showChoices: true,
  showPresets: true,
  collapsed: false,
  choicesCollapsed: false,
  presetsCollapsed: false,
  tabColorMode: 'quiet', // 'quiet' | 'vivid'
  choiceClickAction: 'fill', // 'fill' | 'send'
  presetDefaultAction: 'fill', // 'fill' | 'send'
  maxChoices: 4,
  llmProvider: '',
  llmModel: '',
  llmTimeoutMs: 14000,
  llmMaxOutputTokens: 512,
});

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value, maxLen) {
  if (typeof value !== 'string') return '';
  const trimmed = value.replace(/\r\n?/g, '\n').trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function cleanSingleLine(value, maxLen) {
  return cleanString(value, maxLen).replace(/\s+/g, ' ');
}

export function normalizeAction(value, fallback = 'fill') {
  return value === 'send' || value === 'fill' ? value : fallback;
}

export function normalizePreset(raw, index = 0) {
  if (!isPlainObject(raw)) return null;
  const prompt = cleanString(raw.prompt, MAX_PROMPT_LEN);
  const labelRaw = cleanSingleLine(raw.label, MAX_LABEL_LEN);
  const label = labelRaw || cleanSingleLine(prompt, 18);
  if (!label || !prompt) return null;

  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const safeId = /^[A-Za-z0-9._-]{1,64}$/.test(rawId) ? rawId : `preset-${index + 1}`;
  const category = cleanSingleLine(raw.category ?? '常用', 24) || '常用';
  const action = normalizeAction(raw.action, 'fill');

  return {
    id: safeId,
    label,
    prompt,
    action,
    category,
  };
}

export function normalizePresetsPayload(raw) {
  const list = Array.isArray(raw)
    ? raw
    : isPlainObject(raw) && Array.isArray(raw.items)
      ? raw.items
      : null;

  if (list === null) {
    return {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
      items: DEFAULT_PRESETS.map((item) => ({ ...item })),
    };
  }

  const seen = new Set();
  const items = [];
  for (let i = 0; i < list.length && items.length < MAX_PRESETS; i += 1) {
    const item = normalizePreset(list[i], i);
    if (!item) continue;
    let id = item.id;
    let suffix = 2;
    while (seen.has(id)) {
      id = `${item.id}-${suffix}`;
      suffix += 1;
    }
    seen.add(id);
    items.push({ ...item, id });
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    items,
  };
}

export function normalizeSettings(raw, base = DEFAULT_SETTINGS) {
  const src = isPlainObject(raw) ? raw : {};
  const fallback = isPlainObject(base) ? base : DEFAULT_SETTINGS;

  const mode = src.mode === 'heuristic' || src.mode === 'hybrid'
    ? src.mode
    : (fallback.mode === 'heuristic' ? 'heuristic' : 'hybrid');

  const maxChoicesRaw = Number(src.maxChoices ?? fallback.maxChoices ?? 4);
  const maxChoices = Number.isFinite(maxChoicesRaw)
    ? Math.min(MAX_OPTIONS, Math.max(2, Math.round(maxChoicesRaw)))
    : 4;

  const timeoutRaw = Number(src.llmTimeoutMs ?? fallback.llmTimeoutMs ?? 14000);
  const llmTimeoutMs = Number.isFinite(timeoutRaw)
    ? Math.min(45000, Math.max(3000, Math.round(timeoutRaw)))
    : 14000;

  const maxTokensRaw = Number(src.llmMaxOutputTokens ?? fallback.llmMaxOutputTokens ?? 512);
  const llmMaxOutputTokens = Number.isFinite(maxTokensRaw)
    ? Math.min(2048, Math.max(128, Math.round(maxTokensRaw)))
    : 512;

  return {
    schemaVersion: SCHEMA_VERSION,
    mode,
    showGhost: typeof src.showGhost === 'boolean' ? src.showGhost : Boolean(fallback.showGhost ?? true),
    showChoices: typeof src.showChoices === 'boolean' ? src.showChoices : Boolean(fallback.showChoices ?? true),
    showPresets: typeof src.showPresets === 'boolean' ? src.showPresets : Boolean(fallback.showPresets ?? true),
    collapsed: typeof src.collapsed === 'boolean' ? src.collapsed : Boolean(fallback.collapsed ?? false),
    choicesCollapsed: typeof src.choicesCollapsed === 'boolean' ? src.choicesCollapsed : Boolean(fallback.choicesCollapsed ?? false),
    presetsCollapsed: typeof src.presetsCollapsed === 'boolean' ? src.presetsCollapsed : Boolean(fallback.presetsCollapsed ?? false),
    tabColorMode: src.tabColorMode === 'vivid' || src.tabColorMode === 'quiet'
      ? src.tabColorMode
      : (fallback.tabColorMode === 'vivid' ? 'vivid' : 'quiet'),
    choiceClickAction: normalizeAction(src.choiceClickAction, normalizeAction(fallback.choiceClickAction, 'fill')),
    presetDefaultAction: normalizeAction(src.presetDefaultAction, normalizeAction(fallback.presetDefaultAction, 'fill')),
    maxChoices,
    llmProvider: cleanSingleLine(src.llmProvider ?? fallback.llmProvider ?? '', 80),
    llmModel: cleanSingleLine(src.llmModel ?? fallback.llmModel ?? '', 120),
    llmTimeoutMs,
    llmMaxOutputTokens,
  };
}

export function normalizeChoice(raw, index = 0) {
  if (!isPlainObject(raw)) return null;
  const prompt = cleanString(raw.prompt ?? raw.text, MAX_PROMPT_LEN);
  const titleRaw = cleanSingleLine(raw.title ?? raw.label, 36);
  const title = titleRaw || cleanSingleLine(prompt, 24);
  if (!title || !prompt) return null;
  const tag = cleanSingleLine(raw.tag ?? raw.kind ?? '', 16);
  const id = typeof raw.id === 'string' && /^[A-Za-z0-9._-]{1,48}$/.test(raw.id)
    ? raw.id
    : `opt-${index + 1}`;
  return { id, title, tag, prompt };
}

export function normalizeSuggestion(raw, meta = {}) {
  const src = isPlainObject(raw) ? raw : {};
  const ghost = cleanSingleLine(src.ghost ?? '', MAX_GHOST_LEN);
  const rawOptions = Array.isArray(src.options) ? src.options : [];
  const options = [];
  const seenPrompts = new Set();
  for (let i = 0; i < rawOptions.length && options.length < MAX_OPTIONS; i += 1) {
    const opt = normalizeChoice(rawOptions[i], i);
    if (!opt) continue;
    const key = opt.prompt.toLowerCase();
    if (seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    options.push(opt);
  }
  const finalGhost = ghost || (options[0]?.prompt ? cleanSingleLine(options[0].prompt, MAX_GHOST_LEN) : '');
  return {
    sessionId: typeof meta.sessionId === 'string' ? meta.sessionId : String(src.sessionId ?? ''),
    turn: Number.isFinite(Number(meta.turn ?? src.turn)) ? Number(meta.turn ?? src.turn) : 0,
    source: meta.source ?? (src.source === 'llm' ? 'llm' : 'heuristic'),
    refining: Boolean(meta.refining ?? src.refining ?? false),
    revision: Number.isFinite(Number(meta.revision ?? src.revision)) ? Number(meta.revision ?? src.revision) : 1,
    updatedAt: meta.updatedAt ?? (typeof src.updatedAt === 'string' ? src.updatedAt : new Date().toISOString()),
    model: typeof (meta.model ?? src.model) === 'string' ? String(meta.model ?? src.model) : '',
    refineNote: cleanSingleLine(meta.refineNote ?? src.refineNote ?? '', 120),
    ghost: finalGhost,
    options,
  };
}
