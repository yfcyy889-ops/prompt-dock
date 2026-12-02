/**
 * Zero-dependency loopback-only WebSocket CDP client (Node 20+ native WebSocket).
 * Used when attaching harmoniously to an already-running Codex Desktop CDP port
 * (e.g. port 9335 opened by CodexDreamSkin) without restarting Codex.
 */

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export function validateLoopbackWsUrl(rawUrl, expectedPort) {
  let u;
  try {
    u = new URL(String(rawUrl || ''));
  } catch {
    throw new Error('Invalid CDP WebSocket URL');
  }
  if (u.protocol !== 'ws:' || !LOOPBACK_HOSTS.has(u.hostname)) {
    throw new Error('Rejected non-loopback CDP WebSocket URL');
  }
  if (expectedPort && Number(u.port) !== Number(expectedPort)) {
    throw new Error(`Rejected CDP WebSocket port mismatch (${u.port} !== ${expectedPort})`);
  }
  if (u.username || u.password || u.search || u.hash || !u.pathname.startsWith('/devtools/')) {
    throw new Error('Rejected unexpected CDP WebSocket URL shape');
  }
  return u.toString();
}

export async function probeLoopbackCdpPort(port, { timeoutMs = 1500 } = {}) {
  const numPort = Number(port);
  if (!Number.isInteger(numPort) || numPort < 1024 || numPort > 65535) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const [verRes, listRes] = await Promise.all([
      fetch(`http://127.0.0.1:${numPort}/json/version`, { signal: ctrl.signal }),
      fetch(`http://127.0.0.1:${numPort}/json/list`, { signal: ctrl.signal }),
    ]);
    if (!verRes.ok || !listRes.ok) return null;
    const version = await verRes.json();
    const targets = await listRes.json();
    if (!Array.isArray(targets)) return null;
    const codexPages = targets.filter(
      (t) => t?.type === 'page' && typeof t.webSocketDebuggerUrl === 'string' && String(t.url || '').startsWith('app://'),
    );
    const browserWs = typeof version?.webSocketDebuggerUrl === 'string'
      ? validateLoopbackWsUrl(version.webSocketDebuggerUrl, numPort)
      : null;
    return { port: numPort, version, targets, codexPages, browserWs };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class CdpWebSocket {
  constructor(wsUrl, { expectedPort, timeoutMs = 20000 } = {}) {
    this._url = validateLoopbackWsUrl(wsUrl, expectedPort);
    this._timeoutMs = timeoutMs;
    this._ws = null;
    this._nextId = 1;
    this._pending = new Map();
    this._listeners = new Set();
    this._closeListeners = [];
    this._closed = false;
  }

  get closed() {
    return this._closed;
  }

  open() {
    return new Promise((resolve, reject) => {
      if (typeof globalThis.WebSocket !== 'function') {
        reject(new Error('Global WebSocket unavailable; requires Node.js 22+'));
        return;
      }
      const ws = new globalThis.WebSocket(this._url);
      this._ws = ws;
      let opened = false;
      const timer = setTimeout(() => {
        if (!opened) {
          try { ws.close(); } catch {}
          reject(new Error('CDP WebSocket open timed out'));
        }
      }, this._timeoutMs);

      ws.addEventListener('open', () => {
        opened = true;
        clearTimeout(timer);
        resolve(this);
      });
      ws.addEventListener('message', (ev) => this._onMessage(ev.data));
      ws.addEventListener('close', () => this._handleClose());
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        if (!opened) reject(new Error('CDP WebSocket connection failed'));
        this._handleClose();
      });
    });
  }

  _onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (typeof msg.id === 'number') {
      const p = this._pending.get(msg.id);
      if (!p) return;
      this._pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message || 'failed'}`));
      else p.resolve(msg.result ?? {});
      return;
    }
    if (typeof msg.method === 'string') {
      const event = {
        method: msg.method,
        params: msg.params && typeof msg.params === 'object' ? msg.params : {},
        sessionId: typeof msg.sessionId === 'string' ? msg.sessionId : undefined,
      };
      for (const fn of [...this._listeners]) {
        try { fn(event); } catch {}
      }
    }
  }

  send(method, params = {}, sessionId = undefined) {
    if (this._closed || !this._ws || this._ws.readyState !== 1) {
      return Promise.reject(new Error(`${method}: websocket closed`));
    }
    const id = this._nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error(`${method}: timed out`));
      }, this._timeoutMs);
      this._pending.set(id, { resolve, reject, timer, method });
      try {
        this._ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(err);
      }
    });
  }

  on(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  onClose(listener) {
    if (this._closed) listener();
    else this._closeListeners.push(listener);
  }

  _handleClose() {
    if (this._closed) return;
    this._closed = true;
    for (const [, p] of this._pending) {
      clearTimeout(p.timer);
      p.reject(new Error(`${p.method}: websocket closed`));
    }
    this._pending.clear();
    for (const fn of this._closeListeners.splice(0)) {
      try { fn(); } catch {}
    }
  }

  close() {
    try { this._ws?.close(); } catch {}
    this._handleClose();
  }
}
