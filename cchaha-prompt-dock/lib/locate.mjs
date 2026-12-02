/**
 * Locate the official cc-haha executable without modifying any of its files.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

const EXE_NAMES = {
  win32: 'Claude Code Haha.exe',
  darwin: 'Claude Code Haha',
  linux: 'claude-code-desktop',
};

export function isCcHahaExecutable(filePath, platform = process.platform) {
  const name = basename(String(filePath || ''));
  if (!name) return false;
  if (platform === 'win32') return name.toLowerCase() === EXE_NAMES.win32.toLowerCase();
  if (platform === 'darwin') return name === EXE_NAMES.darwin;
  return name === EXE_NAMES.linux || name.toLowerCase().startsWith('claude-code-haha');
}

export function candidatePaths(env = process.env, platform = process.platform) {
  if (platform === 'win32') {
    const roots = [
      env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'),
      env.ProgramFiles,
      env['ProgramFiles(x86)'],
      env.ProgramW6432,
    ].filter(Boolean);
    return roots.map((r) => join(r, 'Claude Code Haha', EXE_NAMES.win32));
  }
  if (platform === 'darwin') {
    return ['/Applications', join(homedir(), 'Applications')].map((r) =>
      join(r, 'Claude Code Haha.app', 'Contents', 'MacOS', EXE_NAMES.darwin),
    );
  }
  return [
    '/opt/Claude Code Haha/claude-code-desktop',
    '/usr/lib/claude-code-desktop/claude-code-desktop',
    '/usr/bin/claude-code-desktop',
  ];
}

export function parseRegistryInstallLocations(output) {
  const found = [];
  let inHaha = false;
  for (const line of String(output || '').split(/\r?\n/)) {
    if (/^HKEY_/i.test(line)) {
      inHaha = false;
      continue;
    }
    const m = /^\s+(\S+)\s+REG_\w+\s+(.*)$/.exec(line);
    if (!m) continue;
    if (m[1] === 'DisplayName') {
      inHaha = /^Claude Code Haha\b/i.test(m[2].trim());
    }
    if (inHaha && m[1] === 'InstallLocation' && m[2].trim()) {
      found.push(m[2].trim().replace(/^"|"$/g, ''));
    }
  }
  return found;
}

function queryWindowsRegistry() {
  const out = [];
  for (const hive of ['HKCU', 'HKLM']) {
    try {
      const text = execFileSync(
        'reg',
        ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall`, '/s', '/f', 'Claude Code Haha', '/d'],
        { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
      );
      for (const key of text.split(/\r?\n/).filter((l) => /^HKEY_/i.test(l))) {
        try {
          const values = execFileSync('reg', ['query', key], {
            encoding: 'utf8',
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'ignore'],
          });
          out.push(...parseRegistryInstallLocations(`${key}\n${values}`).map((dir) => join(dir, EXE_NAMES.win32)));
        } catch {
          // ignore disappeared key
        }
      }
    } catch {
      // ignore missing hive matches
    }
  }
  return out;
}

export function locateCcHaha({ explicit = null, env = process.env, platform = process.platform, execPath = process.execPath } = {}) {
  if (explicit) return existsSync(explicit) ? explicit : null;
  if (env.CC_HAHA_EXE && existsSync(env.CC_HAHA_EXE)) return env.CC_HAHA_EXE;
  if (env.ELECTRON_RUN_AS_NODE && isCcHahaExecutable(execPath, platform)) return execPath;
  const candidates = [...candidatePaths(env, platform), ...(platform === 'win32' ? queryWindowsRegistry() : [])];
  return candidates.find((p) => existsSync(p)) ?? null;
}
