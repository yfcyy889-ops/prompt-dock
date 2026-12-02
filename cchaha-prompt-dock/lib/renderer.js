// Runs inside cc-haha's Chromium isolated world ("cc-haha-prompt-dock"):
// shares DOM & --cc-* theme tokens with cc-haha, zero interference with cc-haha's JS.
// Visual language: 1:1 parity with DSH master template (M1 Peeking Vellum Tabs +
// Codex Ghost Text + D1 Centered Adaptive Tactile Dock + Concentric Bubble Sheet).
(() => {
  if (globalThis.__ccHahaPromptDockMounted) return;
  if (typeof window !== 'undefined' && window.self !== window.top) return;
  if (typeof location !== 'undefined' && location.href === 'about:blank') return;
  globalThis.__ccHahaPromptDockMounted = true;

  const INITIAL_STATE = /*INITIAL_STATE*/ null;
  const STYLE_ID = 'cchaha-prompt-dock-style';
  const TOP_ATTR = 'data-cchaha-pdock-top';
  const BOTTOM_ATTR = 'data-cchaha-pdock-bottom';
  const GHOST_ATTR = 'data-cchaha-pdock-ghost';
  const WHISPER_ATTR = 'data-cchaha-pdock-whisper';
  const SHEET_ATTR = 'data-cchaha-pdock-sheet';
  const LOCAL_UI_KEY = 'cchaha-prompt-dock:ui-prefs:v1';
  const LOCAL_UI_KEYS = ['collapsed', 'choicesCollapsed', 'presetsCollapsed', 'tabColorMode'];

  const COMPOSER_ACTIVE_SEL = '[data-testid="chat-input-panel"]';
  const COMPOSER_HERO_SEL = '[data-testid="empty-session-composer-panel"]';
  const INPUT_SEL = ':is(textarea, [contenteditable="true"])';
  const MORANDI_INKS = ['ink1', 'ink2', 'ink3', 'ink4'];

  const FALLBACK_SETTINGS = {
    mode: 'heuristic',
    showGhost: true,
    showChoices: true,
    showPresets: true,
    collapsed: false,
    choicesCollapsed: false,
    presetsCollapsed: false,
    tabColorMode: 'quiet',
    choiceClickAction: 'fill',
    presetDefaultAction: 'fill',
    maxChoices: 4,
  };

  function readLocalUiPrefs() {
    try {
      if (typeof localStorage === 'undefined') return {};
      const raw = localStorage.getItem(LOCAL_UI_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {};
      const out = {};
      for (const k of LOCAL_UI_KEYS) {
        if (k in parsed) out[k] = parsed[k];
      }
      return out;
    } catch {
      return {};
    }
  }

  function writeLocalUiPrefs(patch) {
    try {
      if (typeof localStorage === 'undefined' || !patch || typeof patch !== 'object') return;
      const cur = readLocalUiPrefs();
      let changed = false;
      for (const k of LOCAL_UI_KEYS) {
        if (k in patch) {
          cur[k] = patch[k];
          changed = true;
        }
      }
      if (changed) localStorage.setItem(LOCAL_UI_KEY, JSON.stringify(cur));
    } catch {
      // ignore storage errors
    }
  }

  const localUiOverrides = readLocalUiPrefs();
  const state = {
    dataDir: INITIAL_STATE?.dataDir || '',
    presets: Array.isArray(INITIAL_STATE?.presets?.items) ? INITIAL_STATE.presets.items : [],
    settings: { ...FALLBACK_SETTINGS, ...(INITIAL_STATE?.settings || {}), ...localUiOverrides },
    suggestion: null,
    ghostIdx: 0,
    dismissedRev: -1,
    hoverPreview: '',
    hoverAction: '',
    quickAddOpen: false,
    quickErr: '',
    sheetOpen: false,
    sheetTab: 'presets',
    selectedPresetId: '',
    sheetHint: '',
    sheetHintKind: 'ok',
    lastSignature: '',
    revision: 0,
  };

  let sheetHintTimer = null;
  let observeTimer = null;
  let mountedPanel = null;
  let mountedInput = null;
  let mountedIsHero = false;
  let reqSeq = 1;
  const pendingReqs = new Map();

  function sendToHost(payload) {
    const reqId = `r-${reqSeq++}`;
    const body = { ...payload, reqId };
    return new Promise((resolve, reject) => {
      if (typeof globalThis.__ccHahaPromptDockSend !== 'function') {
        reject(new Error('bridge_unavailable'));
        return;
      }
      const timer = setTimeout(() => {
        pendingReqs.delete(reqId);
        reject(new Error('bridge_timeout'));
      }, 8000);
      pendingReqs.set(reqId, { resolve, reject, timer });
      try {
        globalThis.__ccHahaPromptDockSend(JSON.stringify(body));
      } catch (err) {
        clearTimeout(timer);
        pendingReqs.delete(reqId);
        reject(err);
      }
    });
  }

  globalThis.__ccHahaPromptDockReceive = (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.reqId && pendingReqs.has(msg.reqId)) {
      const p = pendingReqs.get(msg.reqId);
      pendingReqs.delete(msg.reqId);
      clearTimeout(p.timer);
      if (msg.t === 'error') p.reject(new Error(msg.error || 'error'));
      else p.resolve(msg);
    }
    if (msg.t === 'state') {
      if (msg.dataDir) state.dataDir = msg.dataDir;
      if (Array.isArray(msg.presets?.items)) state.presets = msg.presets.items;
      if (msg.settings && typeof msg.settings === 'object') {
        const merged = { ...FALLBACK_SETTINGS, ...msg.settings };
        for (const [k, v] of Object.entries(localUiOverrides)) {
          if (!(k in msg.settings)) merged[k] = v;
        }
        state.settings = merged;
      }
      renderAll();
    } else if (msg.t === 'presets-saved' && Array.isArray(msg.presets?.items)) {
      state.presets = msg.presets.items;
      renderAll();
    } else if (msg.t === 'settings-saved' && msg.settings) {
      state.settings = { ...FALLBACK_SETTINGS, ...state.settings, ...msg.settings };
      renderAll();
    } else if (msg.t === 'suggestion') {
      state.suggestion = msg.suggestion || null;
      state.ghostIdx = 0;
      renderAll();
    }
  };

  function getTabInk(tag, idx) {
    const t = String(tag || '').toLowerCase();
    if (/排障|报错|修复|bug|fix|error/.test(t)) return 'ink1';
    if (/验收|测试|复核|挑刺|review|test|verify/.test(t)) return 'ink2';
    if (/协作|方案|交接|plan|alt|summary/.test(t)) return 'ink3';
    return MORANDI_INKS[idx % MORANDI_INKS.length];
  }

  function getGhostCandidates() {
    const s = state.suggestion;
    if (!s) return [];
    const list = [];
    const seen = new Set();
    const push = (t) => {
      const c = String(t || '').replace(/\s+/g, ' ').trim();
      if (!c) return;
      const k = c.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      list.push(c);
    };
    push(s.ghost);
    if (Array.isArray(s.options)) {
      for (const o of s.options) push(o?.prompt);
    }
    return list;
  }

  function isVisibleElement(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest('[inert]')) return false;
    if (el.closest('[role="dialog"], [data-testid*="approval"]')) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 120 && rect.height > 24;
  }

  function findActiveComposer() {
    if (typeof document === 'undefined') return null;
    const activePanels = [...document.querySelectorAll(COMPOSER_ACTIVE_SEL)].filter(isVisibleElement);
    if (activePanels.length > 0) {
      const panel = activePanels[activePanels.length - 1];
      const input = panel.querySelector(INPUT_SEL);
      if (input) return { panel, input, isHero: false };
    }
    const heroPanels = [...document.querySelectorAll(COMPOSER_HERO_SEL)].filter(isVisibleElement);
    if (heroPanels.length > 0) {
      const panel = heroPanels[heroPanels.length - 1];
      const input = panel.querySelector(INPUT_SEL);
      if (input) return { panel, input, isHero: true };
    }
    return null;
  }

  function readInputValue(input) {
    if (!input) return '';
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      return String(input.value || '');
    }
    return String(input.textContent || '');
  }

  /**
   * Safely fill React-controlled textarea or contenteditable input.
   */
  function fillComposerInput(input, text, shouldSend) {
    if (!input || typeof text !== 'string') return false;
    const clean = text.trim();
    if (!clean) return false;
    try {
      input.focus({ preventScroll: true });
    } catch {
      input.focus?.();
    }
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      const proto = input.tagName === 'TEXTAREA'
        ? globalThis.HTMLTextAreaElement?.prototype
        : globalThis.HTMLInputElement?.prototype;
      const setter = proto && Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(input, clean);
      else input.value = clean;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      try {
        input.setSelectionRange(clean.length, clean.length);
      } catch {
        // ignore
      }
    } else {
      try {
        const sel = window.getSelection?.();
        const range = document.createRange();
        range.selectNodeContents(input);
        sel?.removeAllRanges();
        sel?.addRange(range);
        if (!document.execCommand?.('insertText', false, clean)) {
          input.textContent = clean;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } catch {
        input.textContent = clean;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    if (shouldSend) {
      setTimeout(() => {
        const enterEv = new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          cancelable: true,
        });
        input.dispatchEvent(enterEv);
        setTimeout(() => {
          if (readInputValue(input).trim() === '') return;
          const sendBtn = mountedPanel?.querySelector(
            'button[aria-label="运行"]:not([disabled]), button[aria-label*="发送"]:not([disabled]), button[aria-label*="Send"]:not([disabled]), button:has(svg[data-icon="send"]):not([disabled])',
          );
          if (sendBtn && !sendBtn.closest(`[${TOP_ATTR}="1"], [${BOTTOM_ATTR}="1"]`)) {
            sendBtn.click();
          }
        }, 80);
      }, 30);
    }
    renderGhostAndWhisper();
    return true;
  }

  function extractLastTurnFromDom() {
    if (typeof document === 'undefined' || mountedIsHero) return null;
    const listRoot = document.querySelector('[data-testid="message-list"]:not([inert] *)');
    if (!listRoot) return null;
    const users = [...listRoot.querySelectorAll('[data-message-body="user"]')];
    const assistants = [...listRoot.querySelectorAll('.chat-reading-markdown, [data-message-body="assistant"]')];
    const lastUserText = users.length > 0 ? (users[users.length - 1].innerText || users[users.length - 1].textContent || '').trim() : '';
    const lastAssistantText = assistants.length > 0 ? (assistants[assistants.length - 1].innerText || assistants[assistants.length - 1].textContent || '').trim() : '';
    if (lastAssistantText.length < 4 && lastUserText.length < 4) return null;
    const sig = `${users.length}:${assistants.length}:${lastAssistantText.slice(-160)}:${lastUserText.slice(-80)}`;
    return { lastUserText, lastAssistantText, sig };
  }

  function refreshSuggestionsFromDom(force = false) {
    if (mountedIsHero) {
      if (state.suggestion !== null) {
        state.suggestion = null;
        renderTop();
        renderGhostAndWhisper();
      }
      return;
    }
    const turn = extractLastTurnFromDom();
    if (!turn) {
      if (state.suggestion !== null) {
        state.suggestion = null;
        renderTop();
        renderGhostAndWhisper();
      }
      return;
    }
    if (!force && turn.sig === state.lastSignature) return;
    state.lastSignature = turn.sig;
    state.revision += 1;
    void sendToHost({
      t: 'suggest',
      sessionKey: 'active',
      lastUserText: turn.lastUserText,
      lastAssistantText: turn.lastAssistantText,
      revision: state.revision,
    }).catch(() => {
      // keep previous suggestion
    });
  }

  async function saveSettingsPatch(patch) {
    for (const k of LOCAL_UI_KEYS) {
      if (k in patch) localUiOverrides[k] = patch[k];
    }
    writeLocalUiPrefs(patch);
    state.settings = { ...state.settings, ...patch };
    renderAll();
    try {
      await sendToHost({ t: 'save-settings', patch });
    } catch {
      // optimistic local preference stays active
    }
  }

  async function savePresetsItems(items) {
    const res = await sendToHost({ t: 'save-presets', items });
    if (Array.isArray(res?.presets?.items)) {
      state.presets = res.presets.items;
      renderAll();
    }
    return res?.presets;
  }

  function flashSheet(text, kind = 'ok') {
    if (sheetHintTimer) clearTimeout(sheetHintTimer);
    state.sheetHint = text;
    state.sheetHintKind = kind;
    renderSheet();
    sheetHintTimer = setTimeout(() => {
      sheetHintTimer = null;
      state.sheetHint = '';
      renderSheet();
    }, kind === 'err' ? 2800 : 1400);
  }

  const CSS_TEXT = `
/* ── cchaha-prompt-dock · M1 Peeking Vellum Tabs + D1 Centered Adaptive Tactile Dock ── */
:root {
  --ccpd-ink-1: var(--cc-ac, #4176e6);
  --ccpd-ink-2: var(--cc-teal, #2f9e85);
  --ccpd-ink-3: #6c6ce5;
  --ccpd-ink-4: var(--cc-wn, #d48c3e);
  --ccpd-ink-quiet: color-mix(in srgb, var(--cc-t3, #8c939e) 36%, transparent);
}
[data-cchaha-pdock-panel="1"] {
  position: relative !important;
  z-index: 2 !important;
}
[data-cchaha-pdock-panel="1"][data-cchaha-pdock-ghost-active="1"] :is(textarea, input)::placeholder {
  color: transparent !important;
  opacity: 0 !important;
}
[data-cchaha-pdock-panel="1"][data-cchaha-pdock-ghost-active="1"] :is([data-composer-editor], .composer-pm, [data-placeholder], [contenteditable="true"])::before,
[data-cchaha-pdock-panel="1"][data-cchaha-pdock-ghost-active="1"] :is([data-composer-editor], .composer-pm, [contenteditable="true"]) :is([data-placeholder], .is-empty, .is-editor-empty)::before {
  opacity: 0 !important;
  color: transparent !important;
}
[${TOP_ATTR}="1"] {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  width: 100%;
  padding: 0 16px;
  margin: 0 auto -10px;
  font-family: inherit;
}
.ccpd-m1-rail {
  display: flex;
  align-items: flex-end;
  gap: 5px;
  padding-top: 5px;
  overflow-x: auto;
  scrollbar-width: none;
}
.ccpd-m1-rail::-webkit-scrollbar { display: none; }
.ccpd-collapsed-row {
  width: 100%;
  display: flex;
  justify-content: flex-end;
  align-items: flex-end;
  gap: 4px;
}
.ccpd-m1-tab {
  --rest-y: 2px;
  --tab-ink: var(--ccpd-ink-1);
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4.5px;
  max-width: 196px;
  padding: 5.5px 10px 16px;
  border-radius: 10px 10px 0 0;
  border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.22));
  border-bottom: none;
  background: color-mix(in srgb, var(--cc-s0, #ffffff) 88%, var(--cc-s1, #f3f4f6));
  backdrop-filter: blur(14px);
  color: var(--cc-t2, #525965);
  font: 500 11.5px/15px inherit;
  cursor: pointer;
  white-space: nowrap;
  transform: translateY(var(--rest-y));
  transition: transform 220ms cubic-bezier(0.34, 1.62, 0.64, 1), background 150ms ease, color 150ms ease, border-color 150ms ease;
}
.ccpd-m1-tab[data-ink="ink1"] { --tab-ink: var(--ccpd-ink-1); }
.ccpd-m1-tab[data-ink="ink2"] { --tab-ink: var(--ccpd-ink-2); }
.ccpd-m1-tab[data-ink="ink3"] { --tab-ink: var(--ccpd-ink-3); }
.ccpd-m1-tab[data-ink="ink4"] { --tab-ink: var(--ccpd-ink-4); }
.ccpd-m1-tab[data-lead="1"] {
  --rest-y: 0px;
  background: var(--cc-s0, #ffffff);
  color: var(--cc-t1, #111318);
}
.ccpd-m1-tab[data-restore="1"] { --rest-y: 0px; padding: 4.5px 9px 13px; font-size: 11px; }
.ccpd-m1-tab::before {
  content: '';
  position: absolute;
  top: 3px;
  left: 50%;
  width: 12px;
  height: 2px;
  border-radius: 999px;
  transform: translateX(-50%);
  background: var(--ccpd-ink-quiet);
  transition: width 200ms ease, background 160ms ease, opacity 160ms ease;
}
.ccpd-m1-tab[data-restore="1"]::before { display: none; }
.ccpd-m1-tab[data-lead="1"]::before { width: 15px; background: var(--ccpd-ink-1); opacity: 0.78; }
[${TOP_ATTR}="1"][data-color-mode="vivid"] .ccpd-m1-tab::before { width: 15px; background: var(--tab-ink); opacity: 0.68; }
.ccpd-m1-rail:has(.ccpd-m1-tab:hover) .ccpd-m1-tab:not(:hover) {
  transform: translateY(calc(var(--rest-y) + 1.5px));
  opacity: 0.8;
}
.ccpd-m1-tab:hover {
  transform: translateY(-4.5px);
  background: var(--cc-s0, #ffffff);
  color: var(--cc-t1, #111318);
  border-color: color-mix(in srgb, var(--tab-ink) 38%, transparent);
  z-index: 4;
}
.ccpd-m1-tab:hover::before { width: 22px; background: var(--tab-ink); opacity: 1; }
.ccpd-m1-idx { font-size: 10px; opacity: 0.4; }
.ccpd-m1-title { overflow: hidden; text-overflow: ellipsis; }
.ccpd-m1-badge {
  font-size: 10px; font-weight: 600; color: var(--cc-ac, #4176e6);
  background: var(--cc-ac-soft, rgba(65,118,230,0.12)); border-radius: 999px;
  max-width: 0; opacity: 0; overflow: hidden; padding: 0;
  transition: max-width 200ms ease, padding 160ms ease, opacity 150ms ease;
}
.ccpd-m1-tab:hover .ccpd-m1-badge { max-width: 46px; padding: 1px 6px; opacity: 1; }
.ccpd-m1-util {
  margin-left: auto; flex: none; display: inline-flex; align-items: center; gap: 2px;
  padding: 3px 4px 15px; border-radius: 9px 9px 0 0;
  border: 0.5px solid var(--cc-bd, rgba(128,134,145,0.18)); border-bottom: none;
  background: color-mix(in srgb, var(--cc-s0, #ffffff) 86%, var(--cc-s1, #f3f4f6));
  transform: translateY(2px);
}
/* ── Bottom D1 Centered Adaptive Tactile Dock ── */
[${BOTTOM_ATTR}="1"] {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  width: 100%;
  padding: 0 14px;
  margin: -10px auto 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  font-family: inherit;
}
.ccpd-lip {
  box-sizing: border-box;
  width: fit-content;
  max-width: 100%;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 11px 6px 4.5px;
  border-radius: 0 0 14px 14px;
  border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.22));
  border-top: none;
  background: color-mix(in srgb, var(--cc-s0, #ffffff) 90%, var(--cc-s1, #f3f4f6));
  backdrop-filter: blur(16px);
  box-shadow: 0 5px 15px rgba(15, 23, 42, 0.055);
}
.ccpd-sep {
  width: 1px; height: 11px; flex: none; margin: 0 3.5px;
  background: var(--cc-bd2, rgba(128,134,145,0.24)); border-radius: 999px;
}
.ccpd-scroll {
  flex: 0 1 auto; min-width: 0; display: flex; flex-wrap: nowrap; align-items: center;
  gap: 4px; overflow-x: auto; scrollbar-width: none; padding: 1px 0;
}
.ccpd-scroll::-webkit-scrollbar { display: none; }
.ccpd-key {
  --dot-ink: var(--ccpd-ink-1);
  flex: none; display: inline-flex; align-items: center; gap: 4.5px;
  height: 22px; padding: 0 8.5px; border-radius: 999px;
  border: 0.5px solid color-mix(in srgb, var(--cc-bd2, rgba(128,134,145,0.22)) 68%, transparent);
  background: color-mix(in srgb, var(--cc-s1, #f3f4f6) 76%, var(--cc-s0, #ffffff));
  color: var(--cc-t1, #1f2530); font: 500 11.5px/1 inherit; cursor: pointer; white-space: nowrap;
  transition: all 190ms cubic-bezier(0.34, 1.6, 0.64, 1);
}
.ccpd-key[data-ink="ink1"] { --dot-ink: var(--ccpd-ink-1); }
.ccpd-key[data-ink="ink2"] { --dot-ink: var(--ccpd-ink-2); }
.ccpd-key[data-ink="ink3"] { --dot-ink: var(--ccpd-ink-3); }
.ccpd-key[data-ink="ink4"] { --dot-ink: var(--ccpd-ink-4); }
.ccpd-dot {
  width: 4px; height: 4px; border-radius: 999px; background: var(--dot-ink); opacity: 0.5;
  transition: opacity 150ms ease, transform 180ms ease;
}
.ccpd-key:hover {
  background: var(--cc-s0, #ffffff);
  border-color: color-mix(in srgb, var(--dot-ink) 42%, transparent);
  transform: translateY(-1px);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
}
.ccpd-key:hover .ccpd-dot { opacity: 1; transform: scale(1.22); }
.ccpd-well {
  width: 21px; height: 21px; border: none; border-radius: 999px; flex: none; cursor: pointer;
  background: color-mix(in srgb, var(--cc-s1, #f3f4f6) 66%, transparent);
  color: var(--cc-t2, #64748b); display: inline-flex; align-items: center; justify-content: center;
  font-size: 11.5px; transition: background 130ms ease, color 130ms ease;
}
.ccpd-well:hover {
  background: var(--cc-ac-soft, rgba(65,118,230,0.14)); color: var(--cc-ac, #4176e6);
}
.ccpd-restore-ear {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 11px 10px 4.5px; border-radius: 0 0 12px 12px;
  border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.22)); border-top: none;
  background: color-mix(in srgb, var(--cc-s0, #ffffff) 90%, var(--cc-s1, #f3f4f6));
  color: var(--cc-t2, #525965); font: 500 11px/1 inherit; cursor: pointer;
}
.ccpd-restore-ear:hover { color: var(--cc-ac, #4176e6); background: var(--cc-s0, #ffffff); }
/* ── Inside Composer Ghost & Draft Whisper ── */
[${GHOST_ATTR}="1"] {
  position: absolute; pointer-events: none; user-select: none; z-index: 8;
  display: flex; align-items: center; gap: 6px; overflow: hidden;
  color: var(--cc-t3, #8c939e);
}
.ccpd-ghost-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.86; }
.ccpd-ghost-txt[data-preview="1"] { color: var(--cc-ac, #4176e6); opacity: 0.94; }
.ccpd-ghost-kbd {
  pointer-events: auto; cursor: pointer; flex: none; padding: 0 5.5px; height: 17px;
  border-radius: 5px; border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.28));
  background: var(--cc-s1, rgba(148,163,184,0.14)); color: var(--cc-t2, #575e69);
  font: 500 10px/15px ui-monospace, Consolas, monospace;
}
[${WHISPER_ATTR}="1"] {
  position: absolute; bottom: calc(100% + 34px); left: 50%; transform: translateX(-50%);
  max-width: min(460px, calc(100% - 24px)); padding: 6px 12px; border-radius: 12px;
  border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.24)); background: var(--cc-s0, #ffffff);
  backdrop-filter: blur(18px);
  box-shadow: 0 8px 24px rgba(15,23,42,0.14); color: var(--cc-t1, #111318);
  font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  pointer-events: none; z-index: 25;
}
/* ── Quick Add & Concentric Bubble Sheet ── */
.ccpd-quick-form {
  width: min(560px, 100%); display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  padding: 8px 10px; border-radius: 16px;
  border: 0.5px solid var(--cc-ac-border, rgba(65,118,230,0.3));
  background: var(--cc-s0, #ffffff); box-shadow: 0 8px 24px rgba(15,23,42,0.12);
}
.ccpd-input {
  height: 30px; padding: 0 10px; border-radius: 10px;
  border: 0.5px solid var(--cc-bd, rgba(128,134,145,0.22));
  background: var(--cc-s1, rgba(128,134,145,0.08)); color: var(--cc-t1, inherit);
  font: 400 12px/1 inherit; outline: none;
}
.ccpd-textarea {
  width: 100%; min-height: 68px; padding: 8px 10px; border-radius: 12px; resize: none;
  border: 0.5px solid var(--cc-bd, rgba(128,134,145,0.22));
  background: var(--cc-s1, rgba(128,134,145,0.08)); color: var(--cc-t1, inherit);
  font: 400 12px/1.55 inherit; outline: none; box-sizing: border-box;
}
.ccpd-btn {
  height: 29px; padding: 0 12px; border-radius: 999px; cursor: pointer; font: 500 12px/1 inherit;
  border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.24));
  background: var(--cc-s1, rgba(128,134,145,0.1)); color: var(--cc-t1, inherit);
}
.ccpd-btn-primary {
  background: var(--cc-ac, #4176e6); color: var(--cc-on-ac, #ffffff); border-color: transparent;
}
.ccpd-err { flex: 1 0 100%; font-size: 11.5px; color: var(--cc-er, #dc2626); }
[${SHEET_ATTR}="1"] {
  position: fixed; inset: 0; z-index: 99999; display: flex; align-items: center; justify-content: center;
  padding: 16px; background: rgba(15, 23, 42, 0.36); backdrop-filter: blur(6px);
}
.ccpd-sheet {
  width: min(504px, calc(100vw - 28px)); max-height: min(82vh, 650px);
  display: flex; flex-direction: column; border-radius: 22px; overflow: hidden;
  border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.24));
  background: var(--cc-s0, #ffffff); color: var(--cc-t1, #111318);
  box-shadow: 0 24px 64px rgba(15,23,42,0.24);
}
.ccpd-sheet-head {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 18px 10px;
}
.ccpd-sheet-body {
  flex: 1 1 auto; overflow-y: auto; padding: 4px 18px 18px; display: flex; flex-direction: column; gap: 12px;
}
.ccpd-wall { display: flex; flex-wrap: wrap; gap: 7px; }
.ccpd-wall-chip {
  height: 29px; padding: 0 12px; border-radius: 999px; cursor: pointer;
  border: 0.5px solid var(--cc-bd2, rgba(128,134,145,0.22));
  background: var(--cc-s1, rgba(128,134,145,0.08)); color: var(--cc-t1, inherit); font: 500 12px/1 inherit;
}
.ccpd-wall-chip[data-selected="1"] {
  background: var(--cc-ac, #4176e6); color: var(--cc-on-ac, #ffffff); border-color: transparent;
}
.ccpd-hint-pill {
  padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500;
  background: rgba(16,185,129,0.14); color: #059669;
}
.ccpd-hint-pill[data-kind="err"] { background: rgba(239,68,68,0.14); color: #dc2626; }
`;

  function ensureStyle() {
    if (typeof document === 'undefined') return;
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    if (el.textContent !== CSS_TEXT) el.textContent = CSS_TEXT;
  }

  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }

  function renderTop() {
    if (!mountedPanel || !mountedPanel.parentElement) return;
    const existing = mountedPanel.parentElement.querySelector(`:scope > [${TOP_ATTR}="1"]`);
    const options = Array.isArray(state.suggestion?.options) ? state.suggestion.options : [];
    if (mountedIsHero || state.settings.collapsed || !state.settings.showChoices || options.length === 0) {
      existing?.remove();
      return;
    }

    const wrap = existing || h('div', { [TOP_ATTR]: '1' });
    wrap.setAttribute('data-color-mode', state.settings.tabColorMode === 'vivid' ? 'vivid' : 'quiet');
    wrap.innerHTML = '';

    const defaultSend = state.settings.choiceClickAction === 'send';
    if (state.settings.choicesCollapsed) {
      wrap.appendChild(
        h(
          'div',
          { className: 'ccpd-collapsed-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'ccpd-m1-tab',
              'data-restore': '1',
              onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
              onClick: (e) => { e.stopPropagation(); void saveSettingsPatch({ choicesCollapsed: false }); },
            },
            '✦ 猜你想说 ⌃',
          ),
        ),
      );
    } else {
      const rail = h('div', { className: 'ccpd-m1-rail' });
      options.forEach((opt, idx) => {
        rail.appendChild(
          h(
            'button',
            {
              type: 'button',
              className: 'ccpd-m1-tab',
              'data-lead': idx === 0 ? '1' : '0',
              'data-ink': getTabInk(opt.tag, idx),
              title: `${opt.prompt}\n（${defaultSend ? '点击直发 · Shift+点击填入' : '点击填入 · Ctrl+点击直发'} · Alt+${idx + 1}）`,
              onMouseEnter: () => {
                state.hoverPreview = opt.prompt;
                state.hoverAction = defaultSend ? 'send' : 'fill';
                renderGhostAndWhisper();
              },
              onMouseLeave: () => {
                state.hoverPreview = '';
                state.hoverAction = '';
                renderGhostAndWhisper();
              },
              onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
              onClick: (e) => {
                e.stopPropagation();
                state.hoverPreview = '';
                let shouldSend = defaultSend;
                if (e.shiftKey) shouldSend = false;
                else if (e.ctrlKey || e.metaKey) shouldSend = true;
                fillComposerInput(mountedInput, opt.prompt, shouldSend);
              },
            },
            h('span', { className: 'ccpd-m1-idx' }, String(idx + 1)),
            h('span', { className: 'ccpd-m1-title' }, opt.title),
            h('span', { className: 'ccpd-m1-badge' }, defaultSend ? '直发 ↗' : '填入'),
          ),
        );
      });
      rail.appendChild(
        h(
          'div',
          { className: 'ccpd-m1-util' },
          h(
            'button',
            {
              type: 'button',
              className: 'ccpd-well',
              title: '换一批',
              onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
              onClick: (e) => { e.stopPropagation(); refreshSuggestionsFromDom(true); },
            },
            '↻',
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'ccpd-well',
              title: '收起猜你想说',
              onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
              onClick: (e) => { e.stopPropagation(); void saveSettingsPatch({ choicesCollapsed: true }); },
            },
            '⌄',
          ),
        ),
      );
      wrap.appendChild(rail);
    }

    if (!existing) {
      mountedPanel.parentElement.insertBefore(wrap, mountedPanel);
    }
  }

  function renderBottom() {
    if (!mountedPanel || !mountedPanel.parentElement) return;
    const existing = mountedPanel.parentElement.querySelector(`:scope > [${BOTTOM_ATTR}="1"]`);
    if (state.settings.collapsed || !state.settings.showPresets) {
      existing?.remove();
      return;
    }

    const wrap = existing || h('div', { [BOTTOM_ATTR]: '1' });
    wrap.innerHTML = '';

    if (state.settings.presetsCollapsed) {
      wrap.appendChild(
        h(
          'div',
          { className: 'ccpd-collapsed-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'ccpd-restore-ear',
              'data-cchaha-pdock-restore': '1',
              onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
              onClick: (e) => { e.stopPropagation(); void saveSettingsPatch({ presetsCollapsed: false }); },
            },
            '✦ 常用词条 ⌃',
          ),
        ),
      );
    } else {
      const scroll = h('div', { className: 'ccpd-scroll' });
      scroll.addEventListener('wheel', (e) => {
        if (scroll.scrollWidth <= scroll.clientWidth) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          scroll.scrollLeft += e.deltaY;
        }
      }, { passive: false });

      if (state.presets.length === 0) {
        scroll.appendChild(h('span', { style: { fontSize: '12px', opacity: '0.6', padding: '0 8px' } }, '点左侧 + 添一条常用词条'));
      } else {
        state.presets.forEach((item, idx) => {
          const isSend = item.action === 'send';
          const ink = /验收|测试|复核|挑刺/.test(String(item.category || ''))
            ? 'ink2'
            : /协作|方案|交接/.test(String(item.category || ''))
              ? 'ink3'
              : MORANDI_INKS[idx % MORANDI_INKS.length];
          scroll.appendChild(
            h(
              'button',
              {
                type: 'button',
                className: 'ccpd-key',
                'data-ink': ink,
                'data-action': isSend ? 'send' : 'fill',
                title: `${item.prompt}\n${isSend ? '点击直发 · Shift+点击填入' : '点击填入 · Ctrl+点击直发'} · 右键编辑`,
                onMouseEnter: () => {
                  state.hoverPreview = item.prompt;
                  state.hoverAction = isSend ? 'send' : 'fill';
                  renderGhostAndWhisper();
                },
                onMouseLeave: () => {
                  state.hoverPreview = '';
                  state.hoverAction = '';
                  renderGhostAndWhisper();
                },
                onContextMenu: (e) => {
                  e.preventDefault();
                  state.sheetOpen = true;
                  state.sheetTab = 'presets';
                  state.selectedPresetId = item.id;
                  renderSheet();
                },
                onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
                onClick: (e) => {
                  e.stopPropagation();
                  state.hoverPreview = '';
                  let shouldSend = isSend;
                  if (e.shiftKey) shouldSend = false;
                  else if (e.ctrlKey || e.metaKey) shouldSend = true;
                  fillComposerInput(mountedInput, item.prompt, shouldSend);
                },
              },
              h('span', { className: 'ccpd-dot' }),
              h('span', null, item.label),
              isSend ? h('span', { style: { opacity: '0.55', fontSize: '11px' } }, '↗') : null,
            ),
          );
        });
      }

      const lip = h(
        'div',
        { className: 'ccpd-lip' },
        h(
          'button',
          {
            type: 'button',
            className: 'ccpd-well',
            title: state.quickAddOpen ? '收起' : '加个新词条',
            onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
            onClick: (e) => {
              e.stopPropagation();
              state.quickAddOpen = !state.quickAddOpen;
              state.quickErr = '';
              renderBottom();
            },
          },
          state.quickAddOpen ? '×' : '+',
        ),
        h('span', { className: 'ccpd-sep' }),
        scroll,
        h('span', { className: 'ccpd-sep' }),
        h(
          'button',
          {
            type: 'button',
            className: 'ccpd-well',
            title: '整理词条与偏好',
            onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
            onClick: (e) => {
              e.stopPropagation();
              state.sheetOpen = true;
              state.sheetTab = 'presets';
              renderSheet();
            },
          },
          '···',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'ccpd-well',
            'data-cchaha-pdock-collapse': '1',
            title: '收起常用词条',
            onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
            onClick: (e) => {
              e.stopPropagation();
              state.quickAddOpen = false;
              void saveSettingsPatch({ presetsCollapsed: true });
            },
          },
          '⌄',
        ),
      );
      wrap.appendChild(lip);

      if (state.quickAddOpen) {
        const labelInput = h('input', { className: 'ccpd-input', style: { width: '118px' }, placeholder: '词条名字' });
        const promptInput = h('input', { className: 'ccpd-input', style: { flex: '1 1 180px' }, placeholder: '实际要填入的话（可留空）' });
        const form = h(
          'form',
          {
            className: 'ccpd-quick-form',
            onSubmit: async (e) => {
              e.preventDefault();
              const prompt = (promptInput.value || labelInput.value).trim();
              const label = (labelInput.value || prompt).trim();
              if (!prompt) return;
              state.quickErr = '';
              const created = {
                id: `preset-${Date.now().toString(36)}`,
                label: label.slice(0, 48),
                prompt,
                action: state.settings.presetDefaultAction || 'fill',
                category: '常用',
              };
              try {
                await savePresetsItems([created, ...state.presets]);
                state.quickAddOpen = false;
                renderBottom();
              } catch {
                state.quickErr = '保存失败，请检查 Prompt Dock 连接后重试';
                renderBottom();
              }
            },
          },
          labelInput,
          promptInput,
          h('button', { type: 'submit', className: 'ccpd-btn ccpd-btn-primary' }, '加上'),
          state.quickErr ? h('div', { className: 'ccpd-err', role: 'alert' }, state.quickErr) : null,
        );
        wrap.appendChild(form);
      }
    }

    if (!existing) {
      if (mountedPanel.nextSibling) {
        mountedPanel.parentElement.insertBefore(wrap, mountedPanel.nextSibling);
      } else {
        mountedPanel.parentElement.appendChild(wrap);
      }
    }
  }

  function renderGhostAndWhisper() {
    if (!mountedPanel || !mountedInput) return;
    const oldGhost = mountedPanel.querySelector(`:scope > [${GHOST_ATTR}="1"]`);
    const oldWhisper = mountedPanel.querySelector(`:scope > [${WHISPER_ATTR}="1"]`);

    const draft = readInputValue(mountedInput);
    const empty = draft.trim() === '';
    const candidates = getGhostCandidates();
    const baseGhost = candidates[state.ghostIdx % Math.max(1, candidates.length)] || '';
    const isPreview = Boolean(state.hoverPreview);
    const activeText = state.hoverPreview || baseGhost;

    if (!state.settings.collapsed && !empty && isPreview) {
      const whisper = oldWhisper || h('div', { [WHISPER_ATTR]: '1' });
      whisper.textContent = `${state.hoverAction === 'send' ? '[直发] ' : '[填入] '}${state.hoverPreview}`;
      if (!oldWhisper) mountedPanel.appendChild(whisper);
    } else {
      oldWhisper?.remove();
    }

    const showGhost = Boolean(
      (isPreview || state.settings.showGhost)
      && !state.settings.collapsed
      && empty
      && activeText
      && (isPreview || state.dismissedRev !== state.suggestion?.revision),
    );

    if (!showGhost) {
      mountedPanel.removeAttribute('data-cchaha-pdock-ghost-active');
      oldGhost?.remove();
      return;
    }
    mountedPanel.setAttribute('data-cchaha-pdock-ghost-active', '1');

    const panelRect = mountedPanel.getBoundingClientRect();
    const inputRect = mountedInput.getBoundingClientRect();
    const cs = window.getComputedStyle(mountedInput);
    const padTop = parseFloat(cs.paddingTop) || 4;
    const padLeft = parseFloat(cs.paddingLeft) || 12;
    const top = Math.max(0, inputRect.top - panelRect.top + padTop);
    const left = Math.max(0, inputRect.left - panelRect.left + padLeft + 2);
    const width = Math.max(60, Math.min(inputRect.width - padLeft - 12, panelRect.width - left - 14));

    const ghostEl = oldGhost || h('div', { [GHOST_ATTR]: '1' });
    Object.assign(ghostEl.style, {
      top: `${top}px`,
      left: `${left}px`,
      width: `${width}px`,
      fontSize: cs.fontSize || '14px',
      lineHeight: cs.lineHeight || '22px',
    });
    ghostEl.innerHTML = '';
    ghostEl.appendChild(h('span', { className: 'ccpd-ghost-txt', 'data-preview': isPreview ? '1' : '0' }, activeText));
    ghostEl.appendChild(
      h(
        'button',
        {
          type: 'button',
          className: 'ccpd-ghost-kbd',
          onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
          onClick: (e) => {
            e.stopPropagation();
            fillComposerInput(mountedInput, activeText, e.ctrlKey || e.metaKey);
          },
        },
        isPreview ? (state.hoverAction === 'send' ? '点击直发' : '点击填入') : 'Tab',
      ),
    );
    if (!oldGhost) mountedPanel.appendChild(ghostEl);
  }

  function renderSheet() {
    const existing = document.body?.querySelector(`:scope > [${SHEET_ATTR}="1"]`);
    if (!state.sheetOpen) {
      existing?.remove();
      return;
    }
    const backdrop = existing || h('div', {
      [SHEET_ATTR]: '1',
      onMouseDown: (e) => {
        if (e.target === backdrop) {
          state.sheetOpen = false;
          renderSheet();
        }
      },
    });
    backdrop.innerHTML = '';

    const body = h('div', { className: 'ccpd-sheet-body' });
    if (state.sheetTab === 'presets') {
      const addName = h('input', { className: 'ccpd-input', style: { flex: '1 1 130px' }, placeholder: '新词条名字，如：换个思路' });
      const addPrompt = h('input', { className: 'ccpd-input', style: { width: '100%' }, placeholder: '要填入的话写这里（留空就按名字填）' });
      body.appendChild(
        h(
          'form',
          {
            style: { display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', borderRadius: '14px', background: 'var(--cc-s1, rgba(128,134,145,0.08))' },
            onSubmit: async (e) => {
              e.preventDefault();
              const prompt = (addPrompt.value || addName.value).trim();
              const label = (addName.value || prompt).trim();
              if (!prompt) return;
              const created = { id: `preset-${Date.now().toString(36)}`, label: label.slice(0, 48), prompt, action: 'fill', category: '常用' };
              try {
                await savePresetsItems([created, ...state.presets]);
                flashSheet('已加上');
              } catch {
                flashSheet('保存失败', 'err');
              }
            },
          },
          h('div', { style: { display: 'flex', gap: '6px' } }, addName, h('button', { type: 'submit', className: 'ccpd-btn ccpd-btn-primary' }, '+ 加上')),
          addPrompt,
        ),
      );

      const wall = h('div', { className: 'ccpd-wall' });
      state.presets.forEach((item) => {
        wall.appendChild(
          h(
            'button',
            {
              type: 'button',
              className: 'ccpd-wall-chip',
              'data-selected': item.id === state.selectedPresetId ? '1' : '0',
              onClick: () => {
                state.selectedPresetId = state.selectedPresetId === item.id ? '' : item.id;
                renderSheet();
              },
            },
            item.action === 'send' ? `${item.label} ↗` : item.label,
          ),
        );
      });
      body.appendChild(wall);

      const sel = state.presets.find((p) => p.id === state.selectedPresetId);
      if (sel) {
        const nameEl = h('input', { className: 'ccpd-input', style: { flex: '1 1 140px' }, value: sel.label });
        const textEl = h('textarea', { className: 'ccpd-textarea', value: sel.prompt });
        let curAction = sel.action || 'fill';
        const modeBtn = h('button', {
          type: 'button',
          className: 'ccpd-btn',
          onClick: () => {
            curAction = curAction === 'send' ? 'fill' : 'send';
            modeBtn.textContent = curAction === 'send' ? '点击直发 ↗' : '点击填入';
          },
        }, curAction === 'send' ? '点击直发 ↗' : '点击填入');

        body.appendChild(
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '8px', padding: '11px', borderRadius: '14px', border: '0.5px solid var(--cc-ac-border, rgba(65,118,230,0.3))' } },
            h('div', { style: { display: 'flex', gap: '6px' } }, nameEl, modeBtn),
            textEl,
            h(
              'div',
              { style: { display: 'flex', justifyContent: 'space-between', gap: '6px' } },
              h(
                'button',
                {
                  type: 'button',
                  className: 'ccpd-btn',
                  style: { color: '#dc2626' },
                  onClick: async () => {
                    try {
                      await savePresetsItems(state.presets.filter((p) => p.id !== sel.id));
                      state.selectedPresetId = '';
                      flashSheet('已删除');
                    } catch {
                      flashSheet('删除失败', 'err');
                    }
                  },
                },
                '删掉',
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'ccpd-btn ccpd-btn-primary',
                  onClick: async () => {
                    const nextLabel = (nameEl.value || textEl.value).trim();
                    const nextPrompt = (textEl.value || nameEl.value).trim();
                    if (!nextPrompt) return;
                    const next = state.presets.map((p) => (
                      p.id === sel.id ? { ...p, label: nextLabel.slice(0, 48), prompt: nextPrompt, action: curAction } : p
                    ));
                    try {
                      await savePresetsItems(next);
                      state.selectedPresetId = '';
                      flashSheet('已保存');
                    } catch {
                      flashSheet('保存失败', 'err');
                    }
                  },
                },
                '完成',
              ),
            ),
          ),
        );
      }
    } else {
      const mkPrefRow = (label, cur, optA, optB, onPick) => h(
        'div',
        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '12px', background: 'var(--cc-s1, rgba(128,134,145,0.08))' } },
        h('span', { style: { fontSize: '13px', fontWeight: '500' } }, label),
        h(
          'div',
          { style: { display: 'inline-flex', gap: '4px' } },
          h('button', { type: 'button', className: `ccpd-btn${cur === optA[0] ? ' ccpd-btn-primary' : ''}`, onClick: () => onPick(optA[0]) }, optA[1]),
          h('button', { type: 'button', className: `ccpd-btn${cur === optB[0] ? ' ccpd-btn-primary' : ''}`, onClick: () => onPick(optB[0]) }, optB[1]),
        ),
      );
      body.appendChild(mkPrefRow('点上方书签时', state.settings.choiceClickAction, ['fill', '填入输入框'], ['send', '直接发出'], (v) => { void saveSettingsPatch({ choiceClickAction: v }); flashSheet('已保存'); }));
      body.appendChild(mkPrefRow('书签色标', state.settings.tabColorMode || 'quiet', ['quiet', '悬停绽彩'], ['vivid', '常亮莫兰迪'], (v) => { void saveSettingsPatch({ tabColorMode: v }); flashSheet('已保存'); }));
      body.appendChild(mkPrefRow('框内灰字', state.settings.showGhost ? 'on' : 'off', ['on', '开启'], ['off', '关闭'], (v) => { void saveSettingsPatch({ showGhost: v === 'on' }); flashSheet('已保存'); }));
      if (state.dataDir) {
        body.appendChild(h('div', { style: { fontSize: '11.5px', opacity: '0.68', padding: '4px 4px 0' } }, `跨端共享目录：${state.dataDir}`));
      }
    }

    const sheet = h(
      'div',
      { className: 'ccpd-sheet', role: 'dialog', 'aria-modal': 'true' },
      h(
        'div',
        { className: 'ccpd-sheet-head' },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('strong', { style: { fontSize: '15px' } }, '常用词条'),
          state.sheetHint ? h('span', { className: 'ccpd-hint-pill', 'data-kind': state.sheetHintKind }, state.sheetHint) : null,
        ),
        h(
          'div',
          { style: { display: 'inline-flex', gap: '4px' } },
          h('button', { type: 'button', className: `ccpd-btn${state.sheetTab === 'presets' ? ' ccpd-btn-primary' : ''}`, onClick: () => { state.sheetTab = 'presets'; renderSheet(); } }, '词条'),
          h('button', { type: 'button', className: `ccpd-btn${state.sheetTab === 'settings' ? ' ccpd-btn-primary' : ''}`, onClick: () => { state.sheetTab = 'settings'; renderSheet(); } }, '偏好'),
        ),
        h('button', { type: 'button', className: 'ccpd-well', onClick: () => { state.sheetOpen = false; renderSheet(); } }, '×'),
      ),
      body,
    );
    backdrop.appendChild(sheet);
    if (!existing) document.body.appendChild(backdrop);
  }

  function renderAll() {
    renderTop();
    renderBottom();
    renderGhostAndWhisper();
    if (state.sheetOpen) renderSheet();
  }

  function bindInputListeners(input) {
    if (!input || input.__ccpdBound) return;
    input.__ccpdBound = true;
    input.addEventListener('input', () => renderGhostAndWhisper());
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229 || state.settings.collapsed) return;
      const draft = readInputValue(input);
      if (draft.trim() !== '') return;
      const candidates = getGhostCandidates();
      const activeText = state.hoverPreview || candidates[state.ghostIdx % Math.max(1, candidates.length)] || '';
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && activeText && state.settings.showGhost) {
        e.preventDefault();
        e.stopImmediatePropagation();
        fillComposerInput(input, activeText, false);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === ']' || e.key === '[') && candidates.length > 1) {
        e.preventDefault();
        state.ghostIdx = (state.ghostIdx + (e.key === ']' ? 1 : -1) + candidates.length) % candidates.length;
        renderGhostAndWhisper();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-5]$/.test(e.code || '')) {
        const opt = state.suggestion?.options?.[Number(e.code.slice(5)) - 1];
        if (opt?.prompt) {
          e.preventDefault();
          const shouldSend = e.shiftKey ? true : state.settings.choiceClickAction === 'send';
          fillComposerInput(input, opt.prompt, shouldSend);
        }
        return;
      }
      if (e.key === 'Escape' && state.suggestion?.revision !== undefined) {
        state.dismissedRev = state.suggestion.revision;
        renderGhostAndWhisper();
      }
    }, true);
  }

  function cleanupPanelArtifacts(panel) {
    if (!panel) return;
    panel.removeAttribute('data-cchaha-pdock-panel');
    panel.removeAttribute('data-cchaha-pdock-ghost-active');
    panel.querySelector(`:scope > [${GHOST_ATTR}="1"]`)?.remove();
    panel.querySelector(`:scope > [${WHISPER_ATTR}="1"]`)?.remove();
    const parent = panel.parentElement;
    if (parent) {
      parent.querySelector(`:scope > [${TOP_ATTR}="1"]`)?.remove();
      parent.querySelector(`:scope > [${BOTTOM_ATTR}="1"]`)?.remove();
    }
  }

  function reconcileMount() {
    ensureStyle();
    const found = findActiveComposer();
    if (!found) {
      if (mountedPanel) {
        cleanupPanelArtifacts(mountedPanel);
        mountedPanel = null;
        mountedInput = null;
        mountedIsHero = false;
      }
      return;
    }
    if (found.panel !== mountedPanel || found.input !== mountedInput || found.isHero !== mountedIsHero) {
      if (mountedPanel && mountedPanel !== found.panel) {
        cleanupPanelArtifacts(mountedPanel);
      }
      mountedPanel = found.panel;
      mountedInput = found.input;
      mountedIsHero = found.isHero;
      mountedPanel.setAttribute('data-cchaha-pdock-panel', '1');
      bindInputListeners(mountedInput);
      renderAll();
    }
    refreshSuggestionsFromDom(false);
  }

  function startObserver() {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const schedule = () => {
      if (observeTimer) return;
      observeTimer = setTimeout(() => {
        observeTimer = null;
        reconcileMount();
      }, 260);
    };
    const obs = new MutationObserver(schedule);
    obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['inert'] });
    window.addEventListener('resize', () => renderGhostAndWhisper());
    window.addEventListener('focus', () => { void sendToHost({ t: 'get-state' }).catch(() => {}); });
    reconcileMount();
    void sendToHost({ t: 'hello' }).catch(() => {});
  }

  globalThis.__ccHahaPromptDockInternal = {
    state,
    fillComposerInput,
    reconcileMount,
    saveSettingsPatch,
    getGhostCandidates,
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', startObserver, { once: true });
    } else {
      startObserver();
    }
  }
})();
