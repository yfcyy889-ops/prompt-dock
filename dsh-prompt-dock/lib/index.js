/**
 * DSH Host plugin for Prompt Dock (`dsh-prompt-dock`).
 *
 * Responsibilities:
 * 1. Persists cross-platform shared presets & settings in `%USERPROFILE%\.prompt-dock\`
 *    (overrideable via `config.dataDir` or `PROMPT_DOCK_DIR`).
 * 2. Watches DSH `session/event` (`turn/end` / `turn/start`) and runs Hybrid Mode:
 *    - Stage 1 (0ms): instant local heuristic extraction of Codex-style ghost text
 *      and tavern-style branching choices.
 *    - Stage 2 (async, non-blocking): refines with DSH's own configured LLM via
 *      `ctx.llm.prepareCall` at minimal reasoning effort, without writing any event
 *      into the conversation log (zero KV-cache / trajectory pollution).
 * 3. Exposes authenticated owner-only `/api/prompt-dock/*` exact Fetch routes on
 *    `ctx.connection.fetch`, working identically in both DSH Desktop (Electron)
 *    and `dsh web` (browser).
 */

import { randomUUID } from 'node:crypto';
import { extractHeuristicSuggestions } from './core/heuristic.mjs';
import {
  buildSuggestionSystemPrompt,
  buildSuggestionUserInput,
  parseLlmSuggestionResponse,
} from './core/llm-prompt.mjs';
import { SharedPromptStore } from './core/storage.mjs';

export const name = 'prompt-dock';
export const PLUGIN_VERSION = '0.1.0';

const MAX_BODY_BYTES = 256 * 1024;
const MAX_SCAN_EVENTS = 120;

function extractTextFromBlocks(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      const t = block.text.trim();
      if (t) parts.push(t);
    }
  }
  return parts.join('\n').trim();
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof AbortSignal || value instanceof EventTarget || ArrayBuffer.isView(value)) {
    return value;
  }
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

function normalizeTurnEndReason(reason) {
  if (typeof reason === 'string' && reason.trim()) return reason.trim();
  if (reason && typeof reason === 'object') {
    const kind = reason.kind ?? reason.type ?? reason.code;
    if (typeof kind === 'string' && kind.trim()) return kind.trim();
  }
  return '';
}

/**
 * Extract the latest turn's user message, assistant reply, turn metadata, and
 * active model route from a live DSH Session without mutating it.
 */
