import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  DEFAULT_PRESETS,
  normalizePresetsPayload,
  normalizeSettings,
  normalizeSuggestion,
} from '../lib/core/schema.mjs';
import { SharedPromptStore } from '../lib/core/storage.mjs';
import { extractHeuristicSuggestions } from '../lib/core/heuristic.mjs';
import {
  buildSuggestionSystemPrompt,
  buildSuggestionUserInput,
  parseLlmSuggestionResponse,
} from '../lib/core/llm-prompt.mjs';
import { apply as applyHost, createPromptDockHost } from '../lib/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgDir = resolve(__dirname, '..');
const repoRoot = resolve(pkgDir, '..');

function makeTempDir() {
  return mkdtempSync(join(tmpdir(), 'prompt-dock-test-'));
}

test('schema: normalizes presets, deduplicates ids, clamps settings', () => {
  const payload = normalizePresetsPayload([
    { id: 'dup', label: '继续', prompt: '继续', action: 'send' },
    { id: 'dup', label: '  没问题了吗  ', prompt: '没问题了吗？', action: 'invalid' },
    { id: 'bad/id', label: '', prompt: '   ' }, // dropped because empty prompt
  ]);
  assert.equal(payload.items.length, 2);
  assert.equal(payload.items[0].id, 'dup');
  assert.equal(payload.items[0].action, 'send');
  assert.equal(payload.items[1].id, 'dup-2');
  assert.equal(payload.items[1].action, 'fill');

  assert.equal(DEFAULT_PRESETS.every((p) => p.action === 'fill'), true);

  const settings = normalizeSettings({
    mode: 'invalid',
    maxChoices: 99,
    llmTimeoutMs: 500,
    choiceClickAction: 'send',
    choicesCollapsed: true,
    presetsCollapsed: true,
    tabColorMode: 'vivid',
  });
  assert.equal(settings.mode, 'hybrid');
  assert.equal(settings.maxChoices, 5);
  assert.equal(settings.llmTimeoutMs, 3000);
  assert.equal(settings.choiceClickAction, 'send');
  assert.equal(settings.choicesCollapsed, true);
  assert.equal(settings.presetsCollapsed, true);
  assert.equal(settings.tabColorMode, 'vivid');
  assert.equal(normalizeSettings({}).choicesCollapsed, false);
  assert.equal(normalizeSettings({}).presetsCollapsed, false);
  assert.equal(normalizeSettings({}).tabColorMode, 'quiet');
  assert.equal(normalizeSettings({ tabColorMode: 'unknown' }).tabColorMode, 'quiet');

  const sugg = normalizeSuggestion({
    ghost: '',
    options: [
      { title: '执行', prompt: '按推荐方案执行' },
      { title: '重复', prompt: '按推荐方案执行' },
      { title: '复核', prompt: '独立复核边界' },
    ],
  });
  assert.equal(sugg.options.length, 2);
  assert.equal(sugg.ghost, '按推荐方案执行');
});

