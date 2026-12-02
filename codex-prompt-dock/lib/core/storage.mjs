/**
 * Cross-platform shared JSON persistence for Prompt Dock.
 * Stores presets.json & settings.json in a single user-level directory
 * (%USERPROFILE%\.prompt-dock or $PROMPT_DOCK_DIR) using atomic write-rename
 * with Windows transient rename retries so DSH, cc-haha, Antigravity, and Codex
 * can safely share and live-sync the same quick presets.
 */

import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  DEFAULT_PRESETS,
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  normalizePresetsPayload,
  normalizeSettings,
} from './schema.mjs';

const TRANSIENT_RENAME_CODES = new Set(['EACCES', 'EBUSY', 'EPERM']);

export function resolveDataDir(explicitDir) {
  if (typeof explicitDir === 'string' && explicitDir.trim() !== '') {
    return resolve(explicitDir.trim());
  }
  const envDir = process.env.PROMPT_DOCK_DIR;
  if (typeof envDir === 'string' && envDir.trim() !== '') {
    return resolve(envDir.trim());
  }
  return join(homedir(), '.prompt-dock');
}

function sleepSync(ms) {
  const arr = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(arr, 0, 0, ms);
}

export function writeJsonAtomicSync(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomBytes(5).toString('hex')}.tmp`;
  const payload = `${JSON.stringify(data, null, 2)}\n`;
  try {
    writeFileSync(tempPath, payload, { encoding: 'utf8', flag: 'wx' });
    let delay = 20;
    for (let attempt = 0; ; attempt += 1) {
      try {
        renameSync(tempPath, filePath);
        return;
      } catch (err) {
        if (process.platform !== 'win32' || !TRANSIENT_RENAME_CODES.has(err?.code) || attempt >= 6) {
          throw err;
        }
        sleepSync(delay);
        delay = Math.min(delay * 2, 160);
      }
    }
  } catch (err) {
    try {
      rmSync(tempPath, { force: true });
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

function safeReadJson(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    const raw = readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function backupCorruptFileIfNeeded(filePath) {
  if (!existsSync(filePath)) return null;
  if (safeReadJson(filePath) !== null) return null;
  try {
    const bakPath = `${filePath}.corrupt-${Date.now()}-${randomBytes(3).toString('hex')}.bak`;
    copyFileSync(filePath, bakPath);
    return bakPath;
  } catch {
    return null;
  }
}

export class SharedPromptStore {
  constructor(explicitDir) {
    this.dir = resolveDataDir(explicitDir);
    this.presetsPath = join(this.dir, 'presets.json');
    this.settingsPath = join(this.dir, 'settings.json');
    this._presetsCache = null;
    this._presetsMtimeMs = -1;
    this._settingsCache = null;
    this._settingsMtimeMs = -1;
  }

  ensureInitialized() {
    mkdirSync(this.dir, { recursive: true });
    if (!existsSync(this.presetsPath)) {
      const initial = {
        schemaVersion: SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
        items: DEFAULT_PRESETS.map((item) => ({ ...item })),
      };
      writeJsonAtomicSync(this.presetsPath, initial);
    }
    if (!existsSync(this.settingsPath)) {
      writeJsonAtomicSync(this.settingsPath, { ...DEFAULT_SETTINGS });
    }
  }

  _fileMtimeMs(filePath) {
    try {
      return statSync(filePath).mtimeMs;
    } catch {
      return -1;
    }
  }

  getPresets() {
    this.ensureInitialized();
    const mtime = this._fileMtimeMs(this.presetsPath);
    if (this._presetsCache !== null && mtime === this._presetsMtimeMs) {
      return this._presetsCache;
    }
    const parsed = safeReadJson(this.presetsPath);
    const normalized = normalizePresetsPayload(parsed);
    this._presetsCache = normalized;
    this._presetsMtimeMs = mtime;
    return normalized;
  }

  savePresets(input) {
    this.ensureInitialized();
    backupCorruptFileIfNeeded(this.presetsPath);
    const normalized = normalizePresetsPayload({
      ...(Array.isArray(input) ? { items: input } : input),
      updatedAt: new Date().toISOString(),
    });
    writeJsonAtomicSync(this.presetsPath, normalized);
    this._presetsCache = normalized;
    this._presetsMtimeMs = this._fileMtimeMs(this.presetsPath);
    return normalized;
  }

  resetPresets() {
    return this.savePresets(DEFAULT_PRESETS.map((item) => ({ ...item })));
  }

  getSettings() {
    this.ensureInitialized();
    const mtime = this._fileMtimeMs(this.settingsPath);
    if (this._settingsCache !== null && mtime === this._settingsMtimeMs) {
      return this._settingsCache;
    }
    const parsed = safeReadJson(this.settingsPath);
    const normalized = normalizeSettings(parsed, DEFAULT_SETTINGS);
    this._settingsCache = normalized;
    this._settingsMtimeMs = mtime;
    return normalized;
  }

  saveSettings(patch) {
    const current = this.getSettings();
    backupCorruptFileIfNeeded(this.settingsPath);
    const merged = normalizeSettings({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) }, current);
    writeJsonAtomicSync(this.settingsPath, merged);
    this._settingsCache = merged;
    this._settingsMtimeMs = this._fileMtimeMs(this.settingsPath);
    return merged;
  }
}
