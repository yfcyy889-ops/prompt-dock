/**
 * Loopback-only (127.0.0.1) M1+D1 companion workbench for Codex Prompt Dock.
 * Security invariants:
 * - Binds strictly to 127.0.0.1 (never 0.0.0.0).
 * - Rejects non-loopback Host headers (DNS-rebinding defense).
 * - Requires a per-process random bearer token on all state-mutating POST routes.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { extractHeuristicSuggestions } from './core/heuristic.mjs';
import { SharedPromptStore } from './core/storage.mjs';
import { readLatestCodexTurn, syncPresetsToCodex } from './sync-codex.mjs';

const MAX_BODY_BYTES = 256 * 1024;

function tokensEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function isLoopbackHost(hostHeader) {
  const h = String(hostHeader || '').trim().toLowerCase();
  return /^127\.0\.0\.1(?::\d+)?$/.test(h) || /^localhost(?::\d+)?$/.test(h) || /^\[::1\](?::\d+)?$/.test(h);
}

function renderCompanionHtml(token) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Prompt Dock · Codex 伴侣工作台</title>
<style>
:root {
  --bg: #f6f7f9; --surface: #ffffff; --sub: #eef1f6; --ink: #141820; --muted: #5a6373;
  --border: rgba(15,23,42,0.1); --accent: #4176e6; --ink1: #4176e6; --ink2: #2f9e85; --ink3: #6c6ce5; --ink4: #d48c3e;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #151619; --surface: #23252a; --sub: #2e3138; --ink: #f0f2f7; --muted: #a0a8b7;
    --border: rgba(255,255,255,0.1); --accent: #7aaaff; --ink1: #7aaaff; --ink2: #58c7ac; --ink3: #9999f7; --ink4: #e4a965;
  }
}
* { box-sizing: border-box; }
body { margin: 0; padding: 18px 16px 36px; background: var(--bg); color: var(--ink); font: 13px/1.5 "PingFang SC","Microsoft YaHei",system-ui,sans-serif; }
.wrap { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.head h1 { margin: 0; font-size: 16px; }
.btn { height: 29px; padding: 0 12px; border-radius: 999px; border: 0.5px solid var(--border); background: var(--surface); color: var(--ink); cursor: pointer; font: 500 12px/1 inherit; }
.btn.primary { background: var(--accent); color: #fff; border-color: transparent; }
.card { background: var(--surface); border: 0.5px solid var(--border); border-radius: 18px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.sec { font-size: 12.5px; font-weight: 600; color: var(--muted); display: flex; justify-content: space-between; align-items: center; }
.m1-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
@media (max-width: 520px) { .m1-grid { grid-template-columns: 1fr; } }
.m1-tab {
  position: relative; text-align: left; padding: 11px 12px 11px 15px; border-radius: 13px;
  border: 0.5px solid var(--border); background: var(--sub); color: var(--ink); cursor: pointer;
  transition: transform 180ms ease, background 140ms ease;
}
.m1-tab::before { content: ''; position: absolute; left: 6px; top: 10px; bottom: 10px; width: 3px; border-radius: 999px; background: var(--dot, var(--ink1)); }
.m1-tab:hover { transform: translateY(-2px); background: var(--surface); border-color: color-mix(in srgb, var(--dot, var(--accent)) 45%, transparent); }
.m1-t { font-weight: 600; font-size: 13px; margin-bottom: 3px; }
.m1-p { font-size: 11.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.d1-wall { display: flex; flex-wrap: wrap; gap: 6px; }
.d1-chip {
  display: inline-flex; align-items: center; gap: 6px; height: 29px; padding: 0 11px;
  border-radius: 999px; border: 0.5px solid var(--border); background: var(--sub); color: var(--ink);
  font: 500 12px/1 inherit; cursor: pointer;
}
.d1-chip:hover { background: var(--surface); border-color: var(--accent); }
.dot { width: 4.5px; height: 4.5px; border-radius: 999px; background: var(--dot, var(--ink1)); }
.inp { height: 30px; padding: 0 10px; border-radius: 10px; border: 0.5px solid var(--border); background: var(--sub); color: var(--ink); font: 12px inherit; }
.toast { padding: 8px 12px; border-radius: 12px; background: rgba(16,185,129,0.14); color: #059669; font-size: 12px; font-weight: 500; }
.toast.err { background: rgba(239,68,68,0.14); color: #dc2626; }
</style>
</head>
<body>
<div class="wrap" id="app"></div>
<script>
(() => {
  const TOKEN = ${JSON.stringify(token)};
  let state = null;
  let toast = null;
  let timer = null;

  function showToast(text, kind = 'ok') {
    toast = { text, kind };
    clearTimeout(timer);
    timer = setTimeout(() => { toast = null; render(); }, 2000);
    render();
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    showToast('已复制，直接粘贴进 Codex 即可');
  }

  async function api(path, body) {
    const res = await fetch(path, body ? {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-pdock-token': TOKEN },
      body: JSON.stringify(body),
    } : { headers: { 'x-pdock-token': TOKEN } });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'request failed');
    return data;
  }

  function esc(s) { return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  function render() {
    const root = document.getElementById('app');
    if (!state) { root.innerHTML = '<div class="card">正在加载共享词条…</div>'; return; }
    const opts = state.suggestion?.options || [];
    const items = state.presets?.items || [];
    const dots = ['var(--ink1)', 'var(--ink2)', 'var(--ink3)', 'var(--ink4)'];
    root.innerHTML = \`
      <div class="head">
        <h1>✦ Prompt Dock · Codex 伴侣</h1>
        <div style="display:flex;gap:6px">
          <button class="btn" id="btnRefresh">↻ 刷新会话</button>
          <button class="btn primary" id="btnSync">同步到 Codex prompts</button>
        </div>
      </div>
      \${toast ? \`<div class="toast \${toast.kind === 'err' ? 'err' : ''}">\${esc(toast.text)}</div>\` : ''}
      <section class="card">
        <div class="sec"><span>M1 · 猜你想说（基于 Codex 最近会话）</span><span style="font-weight:400">点击即复制</span></div>
        <div class="m1-grid">
          \${opts.length === 0 ? '<div style="color:var(--muted);font-size:12px">未检测到 Codex 最近会话，聊完一轮后点「刷新会话」。</div>' : opts.map((o, i) => \`
            <button type="button" class="m1-tab" style="--dot:\${dots[i % 4]}" data-copy="\${esc(o.prompt)}">
              <div class="m1-t">\${i + 1}. \${esc(o.title)}</div>
              <div class="m1-p">\${esc(o.prompt)}</div>
            </button>
          \`).join('')}
        </div>
      </section>
      <section class="card">
        <div class="sec"><span>D1 · 跨端常用词条（与 DSH / cc-haha / Antigravity 同步）</span></div>
        <div class="d1-wall">
          \${items.map((it, i) => \`
            <button type="button" class="d1-chip" style="--dot:\${dots[i % 4]}" data-copy="\${esc(it.prompt)}" title="\${esc(it.prompt)}">
              <span class="dot"></span><span>\${esc(it.label)}</span>
            </button>
          \`).join('')}
        </div>
        <form id="addForm" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
          <input class="inp" id="lbl" style="width:120px" placeholder="新词条名字" />
          <input class="inp" id="prm" style="flex:1 1 200px" placeholder="实际内容（留空同名字）" />
          <button class="btn primary" type="submit">+ 加上并同步</button>
        </form>
      </section>
      <div style="font-size:11px;color:var(--muted)">共享目录：\${esc(state.dataDir)}</div>
    \`;
    root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copy(b.getAttribute('data-copy'))));
    root.querySelector('#btnRefresh')?.addEventListener('click', load);
    root.querySelector('#btnSync')?.addEventListener('click', async () => {
      try {
        const res = await api('/api/sync', {});
        showToast(\`已同步 \${res.sync.totalPresets} 条到 Codex prompts\`);
      } catch (e) { showToast('同步失败：' + e.message, 'err'); }
    });
    root.querySelector('#addForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const l = root.querySelector('#lbl').value.trim();
      const p = root.querySelector('#prm').value.trim() || l;
      if (!p) return;
      try {
        const created = { id: 'preset-' + Date.now().toString(36), label: (l || p).slice(0, 48), prompt: p, action: 'fill', category: '常用' };
        await api('/api/presets', { items: [created, ...items] });
        await load();
        showToast('已保存并同步到 Codex');
      } catch (err) { showToast('保存失败：' + err.message, 'err'); }
    });
  }

  async function load() {
    try { state = await api('/api/state'); render(); } catch (e) { showToast('加载失败：' + e.message, 'err'); }
  }
  load();
})();
</script>
</body>
</html>`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('payload_too_large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(Object.assign(new Error('invalid_json_object'), { status: 400 }));
        }
        return resolve(parsed);
      } catch {
        return reject(Object.assign(new Error('invalid_json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

export function startCodexCompanionServer({ port = 0, dataDir, codexHome, token = randomBytes(24).toString('base64url') } = {}) {
  const store = new SharedPromptStore(dataDir);
  store.ensureInitialized();

  const sendJson = (res, status, payload) => {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(JSON.stringify(payload));
  };

  const server = createServer(async (req, res) => {
    if (!isLoopbackHost(req.headers.host)) {
      sendJson(res, 403, { ok: false, error: 'forbidden_host' });
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const providedToken = req.headers['x-pdock-token'] || url.searchParams.get('token') || '';

    if (req.method === 'GET' && url.pathname === '/') {
      if (!tokensEqual(providedToken, token)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Forbidden: missing or invalid session token.');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(renderCompanionHtml(token));
      return;
    }

    if (!tokensEqual(providedToken, token)) {
      sendJson(res, 403, { ok: false, error: 'invalid_token' });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/state') {
      const presets = store.getPresets();
      const settings = store.getSettings();
      const turn = readLatestCodexTurn(codexHome);
      const suggestion = turn
        ? extractHeuristicSuggestions({
          sessionId: 'codex-latest',
          turn: 1,
          lastUserText: turn.lastUserText,
          lastAssistantText: turn.lastAssistantText,
          maxChoices: settings.maxChoices,
          revision: 1,
        })
        : null;
      sendJson(res, 200, { ok: true, dataDir: store.dir, presets, settings, suggestion });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/presets') {
      try {
        const body = await readJsonBody(req);
        const presets = store.savePresets(Array.isArray(body.items) ? body.items : body);
        const sync = syncPresetsToCodex({ dataDir: store.dir, codexHome });
        sendJson(res, 200, { ok: true, presets, sync });
      } catch (err) {
        sendJson(res, err.status || 500, { ok: false, error: String(err?.message || err) });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/sync') {
      try {
        const sync = syncPresetsToCodex({ dataDir: store.dir, codexHome });
        sendJson(res, 200, { ok: true, sync });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: String(err?.message || err) });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        server,
        port: boundPort,
        token,
        url: `http://127.0.0.1:${boundPort}/?token=${encodeURIComponent(token)}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}
