#!/usr/bin/env node
/**
 * Launch official cc-haha with Prompt Dock attached via `--remote-debugging-pipe`.
 * Does NOT modify any cc-haha files and opens ZERO network ports.
 */

import { launchCcHahaWithPromptDock } from '../lib/bridge.mjs';
import { locateCcHaha } from '../lib/locate.mjs';

const args = process.argv.slice(2);
let explicitApp = null;
let dataDir = undefined;
const passthrough = [];

for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--app' && args[i + 1]) {
    explicitApp = args[++i];
  } else if (a === '--data-dir' && args[i + 1]) {
    dataDir = args[++i];
  } else if (a === '--help' || a === '-h') {
    console.log([
      'cchaha-prompt-dock — Prompt Dock launcher for cc-haha (zero-modification)',
      '',
      'Usage: node bin/cchaha-prompt-dock.mjs [--app <path-to-Claude-Code-Haha.exe>] [--data-dir <dir>] [-- <cc-haha-args>]',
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
  console.error('[cchaha-prompt-dock] Could not locate "Claude Code Haha". Pass --app <path> or set CC_HAHA_EXE.');
  process.exit(1);
}

const result = await launchCcHahaWithPromptDock({ app, args: passthrough, dataDir });
if (result.status === 'already-running') {
  console.error('[cchaha-prompt-dock] cc-haha is already running. Please fully quit cc-haha (including tray icon) and launch again.');
  process.exit(2);
}
if (result.status !== 'closed') {
  console.error(`[cchaha-prompt-dock] Launch ended with status=${result.status}: ${result.message || ''}`);
  process.exit(1);
}
