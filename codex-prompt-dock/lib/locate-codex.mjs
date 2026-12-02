/**
 * Locate official OpenAI Codex Desktop executable without modifying any app files.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

export function isCodexDesktopExecutable(filePath, platform = process.platform) {
  if (!filePath || typeof filePath !== 'string') return false;
  const base = basename(filePath).toLowerCase();
  if (platform === 'win32') return base === 'chatgpt.exe' || base === 'codex.exe';
  if (platform === 'darwin') return base === 'codex' || base === 'chatgpt';
  return base === 'codex' || base === 'codex-desktop' || base === 'chatgpt';
}

export function candidateCodexPaths(env = process.env, platform = process.platform) {
  const list = [];
  if (platform === 'win32') {
    const localApp = env.LOCALAPPDATA || '';
    const progFiles = env.ProgramFiles || 'C:\\Program Files';
    if (localApp) list.push(join(localApp, 'Programs', 'Codex', 'Codex.exe'));
    list.push(join(progFiles, 'Codex', 'Codex.exe'));
  } else if (platform === 'darwin') {
    list.push('/Applications/Codex.app/Contents/MacOS/Codex');
  } else {
    list.push('/usr/local/bin/codex-desktop', '/opt/Codex/codex');
  }
  return list;
}

export function queryWindowsStoreCodexPath() {
  if (process.platform !== 'win32') return null;
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        '(Get-AppxPackage OpenAI.Codex | Select-Object -First 1).InstallLocation',
      ],
      { encoding: 'utf8', timeout: 6000, stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (!out) return null;
    // OpenAI.Codex Microsoft Store package ships its Electron renderer binary as app\ChatGPT.exe
    const storeMain = join(out, 'app', 'ChatGPT.exe');
    if (existsSync(storeMain)) return storeMain;
    const direct = join(out, 'app', 'Codex.exe');
    if (existsSync(direct)) return direct;
    const alt = join(out, 'Codex.exe');
    if (existsSync(alt)) return alt;
  } catch {
    // ignore Appx lookup failure
  }
  return null;
}

export function locateCodexDesktop({ explicit, env = process.env, platform = process.platform } = {}) {
  const candidates = [];
  if (explicit) candidates.push(resolve(explicit));
  if (env.CODEX_DESKTOP_EXE) candidates.push(resolve(env.CODEX_DESKTOP_EXE));

  const storeExe = platform === 'win32' ? queryWindowsStoreCodexPath() : null;
  if (storeExe) candidates.push(storeExe);

  candidates.push(...candidateCodexPaths(env, platform));

  const seen = new Set();
  for (const c of candidates) {
    const key = platform === 'win32' ? c.toLowerCase() : c;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isCodexDesktopExecutable(c, platform) && existsSync(c)) {
      return c;
    }
  }
  return null;
}
