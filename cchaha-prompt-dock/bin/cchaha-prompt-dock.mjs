#!/usr/bin/env node
/**
 * Launch official cc-haha with Prompt Dock attached via `--remote-debugging-pipe`.
 * Does NOT modify any cc-haha files and opens ZERO network ports.
 */

import { execFileSync } from 'node:child_process';
import { launchCcHahaWithPromptDock } from '../lib/bridge.mjs';
import { locateCcHaha } from '../lib/locate.mjs';

function showGuiAlert(title, message) {
  if (process.platform !== 'win32') return;
  try {
    const safeTitle = String(title).replace(/'/g, "''");
    const safeMsg = String(message).replace(/'/g, "''");
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-WindowStyle',
        'Hidden',
        '-Command',
        `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('${safeMsg}','${safeTitle}','OK','Information') | Out-Null`,
      ],
      { stdio: 'ignore', timeout: 30000 },
    );
  } catch {
    // ignore dialog failure
  }
}

const args = process.argv.slice(2);
let explicitApp = null;
let dataDir = undefined;
let guiMode = false;
const passthrough = [];

for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--app' && args[i + 1]) {
    explicitApp = args[++i];
  } else if (a === '--data-dir' && args[i + 1]) {
    dataDir = args[++i];
  } else if (a === '--gui') {
    guiMode = true;
  } else if (a === '--help' || a === '-h') {
    console.log([
      'cchaha-prompt-dock — Prompt Dock launcher for cc-haha (zero-modification)',
      '',
      'Usage: node bin/cchaha-prompt-dock.mjs [--app <path-to-Claude-Code-Haha.exe>] [--data-dir <dir>] [--gui] [-- <cc-haha-args>]',
      '',
      'Shares presets & settings with DSH, Antigravity, and Codex in %USERPROFILE%\\.prompt-dock (or PROMPT_DOCK_DIR).',
    ].join('\n'));
    process.exit(0);
  } else if (a === '--') {
    passthrough.push(...args.slice(i + 1));
    break;
  } else {
    passthrough.push(a);
  }
}

const app = locateCcHaha({ explicit: explicitApp });
if (!app) {
  const msg = '未找到本机 "Claude Code Haha.exe"，请先安装 cc-haha 或通过 --app 指定路径。';
  console.error(`[cchaha-prompt-dock] ${msg}`);
  if (guiMode) showGuiAlert('cc-haha 快捷续行', msg);
  process.exit(1);
}

const result = await launchCcHahaWithPromptDock({ app, args: passthrough, dataDir });
if (result.status === 'already-running') {
  const msg = 'cc-haha 正在运行中。\n请先从右下角托盘完全退出 cc-haha，再双击「cc-haha 快捷续行」打开。';
  console.error('[cchaha-prompt-dock] cc-haha is already running. Please fully quit cc-haha (including tray icon) and launch again.');
  if (guiMode) showGuiAlert('cc-haha 快捷续行', msg);
  process.exit(2);
}
if (result.status !== 'closed') {
  const msg = `启动失败（status=${result.status}）：${result.message || ''}`;
  console.error(`[cchaha-prompt-dock] ${msg}`);
  if (guiMode) showGuiAlert('cc-haha 快捷续行', msg);
  process.exit(1);
}