export function extractSessionContext(session) {
  if (!session) {
    return {
      sessionId: '',
      turn: 0,
      turnEndReason: 'stop',
      lastUserText: '',
      lastAssistantText: '',
      route: null,
    };
  }

  let events = [];
  try {
    if (typeof session.snapshotEvents === 'function') {
      events = session.snapshotEvents() || [];
    }
  } catch {
    events = [];
  }

  const tail = events.length > MAX_SCAN_EVENTS ? events.slice(-MAX_SCAN_EVENTS) : events;
  let turn = 0;
  let turnEndReason = 'stop';
  let lastUserText = '';
  let lastAssistantText = '';
  let route = null;

  try {
    const headerCfg = typeof session.requestHeader === 'function' ? session.requestHeader()?.config : null;
    if (headerCfg && typeof headerCfg.provider === 'string' && typeof headerCfg.model === 'string') {
      route = { provider: headerCfg.provider, model: headerCfg.model };
    }
  } catch {
    // ignore header lookup error
  }

  const assistantParts = [];
  let collectingAssistant = true;

  for (let i = tail.length - 1; i >= 0; i -= 1) {
    const ev = tail[i];
    if (!ev || typeof ev !== 'object') continue;

    if (ev.type === 'turn/end' && turn === 0) {
      if (Number.isFinite(Number(ev.data?.turn))) turn = Number(ev.data.turn);
      const parsedReason = normalizeTurnEndReason(ev.data?.reason);
      if (parsedReason) turnEndReason = parsedReason;
    } else if (ev.type === 'turn/start' && turn === 0) {
      if (Number.isFinite(Number(ev.data?.turn))) turn = Number(ev.data.turn);
    } else if ((ev.type === 'assistant/message' || ev.type === 'assistant/attempt') && collectingAssistant) {
      const text = extractTextFromBlocks(ev.data?.content);
      if (text) assistantParts.unshift(text);
      if (!route && ev.data?.source && typeof ev.data.source.provider === 'string' && typeof ev.data.source.model === 'string') {
        route = { provider: ev.data.source.provider, model: ev.data.source.model };
      }
      if (assistantParts.join('\n').length >= 4800) {
        collectingAssistant = false;
      }
    } else if (ev.type === 'user/message') {
      if (assistantParts.length > 0) {
        collectingAssistant = false;
      }
      const kind = ev.data?.source?.kind;
      if (!lastUserText && (kind === 'user' || kind === undefined)) {
        const text = extractTextFromBlocks(ev.data?.content);
        if (text) lastUserText = text;
      }
      if (!collectingAssistant && lastUserText) break;
    } else if (ev.type === 'request/header' && !route) {
      const cfg = ev.data?.config;
      if (cfg && typeof cfg.provider === 'string' && typeof cfg.model === 'string') {
        route = { provider: cfg.provider, model: cfg.model };
      }
    }
  }

  lastAssistantText = assistantParts.join('\n\n').trim();
  if (lastAssistantText.length > 6000) {
    lastAssistantText = lastAssistantText.slice(-6000);
  }
  if (lastUserText.length > 2500) {
    lastUserText = lastUserText.slice(-2500);
  }

  return {
    sessionId: String(session.id || ''),
    turn,
    turnEndReason,
    lastUserText,
    lastAssistantText,
    route,
  };
}

function pickLightestReasoningEffort(modelInfo) {
  const candidates = modelInfo?.reasoningEfforts ?? modelInfo?.supportedReasoningEfforts;
  if (!Array.isArray(candidates) || candidates.length === 0) return undefined;
  const ids = candidates.map((item) => (typeof item === 'string' ? item : item?.id)).filter(Boolean);
  for (const preferred of ['none', 'off', 'minimal', 'low']) {
    if (ids.includes(preferred)) return preferred;
  }
  return undefined;
}

function resolveRouteForCall(ctx, sessionRoute, settings) {
  if (settings.llmProvider && settings.llmModel) {
    return { provider: settings.llmProvider, model: settings.llmModel };
  }
  if (sessionRoute && sessionRoute.provider && sessionRoute.model) {
    return sessionRoute;
  }
  try {
    const def = ctx.get?.('agentDefaultModel');
    const resolved = typeof def?.get === 'function' ? def.get() : def;
    if (resolved && typeof resolved.provider === 'string' && typeof resolved.model === 'string') {
      return { provider: resolved.provider, model: resolved.model };
    }
  } catch {
    // ignore optional default model lookup
  }
  return null;
}