test('storage: initializes defaults, persists atomically, reloads external edits & recovers corrupt JSON', () => {
  const dir = makeTempDir();
  try {
    const store = new SharedPromptStore(dir);
    const initial = store.getPresets();
    assert.equal(initial.items.length, DEFAULT_PRESETS.length);
    assert.equal(initial.items[0].label, '继续');

    const saved = store.savePresets([
      { id: 'custom-1', label: '重构边界', prompt: '重构并补齐边界测试', action: 'send', category: '工程' },
    ]);
    assert.equal(saved.items.length, 1);
    assert.equal(store.getPresets().items[0].label, '重构边界');

    // Simulate another platform (e.g. cc-haha / Antigravity) updating the shared file externally
    writeFileSync(
      store.presetsPath,
      JSON.stringify({
        schemaVersion: 1,
        updatedAt: '2026-12-02T00:00:00.000Z',
        items: [
          { id: 'ext-1', label: '外部同步项', prompt: '来自另一端的词条', action: 'fill', category: '跨端' },
        ],
      }),
      'utf8',
    );
    // Force mtime check miss by instantiating fresh store or waiting on mtime
    const store2 = new SharedPromptStore(dir);
    assert.equal(store2.getPresets().items[0].label, '外部同步项');

    // Corrupt file recovers gracefully to defaults and creates a .bak before next overwrite
    writeFileSync(store.presetsPath, '{not valid json', 'utf8');
    const store3 = new SharedPromptStore(dir);
    assert.equal(store3.getPresets().items.length, DEFAULT_PRESETS.length);
    store3.savePresets([{ id: 'after-corrupt', label: '恢复后词条', prompt: '恢复后内容', action: 'fill' }]);
    const bakFiles = readdirSync(dir).filter((f) => f.startsWith('presets.json.corrupt-') && f.endsWith('.bak'));
    assert.equal(bakFiles.length, 1);
    assert.equal(readFileSync(join(dir, bakFiles[0]), 'utf8'), '{not valid json');

    // Settings merge & reset
    const nextSettings = store.saveSettings({
      mode: 'heuristic',
      choiceClickAction: 'send',
      choicesCollapsed: true,
      presetsCollapsed: false,
    });
    assert.equal(nextSettings.mode, 'heuristic');
    assert.equal(nextSettings.choiceClickAction, 'send');
    assert.equal(nextSettings.choicesCollapsed, true);
    assert.equal(nextSettings.presetsCollapsed, false);
    assert.equal(nextSettings.showGhost, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('heuristic: extracts explicit numbered choices and adapts to error/truncated/english turns', () => {
  const explicitZh = extractHeuristicSuggestions({
    sessionId: 's1',
    turn: 2,
    lastUserText: '下一步怎么做？',
    lastAssistantText: [
      '功能已经完成，下一步建议：',
      '1. 跑全量单元测试并核查覆盖率',
      '2. 给侧栏增加深色模式配色微调',
      '3. 整理交接文档准备合并 PR',
    ].join('\n'),
  });
  assert.equal(explicitZh.source, 'heuristic');
  assert.ok(explicitZh.options.length >= 3);
  assert.match(explicitZh.ghost, /跑全量单元测试/);

  const truncated = extractHeuristicSuggestions({
    sessionId: 's2',
    turn: 3,
    lastUserText: '写出完整实现',
    lastAssistantText: '这里写到一半被截断了...',
    turnEndReason: 'max-tokens',
  });
  assert.match(truncated.ghost, /继续/);

  const englishErr = extractHeuristicSuggestions({
    sessionId: 's3',
    turn: 1,
    lastUserText: 'Run the build',
    lastAssistantText: 'Error: failed to compile src/index.ts with exit code 1',
    turnEndReason: 'error',
  });
  assert.match(englishErr.ghost, /root-cause|fix/i);

  // Regression: numbered lists inside closed or truncated multi-line code fences must NOT be extracted as options
  const codeFenceReply = extractHeuristicSuggestions({
    sessionId: 's4',
    turn: 4,
    lastUserText: '给个示例脚本',
    lastAssistantText: [
      '以下是代码片段：',
      '```txt',
      '1. FAKE_CODE_LINE_ONE',
      '2. FAKE_CODE_LINE_TWO',
      '3. FAKE_CODE_LINE_THREE',
      '```',
      '```js',
      '1. UNCLOSED_TRUNCATED_CODE',
      '2. UNCLOSED_TRUNCATED_TWO',
    ].join('\n'),
  });
  assert.equal(codeFenceReply.options.some((o) => /FAKE_CODE|UNCLOSED_TRUNCATED/.test(o.prompt)), false);
});

test('llm-prompt: parses plain, fenced, wrapped, trailing-comma JSON and rejects garbage', () => {
  assert.ok(buildSuggestionSystemPrompt(4).includes('4 distinct branching choices'));
  assert.ok(buildSuggestionUserInput({ lastUserText: 'hi', lastAssistantText: 'hello' }).includes('hello'));

  const fenced = parseLlmSuggestionResponse('Here you go:\n```json\n{"ghost":"跑单测","options":[{"title":"跑单测","tag":"验收","prompt":"跑全量单测",},]}\n```', {
    sessionId: 's1',
    turn: 2,
    revision: 3,
  });
  assert.ok(fenced);
  assert.equal(fenced.source, 'llm');
  assert.equal(fenced.refining, false);
  assert.equal(fenced.ghost, '跑单测');
  assert.equal(fenced.options.length, 1);

  assert.equal(parseLlmSuggestionResponse('not json at all'), null);
  assert.equal(parseLlmSuggestionResponse('{"ghost":"","options":[]}'), null);
});

test('host plugin: hybrid turn/end flow, minimal reasoning effort, supersession guard, and HTTP API', async () => {
  const dir = makeTempDir();
  try {
    const events = [
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'request/header', data: { config: { provider: 'deepseek-official', model: 'deepseek-flash' } } },
      { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我加一个缓存层' }] } },
      { type: 'assistant/message', data: { content: [{ type: 'text', text: '已实现 LRU 缓存并修改了 src/cache.ts，是否现在跑单测验证？' }] } },
      { type: 'turn/end', data: { turn: 1, reason: 'stop' } },
    ];
    const liveSession = {
      id: 'sess-1',
      snapshotEvents: () => events,
      requestHeader: () => ({ config: { provider: 'deepseek-official', model: 'deepseek-flash' } }),
    };
    const emptySession = {
      id: 'sess-empty',
      snapshotEvents: () => [],
      requestHeader: () => null,
    };

    let capturedReasoningEffort = null;
    let resolveLlmGate = null;
    const llmCalls = [];

    const mockLlm = {
      async prepareCall(cfg, signal, configure) {
        const modelInfo = { reasoningEfforts: ['none', 'low', 'high'] };
        const finalCfg = configure ? { ...configure(cfg, modelInfo), provider: cfg.provider, model: cfg.model } : cfg;
        capturedReasoningEffort = finalCfg.reasoningEffort;
        llmCalls.push(finalCfg);
        return {
          config: finalCfg,
          async *stream(options) {
            await new Promise((r) => { resolveLlmGate = r; });
            if (options.signal?.aborted) {
              yield { type: 'finish', reason: { kind: 'aborted' } };
              return;
            }
            yield {
              type: 'text-delta',
              text: JSON.stringify({
                ghost: '运行缓存层单测并检查边界淘汰逻辑',
                options: [
                  { title: '跑单测验证', tag: '验收', prompt: '运行 src/cache.ts 相关单测并检查边界淘汰逻辑' },
                  { title: '压测内存上限', tag: '性能', prompt: '补一条高并发与内存上限压力测试' },
                  { title: '补持久化钩子', tag: '扩展', prompt: '为缓存层增加可选落盘恢复能力' },
                ],
              }),
            };
            yield { type: 'finish', reason: { kind: 'stop' } };
          },
        };
      },
    };

    const registeredRoutes = new Map();
    const listeners = new Map();
    const effects = [];

    const mockCtx = {
      get(serviceName) {
        if (serviceName === 'llm') return mockLlm;
        if (serviceName === 'sessions') {
          return {
            get(id) {
              if (id === 'sess-1') return liveSession;
              if (id === 'sess-empty') return emptySession;
              return undefined;
            },
          };
        }
        return undefined;
      },
      on(event, fn) {
        listeners.set(event, fn);
      },
      effect(fn) {
        const cleanup = fn();
        if (typeof cleanup === 'function') effects.push(cleanup);
      },
      inject(deps, fn) {
        if (deps.includes('connection')) {
          fn({
            connection: {
              fetch: {
                register(route) {
                  registeredRoutes.set(route.path, route);
                  return () => registeredRoutes.delete(route.path);
                },
              },
            },
            effect(fn2) {
              const c = fn2();
              if (typeof c === 'function') effects.push(c);
            },
          });
        }
      },
    };

    const host = applyHost(mockCtx, { dataDir: dir });
    assert.equal(registeredRoutes.size, 4);

    // 1. Empty session returns null suggestion
    const emptyStateRes = await registeredRoutes.get('/api/prompt-dock/state').fetch(
      new Request('http://localhost/api/prompt-dock/state?sessionId=sess-empty'),
    );
    const emptyState = await emptyStateRes.json();
    assert.equal(emptyState.ok, true);
    assert.equal(emptyState.suggestion, null);
    assert.equal(emptyState.presets.items.length, DEFAULT_PRESETS.length);

    // 2. Fire turn/end -> immediate heuristic with refining=true
    listeners.get('session/event')(liveSession, { type: 'turn/end', data: { turn: 1, reason: 'stop' } });
    const immediateRes = await registeredRoutes.get('/api/prompt-dock/state').fetch(
      new Request('http://localhost/api/prompt-dock/state?sessionId=sess-1'),
    );
    const immediate = await immediateRes.json();
    assert.equal(immediate.suggestion.source, 'heuristic');
    assert.equal(immediate.suggestion.refining, true);

    // Wait a tick for async prepareCall to reach stream gate
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(capturedReasoningEffort, 'none');
    assert.equal(llmCalls.length, 1);

    // Release LLM stream -> upgrades to source='llm', refining=false
    resolveLlmGate();
    await new Promise((r) => setTimeout(r, 30));
    const refinedRes = await registeredRoutes.get('/api/prompt-dock/state').fetch(
      new Request('http://localhost/api/prompt-dock/state?sessionId=sess-1'),
    );
    const refined = await refinedRes.json();
    assert.equal(refined.suggestion.source, 'llm');
    assert.equal(refined.suggestion.refining, false);
    assert.equal(refined.suggestion.ghost, '运行缓存层单测并检查边界淘汰逻辑');
    assert.equal(refined.suggestion.options.length, 3);

    // 3. Presets CRUD API
    const savePresetsRes = await registeredRoutes.get('/api/prompt-dock/presets').fetch(
      new Request('http://localhost/api/prompt-dock/presets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: [
            { id: 'p1', label: '继续', prompt: '继续', action: 'send' },
            { id: 'p2', label: '安全巡检', prompt: '跑一次红队安全巡检', action: 'fill' },
          ],
        }),
      }),
    );
    const savedPresets = await savePresetsRes.json();
    assert.equal(savedPresets.ok, true);
    assert.equal(savedPresets.presets.items.length, 2);

    // 4. Error boundary checks (invalid JSON, oversized payload, missing sessionId)
    const badJson = await registeredRoutes.get('/api/prompt-dock/settings').fetch(
      new Request('http://localhost/api/prompt-dock/settings', { method: 'POST', body: '{bad' }),
    );
    assert.equal(badJson.status, 400);

    const hugeBody = await registeredRoutes.get('/api/prompt-dock/settings').fetch(
      new Request('http://localhost/api/prompt-dock/settings', { method: 'POST', body: 'x'.repeat(70000) }),
    );
    assert.equal(hugeBody.status, 413);

    const missingSess = await registeredRoutes.get('/api/prompt-dock/refresh').fetch(
      new Request('http://localhost/api/prompt-dock/refresh', {
        method: 'POST',
        body: JSON.stringify({ sessionId: 'does-not-exist' }),
      }),
    );
    assert.equal(missingSess.status, 404);

    // 5. Dispose cleans up cleanly
    host.dispose();
    for (const c of effects) c();
    assert.equal(registeredRoutes.size, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('host plugin: falls back gracefully when LLM fails or is superseded by turn/start', async () => {
  const dir = makeTempDir();
  try {
    const liveSession = {
      id: 'sess-fail',
      snapshotEvents: () => [
        { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '继续重构' }] } },
        { type: 'assistant/message', data: { content: [{ type: 'text', text: '已重构完成，请确认是否运行回归测试。' }] } },
      ],
      requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    };

    const mockCtx = {
      get(s) {
        if (s === 'llm') {
          return {
            async prepareCall() {
              throw new Error('simulated upstream network failure');
            },
          };
        }
        return undefined;
      },
    };

    const host = createPromptDockHost(mockCtx, { dataDir: dir });
    host.handleSessionEvent(liveSession, { type: 'turn/end', data: { turn: 2, reason: 'stop' } });
    await new Promise((r) => setTimeout(r, 30));

    const sugg = host.getOrSeedSuggestion('sess-fail');
    assert.equal(sugg.source, 'heuristic');
    assert.equal(sugg.refining, false);
    assert.ok(sugg.ghost.length > 0);
    assert.match(sugg.refineNote, /AI 精修失败/);
    host.dispose();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('host plugin: superseding turn/start aborts in-flight LLM and never crashes on dispose', async () => {
  const dir = makeTempDir();
  try {
    const liveSession = {
      id: 'sess-race',
      snapshotEvents: () => [
        { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '写接口' }] } },
        { type: 'assistant/message', data: { content: [{ type: 'text', text: '接口已写完，是否需要补测试？' }] } },
      ],
      requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    };

    let releaseSlow = null;
    let sawAborted = false;
    const mockCtx = {
      get(s) {
        if (s === 'llm') {
          return {
            async prepareCall(cfg) {
              return {
                config: cfg,
                async *stream(options) {
                  await new Promise((r) => { releaseSlow = r; });
                  sawAborted = Boolean(options.signal?.aborted);
                  yield {
                    type: 'text-delta',
                    text: JSON.stringify({ ghost: 'STALE_SHOULD_NOT_WIN', options: [{ title: 'stale', prompt: 'STALE' }] }),
                  };
                  yield { type: 'finish', reason: { kind: 'stop' } };
                },
              };
            },
          };
        }
        return undefined;
      },
    };

    const host = createPromptDockHost(mockCtx, { dataDir: dir });
    host.handleSessionEvent(liveSession, { type: 'turn/end', data: { turn: 1, reason: 'stop' } });
    await new Promise((r) => setTimeout(r, 20));
    // New turn starts before slow LLM finishes
    host.handleSessionEvent(liveSession, { type: 'turn/start', data: { turn: 2 } });
    releaseSlow?.();
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(sawAborted, true);
    const sugg = host.getOrSeedSuggestion('sess-race');
    assert.notEqual(sugg.ghost, 'STALE_SHOULD_NOT_WIN');
    assert.equal(sugg.refining, false);
    assert.doesNotThrow(() => host.dispose());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('host plugin: handles object-shaped TurnEndReason (e.g. { kind: "error" } / { kind: "max-tokens" })', () => {
  const dir = makeTempDir();
  try {
    const errSession = {
      id: 'sess-obj-err',
      snapshotEvents: () => [
        { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '测试报错分类' }] } },
        { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', code: 'MISSING_CREDENTIAL' } } },
      ],
    };
    const host = createPromptDockHost({ get: () => undefined }, { dataDir: dir });
    host.handleSessionEvent(errSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error' } } });
    const sugg = host.getOrSeedSuggestion('sess-obj-err');
    assert.match(sugg.ghost, /根因|修复/);
    assert.equal(sugg.options[0].tag, '排障');
    host.dispose();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('client bundle: conforms to DSH __ModuleLoader__ contract and registers all 4 around-composer slots', async () => {
  const clientCode = readFileSync(join(pkgDir, 'lib', 'client.js'), 'utf8');
  let registeredModule = null;

  const fakeReact = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props, children }),
    memo: (fn) => fn,
    useCallback: (fn) => fn,
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (v) => ({ current: v }),
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useSyncExternalStore: (_sub, getSnap) => getSnap(),
  };

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    URLSearchParams,
    encodeURIComponent,
    window: {
      __ModuleLoader__: {
        load(entry) {
          registeredModule = entry;
        },
      },
    },
    globalThis: {},
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(clientCode, sandbox, { filename: 'lib/client.js' });
  assert.ok(registeredModule, 'client.js must call window.__ModuleLoader__.load');
  assert.equal(registeredModule.id, 'dsh-prompt-dock');

  const modExports = registeredModule.factory((dep) => {
    if (dep === 'react') return fakeReact;
    if (dep === 'react-dom') return { createPortal: (node) => node };
    throw new Error(`unexpected client require: ${dep}`);
  });

  assert.deepEqual(Array.from(modExports.inject), ['slots']);
  assert.equal(typeof modExports.apply, 'function');

  const registeredSlots = [];
  const cleanups = [];
  const fakeClientCtx = {
    effect(fn) {
      const c = fn();
      if (typeof c === 'function') cleanups.push(c);
    },
    slots: {
      inject(slotName, fn) {
        fn();
        return () => {};
      },
      register(meta, comp) {
        registeredSlots.push({ meta, comp });
        return () => {};
      },
    },
  };

  modExports.apply(fakeClientCtx);
  const slotNames = registeredSlots.map((s) => s.meta.name).sort();
  assert.deepEqual(slotNames, [
    'conversation.composer.dock',
    'conversation.input.dock',
    'conversation.input.overlay',
    'conversation.input.right',
  ]);

  // Verify store + applyPromptToComposer behavior
  sandbox.__DSH_TRANSPORT__ = {
    async fetch(url, init) {
      if (url.startsWith('api/prompt-dock/state')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              ok: true,
              dataDir: 'C:\\Users\\test\\.prompt-dock',
              presets: { items: [{ id: 'p1', label: '继续', prompt: '继续', action: 'send' }] },
              settings: { mode: 'hybrid', showGhost: true, showChoices: true, showPresets: true },
              suggestion: {
                sessionId: 's1',
                revision: 1,
                source: 'llm',
                refining: false,
                ghost: '跑单测',
                options: [
                  { id: 'o1', title: '跑单测', tag: '验收', prompt: '跑单测' },
                  { id: 'o2', title: '查盲区', tag: '复核', prompt: '查盲区' },
                ],
              },
            };
          },
        };
      }
      throw new Error(`unexpected route ${url} ${init?.method}`);
    },
  };

  const store = modExports._internal.createDockStore();
  await store.fetchState('s1');
  const snap = store.getSnapshot();
  assert.equal(snap.loaded, true);
  assert.equal(snap.presets.length, 1);
  assert.equal(snap.suggestionsBySession.s1.ghost, '跑单测');
  assert.deepEqual(Array.from(modExports._internal.getGhostCandidates(snap.suggestionsBySession.s1)), ['跑单测', '查盲区']);

  store.setHoverPreview('s1', '悬停预览文本');
  assert.equal(store.getSnapshot().hoverPreviewBySession.s1, '悬停预览文本');
  store.setPopoverOpen(true);
  assert.equal(store.getSnapshot().popoverOpen, true);
  store.toggleInlineEdit(true);
  assert.equal(store.getSnapshot().inlineEditMode, true);
  store.markFreshPreset('p1');
  assert.equal(store.getSnapshot().freshPresetId, 'p1');
  store.openModal('presets', 'p1');
  assert.equal(store.getSnapshot().popoverOpen, false);
  assert.equal(store.getSnapshot().focusPresetId, 'p1');
  store.closeModal();

  // Regression: optimistic collapse survives stale Host stripping presetsCollapsed or offline POST failure
  const origFetch = sandbox.__DSH_TRANSPORT__.fetch;
  sandbox.__DSH_TRANSPORT__.fetch = async (url, init) => {
    if (url.startsWith('api/prompt-dock/settings')) {
      return {
        ok: true,
        status: 200,
        async json() {
          // Simulate older un-restarted Host omitting presetsCollapsed
          return { ok: true, settings: { mode: 'hybrid', showGhost: true, showChoices: true, showPresets: true } };
        },
      };
    }
    return origFetch(url, init);
  };
  await store.saveSettings({ presetsCollapsed: true });
  assert.equal(store.getSnapshot().settings.presetsCollapsed, true);
  sandbox.__DSH_TRANSPORT__.fetch = async () => { throw new Error('offline'); };
  await store.saveSettings({ presetsCollapsed: false });
  assert.equal(store.getSnapshot().settings.presetsCollapsed, false);
  await assert.rejects(() => store.savePresets([{ id: 'x', label: '测试', prompt: '测试', action: 'fill' }]), /offline/);
  assert.match(store.getSnapshot().error, /offline/);
  sandbox.__DSH_TRANSPORT__.fetch = origFetch;

  // Verify applyPromptToComposer fills & submits asynchronously after draft update
  const actionsLog = [];
  modExports._internal.applyPromptToComposer(
    {
      setDraft: (t) => actionsLog.push(['setDraft', t]),
      submit: () => actionsLog.push(['submit']),
    },
    '继续',
    true,
  );
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(actionsLog, [['setDraft', '继续'], ['submit']]);

  store.dispose();
  for (const c of cleanups) c();
});

