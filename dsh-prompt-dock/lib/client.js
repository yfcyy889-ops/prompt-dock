window.__ModuleLoader__.load({
  id: 'dsh-prompt-dock',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const React = require('react');
    const ReactDOM = require('react-dom');
    const h = React.createElement;
    const {
      Fragment,
      memo,
      useCallback,
      useEffect,
      useLayoutEffect,
      useMemo,
      useRef,
      useState,
      useSyncExternalStore,
    } = React;

    const PLUGIN_ID = 'dsh-prompt-dock';
    const STYLE_ID = 'dsh-prompt-dock/styles.css';

    /* ── Crisp Minimalist Inline SVG Icons ── */
    function Icon({ name, size = 14, className }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        className: className ? `pdock-svg ${className}` : 'pdock-svg',
        'aria-hidden': 'true',
      };
      switch (name) {
        case 'sparkle':
          return h('svg', common,
            h('path', { d: 'M8 1.9L9.45 6.55L14.1 8L9.45 9.45L8 14.1L6.55 9.45L1.9 8L6.55 6.55Z', fill: 'currentColor', fillOpacity: 0.16 }),
          );
        case 'sparkleOff':
          return h('svg', common,
            h('path', { d: 'M8 2.4L9.3 6.7L13.6 8L9.3 9.3L8 13.6L6.7 9.3L2.4 8L6.7 6.7Z' }),
          );
        case 'arrowNE':
          return h('svg', { ...common, strokeWidth: 1.85 },
            h('path', { d: 'M4.5 11.5L11.5 4.5M6 4.5h5.5V10' }),
          );
        case 'pen':
          return h('svg', common,
            h('path', { d: 'M11.3 2.5a1.55 1.55 0 0 1 2.2 2.2L5.6 12.6L2.5 13.5L3.4 10.4L11.3 2.5Z' }),
          );
        case 'plus':
          return h('svg', { ...common, strokeWidth: 1.9 },
            h('path', { d: 'M8 3.2V12.8M3.2 8H12.8' }),
          );
        case 'refresh':
          return h('svg', common,
            h('path', { d: 'M13.1 8a5.1 5.1 0 1 1-1.35-3.45' }),
            h('path', { d: 'M13.1 3v2.8h-2.8' }),
          );
        case 'dots':
          return h('svg', { ...common, fill: 'currentColor', stroke: 'none' },
            h('circle', { cx: 3.5, cy: 8, r: 1.15 }),
            h('circle', { cx: 8, cy: 8, r: 1.15 }),
            h('circle', { cx: 12.5, cy: 8, r: 1.15 }),
          );
        case 'chevronDown':
          return h('svg', { ...common, strokeWidth: 1.8 },
            h('path', { d: 'M4 6.2L8 10.2L12 6.2' }),
          );
        case 'chevronUp':
          return h('svg', { ...common, strokeWidth: 1.8 },
            h('path', { d: 'M4 9.8L8 5.8L12 9.8' }),
          );
        case 'chevronLeft':
          return h('svg', { ...common, strokeWidth: 1.8 },
            h('path', { d: 'M9.8 4L5.8 8L9.8 12' }),
          );
        case 'chevronRight':
          return h('svg', { ...common, strokeWidth: 1.8 },
            h('path', { d: 'M6.2 4L10.2 8L6.2 12' }),
          );
        case 'close':
          return h('svg', { ...common, strokeWidth: 1.85 },
            h('path', { d: 'M4.3 4.3L11.7 11.7M11.7 4.3L4.3 11.7' }),
          );
        case 'trash':
          return h('svg', common,
            h('path', { d: 'M3.2 4.6h9.6M6.2 4.6V3.2a.9.9 0 0 1 .9-.9h1.8a.9.9 0 0 1 .9.9v1.4' }),
            h('path', { d: 'M4.5 4.6l.6 8.2a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.2' }),
          );
        case 'check':
          return h('svg', { ...common, strokeWidth: 2 },
            h('path', { d: 'M3.4 8.3L6.6 11.5L12.8 4.8' }),
          );
        case 'collapseAll':
          return h('svg', common,
            h('path', { d: 'M4.2 5.4L8 8.6L11.8 5.4' }),
            h('path', { d: 'M4.2 9.4L8 12.6L11.8 9.4' }),
          );
        case 'expandAll':
          return h('svg', common,
            h('path', { d: 'M4.2 10.6L8 7.4L11.8 10.6' }),
            h('path', { d: 'M4.2 6.6L8 3.4L11.8 6.6' }),
          );
        default:
          return null;
      }
    }

    const MORANDI_INKS = ['ink1', 'ink2', 'ink3', 'ink4'];

    function getTabInkKey(tag, idx) {
      const t = String(tag || '').trim().toLowerCase();
      if (/排障|报错|修复|错误|bug|fix|error|debug/.test(t)) return 'ink1';
      if (/分析|复核|挑刺|审查|review|audit|reason/.test(t)) return 'ink2';
      if (/测试|验收|验证|回归|test|verify|check/.test(t)) return 'ink3';
      if (/绕开|备选|方案|策略|权衡|plan|alt/.test(t)) return 'ink4';
      return MORANDI_INKS[idx % MORANDI_INKS.length];
    }

    const CSS_TEXT = `
/* ── Prompt Dock · M1 Stationery Vellum Tabs + Visual-Silence Tucked Lip (DSH Native + Skin Safe) ── */
:root {
  --pdock-ink-1: #4176e6;
  --pdock-ink-2: #2f9e85;
  --pdock-ink-3: #6c6ce5;
  --pdock-ink-4: #d48c3e;
  --pdock-ink-quiet: rgba(100, 110, 128, 0.25);
  --pdock-specular: inset 0 1px 0 rgba(255, 255, 255, 0.82);
}

body[data-ds-dark-theme] {
  --pdock-ink-1: #7aaaff;
  --pdock-ink-2: #58c7ac;
  --pdock-ink-3: #9999f7;
  --pdock-ink-4: #e4a965;
  --pdock-ink-quiet: rgba(200, 208, 220, 0.22);
  --pdock-specular: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

body[data-dsh-maid-atelier] {
  --pdock-ink-1: #3154a8;
  --pdock-ink-2: #3a8f82;
  --pdock-ink-3: #6468bf;
  --pdock-ink-4: #be8c4c;
  --pdock-ink-quiet: rgba(49, 84, 168, 0.24);
  --pdock-specular: inset 0 1px 0 rgba(255, 255, 255, 0.9);
}

/* Keep DSH composer card cleanly layered IN FRONT of tucked vellum tabs & tucked footer lip */
[data-composer-card] {
  position: relative;
  z-index: 2;
}

.pdock-svg {
  display: inline-block;
  flex: none;
  vertical-align: middle;
}

.pdock-spin {
  animation: pdock-spin 0.9s linear infinite;
}

@keyframes pdock-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@keyframes pdock-fan-in {
  from { opacity: 0; transform: translateY(9px) scale(0.97); }
  to { opacity: 1; transform: translateY(var(--rest-y, 3px)) scale(1); }
}

@keyframes pdock-float-in {
  from { opacity: 0; transform: translateY(5px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

[data-composer-card][data-prompt-dock-ghost="1"] [data-composer-placeholder] {
  opacity: 0 !important;
  visibility: hidden !important;
}

[data-composer-card][data-prompt-dock-ghost="1"] textarea::placeholder {
  color: transparent !important;
  opacity: 0 !important;
}

/* Lift overlay slot above skin-lifted siblings (e.g. maid-atelier z-index: 2 direct children) */
[data-composer-card] > :has([data-prompt-dock-ghost-layer], [data-prompt-dock-draft-whisper]) {
  z-index: 6 !important;
}

/* ── Inside Composer Ghost Text & Non-Empty Draft Floating Whisper ── */
.pdock-ghost-layer {
  position: absolute;
  pointer-events: none;
  user-select: none;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: calc(100% - 20px);
  overflow: hidden;
  box-sizing: border-box;
  color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, #8a9099));
}

.pdock-ghost-text {
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.85;
}

.pdock-ghost-text[data-preview="1"] {
  color: var(--dsw-alias-state-business-primary, #4176e6);
  opacity: 0.9;
}

.pdock-ghost-kbd {
  flex: none;
  pointer-events: auto;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 0 7px;
  height: 19px;
  border-radius: 6px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.28));
  background: var(--dsw-alias-bg-module-platform, rgba(148, 163, 184, 0.12));
  box-shadow: 0 1px 0 rgba(15, 23, 42, 0.05);
  color: var(--dsw-alias-label-secondary, #575e69);
  font-size: 10.5px;
  line-height: 1;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 500;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.pdock-ghost-kbd[data-preview-action="fill"],
.pdock-ghost-kbd[data-preview-action="send"] {
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.pdock-ghost-kbd[data-preview-action="send"] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 36%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 11%, transparent);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-ghost-kbd:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 12%, transparent);
  border-color: var(--dsw-alias-state-business-primary, #4176e6);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-ghost-cycle {
  flex: none;
  pointer-events: auto;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  height: 19px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8c939e);
  font-size: 10.5px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  transition: background 110ms ease, color 110ms ease;
}

.pdock-ghost-cycle:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 134, 145, 0.14));
  color: var(--dsw-alias-label-primary, inherit);
}

/* Fallback hover whisper strip when composer already has draft text */
.pdock-draft-whisper {
  position: absolute;
  bottom: calc(100% + 36px);
  left: 50%;
  transform: translateX(-50%);
  max-width: min(460px, calc(100% - 24px));
  padding: 6px 12px;
  border-radius: 12px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.24));
  background: var(--dsw-specific-input-major, #ffffff);
  box-shadow: var(--pdock-specular), 0 8px 24px rgba(15, 23, 42, 0.12);
  color: var(--dsw-alias-label-primary, #111318);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  z-index: 25;
  animation: pdock-float-in 150ms ease both;
}

.pdock-draft-whisper-tag {
  font-weight: 600;
  color: var(--dsw-alias-state-business-primary, #4176e6);
  margin-right: 6px;
}

/* ── Top M1 Peeking Vellum Paper Tabs (conversation.input.dock) ── */
.pdock-top-wrap {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  width: calc(100% - var(--dsh-composer-side-clearance, 32px) * 2);
  max-width: var(--dsh-composer-card-max-width, 768px);
  margin: 0 auto calc(0px - var(--dsh-composer-stack-gap, 8px) - 10px);
  padding: 0 24px;
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

/* Auto bow-clearance on maid-atelier skin so top-center ribbon bow is NEVER covered! */
body[data-dsh-maid-atelier] .pdock-top-wrap {
  margin: 0 auto 16px;
  padding: 0 8px;
}

.pdock-m1-rail {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  padding-top: 10px;
  overflow-x: auto;
  overflow-y: visible;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.pdock-m1-rail::-webkit-scrollbar {
  display: none;
}

body[data-dsh-maid-atelier] .pdock-m1-rail {
  align-items: center;
  padding-top: 4px;
}

.pdock-m1-collapsed-row {
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  gap: 6px;
  padding-top: 8px;
}

body[data-dsh-maid-atelier] .pdock-m1-collapsed-row {
  padding-top: 2px;
}

.pdock-m1-tab {
  --rest-y: 2.5px;
  --tab-ink: var(--pdock-ink-1);
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 240px;
  padding: 8px 13px 18px;
  border-radius: 13px 13px 0 0;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(15, 17, 21, 0.12));
  border-bottom: none;
  background: var(--dsw-specific-menu, rgba(248, 249, 251, 0.92));
  background: color-mix(in srgb, var(--dsw-specific-input-major, #ffffff) 86%, var(--dsw-alias-bg-module-platform, #f2f4f7));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: var(--pdock-specular), 0 -1px 5px rgba(15, 23, 42, 0.025);
  color: var(--dsw-alias-label-secondary, #525965);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 16px;
  cursor: pointer;
  white-space: nowrap;
  transform: translateY(var(--rest-y));
  animation: pdock-fan-in 260ms cubic-bezier(0.34, 1.5, 0.64, 1) both;
  transition: transform 240ms cubic-bezier(0.34, 1.62, 0.64, 1),
              background 160ms ease,
              color 160ms ease,
              border-color 160ms ease,
              box-shadow 180ms ease,
              opacity 160ms ease;
}

.pdock-m1-tab[data-ink="ink1"] { --tab-ink: var(--pdock-ink-1); }
.pdock-m1-tab[data-ink="ink2"] { --tab-ink: var(--pdock-ink-2); }
.pdock-m1-tab[data-ink="ink3"] { --tab-ink: var(--pdock-ink-3); }
.pdock-m1-tab[data-ink="ink4"] { --tab-ink: var(--pdock-ink-4); }

.pdock-m1-tab[data-lead="1"] {
  --rest-y: 0px;
  background: var(--dsw-specific-input-major, #ffffff);
  color: var(--dsw-alias-label-primary, #111318);
}

.pdock-m1-tab[data-restore="1"] {
  --rest-y: 0px;
  padding: 6px 12px 17px;
  font-size: 12px;
}

/* Maid-atelier floating frosted slip mode (100% ribbon-bow clear) */
body[data-dsh-maid-atelier] .pdock-m1-tab {
  --rest-y: 0px;
  padding: 6px 13px 6px 19px;
  border-radius: 999px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(34, 56, 112, 0.18));
  background: color-mix(in srgb, var(--dsw-specific-input-major, #fcfaf6) 86%, transparent);
  box-shadow: var(--pdock-specular), 0 3px 12px rgba(24, 41, 82, 0.08);
}

body[data-dsh-maid-atelier] .pdock-m1-tab[data-restore="1"] {
  padding: 6px 12px;
}

/* Centered Morandi Pill-Notch (Quiet at rest, blooms color on hover!) */
.pdock-m1-tab::before {
  content: '';
  position: absolute;
  top: 4px;
  left: 50%;
  width: 14px;
  height: 2px;
  border-radius: 999px;
  transform: translateX(-50%);
  background: var(--pdock-ink-quiet);
  transition: width 220ms cubic-bezier(0.34, 1.56, 0.64, 1), background 180ms ease, opacity 160ms ease;
}

.pdock-m1-tab[data-restore="1"]::before {
  display: none;
}

.pdock-m1-tab[data-lead="1"]::before {
  width: 18px;
  background: var(--pdock-ink-1);
  opacity: 0.72;
}

.pdock-top-wrap[data-color-mode="vivid"] .pdock-m1-tab::before {
  width: 18px;
  background: var(--tab-ink);
  opacity: 0.62;
}

body[data-dsh-maid-atelier] .pdock-m1-tab::before {
  top: 50%;
  left: 9px;
  width: 4.5px;
  height: 4.5px;
  transform: translateY(-50%);
}

/* Physical neighbor yield when hovering a tab */
.pdock-m1-rail:has(.pdock-m1-tab:hover) .pdock-m1-tab:not(:hover) {
  transform: translateY(calc(var(--rest-y) + 1.5px));
  opacity: 0.78;
}

.pdock-m1-tab:hover {
  transform: translateY(-7px);
  background: var(--dsw-specific-input-major, #ffffff);
  color: var(--dsw-alias-label-primary, #111318);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 34%, transparent);
  box-shadow: var(--pdock-specular), 0 -6px 18px rgba(15, 23, 42, 0.08);
  z-index: 4;
}

body[data-dsh-maid-atelier] .pdock-m1-tab:hover {
  transform: translateY(-3px);
  box-shadow: var(--pdock-specular), 0 8px 20px rgba(30, 54, 112, 0.14);
}

.pdock-m1-tab:hover::before {
  width: 28px;
  background: var(--tab-ink);
  opacity: 1;
}

body[data-dsh-maid-atelier] .pdock-m1-tab:hover::before {
  width: 5.5px;
  height: 5.5px;
}

.pdock-m1-idx {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  opacity: 0.36;
  flex: none;
  transition: opacity 150ms ease, color 150ms ease;
}

.pdock-m1-tab:hover .pdock-m1-idx {
  opacity: 0.9;
  color: var(--tab-ink);
}

.pdock-m1-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.pdock-m1-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-state-business-primary, #4176e6);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 11%, transparent);
  border-radius: 999px;
  padding: 0;
  max-width: 0;
  opacity: 0;
  overflow: hidden;
  flex: none;
  transition: max-width 220ms cubic-bezier(0.22, 1, 0.36, 1), padding 180ms ease, opacity 150ms ease;
}

.pdock-m1-tab:hover .pdock-m1-badge {
  max-width: 52px;
  padding: 1px 7px;
  opacity: 1;
}

.pdock-m1-util-group {
  margin-left: auto;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  padding: 4px 4px 15px;
  border-radius: 11px 11px 0 0;
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(15, 17, 21, 0.08));
  border-bottom: none;
  background: color-mix(in srgb, var(--dsw-specific-input-major, #ffffff) 82%, var(--dsw-alias-bg-module-platform, #f2f4f7));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  transform: translateY(2.5px);
  opacity: 0.76;
  transition: opacity 150ms ease, background 150ms ease;
}

.pdock-m1-util-group:hover {
  opacity: 1;
}

body[data-dsh-maid-atelier] .pdock-m1-util-group {
  padding: 2px 4px;
  border-radius: 999px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(34, 56, 112, 0.18));
  transform: translateY(0);
}

/* ── Quiet Chrome Buttons (+, ↻, ···, ⌄): Borderless at Rest, Bloom on Hover ── */
.pdock-quiet-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8c939e);
  cursor: pointer;
  flex: none;
  opacity: 0.78;
  transition: background 130ms ease, color 130ms ease, opacity 130ms ease;
}

.pdock-quiet-btn:hover {
  opacity: 1;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 11%, transparent);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-quiet-btn[data-active="1"] {
  opacity: 1;
  background: var(--dsw-alias-state-business-primary, #4176e6);
  color: #ffffff;
}

.pdock-quiet-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* ── Bottom D1 Centered Adaptive Tactile Dock (conversation.composer.dock + Hero Portal) ── */
[data-composer-dock]:has([data-prompt-dock-bottom="1"]) {
  flex-wrap: wrap !important;
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, 768px);
  row-gap: 7px;
}

.pdock-lip-shell {
  flex: 1 0 100%;
  order: -1;
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  width: 100%;
  padding: 0 22px;
  margin-top: -12px; /* Physically tucked behind composer bottom curve, mirroring M1 above */
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

body[data-dsh-maid-atelier] .pdock-lip-shell {
  margin-top: 8px;
  padding: 0 10px;
  background: transparent !important;
}

body[data-dsh-maid-atelier] .pdock-lip-shell[data-hero-bottom="1"] {
  margin-top: 18px;
}

.pdock-lip {
  box-sizing: border-box;
  width: fit-content;
  max-width: 100%;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 13px 8px 6px;
  border-radius: 0 0 18px 18px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(15, 17, 21, 0.12));
  border-top: none;
  background: var(--dsw-specific-menu, rgba(247, 248, 251, 0.94));
  background: color-mix(in srgb, var(--dsw-specific-input-major, #ffffff) 90%, var(--dsw-alias-bg-module-platform, #f2f4f7));
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.55), 0 6px 18px rgba(15, 23, 42, 0.045);
}

body[data-ds-dark-theme] .pdock-lip {
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.06), 0 8px 22px rgba(0, 0, 0, 0.24);
}

body[data-dsh-maid-atelier] .pdock-lip {
  padding: 5px 8px;
  border-radius: 999px;
  border: 0.5px solid rgba(196, 173, 130, 0.46);
  background: linear-gradient(180deg, rgba(255, 254, 251, 0.92), rgba(244, 247, 254, 0.86));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.96), 0 6px 20px rgba(24, 41, 82, 0.11);
}

body[data-dsh-maid-atelier][data-ds-dark-theme] .pdock-lip {
  border-color: rgba(212, 188, 140, 0.32);
  background: linear-gradient(180deg, rgba(26, 42, 82, 0.9), rgba(15, 27, 60, 0.88));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 8px 24px rgba(5, 11, 30, 0.34);
}

.pdock-lip-sep {
  width: 1px;
  height: 14px;
  flex: none;
  margin: 0 5px;
  border-radius: 999px;
  background: var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1));
}

body[data-dsh-maid-atelier] .pdock-lip-sep {
  background: rgba(186, 160, 112, 0.36);
}

.pdock-lip-scroll {
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 5px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding: 1px 0;
}

.pdock-lip-scroll::-webkit-scrollbar {
  display: none;
}

.pdock-lip-empty {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #8c939e);
  white-space: nowrap;
  padding: 0 8px;
}

/* Tactile Soft-Key Preset Chip — calm sculpted keycap at rest, porcelain lift on hover */
.pdock-lip-item {
  --dot-ink: var(--pdock-ink-1);
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 196px;
  height: 27px;
  padding: 0 11px;
  border-radius: 999px;
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1)) 65%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform, #eef1f6) 72%, var(--dsw-specific-input-major, #ffffff));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
  color: var(--dsw-alias-label-primary, #1f2530);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.01em;
  line-height: 1;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, border-color 140ms ease, box-shadow 160ms ease, transform 210ms cubic-bezier(0.34, 1.62, 0.64, 1);
}

body[data-ds-dark-theme] .pdock-lip-item {
  background: rgba(255, 255, 255, 0.055);
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

body[data-dsh-maid-atelier] .pdock-lip-item {
  background: rgba(255, 255, 255, 0.62);
  border-color: rgba(49, 84, 168, 0.11);
  color: #263554;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9);
}

body[data-dsh-maid-atelier][data-ds-dark-theme] .pdock-lip-item {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(196, 173, 130, 0.16);
  color: #e4ecff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.pdock-lip-item[data-ink="ink1"] { --dot-ink: var(--pdock-ink-1); }
.pdock-lip-item[data-ink="ink2"] { --dot-ink: var(--pdock-ink-2); }
.pdock-lip-item[data-ink="ink3"] { --dot-ink: var(--pdock-ink-3); }
.pdock-lip-item[data-ink="ink4"] { --dot-ink: var(--pdock-ink-4); }

.pdock-lip-dot {
  width: 4.5px;
  height: 4.5px;
  border-radius: 999px;
  background: var(--dot-ink);
  opacity: 0.46;
  flex: none;
  transition: opacity 150ms ease, transform 200ms cubic-bezier(0.34, 1.65, 0.64, 1);
}

.pdock-lip-item:hover {
  background: var(--dsw-specific-input-major, #ffffff);
  color: var(--dsw-alias-label-primary, #111318);
  border-color: color-mix(in srgb, var(--dot-ink) 38%, transparent);
  box-shadow: var(--pdock-specular), 0 3px 10px rgba(15, 23, 42, 0.08);
  transform: translateY(-1.5px);
}

body[data-dsh-maid-atelier] .pdock-lip-item:hover {
  background: #ffffff;
  color: #182747;
  border-color: rgba(49, 84, 168, 0.34);
  box-shadow: inset 0 1px 0 #ffffff, 0 4px 12px rgba(30, 54, 112, 0.14);
}

body[data-dsh-maid-atelier][data-ds-dark-theme] .pdock-lip-item:hover {
  background: rgba(43, 66, 122, 0.88);
  color: #ffffff;
  border-color: rgba(212, 188, 140, 0.46);
}

.pdock-lip-item:hover .pdock-lip-dot {
  opacity: 1;
  transform: scale(1.24);
}

.pdock-lip-item[data-action="send"]:hover {
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-lip-item[data-fresh="1"] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 13%, var(--dsw-specific-input-major, #ffffff));
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 36%, transparent);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-lip-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pdock-trail-arrow {
  display: inline-flex;
  align-items: center;
  opacity: 0.5;
  flex: none;
  transition: transform 200ms cubic-bezier(0.34, 1.65, 0.64, 1), opacity 140ms ease, color 140ms ease;
}

.pdock-lip-item:hover .pdock-trail-arrow {
  transform: translate(1.5px, -1.5px);
  opacity: 1;
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-lip-end {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.pdock-lip .pdock-quiet-btn {
  width: 26px;
  height: 26px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform, #eef1f6) 52%, transparent);
}

body[data-dsh-maid-atelier] .pdock-lip .pdock-quiet-btn {
  background: rgba(49, 84, 168, 0.055);
  color: #4a5d82;
}

body[data-dsh-maid-atelier] .pdock-lip .pdock-quiet-btn:hover {
  background: rgba(49, 84, 168, 0.13);
  color: #27448a;
}

body[data-dsh-maid-atelier][data-ds-dark-theme] .pdock-lip .pdock-quiet-btn {
  background: rgba(255, 255, 255, 0.08);
  color: #c7d5f3;
}

body[data-dsh-maid-atelier][data-ds-dark-theme] .pdock-lip .pdock-quiet-btn:hover {
  background: rgba(212, 188, 140, 0.2);
  color: #f6e7c6;
}

/* Right-Anchored Collapsed Bottom Restore Ear (NEVER teleports away from cursor!) */
.pdock-lip-collapsed-row {
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 4px;
}

.pdock-lip-restore {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 13px 13px 6px;
  border-radius: 0 0 14px 14px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(15, 17, 21, 0.12));
  border-top: none;
  background: color-mix(in srgb, var(--dsw-specific-input-major, #ffffff) 90%, var(--dsw-alias-bg-module-platform, #f2f4f7));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.05);
  color: var(--dsw-alias-label-secondary, #525965);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: color 130ms ease, background 130ms ease, border-color 130ms ease, transform 180ms ease;
}

body[data-dsh-maid-atelier] .pdock-lip-restore {
  padding: 6px 13px;
  border-radius: 999px;
  border: 0.5px solid rgba(196, 173, 130, 0.46);
  background: linear-gradient(180deg, rgba(255, 254, 251, 0.92), rgba(244, 247, 254, 0.86));
  color: #2b3f6b;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.95), 0 4px 14px rgba(24, 41, 82, 0.1);
}

body[data-dsh-maid-atelier][data-ds-dark-theme] .pdock-lip-restore {
  border-color: rgba(212, 188, 140, 0.34);
  background: linear-gradient(180deg, rgba(26, 42, 82, 0.92), rgba(15, 27, 60, 0.9));
  color: #e4ecff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 6px 18px rgba(5, 11, 30, 0.32);
}

.pdock-lip-restore:hover {
  background: var(--dsw-specific-input-major, #ffffff);
  color: var(--dsw-alias-state-business-primary, #4176e6);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 34%, transparent);
  transform: translateY(1px);
}

/* Inline Quick-Add Pill Composer */
.pdock-quick-composer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 16px;
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 30%, var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.24)));
  background: var(--dsw-specific-input-major, #ffffff);
  box-shadow: var(--pdock-specular), 0 8px 24px rgba(15, 23, 42, 0.09);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  animation: pdock-float-in 180ms cubic-bezier(0.34, 1.45, 0.64, 1) both;
}

.pdock-soft-input {
  box-sizing: border-box;
  height: 30px;
  padding: 0 10px;
  border-radius: 10px;
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 134, 145, 0.22));
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 12px;
  outline: none;
  transition: border-color 130ms ease, background 130ms ease, box-shadow 130ms ease;
}

.pdock-soft-input:focus {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 60%, transparent);
  background: var(--dsw-specific-input-major, #ffffff);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 11%, transparent);
}

.pdock-soft-textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 66px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 134, 145, 0.22));
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.55;
  resize: none;
  outline: none;
  transition: border-color 130ms ease, background 130ms ease, box-shadow 130ms ease;
}

.pdock-soft-textarea:focus {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 60%, transparent);
  background: var(--dsw-specific-input-major, #ffffff);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 11%, transparent);
}

.pdock-mode-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 29px;
  padding: 0 10px;
  border-radius: 999px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.24));
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.08));
  color: var(--dsw-alias-label-secondary, #525965);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex: none;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.pdock-mode-chip[data-action="send"] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 11%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 28%, transparent);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-mode-chip:hover {
  border-color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-pill-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 30px;
  padding: 0 13px;
  border-radius: 999px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.24));
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex: none;
  transition: background 120ms ease, filter 120ms ease;
}

.pdock-pill-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 134, 145, 0.16));
}

.pdock-pill-btn-primary {
  background: var(--dsw-alias-state-business-primary, #4176e6);
  border-color: transparent;
  color: #ffffff;
}

.pdock-pill-btn-primary:hover {
  background: var(--dsw-alias-state-business-primary, #4176e6);
  filter: brightness(1.06);
}

.pdock-pill-btn-ghost {
  height: 27px;
  padding: 0 10px;
  font-size: 12px;
  border-color: transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #525965);
}

.pdock-pill-btn-ghost:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 134, 145, 0.12));
  color: var(--dsw-alias-label-primary, inherit);
}

.pdock-pill-btn-danger {
  color: #ef4444;
}

.pdock-pill-btn-danger:hover {
  background: rgba(239, 68, 68, 0.1);
  color: #ef4444;
}

/* ── Circular Toolbar Trigger + Minimal Floating Popover (conversation.input.right) ── */
.pdock-toolbar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 999px;
  border: 0.5px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #64748b);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.pdock-toolbar-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 134, 145, 0.14));
  color: var(--dsw-alias-label-primary, inherit);
}

.pdock-toolbar-btn[data-active="1"] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 11%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 24%, transparent);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-toolbar-btn[data-open="1"] {
  background: var(--dsw-alias-state-business-primary, #4176e6);
  border-color: transparent;
  color: #ffffff;
}

.pdock-popover {
  position: fixed;
  z-index: 9990;
  width: min(232px, calc(100vw - 24px));
  padding: 9px;
  border-radius: 18px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.24));
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1, #ffffff));
  color: var(--dsw-alias-label-primary, #111318);
  box-shadow: var(--pdock-specular), 0 16px 40px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
  display: flex;
  flex-direction: column;
  gap: 5px;
  animation: pdock-float-in 160ms cubic-bezier(0.34, 1.45, 0.64, 1) both;
}

.pdock-popover-master {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 33px;
  border-radius: 12px;
  border: none;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.1));
  color: inherit;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}

.pdock-popover-master:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 12%, transparent);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-popover-master[data-collapsed="1"] {
  background: var(--dsw-alias-state-business-primary, #4176e6);
  color: #ffffff;
}

.pdock-popover-sep {
  height: 0.5px;
  background: var(--dsw-alias-border-l1, rgba(128, 134, 145, 0.16));
  margin: 2px 4px;
}

.pdock-popover-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 110ms ease;
}

.pdock-popover-row:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 134, 145, 0.1));
}

.pdock-popover-link {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 7px 8px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background 110ms ease, color 110ms ease;
}

.pdock-popover-link:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 10%, transparent);
  color: var(--dsw-alias-state-business-primary, #4176e6);
}

/* Soft Pill Switch */
.pdock-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 32px;
  height: 18px;
  padding: 2px;
  border: none;
  border-radius: 999px;
  background: var(--dsw-alias-border-l3, rgba(148, 163, 184, 0.44));
  cursor: pointer;
  flex: none;
  transition: background 140ms ease;
}

.pdock-switch[aria-checked="true"] {
  background: var(--dsw-alias-state-business-primary, #4176e6);
}

.pdock-switch-knob {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.18);
  transform: translateX(0);
  transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pdock-switch[aria-checked="true"] .pdock-switch-knob {
  transform: translateX(14px);
}

/* ── Concentric Zero-Admin Bubble Keepsake Sheet (22px outer / 14px inner) ── */
.pdock-sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(15, 23, 42, 0.34);
  backdrop-filter: blur(6px);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.pdock-sheet {
  box-sizing: border-box;
  width: min(504px, calc(100vw - 28px));
  max-height: min(82vh, 660px);
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.24));
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1, #ffffff));
  color: var(--dsw-alias-label-primary, #111318);
  box-shadow: var(--pdock-specular), 0 24px 64px rgba(15, 23, 42, 0.22), 0 4px 16px rgba(15, 23, 42, 0.08);
  overflow: hidden;
  animation: pdock-float-in 180ms cubic-bezier(0.34, 1.45, 0.64, 1) both;
}

.pdock-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 18px 11px;
}

.pdock-sheet-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pdock-sheet-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.pdock-sheet-saved {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
  font-size: 11px;
  font-weight: 500;
}

.pdock-sheet-saved[data-kind="err"] {
  background: rgba(239, 68, 68, 0.12);
  color: #dc2626;
}

.pdock-quick-err {
  flex: 1 0 100%;
  font-size: 11.5px;
  color: #dc2626;
  padding: 2px 2px 0;
}

.pdock-sheet-nav {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.1));
}

.pdock-sheet-nav-btn {
  height: 25px;
  padding: 0 13px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #525965);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 130ms ease, color 130ms ease, box-shadow 130ms ease;
}

.pdock-sheet-nav-btn[data-active="1"] {
  background: var(--dsw-specific-input-major, #ffffff);
  color: var(--dsw-alias-label-primary, #111318);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}

.pdock-sheet-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.1));
  color: var(--dsw-alias-label-secondary, #525965);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}

.pdock-sheet-close:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 134, 145, 0.18));
  color: var(--dsw-alias-label-primary, inherit);
}

.pdock-sheet-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 13px;
}

.pdock-creator-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px;
  border-radius: 14px;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.07));
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 134, 145, 0.14));
}

.pdock-creator-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pdock-bubble-wall {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 2px;
}

.pdock-wall-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 29px;
  padding: 0 12px;
  border-radius: 999px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.2));
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.07));
  color: var(--dsw-alias-label-primary, #111318);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: grab;
  transition: transform 160ms cubic-bezier(0.34, 1.5, 0.64, 1), background 130ms ease, border-color 130ms ease, color 130ms ease;
}

.pdock-wall-chip:active {
  cursor: grabbing;
}

.pdock-wall-chip:hover {
  transform: translateY(-1.5px);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 45%, transparent);
}

.pdock-wall-chip[data-selected="1"] {
  background: var(--dsw-alias-state-business-primary, #4176e6);
  border-color: transparent;
  color: #ffffff;
}

.pdock-wall-chip[data-dragging="1"] {
  opacity: 0.45;
  transform: scale(0.96);
}

.pdock-wall-empty {
  width: 100%;
  padding: 16px 12px;
  text-align: center;
  font-size: 12.5px;
  color: var(--dsw-alias-label-tertiary, #8c939e);
}

.pdock-bubble-detail {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 12px;
  border-radius: 14px;
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 28%, var(--dsw-alias-border-l2, rgba(128, 134, 145, 0.2)));
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.05));
}

.pdock-detail-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pdock-pref-group {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.07));
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 134, 145, 0.14));
  overflow: hidden;
}

.pdock-pref-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
}

.pdock-pref-item + .pdock-pref-item {
  border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 134, 145, 0.14));
}

.pdock-pref-label {
  font-size: 13px;
  font-weight: 500;
}

.pdock-pref-sub {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary, #8c939e);
  margin-top: 2px;
}

.pdock-choice-pills {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 134, 145, 0.12));
  flex: none;
}

.pdock-choice-pill-btn {
  height: 25px;
  padding: 0 11px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #525965);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, color 120ms ease, box-shadow 120ms ease;
}

.pdock-choice-pill-btn[data-active="1"] {
  background: var(--dsw-specific-input-major, #ffffff);
  color: var(--dsw-alias-state-business-primary, #4176e6);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}

.pdock-adv-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  padding: 4px 8px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8c939e);
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: color 120ms ease, background 120ms ease;
}

.pdock-adv-toggle:hover {
  color: var(--dsw-alias-label-secondary, #525965);
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.08));
}

.pdock-adv-box {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 134, 145, 0.06));
  border: 0.5px solid var(--dsw-alias-border-l1, rgba(128, 134, 145, 0.14));
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #525965);
}
`;

    function ensureStyleInjected() {
      if (typeof document === 'undefined') return;
      const existing = document.querySelector('style[data-plugin-css=' + JSON.stringify(STYLE_ID) + ']');
      if (existing) {
        existing.textContent = CSS_TEXT;
        return;
      }
      const style = document.createElement('style');
      style.dataset.plugin = PLUGIN_ID;
      style.dataset.pluginCss = STYLE_ID;
      style.textContent = CSS_TEXT;
      document.head.appendChild(style);
    }

    function removeStyle() {
      if (typeof document === 'undefined') return;
      const el = document.querySelector('style[data-plugin-css=' + JSON.stringify(STYLE_ID) + ']');
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }

    function getTransportFetch() {
      const transport = typeof globalThis !== 'undefined' ? globalThis.__DSH_TRANSPORT__ : undefined;
      if (transport && typeof transport.fetch === 'function') {
        return (input, init) => transport.fetch(input, init);
      }
      return (input, init) => globalThis.fetch(input, init);
    }

    async function apiGet(route) {
      const doFetch = getTransportFetch();
      const res = await doFetch(route, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    }

    async function apiPost(route, payload) {
      const doFetch = getTransportFetch();
      const res = await doFetch(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      return json;
    }

    function focusComposerAtEnd() {
      if (typeof document === 'undefined') return;
      const editorEl = document.querySelector('[data-composer-input]');
      if (!editorEl) return;
      try {
        editorEl.focus({ preventScroll: true });
        const sel = window.getSelection?.();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(editorEl);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } catch {
        // ignore selection failure
      }
    }

    function applyPromptToComposer(inputActions, text, shouldSend) {
      if (!inputActions || typeof text !== 'string') return;
      const clean = text.trim();
      if (!clean) return;
      inputActions.setDraft(clean);
      if (shouldSend) {
        const submitNow = () => {
          try {
            inputActions.submit();
          } catch {
            focusComposerAtEnd();
          }
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => setTimeout(submitNow, 0));
        } else {
          setTimeout(submitNow, 16);
        }
      } else {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(focusComposerAtEnd);
        } else {
          setTimeout(focusComposerAtEnd, 0);
        }
      }
    }

    const FALLBACK_SETTINGS = {
      mode: 'hybrid',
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
      llmProvider: '',
      llmModel: '',
    };

    const LOCAL_UI_PREFS_KEY = 'dsh-prompt-dock:ui-prefs:v1';
    const LOCAL_UI_KEYS = ['collapsed', 'choicesCollapsed', 'presetsCollapsed', 'tabColorMode'];

    function readLocalUiPrefs() {
      try {
        if (typeof localStorage === 'undefined') return {};
        const raw = localStorage.getItem(LOCAL_UI_PREFS_KEY);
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
        if (changed) localStorage.setItem(LOCAL_UI_PREFS_KEY, JSON.stringify(cur));
      } catch {
        // ignore storage quota / private mode
      }
    }

    function createDockStore() {
      const localUiOverrides = readLocalUiPrefs();
      let state = {
        loaded: false,
        dataDir: '',
        presets: [],
        settings: { ...FALLBACK_SETTINGS, ...localUiOverrides },
        suggestionsBySession: {},
        dismissedRevisionBySession: {},
        ghostIndexBySession: {},
        hoverPreviewBySession: {},
        hoverPreviewMetaBySession: {},
        modalOpen: false,
        modalTab: 'presets',
        focusPresetId: '',
        popoverOpen: false,
        quickAddOpen: false,
        inlineEditMode: false,
        freshPresetId: '',
        bottomDockCount: 0,
        busySessions: {},
        error: '',
      };

      const listeners = new Set();
      const pollTimers = new Map();
      let freshTimer = null;
      let disposed = false;

      function emit() {
        for (const fn of [...listeners]) {
          try {
            fn();
          } catch {
            // isolate subscriber errors
          }
        }
      }

      function setState(updater) {
        if (disposed) return;
        const next = typeof updater === 'function' ? updater(state) : { ...state, ...updater };
        if (next === state) return;
        state = next;
        emit();
      }

      function stopPoll(sessionId) {
        const timer = pollTimers.get(sessionId);
        if (timer) {
          clearTimeout(timer);
          pollTimers.delete(sessionId);
        }
      }

      function scheduleRefinePoll(sessionId, attempt = 0) {
        stopPoll(sessionId);
        if (disposed || !sessionId || attempt >= 28) return;
        const timer = setTimeout(() => {
          pollTimers.delete(sessionId);
          void fetchState(sessionId, { pollAttempt: attempt + 1 });
        }, 700);
        pollTimers.set(sessionId, timer);
      }

      async function fetchState(sessionId, { pollAttempt = 0 } = {}) {
        if (disposed) return;
        const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : '';
        try {
          const data = await apiGet(`api/prompt-dock/state${qs}`);
          if (disposed || !data?.ok) return;
          setState((prev) => {
            const nextSuggestions = { ...prev.suggestionsBySession };
            const nextGhostIdx = { ...prev.ghostIndexBySession };
            if (sessionId && data.suggestion) {
              const oldRev = prev.suggestionsBySession[sessionId]?.revision;
              nextSuggestions[sessionId] = data.suggestion;
              if (oldRev !== data.suggestion.revision) {
                nextGhostIdx[sessionId] = 0;
              }
            }
            const nextSettings = data.settings
              ? (() => {
                const merged = { ...FALLBACK_SETTINGS, ...data.settings };
                // Keep local UI overrides for fields not yet persisted by an older un-restarted Host process
                for (const [k, v] of Object.entries(localUiOverrides)) {
                  if (!(k in data.settings)) merged[k] = v;
                }
                return merged;
              })()
              : prev.settings;
            return {
              ...prev,
              loaded: true,
              dataDir: data.dataDir || prev.dataDir,
              presets: Array.isArray(data.presets?.items) ? data.presets.items : prev.presets,
              settings: nextSettings,
              suggestionsBySession: nextSuggestions,
              ghostIndexBySession: nextGhostIdx,
              error: '',
            };
          });
          if (sessionId && data.suggestion?.refining) {
            scheduleRefinePoll(sessionId, pollAttempt);
          } else if (sessionId) {
            stopPoll(sessionId);
          }
        } catch (err) {
          setState((prev) => ({ ...prev, error: String(err?.message || err) }));
        }
      }

      async function refreshSuggestions(sessionId, mode) {
        if (disposed || !sessionId) return;
        setState((prev) => ({
          ...prev,
          busySessions: { ...prev.busySessions, [sessionId]: true },
          dismissedRevisionBySession: { ...prev.dismissedRevisionBySession, [sessionId]: -1 },
        }));
        try {
          const data = await apiPost('api/prompt-dock/refresh', { sessionId, ...(mode ? { mode } : {}) });
          if (disposed) return;
          setState((prev) => ({
            ...prev,
            busySessions: { ...prev.busySessions, [sessionId]: false },
            suggestionsBySession: data.suggestion
              ? { ...prev.suggestionsBySession, [sessionId]: data.suggestion }
              : prev.suggestionsBySession,
            ghostIndexBySession: { ...prev.ghostIndexBySession, [sessionId]: 0 },
            error: '',
          }));
          if (data.suggestion?.refining) {
            scheduleRefinePoll(sessionId, 0);
          }
        } catch (err) {
          setState((prev) => ({
            ...prev,
            busySessions: { ...prev.busySessions, [sessionId]: false },
            error: String(err?.message || err),
          }));
        }
      }

      async function savePresets(items) {
        try {
          const data = await apiPost('api/prompt-dock/presets', { items });
          setState((prev) => ({
            ...prev,
            presets: Array.isArray(data.presets?.items) ? data.presets.items : prev.presets,
            error: '',
          }));
          return data.presets;
        } catch (err) {
          setState((prev) => ({ ...prev, error: String(err?.message || err) }));
          throw err;
        }
      }

      async function resetPresets() {
        try {
          const data = await apiPost('api/prompt-dock/presets', { reset: true });
          setState((prev) => ({
            ...prev,
            presets: Array.isArray(data.presets?.items) ? data.presets.items : prev.presets,
            error: '',
          }));
          return data.presets;
        } catch (err) {
          setState((prev) => ({ ...prev, error: String(err?.message || err) }));
          throw err;
        }
      }

      async function saveSettings(patch) {
        const cleanPatch = patch && typeof patch === 'object' ? patch : {};
        for (const k of LOCAL_UI_KEYS) {
          if (k in cleanPatch) localUiOverrides[k] = cleanPatch[k];
        }
        writeLocalUiPrefs(cleanPatch);
        // Optimistic 0ms UI update so collapse/expand & toggles respond instantaneously even if Host is slow or stale
        setState((prev) => ({
          ...prev,
          settings: { ...prev.settings, ...cleanPatch },
          error: '',
        }));
        try {
          const data = await apiPost('api/prompt-dock/settings', cleanPatch);
          const serverSettings = data?.settings && typeof data.settings === 'object' ? data.settings : null;
          if (serverSettings) {
            const merged = { ...FALLBACK_SETTINGS, ...serverSettings };
            for (const [k, v] of Object.entries(cleanPatch)) {
              if (!(k in serverSettings)) merged[k] = v;
            }
            for (const [k, v] of Object.entries(localUiOverrides)) {
              if (!(k in serverSettings)) merged[k] = v;
            }
            setState((prev) => ({ ...prev, settings: merged, error: '' }));
            return merged;
          }
          return state.settings;
        } catch (err) {
          setState((prev) => ({ ...prev, error: String(err?.message || err) }));
          return state.settings;
        }
      }

      function markFreshPreset(id) {
        if (freshTimer) clearTimeout(freshTimer);
        setState((prev) => ({ ...prev, freshPresetId: String(id || '') }));
        freshTimer = setTimeout(() => {
          freshTimer = null;
          setState((prev) => (prev.freshPresetId === id ? { ...prev, freshPresetId: '' } : prev));
        }, 1600);
      }

      function dismissGhost(sessionId, revision) {
        setState((prev) => ({
          ...prev,
          dismissedRevisionBySession: { ...prev.dismissedRevisionBySession, [sessionId]: revision },
        }));
      }

      function cycleGhost(sessionId, delta, total) {
        if (!total || total <= 1) return;
        setState((prev) => {
          const cur = prev.ghostIndexBySession[sessionId] || 0;
          const next = (cur + delta + total) % total;
          return {
            ...prev,
            ghostIndexBySession: { ...prev.ghostIndexBySession, [sessionId]: next },
          };
        });
      }

      function setHoverPreview(sessionId, text, action = '') {
        if (!sessionId) return;
        const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
        const cleanAction = action === 'send' || action === 'fill' ? action : '';
        setState((prev) => {
          if (
            (prev.hoverPreviewBySession[sessionId] || '') === clean
            && (prev.hoverPreviewMetaBySession[sessionId] || '') === cleanAction
          ) {
            return prev;
          }
          return {
            ...prev,
            hoverPreviewBySession: { ...prev.hoverPreviewBySession, [sessionId]: clean },
            hoverPreviewMetaBySession: { ...prev.hoverPreviewMetaBySession, [sessionId]: clean ? cleanAction : '' },
          };
        });
      }

      function openModal(tab = 'presets', focusPresetId = '') {
        setState((prev) => ({
          ...prev,
          popoverOpen: false,
          modalOpen: true,
          modalTab: tab,
          focusPresetId: String(focusPresetId || ''),
        }));
      }

      function closeModal() {
        setState((prev) => ({ ...prev, modalOpen: false, focusPresetId: '' }));
      }

      function setPopoverOpen(open) {
        setState((prev) => ({
          ...prev,
          popoverOpen: typeof open === 'boolean' ? open : !prev.popoverOpen,
        }));
      }

      function toggleQuickAdd(open) {
        setState((prev) => ({
          ...prev,
          popoverOpen: false,
          quickAddOpen: typeof open === 'boolean' ? open : !prev.quickAddOpen,
        }));
      }

      function toggleInlineEdit(open) {
        setState((prev) => ({
          ...prev,
          inlineEditMode: typeof open === 'boolean' ? open : !prev.inlineEditMode,
        }));
      }

      function registerBottomDock(delta) {
        setState((prev) => ({
          ...prev,
          bottomDockCount: Math.max(0, prev.bottomDockCount + delta),
        }));
      }

      function dispose() {
        disposed = true;
        if (freshTimer) clearTimeout(freshTimer);
        for (const id of [...pollTimers.keys()]) stopPoll(id);
        listeners.clear();
      }

      return {
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        getSnapshot() {
          return state;
        },
        fetchState,
        refreshSuggestions,
        savePresets,
        resetPresets,
        saveSettings,
        markFreshPreset,
        dismissGhost,
        cycleGhost,
        setHoverPreview,
        openModal,
        closeModal,
        setPopoverOpen,
        toggleQuickAdd,
        toggleInlineEdit,
        registerBottomDock,
        dispose,
      };
    }

    function useDockState(store) {
      return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    }

    function getGhostCandidates(suggestion) {
      if (!suggestion) return [];
      const list = [];
      const seen = new Set();
      const push = (text) => {
        const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
        if (!clean) return;
        const key = clean.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        list.push(clean);
      };
      push(suggestion.ghost);
      if (Array.isArray(suggestion.options)) {
        for (const opt of suggestion.options) push(opt?.prompt);
      }
      return list;
    }

    function isPopupMenuOpen() {
      if (typeof document === 'undefined') return false;
      return document.querySelector('[data-composer-overlay] [role="listbox"], [role="listbox"][data-open="true"]') !== null;
    }

    function SwitchToggle({ checked, onChange, label }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          className: 'pdock-switch',
          onMouseDown: (e) => e.preventDefault(),
          onClick: (e) => {
            e.stopPropagation();
            onChange(!checked);
          },
        },
        h('span', { className: 'pdock-switch-knob' }),
      );
    }

    /* ── Slot 1: Inside Composer Ghost Text + Draft-Safe Whisper + Tab / Alt+1..4 Shortcuts ── */
    function createGhostOverlay(store) {
      return memo(function PromptDockGhostOverlay({ sessionId, useSession, useInput, inputActions }) {
        const dock = useDockState(store);
        const running = useSession ? Boolean(useSession((s) => s.running)) : false;
        const historyOpen = useSession ? Boolean(useSession((s) => s.openState === 'open')) : false;
        const draft = useInput ? String(useInput((s) => s.draft) ?? '') : '';
        const phase = useInput ? String(useInput((s) => s.phase) ?? 'plain') : 'plain';
        const attachmentCount = useInput ? (useInput((s) => s.attachmentIds)?.length ?? 0) : 0;

        const prevRunningRef = useRef(running);
        const anchorRef = useRef(null);
        const [geom, setGeom] = useState(null);
        const [heroDockEl, setHeroDockEl] = useState(null);

        useLayoutEffect(() => {
          const anchor = anchorRef.current;
          const card = anchor?.closest?.('[data-composer-card]');
          const dockNode = card?.parentElement?.querySelector?.(':scope > [data-composer-dock]') || null;
          setHeroDockEl((prev) => (prev === dockNode ? prev : dockNode));
        }, [sessionId, dock.bottomDockCount]);

        useEffect(() => {
          if (!sessionId) return;
          void store.fetchState(sessionId);
          const onFocus = () => { void store.fetchState(sessionId); };
          window.addEventListener('focus', onFocus);
          return () => window.removeEventListener('focus', onFocus);
        }, [sessionId, historyOpen]);

        useEffect(() => {
          const wasRunning = prevRunningRef.current;
          prevRunningRef.current = running;
          if (wasRunning && !running && sessionId) {
            void store.fetchState(sessionId);
          }
        }, [running, sessionId]);

        const suggestion = sessionId ? dock.suggestionsBySession[sessionId] : null;
        const options = Array.isArray(suggestion?.options) ? suggestion.options : [];
        const candidates = useMemo(() => getGhostCandidates(suggestion), [suggestion]);
        const ghostIdx = sessionId ? (dock.ghostIndexBySession[sessionId] || 0) : 0;
        const previewKey = sessionId || '__draft__';
        const hoveredPreview = dock.hoverPreviewBySession[previewKey] || '';
        const hoveredAction = dock.hoverPreviewMetaBySession[previewKey] || '';
        const baseGhost = candidates[ghostIdx % Math.max(1, candidates.length)] || '';
        const activeGhost = hoveredPreview || baseGhost;
        const isPreview = Boolean(hoveredPreview);
        const dismissedRev = sessionId ? dock.dismissedRevisionBySession[sessionId] : undefined;

        const composerEmpty = !running && phase === 'plain' && draft === '' && attachmentCount === 0;
        const visible = Boolean(
          (isPreview || dock.settings.showGhost)
          && !dock.settings.collapsed
          && composerEmpty
          && activeGhost
          && (isPreview || dismissedRev !== suggestion?.revision)
        );
        const showDraftWhisper = Boolean(
          !dock.settings.collapsed
          && !composerEmpty
          && hoveredPreview
        );

        useLayoutEffect(() => {
          const anchor = anchorRef.current;
          const card = anchor?.closest?.('[data-composer-card]');
          if (!card) return;

          if (!visible) {
            card.removeAttribute('data-prompt-dock-ghost');
            return;
          }

          card.setAttribute('data-prompt-dock-ghost', '1');
          const inputEl = card.querySelector('[data-composer-input]');
          if (!inputEl) return () => card.removeAttribute('data-prompt-dock-ghost');

          const findContainingBlock = (el, fallback) => {
            let cur = el?.parentElement || null;
            while (cur && cur !== document.body) {
              const pos = window.getComputedStyle(cur).position;
              if (pos && pos !== 'static') return cur;
              cur = cur.parentElement;
            }
            return fallback;
          };

          const measure = () => {
            const cardRect = card.getBoundingClientRect();
            const refEl = findContainingBlock(anchor, card);
            const refRect = refEl.getBoundingClientRect();
            const inputRect = inputEl.getBoundingClientRect();
            const cs = window.getComputedStyle(inputEl);
            const padTop = parseFloat(cs.paddingTop) || 4;
            const padLeft = parseFloat(cs.paddingLeft) || 14;
            const padRight = parseFloat(cs.paddingRight) || 12;
            const absLeft = inputRect.left + padLeft;
            const maxCardWidth = Math.max(48, cardRect.right - absLeft - 12);
            const rawWidth = Math.max(48, inputRect.width - padLeft - padRight);
            setGeom({
              top: inputRect.top - refRect.top + padTop,
              left: absLeft - refRect.left + 2,
              width: Math.max(48, Math.min(rawWidth, maxCardWidth) - 2),
              fontSize: cs.fontSize || '14px',
              lineHeight: cs.lineHeight || '24px',
              fontFamily: cs.fontFamily || 'inherit',
            });
          };

          measure();
          const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
          ro?.observe(card);
          ro?.observe(inputEl);
          return () => {
            ro?.disconnect();
            card.removeAttribute('data-prompt-dock-ghost');
          };
        }, [visible, activeGhost, sessionId]);

        useEffect(() => {
          if (!composerEmpty || dock.settings.collapsed || !inputActions) return;
          const anchor = anchorRef.current;
          const card = anchor?.closest?.('[data-composer-card]');
          const inputEl = card?.querySelector('[data-composer-input]');
          if (!inputEl) return;

          const onKeyDown = (e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (isPopupMenuOpen()) return;

            if (visible && e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              e.stopImmediatePropagation();
              applyPromptToComposer(inputActions, activeGhost, false);
              return;
            }
            if (visible && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === ']' || e.key === '[')) {
              if (candidates.length > 1) {
                e.preventDefault();
                e.stopImmediatePropagation();
                store.cycleGhost(sessionId, e.key === ']' ? 1 : -1, candidates.length);
              }
              return;
            }
            if (e.altKey && !e.ctrlKey && !e.metaKey && options.length > 0 && /^Digit[1-5]$/.test(e.code || '')) {
              const pickIdx = Number(e.code.slice(5)) - 1;
              const opt = options[pickIdx];
              if (opt?.prompt) {
                e.preventDefault();
                e.stopImmediatePropagation();
                const shouldSend = e.shiftKey ? true : dock.settings.choiceClickAction === 'send';
                applyPromptToComposer(inputActions, opt.prompt, shouldSend);
              }
              return;
            }
            if (visible && e.key === 'Escape' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
              if (suggestion?.revision !== undefined) {
                store.dismissGhost(sessionId, suggestion.revision);
              }
            }
          };

          inputEl.addEventListener('keydown', onKeyDown, true);
          return () => inputEl.removeEventListener('keydown', onKeyDown, true);
        }, [
          composerEmpty,
          dock.settings.collapsed,
          dock.settings.choiceClickAction,
          visible,
          activeGhost,
          candidates.length,
          options,
          inputActions,
          sessionId,
          suggestion?.revision,
        ]);

        const onAcceptClick = useCallback((e) => {
          e.preventDefault();
          e.stopPropagation();
          applyPromptToComposer(inputActions, activeGhost, e.ctrlKey || e.metaKey);
        }, [inputActions, activeGhost]);

        const onCycleClick = useCallback((e) => {
          e.preventDefault();
          e.stopPropagation();
          store.cycleGhost(sessionId, 1, candidates.length);
        }, [sessionId, candidates.length]);

        return h(
          Fragment,
          null,
          h('span', { ref: anchorRef, style: { display: 'none' }, 'data-prompt-dock-anchor': '1' }),
          showDraftWhisper
            ? h(
              'div',
              { className: 'pdock-draft-whisper', 'data-prompt-dock-draft-whisper': '1' },
              h('span', { className: 'pdock-draft-whisper-tag' }, hoveredAction === 'send' ? '直发' : '填入'),
              hoveredPreview,
            )
            : null,
          visible && geom
            ? h(
              'div',
              {
                className: 'pdock-ghost-layer',
                'data-prompt-dock-ghost-layer': '1',
                style: {
                  top: `${geom.top}px`,
                  left: `${geom.left}px`,
                  width: `${geom.width}px`,
                  fontSize: geom.fontSize,
                  lineHeight: geom.lineHeight,
                  fontFamily: geom.fontFamily,
                },
              },
              h('span', { className: 'pdock-ghost-text', 'data-preview': isPreview ? '1' : '0' }, activeGhost),
              h(
                'button',
                {
                  type: 'button',
                  className: 'pdock-ghost-kbd',
                  'data-preview-action': isPreview ? (hoveredAction || 'fill') : '',
                  title: activeGhost,
                  onMouseDown: (e) => e.preventDefault(),
                  onClick: onAcceptClick,
                },
                isPreview
                  ? (hoveredAction === 'send' ? '点击直发' : '点击填入')
                  : 'Tab',
              ),
              !isPreview && candidates.length > 1
                ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'pdock-ghost-cycle',
                    title: '换一条',
                    onMouseDown: (e) => e.preventDefault(),
                    onClick: onCycleClick,
                  },
                  h(Icon, { name: 'refresh', size: 11 }),
                  `${(ghostIdx % candidates.length) + 1}/${candidates.length}`,
                )
                : null,
            )
            : null,
          dock.bottomDockCount === 0
          && dock.settings.showPresets
          && !dock.settings.collapsed
          && heroDockEl
          && ReactDOM?.createPortal
            ? ReactDOM.createPortal(
              h(PresetsLip, { store, dock, sessionId, inputActions, mode: 'hero-bottom' }),
              heroDockEl,
            )
            : null,
          dock.modalOpen ? h(BubbleStudioSheet, { store, dock }) : null,
        );
      });
    }

    /* ── Shared Visual-Silence Tucked Vellum Footer Lip (Bottom Dock & Hero Screen) ── */
    function PresetsLip({ store, dock, sessionId, inputActions, mode }) {
      const [newLabel, setNewLabel] = useState('');
      const [newPrompt, setNewPrompt] = useState('');
      const [newAction, setNewAction] = useState(dock.settings.presetDefaultAction || 'fill');
      const [quickErr, setQuickErr] = useState('');
      const scrollRef = useRef(null);
      const labelInputRef = useRef(null);
      const previewKey = sessionId || '__draft__';

      useEffect(() => {
        if (!dock.quickAddOpen) setQuickErr('');
      }, [dock.quickAddOpen]);

      useEffect(() => () => {
        store.setHoverPreview(previewKey, '', '');
      }, [store, previewKey]);

      useEffect(() => {
        if (dock.quickAddOpen && labelInputRef.current) {
          try {
            labelInputRef.current.focus({ preventScroll: true });
          } catch {
            // ignore
          }
        }
      }, [dock.quickAddOpen]);

      useEffect(() => {
        const el = scrollRef.current;
        if (!el) return;
        const onWheel = (e) => {
          if (el.scrollWidth <= el.clientWidth) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            el.scrollLeft += e.deltaY;
          }
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
      }, [dock.presets.length, dock.settings.presetsCollapsed]);

      const handleQuickAdd = async (e) => {
        e.preventDefault();
        const prompt = (newPrompt || newLabel).trim();
        const label = (newLabel || prompt).trim();
        if (!prompt) return;
        setQuickErr('');
        const newId = `preset-${Date.now().toString(36)}`;
        const next = [
          {
            id: newId,
            label: label.slice(0, 48),
            prompt,
            action: newAction,
            category: '常用',
          },
          ...dock.presets,
        ];
        try {
          await store.savePresets(next);
          store.markFreshPreset(newId);
          setNewLabel('');
          setNewPrompt('');
          store.toggleQuickAdd(false);
          if (scrollRef.current) {
            scrollRef.current.scrollLeft = 0;
          }
        } catch {
          setQuickErr('保存失败，请检查 DSH 连接后重试');
        }
      };

      const isHeroBottom = mode === 'hero-bottom';
      const dataAttrs = isHeroBottom
        ? { 'data-prompt-dock-bottom': '1', 'data-hero-bottom': '1' }
        : { 'data-prompt-dock-bottom': '1' };

      /* Right-anchored in-place restore ear — stays right under cursor where user clicked ⌄! */
      if (dock.settings.presetsCollapsed) {
        return h(
          'div',
          {
            className: 'pdock-lip-shell',
            ...dataAttrs,
            'data-collapsed': '1',
          },
          h(
            'div',
            { className: 'pdock-lip-collapsed-row' },
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-lip-restore',
                'data-prompt-dock-restore-presets': '1',
                title: '展开常用词条',
                onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
                onClick: (e) => {
                  e.stopPropagation();
                  void store.saveSettings({ presetsCollapsed: false });
                },
              },
              h(Icon, { name: 'sparkle', size: 11 }),
              '常用词条',
              h(Icon, { name: 'chevronUp', size: 12 }),
            ),
          ),
        );
      }

      return h(
        'div',
        {
          className: 'pdock-lip-shell',
          ...dataAttrs,
          'data-collapsed': '0',
        },
        h(
          'div',
          { className: 'pdock-lip' },
          h(
            'button',
            {
              type: 'button',
              className: 'pdock-quiet-btn',
              'data-active': dock.quickAddOpen ? '1' : '0',
              'data-prompt-dock-quick-add-btn': '1',
              title: dock.quickAddOpen ? '收起' : '加个新词条',
              onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
              onClick: (e) => {
                e.stopPropagation();
                store.toggleQuickAdd();
              },
            },
            h(Icon, { name: dock.quickAddOpen ? 'close' : 'plus', size: 13 }),
          ),
          h('span', { className: 'pdock-lip-sep', 'aria-hidden': 'true' }),
          h(
            'div',
            { className: 'pdock-lip-scroll', ref: scrollRef },
            dock.presets.length > 0
              ? dock.presets.map((item, idx) => {
                const isSend = item.action === 'send';
                const cat = String(item.category || '');
                const ink = /验收|测试|复核|挑刺/.test(cat)
                  ? 'ink2'
                  : /协作|方案|交接/.test(cat)
                    ? 'ink3'
                    : MORANDI_INKS[idx % MORANDI_INKS.length];
                return h(
                  'button',
                  {
                    key: item.id,
                    type: 'button',
                    className: 'pdock-lip-item',
                    'data-action': isSend ? 'send' : 'fill',
                    'data-ink': ink,
                    'data-fresh': dock.freshPresetId === item.id ? '1' : '0',
                    title: `${item.prompt}\n${isSend ? '点击直发 · Shift+点击仅填入' : '点击填入 · Ctrl+点击直发'} · 右键编辑`,
                    onMouseEnter: () => {
                      store.setHoverPreview(previewKey, item.prompt, isSend ? 'send' : 'fill');
                    },
                    onMouseLeave: () => {
                      store.setHoverPreview(previewKey, '', '');
                    },
                    onContextMenu: (e) => {
                      e.preventDefault();
                      store.openModal('presets', item.id);
                    },
                    onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
                    onClick: (e) => {
                      e.stopPropagation();
                      store.setHoverPreview(previewKey, '', '');
                      let shouldSend = isSend;
                      if (e.shiftKey) shouldSend = false;
                      else if (e.ctrlKey || e.metaKey) shouldSend = true;
                      applyPromptToComposer(inputActions, item.prompt, shouldSend);
                    },
                  },
                  h('span', { className: 'pdock-lip-dot', 'aria-hidden': 'true' }),
                  h('span', { className: 'pdock-lip-label' }, item.label),
                  isSend
                    ? h('span', { className: 'pdock-trail-arrow' }, h(Icon, { name: 'arrowNE', size: 10.5 }))
                    : null,
                );
              })
              : h('span', { className: 'pdock-lip-empty' }, '点左侧 + 添一条常用词条'),
          ),
          h('span', { className: 'pdock-lip-sep', 'aria-hidden': 'true' }),
          h(
            'div',
            { className: 'pdock-lip-end' },
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-quiet-btn',
                'data-prompt-dock-manage-btn': '1',
                title: '整理词条与偏好',
                onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
                onClick: (e) => {
                  e.stopPropagation();
                  store.openModal('presets');
                },
              },
              h(Icon, { name: 'dots', size: 13.5 }),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-quiet-btn',
                'data-prompt-dock-collapse-presets': '1',
                title: '收起常用词条',
                onMouseDown: (e) => { e.preventDefault(); e.stopPropagation(); },
                onClick: (e) => {
                  e.stopPropagation();
                  store.toggleQuickAdd(false);
                  void store.saveSettings({ presetsCollapsed: true });
                },
              },
              h(Icon, { name: 'chevronDown', size: 13 }),
            ),
          ),
        ),
        dock.quickAddOpen
          ? h(
            'form',
            {
              className: 'pdock-quick-composer',
              'data-prompt-dock-quick-add-form': '1',
              onSubmit: handleQuickAdd,
              onKeyDown: (e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  store.toggleQuickAdd(false);
                }
              },
            },
            h('input', {
              ref: labelInputRef,
              className: 'pdock-soft-input',
              style: { width: '118px' },
              placeholder: '词条名字',
              value: newLabel,
              onChange: (e) => setNewLabel(e.target.value),
            }),
            h('input', {
              className: 'pdock-soft-input',
              style: { flex: '1 1 180px' },
              placeholder: '实际要填入的话（可留空）',
              value: newPrompt,
              onChange: (e) => setNewPrompt(e.target.value),
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-mode-chip',
                'data-action': newAction,
                title: '切换点击填入或点击直发',
                onClick: () => setNewAction((a) => (a === 'send' ? 'fill' : 'send')),
              },
              h(Icon, { name: newAction === 'send' ? 'arrowNE' : 'pen', size: 11 }),
              newAction === 'send' ? '点击直发' : '点击填入',
            ),
            h(
              'button',
              { type: 'submit', className: 'pdock-pill-btn pdock-pill-btn-primary' },
              '加上',
            ),
            quickErr ? h('div', { className: 'pdock-quick-err', role: 'alert' }, quickErr) : null,
          )
          : null,
      );
    }

    /* ── Slot 2: Perfected M1 Peeking Vellum Paper Tabs (conversation.input.dock) ── */
    function createTavernChoicesBar(store) {
      return memo(function PromptDockChoicesBar({ sessionId, useSession, inputActions }) {
        const dock = useDockState(store);
        const running = useSession ? Boolean(useSession((s) => s.running)) : false;

        if (dock.settings.collapsed) return null;
        if (running) return null;

        const suggestion = sessionId ? dock.suggestionsBySession[sessionId] : null;
        const options = Array.isArray(suggestion?.options) ? suggestion.options : [];

        // Top slot is dedicated strictly to contextual "猜你想说" tabs; presets ALWAYS stay below the composer.
        if (options.length === 0) return null;
        if (!dock.settings.showChoices) return null;

        const isBusy = Boolean(sessionId && (dock.busySessions[sessionId] || suggestion?.refining));
        const defaultSend = dock.settings.choiceClickAction === 'send';
        const colorMode = dock.settings.tabColorMode === 'vivid' ? 'vivid' : 'quiet';

        /* Right-anchored in-place restore ear — stays right under cursor where user clicked ⌄! */
        if (dock.settings.choicesCollapsed) {
          return h(
            'div',
            {
              className: 'pdock-top-wrap',
              'data-prompt-dock-top': '1',
              'data-collapsed': '1',
              'data-color-mode': colorMode,
            },
            h(
              'div',
              { className: 'pdock-m1-collapsed-row' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'pdock-m1-tab',
                  'data-restore': '1',
                  'data-prompt-dock-restore-choices': '1',
                  title: '展开猜你想说书签',
                  onMouseDown: (e) => e.preventDefault(),
                  onClick: () => { void store.saveSettings({ choicesCollapsed: false }); },
                },
                h(Icon, { name: 'sparkle', size: 11.5 }),
                '猜你想说',
                h(Icon, { name: 'chevronUp', size: 12 }),
              ),
            ),
          );
        }

        return h(
          'div',
          {
            className: 'pdock-top-wrap',
            'data-prompt-dock-top': '1',
            'data-collapsed': '0',
            'data-color-mode': colorMode,
          },
          h(
            'div',
            { className: 'pdock-m1-rail' },
            options.map((opt, idx) =>
              h(
                'button',
                {
                  key: `${suggestion?.revision || 0}-${opt.id || idx}`,
                  type: 'button',
                  className: 'pdock-m1-tab',
                  'data-lead': idx === 0 ? '1' : '0',
                  'data-ink': getTabInkKey(opt.tag, idx),
                  style: { animationDelay: `${idx * 36}ms` },
                  title: `${opt.prompt}\n（${defaultSend ? '点击直发 · Shift+点击仅填入' : '点击填入 · Ctrl+点击直发'} · Alt+${idx + 1}）`,
                  onMouseEnter: () => store.setHoverPreview(sessionId, opt.prompt, defaultSend ? 'send' : 'fill'),
                  onMouseLeave: () => store.setHoverPreview(sessionId, '', ''),
                  onMouseDown: (e) => e.preventDefault(),
                  onClick: (e) => {
                    store.setHoverPreview(sessionId, '', '');
                    let shouldSend = defaultSend;
                    if (e.shiftKey) shouldSend = false;
                    else if (e.ctrlKey || e.metaKey) shouldSend = true;
                    applyPromptToComposer(inputActions, opt.prompt, shouldSend);
                  },
                },
                h('span', { className: 'pdock-m1-idx' }, String(idx + 1)),
                h('span', { className: 'pdock-m1-title' }, opt.title),
                h(
                  'span',
                  { className: 'pdock-m1-badge' },
                  defaultSend ? h(Fragment, null, '直发', h(Icon, { name: 'arrowNE', size: 10 })) : '填入',
                ),
              ),
            ),
            h(
              'div',
              { className: 'pdock-m1-util-group' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'pdock-quiet-btn',
                  disabled: isBusy,
                  title: suggestion?.refineNote ? `${suggestion.refineNote}（点击重试）` : '换一批',
                  onMouseDown: (e) => e.preventDefault(),
                  onClick: () => { void store.refreshSuggestions(sessionId); },
                },
                h(Icon, { name: 'refresh', size: 12, className: isBusy ? 'pdock-spin' : '' }),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'pdock-quiet-btn',
                  'data-prompt-dock-collapse-choices': '1',
                  title: '收起猜你想说',
                  onMouseDown: (e) => e.preventDefault(),
                  onClick: () => { void store.saveSettings({ choicesCollapsed: true }); },
                },
                h(Icon, { name: 'chevronDown', size: 13 }),
              ),
            ),
          ),
        );
      });
    }

    /* ── Concentric Zero-Admin Bubble Keepsake Sheet (WYSIWYG Wall + Auto-Save) ── */
    function BubbleStudioSheet({ store, dock }) {
      const [tab, setTab] = useState(dock.modalTab || 'presets');
      const [selectedId, setSelectedId] = useState(() => (
        dock.focusPresetId && dock.focusPresetId !== '__new__' ? dock.focusPresetId : ''
      ));
      const [dragId, setDragId] = useState('');
      const [newLabel, setNewLabel] = useState('');
      const [newPrompt, setNewPrompt] = useState('');
      const [newAction, setNewAction] = useState(() => dock.settings.presetDefaultAction || 'fill');
      const [editLabel, setEditLabel] = useState('');
      const [editPrompt, setEditPrompt] = useState('');
      const [editAction, setEditAction] = useState('fill');
      const [advOpen, setAdvOpen] = useState(false);
      const [advProvider, setAdvProvider] = useState(() => dock.settings.llmProvider || '');
      const [advModel, setAdvModel] = useState(() => dock.settings.llmModel || '');
      const [savedHint, setSavedHint] = useState('');
      const [savedHintKind, setSavedHintKind] = useState('ok');
      const savedTimerRef = useRef(null);
      const addLabelRef = useRef(null);

      const flashSaved = useCallback((text = '已保存', kind = 'ok') => {
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        setSavedHint(text);
        setSavedHintKind(kind);
        savedTimerRef.current = setTimeout(() => {
          savedTimerRef.current = null;
          setSavedHint('');
        }, kind === 'err' ? 2800 : 1400);
      }, []);

      useEffect(() => () => {
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      }, []);

      useEffect(() => {
        setTab(dock.modalTab || 'presets');
      }, [dock.modalTab]);

      useEffect(() => {
        if (dock.focusPresetId === '__new__' && addLabelRef.current) {
          try {
            addLabelRef.current.focus({ preventScroll: true });
          } catch {
            // ignore
          }
        } else if (dock.focusPresetId && dock.focusPresetId !== '__new__') {
          setSelectedId(dock.focusPresetId);
        }
      }, [dock.focusPresetId]);

      const selectedItem = useMemo(
        () => dock.presets.find((p) => p.id === selectedId) || null,
        [dock.presets, selectedId],
      );

      useEffect(() => {
        if (selectedItem) {
          setEditLabel(selectedItem.label || '');
          setEditPrompt(selectedItem.prompt || '');
          setEditAction(selectedItem.action || 'fill');
        }
      }, [selectedItem?.id]);

      useEffect(() => {
        const onKey = (e) => {
          if (e.key === 'Escape') store.closeModal();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [store]);

      const handleCreateBubble = async (e) => {
        if (e) e.preventDefault();
        const prompt = (newPrompt || newLabel).trim();
        const label = (newLabel || prompt).trim();
        if (!prompt) return;
        const id = `preset-${Date.now().toString(36)}`;
        const created = {
          id,
          label: label.slice(0, 48),
          prompt,
          action: newAction,
          category: '常用',
        };
        try {
          await store.savePresets([created, ...dock.presets]);
          store.markFreshPreset(id);
          setNewLabel('');
          setNewPrompt('');
          setSelectedId('');
          flashSaved('已加上');
          if (addLabelRef.current) {
            try {
              addLabelRef.current.focus({ preventScroll: true });
            } catch {
              // ignore
            }
          }
        } catch {
          flashSaved('保存失败', 'err');
        }
      };

      const commitSelectedEdit = async (overrides = {}) => {
        if (!selectedItem) return;
        const nextLabel = String(overrides.label ?? editLabel).trim();
        const nextPrompt = String(overrides.prompt ?? editPrompt).trim();
        const nextAction = overrides.action ?? editAction;
        if (!nextPrompt && !nextLabel) return;
        const finalPrompt = nextPrompt || nextLabel;
        const finalLabel = (nextLabel || finalPrompt).slice(0, 48);
        const next = dock.presets.map((it) => (
          it.id === selectedItem.id
            ? { ...it, label: finalLabel, prompt: finalPrompt, action: nextAction }
            : it
        ));
        try {
          await store.savePresets(next);
          flashSaved();
        } catch {
          flashSaved('保存失败', 'err');
        }
      };

      const moveBubble = async (id, delta) => {
        const idx = dock.presets.findIndex((it) => it.id === id);
        const target = idx + delta;
        if (idx < 0 || target < 0 || target >= dock.presets.length) return;
        const next = [...dock.presets];
        const [moved] = next.splice(idx, 1);
        next.splice(target, 0, moved);
        try {
          await store.savePresets(next);
          flashSaved();
        } catch {
          flashSaved('保存失败', 'err');
        }
      };

      const reorderByDrop = async (fromId, toId) => {
        if (!fromId || !toId || fromId === toId) return;
        const fromIdx = dock.presets.findIndex((it) => it.id === fromId);
        const toIdx = dock.presets.findIndex((it) => it.id === toId);
        if (fromIdx < 0 || toIdx < 0) return;
        const next = [...dock.presets];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        try {
          await store.savePresets(next);
          flashSaved();
        } catch {
          flashSaved('保存失败', 'err');
        }
      };

      const deleteBubble = async (id) => {
        const next = dock.presets.filter((it) => it.id !== id);
        try {
          await store.savePresets(next);
          setSelectedId('');
          flashSaved('已删除');
        } catch {
          flashSaved('删除失败', 'err');
        }
      };

      const updatePref = async (patch) => {
        try {
          await store.saveSettings(patch);
          flashSaved(store.getSnapshot().error ? '已本地生效（未连后端）' : '已保存', store.getSnapshot().error ? 'err' : 'ok');
        } catch {
          flashSaved('保存失败', 'err');
        }
      };

      const handleResetDefaults = async () => {
        try {
          await store.resetPresets();
          setSelectedId('');
          flashSaved('已恢复默认');
        } catch {
          flashSaved('恢复失败', 'err');
        }
      };

      const selectedIdx = selectedItem ? dock.presets.findIndex((p) => p.id === selectedItem.id) : -1;

      const sheetNode = h(
        'div',
        {
          className: 'pdock-sheet-backdrop',
          onMouseDown: (e) => {
            if (e.target === e.currentTarget) store.closeModal();
          },
        },
        h(
          'div',
          {
            className: 'pdock-sheet',
            'data-prompt-dock-sheet': '1',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': '常用词条',
          },
          h(
            'div',
            { className: 'pdock-sheet-head' },
            h(
              'div',
              { className: 'pdock-sheet-brand' },
              h('h3', { className: 'pdock-sheet-title' }, '常用词条'),
              savedHint
                ? h(
                  'span',
                  { className: 'pdock-sheet-saved', 'data-kind': savedHintKind, role: savedHintKind === 'err' ? 'alert' : 'status' },
                  h(Icon, { name: savedHintKind === 'err' ? 'close' : 'check', size: 11 }),
                  savedHint,
                )
                : null,
            ),
            h(
              'div',
              { className: 'pdock-sheet-nav' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'pdock-sheet-nav-btn',
                  'data-active': tab === 'presets' ? '1' : '0',
                  onClick: () => setTab('presets'),
                },
                '词条',
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'pdock-sheet-nav-btn',
                  'data-active': tab === 'settings' ? '1' : '0',
                  onClick: () => setTab('settings'),
                },
                '偏好',
              ),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-sheet-close',
                title: '关闭',
                onClick: () => store.closeModal(),
              },
              h(Icon, { name: 'close', size: 13 }),
            ),
          ),
          tab === 'presets'
            ? h(
              'div',
              { className: 'pdock-sheet-body' },
              h(
                'form',
                {
                  className: 'pdock-creator-card',
                  'data-prompt-dock-modal-top-add': '1',
                  onSubmit: handleCreateBubble,
                },
                h(
                  'div',
                  { className: 'pdock-creator-row' },
                  h('input', {
                    ref: addLabelRef,
                    className: 'pdock-soft-input',
                    style: { flex: '1 1 130px' },
                    placeholder: '新词条名字，如：换个思路',
                    value: newLabel,
                    onChange: (e) => setNewLabel(e.target.value),
                  }),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'pdock-mode-chip',
                      'data-action': newAction,
                      title: '切换点击填入或点击直发',
                      onClick: () => setNewAction((a) => (a === 'send' ? 'fill' : 'send')),
                    },
                    h(Icon, { name: newAction === 'send' ? 'arrowNE' : 'pen', size: 11 }),
                    newAction === 'send' ? '点击直发' : '点击填入',
                  ),
                  h(
                    'button',
                    {
                      type: 'submit',
                      className: 'pdock-pill-btn pdock-pill-btn-primary',
                      'data-prompt-dock-modal-add-submit': '1',
                    },
                    h(Icon, { name: 'plus', size: 12 }),
                    '加上',
                  ),
                ),
                h('input', {
                  className: 'pdock-soft-input',
                  style: { width: '100%' },
                  placeholder: '要填入的话写这里（留空就按名字填）',
                  value: newPrompt,
                  onChange: (e) => setNewPrompt(e.target.value),
                }),
              ),
              h(
                'div',
                { className: 'pdock-bubble-wall', 'data-prompt-dock-bubble-wall': '1' },
                dock.presets.length === 0
                  ? h('div', { className: 'pdock-wall-empty' }, '还没有词条，在上面随手写一个吧')
                  : dock.presets.map((item) => {
                    const isSelected = item.id === selectedId;
                    const isSend = item.action === 'send';
                    return h(
                      'button',
                      {
                        key: item.id,
                        type: 'button',
                        draggable: true,
                        className: 'pdock-wall-chip',
                        'data-selected': isSelected ? '1' : '0',
                        'data-dragging': dragId === item.id ? '1' : '0',
                        title: item.prompt,
                        onDragStart: () => setDragId(item.id),
                        onDragOver: (e) => e.preventDefault(),
                        onDrop: (e) => {
                          e.preventDefault();
                          const from = dragId;
                          setDragId('');
                          void reorderByDrop(from, item.id);
                        },
                        onDragEnd: () => setDragId(''),
                        onClick: () => setSelectedId(isSelected ? '' : item.id),
                      },
                      h('span', null, item.label),
                      isSend ? h(Icon, { name: 'arrowNE', size: 10.5 }) : null,
                    );
                  }),
              ),
              selectedItem
                ? h(
                  'div',
                  { className: 'pdock-bubble-detail', 'data-prompt-dock-bubble-detail': '1' },
                  h(
                    'div',
                    { className: 'pdock-creator-row' },
                    h('input', {
                      className: 'pdock-soft-input',
                      style: { flex: '1 1 140px' },
                      placeholder: '词条名字',
                      value: editLabel,
                      onChange: (e) => setEditLabel(e.target.value),
                      onBlur: () => { void commitSelectedEdit(); },
                    }),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'pdock-mode-chip',
                        'data-action': editAction,
                        onClick: () => {
                          const nextAction = editAction === 'send' ? 'fill' : 'send';
                          setEditAction(nextAction);
                          void commitSelectedEdit({ action: nextAction });
                        },
                      },
                      h(Icon, { name: editAction === 'send' ? 'arrowNE' : 'pen', size: 11 }),
                      editAction === 'send' ? '点击直发' : '点击填入',
                    ),
                  ),
                  h('textarea', {
                    className: 'pdock-soft-textarea',
                    placeholder: '实际要填入的话…',
                    value: editPrompt,
                    onChange: (e) => setEditPrompt(e.target.value),
                    onBlur: () => { void commitSelectedEdit(); },
                  }),
                  h(
                    'div',
                    { className: 'pdock-detail-actions' },
                    h(
                      'div',
                      { style: { display: 'inline-flex', alignItems: 'center', gap: '4px' } },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'pdock-pill-btn pdock-pill-btn-ghost',
                          disabled: selectedIdx <= 0,
                          onClick: () => { void moveBubble(selectedItem.id, -1); },
                        },
                        h(Icon, { name: 'chevronLeft', size: 13 }),
                        '前移',
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'pdock-pill-btn pdock-pill-btn-ghost',
                          disabled: selectedIdx < 0 || selectedIdx >= dock.presets.length - 1,
                          onClick: () => { void moveBubble(selectedItem.id, 1); },
                        },
                        '后移',
                        h(Icon, { name: 'chevronRight', size: 13 }),
                      ),
                    ),
                    h(
                      'div',
                      { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'pdock-pill-btn pdock-pill-btn-ghost pdock-pill-btn-danger',
                          onClick: () => { void deleteBubble(selectedItem.id); },
                        },
                        h(Icon, { name: 'trash', size: 12 }),
                        '删掉',
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'pdock-pill-btn pdock-pill-btn-primary',
                          style: { height: '27px', padding: '0 12px', fontSize: '12px' },
                          onClick: async () => {
                            await commitSelectedEdit();
                            setSelectedId('');
                          },
                        },
                        '完成',
                      ),
                    ),
                  ),
                )
                : null,
            )
            : h(
              'div',
              { className: 'pdock-sheet-body' },
              h(
                'div',
                { className: 'pdock-pref-group' },
                h(
                  'div',
                  { className: 'pdock-pref-item' },
                  h('div', null,
                    h('div', { className: 'pdock-pref-label' }, '猜你想说'),
                    h('div', { className: 'pdock-pref-sub' }, '输入框上方的探头书签'),
                  ),
                  h(SwitchToggle, {
                    label: '猜你想说',
                    checked: Boolean(dock.settings.showChoices),
                    onChange: (v) => { void updatePref({ showChoices: v, ...(v ? { collapsed: false, choicesCollapsed: false } : {}) }); },
                  }),
                ),
                h(
                  'div',
                  { className: 'pdock-pref-item' },
                  h('div', null,
                    h('div', { className: 'pdock-pref-label' }, '常用词条'),
                    h('div', { className: 'pdock-pref-sub' }, '输入框底沿的静谧常用条'),
                  ),
                  h(SwitchToggle, {
                    label: '常用词条',
                    checked: Boolean(dock.settings.showPresets),
                    onChange: (v) => { void updatePref({ showPresets: v, ...(v ? { collapsed: false, presetsCollapsed: false } : {}) }); },
                  }),
                ),
                h(
                  'div',
                  { className: 'pdock-pref-item' },
                  h('div', null,
                    h('div', { className: 'pdock-pref-label' }, '框内灰字'),
                    h('div', { className: 'pdock-pref-sub' }, '按 Tab 上屏的下一句提示'),
                  ),
                  h(SwitchToggle, {
                    label: '框内灰字',
                    checked: Boolean(dock.settings.showGhost),
                    onChange: (v) => { void updatePref({ showGhost: v, ...(v ? { collapsed: false } : {}) }); },
                  }),
                ),
              ),
              h(
                'div',
                { className: 'pdock-pref-group' },
                h(
                  'div',
                  { className: 'pdock-pref-item' },
                  h('div', null, h('div', { className: 'pdock-pref-label' }, '点上方书签时')),
                  h(
                    'div',
                    { className: 'pdock-choice-pills' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'pdock-choice-pill-btn',
                        'data-active': dock.settings.choiceClickAction === 'fill' ? '1' : '0',
                        onClick: () => { void updatePref({ choiceClickAction: 'fill' }); },
                      },
                      '填入输入框',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'pdock-choice-pill-btn',
                        'data-active': dock.settings.choiceClickAction === 'send' ? '1' : '0',
                        onClick: () => { void updatePref({ choiceClickAction: 'send' }); },
                      },
                      '直接发出',
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'pdock-pref-item' },
                  h('div', null, h('div', { className: 'pdock-pref-label' }, '书签色标')),
                  h(
                    'div',
                    { className: 'pdock-choice-pills' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'pdock-choice-pill-btn',
                        'data-active': (dock.settings.tabColorMode || 'quiet') === 'quiet' ? '1' : '0',
                        onClick: () => { void updatePref({ tabColorMode: 'quiet' }); },
                      },
                      '悬停绽彩',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'pdock-choice-pill-btn',
                        'data-active': dock.settings.tabColorMode === 'vivid' ? '1' : '0',
                        onClick: () => { void updatePref({ tabColorMode: 'vivid' }); },
                      },
                      '常亮莫兰迪',
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'pdock-pref-item' },
                  h('div', null, h('div', { className: 'pdock-pref-label' }, '联想方式')),
                  h(
                    'div',
                    { className: 'pdock-choice-pills' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'pdock-choice-pill-btn',
                        'data-active': dock.settings.mode === 'hybrid' ? '1' : '0',
                        onClick: () => { void updatePref({ mode: 'hybrid' }); },
                      },
                      '智能联想',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'pdock-choice-pill-btn',
                        'data-active': dock.settings.mode === 'heuristic' ? '1' : '0',
                        onClick: () => { void updatePref({ mode: 'heuristic' }); },
                      },
                      '仅本地',
                    ),
                  ),
                ),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'pdock-adv-toggle',
                  onClick: () => setAdvOpen((v) => !v),
                },
                '高级',
                h(Icon, { name: advOpen ? 'chevronUp' : 'chevronDown', size: 12 }),
              ),
              advOpen
                ? h(
                  'div',
                  { className: 'pdock-adv-box' },
                  h('div', null, '指定联想模型（留空自动跟随当前对话）'),
                  h(
                    'div',
                    { className: 'pdock-creator-row' },
                    h('input', {
                      className: 'pdock-soft-input',
                      style: { flex: '1 1 120px' },
                      placeholder: 'provider',
                      value: advProvider,
                      onChange: (e) => setAdvProvider(e.target.value),
                      onBlur: () => { void updatePref({ llmProvider: advProvider, llmModel: advModel }); },
                    }),
                    h('input', {
                      className: 'pdock-soft-input',
                      style: { flex: '1 1 120px' },
                      placeholder: 'model',
                      value: advModel,
                      onChange: (e) => setAdvModel(e.target.value),
                      onBlur: () => { void updatePref({ llmProvider: advProvider, llmModel: advModel }); },
                    }),
                  ),
                  h(
                    'div',
                    { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginTop: '2px' } },
                    h(
                      'span',
                      { style: { fontSize: '11px', opacity: 0.72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: dock.dataDir || '' },
                      dock.dataDir ? `同步位置：${dock.dataDir}` : '',
                    ),
                    h(
                      'button',
                      { type: 'button', className: 'pdock-pill-btn pdock-pill-btn-ghost', onClick: handleResetDefaults },
                      '恢复默认词条',
                    ),
                  ),
                )
                : null,
            ),
        ),
      );

      if (typeof document === 'undefined' || !ReactDOM?.createPortal) return sheetNode;
      return ReactDOM.createPortal(sheetNode, document.body);
    }

    /* ── Slot 3: Below Composer Visual-Silence Tucked Lip (conversation.composer.dock) ── */
    function createPresetsDock(store) {
      return memo(function PromptDockPresetsBar({ sessionId, inputActions }) {
        const dock = useDockState(store);

        useLayoutEffect(() => {
          store.registerBottomDock(1);
          return () => store.registerBottomDock(-1);
        }, []);

        if (!dock.settings.showPresets || dock.settings.collapsed) return null;

        return h(PresetsLip, { store, dock, sessionId, inputActions, mode: 'bottom' });
      });
    }

    /* ── Slot 4: Circular Toolbar Trigger + Minimal Floating Popover (conversation.input.right) ── */
    function createToolbarButton(store) {
      return memo(function PromptDockToolbarButton({ sessionId }) {
        const dock = useDockState(store);
        const btnRef = useRef(null);
        const popRef = useRef(null);
        const [pos, setPos] = useState(null);

        const updatePos = useCallback(() => {
          if (typeof window === 'undefined' || !btnRef.current) return;
          const rect = btnRef.current.getBoundingClientRect();
          const popWidth = Math.min(232, window.innerWidth - 24);
          const left = Math.max(12, Math.min(rect.right - popWidth, window.innerWidth - popWidth - 12));
          const bottom = Math.max(12, window.innerHeight - rect.top + 10);
          setPos({ left, bottom });
        }, []);

        useLayoutEffect(() => {
          if (!dock.popoverOpen) return;
          updatePos();
          window.addEventListener('resize', updatePos);
          window.addEventListener('scroll', updatePos, true);
          return () => {
            window.removeEventListener('resize', updatePos);
            window.removeEventListener('scroll', updatePos, true);
          };
        }, [dock.popoverOpen, updatePos]);

        useEffect(() => {
          if (!dock.popoverOpen) return;
          const onPointerDown = (e) => {
            if (btnRef.current?.contains(e.target)) return;
            if (popRef.current?.contains(e.target)) return;
            store.setPopoverOpen(false);
          };
          const onKeyDown = (e) => {
            if (e.key === 'Escape') store.setPopoverOpen(false);
          };
          document.addEventListener('mousedown', onPointerDown, true);
          window.addEventListener('keydown', onKeyDown);
          return () => {
            document.removeEventListener('mousedown', onPointerDown, true);
            window.removeEventListener('keydown', onKeyDown);
          };
        }, [dock.popoverOpen]);

        const isAllCollapsed = Boolean(dock.settings.collapsed);
        const choicesVisible = !isAllCollapsed && dock.settings.showChoices && !dock.settings.choicesCollapsed;
        const presetsVisible = !isAllCollapsed && dock.settings.showPresets && !dock.settings.presetsCollapsed;
        const ghostVisible = !isAllCollapsed && dock.settings.showGhost;
        const anyActive = !isAllCollapsed && (choicesVisible || presetsVisible || ghostVisible);

        const toggleAll = () => {
          const nextCollapsed = !isAllCollapsed;
          void store.saveSettings({ collapsed: nextCollapsed });
          if (!nextCollapsed && sessionId) {
            void store.fetchState(sessionId);
          }
          store.setPopoverOpen(false);
        };

        const toggleChoicesSection = (enable) => {
          if (enable) {
            void store.saveSettings({ collapsed: false, showChoices: true, choicesCollapsed: false });
            if (sessionId) void store.fetchState(sessionId);
          } else {
            void store.saveSettings({ choicesCollapsed: true });
          }
        };

        const togglePresetsSection = (enable) => {
          if (enable) {
            void store.saveSettings({ collapsed: false, showPresets: true, presetsCollapsed: false });
          } else {
            store.toggleQuickAdd(false);
            void store.saveSettings({ presetsCollapsed: true });
          }
        };

        const toggleGhostSection = (enable) => {
          void store.saveSettings(enable ? { collapsed: false, showGhost: true } : { showGhost: false });
        };

        const popoverNode = dock.popoverOpen && pos
          ? h(
            'div',
            {
              ref: popRef,
              className: 'pdock-popover',
              'data-prompt-dock-popover': '1',
              role: 'dialog',
              'aria-label': '快捷续行控制',
              style: { left: `${pos.left}px`, bottom: `${pos.bottom}px` },
            },
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-popover-master',
                'data-collapsed': isAllCollapsed ? '1' : '0',
                'data-prompt-dock-toggle-all': '1',
                onMouseDown: (e) => e.preventDefault(),
                onClick: toggleAll,
              },
              h(Icon, { name: isAllCollapsed ? 'expandAll' : 'collapseAll', size: 13 }),
              isAllCollapsed ? '展开快捷续行' : '全部收起',
            ),
            h('div', { className: 'pdock-popover-sep' }),
            h(
              'div',
              { className: 'pdock-popover-row', onClick: () => toggleChoicesSection(!choicesVisible) },
              h('span', null, '猜你想说'),
              h(SwitchToggle, { label: '猜你想说', checked: choicesVisible, onChange: toggleChoicesSection }),
            ),
            h(
              'div',
              { className: 'pdock-popover-row', onClick: () => togglePresetsSection(!presetsVisible) },
              h('span', null, '常用词条'),
              h(SwitchToggle, { label: '常用词条', checked: presetsVisible, onChange: togglePresetsSection }),
            ),
            h(
              'div',
              { className: 'pdock-popover-row', onClick: () => toggleGhostSection(!ghostVisible) },
              h('span', null, '框内灰字'),
              h(SwitchToggle, { label: '框内灰字', checked: ghostVisible, onChange: toggleGhostSection }),
            ),
            h('div', { className: 'pdock-popover-sep' }),
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-popover-link',
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => {
                  void store.saveSettings({ collapsed: false, showPresets: true, presetsCollapsed: false });
                  store.toggleQuickAdd(true);
                },
              },
              h(Icon, { name: 'plus', size: 13 }),
              '加个新词条',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'pdock-popover-link',
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => store.openModal('presets'),
              },
              h(Icon, { name: 'dots', size: 13 }),
              '整理词条与偏好',
            ),
          )
          : null;

        return h(
          Fragment,
          null,
          h(
            'button',
            {
              ref: btnRef,
              type: 'button',
              className: 'pdock-toolbar-btn',
              'data-prompt-dock-toolbar-btn': '1',
              'data-active': anyActive ? '1' : '0',
              'data-open': dock.popoverOpen ? '1' : '0',
              title: isAllCollapsed ? '展开快捷续行' : '收起或调整快捷续行（Shift+点击一键全收）',
              onMouseDown: (e) => e.preventDefault(),
              onClick: (e) => {
                if (e.shiftKey) {
                  toggleAll();
                  return;
                }
                store.setPopoverOpen();
              },
            },
            h(Icon, { name: isAllCollapsed ? 'sparkleOff' : 'sparkle', size: 15 }),
          ),
          popoverNode && typeof document !== 'undefined' && ReactDOM?.createPortal
            ? ReactDOM.createPortal(popoverNode, document.body)
            : popoverNode,
        );
      });
    }

    const inject = ['slots'];

    function apply(ctx) {
      ensureStyleInjected();
      const store = createDockStore();

      const GhostOverlay = createGhostOverlay(store);
      const ChoicesBar = createTavernChoicesBar(store);
      const PresetsDock = createPresetsDock(store);
      const ToolbarButton = createToolbarButton(store);

      ctx.effect(() => () => {
        store.dispose();
        removeStyle();
      }, 'prompt-dock: client cleanup');

      ctx.slots.inject('conversation.input.overlay', () =>
        ctx.slots.register(
          { name: 'conversation.input.overlay', id: 'prompt-dock-ghost', order: 50 },
          GhostOverlay,
        ),
      );

      ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register(
          { name: 'conversation.input.dock', id: 'prompt-dock-choices', order: 90 },
          ChoicesBar,
        ),
      );

      ctx.slots.inject('conversation.composer.dock', () =>
        ctx.slots.register(
          { name: 'conversation.composer.dock', id: 'prompt-dock-presets', order: 50 },
          PresetsDock,
        ),
      );

      ctx.slots.inject('conversation.input.right', () =>
        ctx.slots.register(
          { name: 'conversation.input.right', id: 'prompt-dock-toggle', order: 50 },
          ToolbarButton,
        ),
      );
    }

    exports.inject = inject;
    exports.apply = apply;
    exports._internal = {
      createDockStore,
      getGhostCandidates,
      applyPromptToComposer,
    };
    return module.exports;
  },
});