async function runLlmRefinement(ctx, { sessionCtx, settings, revision, signal }) {
  const llm = ctx.get?.('llm');
  if (!llm || typeof llm.prepareCall !== 'function') {
    return { suggestion: null, note: '当前环境无 LLM 服务，已使用本地推荐' };
  }

  const route = resolveRouteForCall(ctx, sessionCtx.route, settings);
  if (!route) {
    return { suggestion: null, note: '未检测到可用模型路由，已使用本地推荐' };
  }

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => {
    timeoutController.abort(new Error('PROMPT_DOCK_LLM_TIMEOUT'));
  }, settings.llmTimeoutMs);

  const combinedSignal = typeof AbortSignal.any === 'function'
    ? AbortSignal.any([signal, timeoutController.signal])
    : timeoutController.signal;

  const onParentAbort = () => timeoutController.abort(signal.reason);
  if (typeof AbortSignal.any !== 'function') {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      return { suggestion: null, note: '' };
    }
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const preparedCall = await llm.prepareCall(
      {
        provider: route.provider,
        model: route.model,
        maxTokens: settings.llmMaxOutputTokens,
      },
      combinedSignal,
      (controls, modelInfo) => {
        const effort = pickLightestReasoningEffort(modelInfo);
        return effort === undefined ? controls : { ...controls, reasoningEffort: effort };
      },
    );

    const userInput = buildSuggestionUserInput({
      lastUserText: sessionCtx.lastUserText,
      lastAssistantText: sessionCtx.lastAssistantText,
      turnEndReason: sessionCtx.turnEndReason,
    });

    const userMessage = deepFreeze({
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text: userInput }],
      source: { kind: 'dsh-prompt-dock' },
    });

    const options = deepFreeze({
      ...preparedCall.config,
      messages: [userMessage],
      system: buildSuggestionSystemPrompt(settings.maxChoices),
      sessionId: sessionCtx.sessionId || undefined,
      purpose: 'prompt-dock-suggestions',
      signal: combinedSignal,
    });

    let collectedText = '';
    const completedTextBlocks = [];
    for await (const chunk of preparedCall.stream(options)) {
      if (combinedSignal.aborted) {
        return {
          suggestion: null,
          note: timeoutController.signal.aborted && !signal.aborted ? 'AI 精修超时，已保留本地推荐' : '',
        };
      }
      if (!chunk || typeof chunk !== 'object') continue;
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
        collectedText += chunk.text;
      } else if (chunk.type === 'block-end' && chunk.block?.type === 'text' && typeof chunk.block.text === 'string') {
        completedTextBlocks.push(chunk.block.text);
      } else if (chunk.type === 'finish') {
        const kind = chunk.reason?.kind;
        if (kind === 'error' || kind === 'aborted') {
          return {
            suggestion: null,
            note: kind === 'error' ? 'AI 精修返回错误，已保留本地推荐' : '',
          };
        }
      }
    }

    const finalText = (completedTextBlocks.length > 0 ? completedTextBlocks.join('\n') : collectedText).trim();
    if (!finalText) {
      return { suggestion: null, note: 'AI 精修返回空内容，已保留本地推荐' };
    }

    const parsed = parseLlmSuggestionResponse(finalText, {
      sessionId: sessionCtx.sessionId,
      turn: sessionCtx.turn,
      revision,
      model: `${route.provider}/${route.model}`,
      refineNote: '',
    });
    if (!parsed) {
      return { suggestion: null, note: 'AI 精修输出非标准 JSON，已保留本地推荐' };
    }
    return { suggestion: parsed, note: '' };
  } catch (err) {
    const isTimeout = timeoutController.signal.aborted && !signal.aborted;
    const rawMsg = String(err?.message || '').slice(0, 48);
    return {
      suggestion: null,
      note: isTimeout
        ? 'AI 精修超时，已保留本地推荐'
        : (signal.aborted ? '' : `AI 精修失败（${rawMsg || '未知错误'}），已保留本地推荐`),
    };
  } finally {
    clearTimeout(timeoutId);
    if (typeof AbortSignal.any !== 'function') {
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}

async function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    return { error: 'payload_too_large', status: 413 };
  }
  if (!raw.trim()) return { data: {} };
  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') {
      return { error: 'body_must_be_json_object', status: 400 };
    }
    return { data: parsed };
  } catch {
    return { error: 'invalid_json', status: 400 };
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export function createPromptDockHost(ctx, config = {}) {
  const store = new SharedPromptStore(config?.dataDir);
  store.ensureInitialized();

  const lifetime = new AbortController();
  const suggestionsBySession = new Map();
  const controllersBySession = new Map();
  const revisionsBySession = new Map();

  function abortSessionWork(sessionId) {
    const prev = controllersBySession.get(sessionId);
    if (prev) {
      prev.abort(new Error('superseded'));
      controllersBySession.delete(sessionId);
    }
  }

  function nextRevision(sessionId) {
    const rev = (revisionsBySession.get(sessionId) || 0) + 1;
    revisionsBySession.set(sessionId, rev);
    return rev;
  }

  function computeForSession(session, { turn, turnEndReason, allowLlm = true, allowEmpty = false } = {}) {
    if (!session || !session.id) return null;
    const sessionId = String(session.id);
    abortSessionWork(sessionId);

    const settings = store.getSettings();
    const sessionCtx = extractSessionContext(session);
    if (Number.isFinite(Number(turn))) sessionCtx.turn = Number(turn);
    const parsedReason = normalizeTurnEndReason(turnEndReason);
    if (parsedReason) sessionCtx.turnEndReason = parsedReason;

    const hasReply = sessionCtx.lastAssistantText.length >= 6 || sessionCtx.lastUserText.length >= 4;
    if (!hasReply && sessionCtx.turn === 0 && !allowEmpty) {
      suggestionsBySession.delete(sessionId);
      return null;
    }

    const revision = nextRevision(sessionId);
    const llmServiceAvailable = Boolean(ctx.get?.('llm') && typeof ctx.get('llm').prepareCall === 'function');
    const routeAvailable = Boolean(resolveRouteForCall(ctx, sessionCtx.route, settings));
    const willRefine = Boolean(allowLlm && settings.mode === 'hybrid' && hasReply && llmServiceAvailable && routeAvailable);

    const instant = extractHeuristicSuggestions({
      sessionId,
      turn: sessionCtx.turn,
      lastUserText: sessionCtx.lastUserText,
      lastAssistantText: sessionCtx.lastAssistantText,
      turnEndReason: sessionCtx.turnEndReason,
      maxChoices: settings.maxChoices,
      revision,
      refining: willRefine,
    });

    suggestionsBySession.set(sessionId, instant);

    if (willRefine && !lifetime.signal.aborted) {
      const controller = new AbortController();
      controllersBySession.set(sessionId, controller);
      const signal = typeof AbortSignal.any === 'function'
        ? AbortSignal.any([lifetime.signal, controller.signal])
        : controller.signal;

      Promise.resolve()
        .then(() => runLlmRefinement(ctx, { sessionCtx, settings, revision, signal }))
        .then((outcome) => {
          if (revisionsBySession.get(sessionId) !== revision) return;
          if (controllersBySession.get(sessionId) === controller) {
            controllersBySession.delete(sessionId);
          }
          if (outcome?.suggestion && !signal.aborted) {
            suggestionsBySession.set(sessionId, outcome.suggestion);
          } else {
            const cur = suggestionsBySession.get(sessionId);
            if (cur && cur.revision === revision) {
              suggestionsBySession.set(sessionId, {
                ...cur,
                refining: false,
                refineNote: outcome?.note || cur.refineNote || '',
              });
            }
          }
        })
        .catch(() => {
          if (controllersBySession.get(sessionId) === controller) {
            controllersBySession.delete(sessionId);
          }
          const cur = suggestionsBySession.get(sessionId);
          if (cur && cur.revision === revision && cur.refining) {
            suggestionsBySession.set(sessionId, {
              ...cur,
              refining: false,
              refineNote: 'AI 精修异常，已保留本地推荐',
            });
          }
        });
    }

    return instant;
  }

  function getOrSeedSuggestion(sessionId) {
    if (!sessionId) return null;
    const cached = suggestionsBySession.get(sessionId);
    if (cached) return cached;
    const session = ctx.get?.('sessions')?.get?.(sessionId);
    if (!session) return null;
    // Lazy read for an already-completed historical session: instant heuristic without burning LLM tokens automatically.
    return computeForSession(session, { allowLlm: false });
  }

  function handleSessionEvent(session, event) {
    if (!session || !event || lifetime.signal.aborted) return;
    const sessionId = String(session.id || '');
    if (!sessionId) return;
    if (event.type === 'turn/start') {
      abortSessionWork(sessionId);
      const cur = suggestionsBySession.get(sessionId);
      if (cur && cur.refining) {
        suggestionsBySession.set(sessionId, { ...cur, refining: false });
      }
    } else if (event.type === 'turn/end') {
      computeForSession(session, {
        turn: event.data?.turn,
        turnEndReason: event.data?.reason,
        allowLlm: true,
      });
    }
  }

  function handleSessionDisposed(session) {
    const sessionId = String(session?.id || '');
    if (!sessionId) return;
    abortSessionWork(sessionId);
    suggestionsBySession.delete(sessionId);
    revisionsBySession.delete(sessionId);
  }

  async function handleFetchState(request) {
    const url = new URL(request.url);
    const sessionId = (url.searchParams.get('sessionId') || '').trim();
    const presets = store.getPresets();
    const settings = store.getSettings();
    const suggestion = sessionId ? getOrSeedSuggestion(sessionId) : null;
    return jsonResponse({
      ok: true,
      version: PLUGIN_VERSION,
      dataDir: store.dir,
      presets,
      settings,
      suggestion,
    });
  }

  async function handleSavePresets(request) {
    const body = await readJsonBody(request, MAX_BODY_BYTES);
    if (body.error) return jsonResponse({ ok: false, error: body.error }, body.status);
    try {
      const presets = body.data.reset === true
        ? store.resetPresets()
        : store.savePresets(Array.isArray(body.data.items) ? body.data.items : body.data);
      return jsonResponse({ ok: true, presets });
    } catch (err) {
      return jsonResponse({ ok: false, error: String(err?.message || err) }, 500);
    }
  }

  async function handleSaveSettings(request) {
    const body = await readJsonBody(request, 64 * 1024);
    if (body.error) return jsonResponse({ ok: false, error: body.error }, body.status);
    try {
      const settings = store.saveSettings(body.data);
      return jsonResponse({ ok: true, settings });
    } catch (err) {
      return jsonResponse({ ok: false, error: String(err?.message || err) }, 500);
    }
  }

  async function handleRefresh(request) {
    const body = await readJsonBody(request, 32 * 1024);
    if (body.error) return jsonResponse({ ok: false, error: body.error }, body.status);
    const sessionId = typeof body.data.sessionId === 'string' ? body.data.sessionId.trim() : '';
    if (!sessionId) {
      return jsonResponse({ ok: false, error: 'sessionId_required' }, 400);
    }
    const session = ctx.get?.('sessions')?.get?.(sessionId);
    if (!session) {
      return jsonResponse({ ok: false, error: 'session_not_found' }, 404);
    }
    const allowLlm = body.data.mode === 'heuristic' ? false : true;
    const suggestion = computeForSession(session, { allowLlm });
    return jsonResponse({ ok: true, suggestion });
  }

  function dispose() {
    lifetime.abort(new Error('plugin_disposed'));
    for (const id of [...controllersBySession.keys()]) {
      abortSessionWork(id);
    }
    suggestionsBySession.clear();
    revisionsBySession.clear();
  }

  return {
    store,
    computeForSession,
    getOrSeedSuggestion,
    handleSessionEvent,
    handleSessionDisposed,
    routes: [
      { path: '/api/prompt-dock/state', methods: ['GET'], requestBody: 'buffered', fetch: handleFetchState },
      { path: '/api/prompt-dock/presets', methods: ['POST'], requestBody: 'buffered', fetch: handleSavePresets },
      { path: '/api/prompt-dock/settings', methods: ['POST'], requestBody: 'buffered', fetch: handleSaveSettings },
      { path: '/api/prompt-dock/refresh', methods: ['POST'], requestBody: 'buffered', fetch: handleRefresh },
    ],
    dispose,
  };
}

export function apply(ctx, config = {}) {
  const host = createPromptDockHost(ctx, config);

  ctx.effect(() => () => {
    host.dispose();
  }, 'prompt-dock: lifetime');

  if (typeof ctx.on === 'function') {
    ctx.on('session/event', (session, event) => {
      host.handleSessionEvent(session, event);
    });
    ctx.on('session/disposed', (session) => {
      host.handleSessionDisposed(session);
    });
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection'], (connCtx) => {
      for (const route of host.routes) {
        connCtx.effect(
          () => connCtx.connection.fetch.register(route),
          `prompt-dock: route ${route.path}`,
        );
      }
    });
  }

  return host;
}