test('packaging: manifest has no BOM, valid DSH fields, and core/ SHA-256 matches lib/core/', () => {
  const pkgBytes = readFileSync(join(pkgDir, 'package.json'));
  assert.notEqual(pkgBytes[0], 0xef, 'package.json must not start with UTF-8 BOM');
  const pkg = JSON.parse(pkgBytes.toString('utf8'));
  assert.equal(pkg.name, 'dsh-prompt-dock');
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh?.client?.platform, 'web');
  assert.equal(pkg.exports['./client'], './lib/client.js');

  const patch = readFileSync(join(pkgDir, 'cordis.patch.yml'), 'utf8');
  assert.match(patch, /name:\s*'dsh-prompt-dock'/);

  const srcCoreDir = join(repoRoot, 'core');
  const dstCoreDir = join(pkgDir, 'lib', 'core');
  const files = readdirSync(srcCoreDir).filter((f) => f.endsWith('.mjs')).sort();
  assert.ok(files.length >= 4);
  for (const file of files) {
    const h1 = createHash('sha256').update(readFileSync(join(srcCoreDir, file))).digest('hex');
    const h2 = createHash('sha256').update(readFileSync(join(dstCoreDir, file))).digest('hex');
    assert.equal(h1, h2, `core/${file} must stay byte-identical with dsh-prompt-dock/lib/core/${file}`);
  }
});
