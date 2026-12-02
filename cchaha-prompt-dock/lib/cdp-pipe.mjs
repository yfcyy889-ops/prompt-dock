/**
 * Zero-port Chrome DevTools Protocol client over Electron's `--remote-debugging-pipe`
 * (fd 3 write / fd 4 read, NUL-byte delimited JSON frames).
 * No TCP port is opened on localhost, so no other local process or web page can attach.
 */

export class CdpPipeError extends Error {
  constructor(method, message) {
    super(`${method}: ${message}`);
    this.name = 'CdpPipeError';
  }
}

export class CdpPipe {
  constructor(outStream, inStream, { timeoutMs = 25000 } = {}) {
    this._out = outStream;
    this._in = inStream;
    this._timeoutMs = timeoutMs;
    this._nextId = 1;
    this._pending = new Map();
    this._listeners = new Set();
    this._closeListeners = [];
    this._chunks = [];
    this._closed = false;

    inStream.on('data', (chunk) => this._onData(chunk));
    inStream.on('end', () => this._handleClose());
    inStream.on('close', () => this._handleClose());
    inStream.on('error', () => this._handleClose());
    outStream.on('error', () => this._handleClose());
  }

  get closed() {
    return this._closed;
  }

  _onData(chunk) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    let start = 0;
    for (let i = buf.indexOf(0); i !== -1; i = buf.indexOf(0, start)) {
      this._chunks.push(buf.subarray(start, i));
      const frame = Buffer.concat(this._chunks).toString('utf8');
      this._chunks = [];
      start = i + 1;
      this._dispatch(frame);
    }
    if (start < buf.length) {
      this._chunks.push(buf.subarray(start));
    }
  }

  _dispatch(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (typeof msg.id === 'number') {
      const pending = this._pending.get(msg.id);
      if (!pending) return;
      this._pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.error) {
        pending.reject(new CdpPipeError(pending.method, String(msg.error.message || 'failed')));
      } else {
        pending.resolve(msg.result ?? {});
      }
      return;
    }
    if (typeof msg.method === 'string') {
      const event = {
        method: msg.method,
        params: msg.params && typeof msg.params === 'object' ? msg.params : {},
        sessionId: typeof msg.sessionId === 'string' ? msg.sessionId : undefined,
      };
      for (const listener of [...this._listeners]) {
        try {
          listener(event);
        } catch {
          // isolate listener errors
        }
      }
    }
  }

  send(method, params = {}, sessionId = undefined) {
    if (this._closed) {
      return Promise.reject(new CdpPipeError(method, 'pipe closed'));
    }
    const id = this._nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new CdpPipeError(method, 'timed out'));
      }, this._timeoutMs);
      this._pending.set(id, { resolve, reject, timer, method });
      try {
        this._out.write(`${JSON.stringify(payload)}\0`);
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(new CdpPipeError(method, String(err?.message || err)));
      }
    });
  }

  on(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  onClose(listener) {
    if (this._closed) {
      listener();
    } else {
      this._closeListeners.push(listener);
    }
  }

  _handleClose() {
    if (this._closed) return;
    this._closed = true;
    for (const [, pending] of this._pending) {
      clearTimeout(pending.timer);
      pending.reject(new CdpPipeError(pending.method, 'pipe closed'));
    }
    this._pending.clear();
    for (const fn of this._closeListeners.splice(0)) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  close() {
    try {
      this._out.end();
    } catch {
      // ignore
    }
    this._handleClose();
  }
}
