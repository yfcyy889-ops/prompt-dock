#!/usr/bin/env node
/**
 * CLI entry for `codex-prompt-dock`.
 * Subcommands:
 *   desktop   [--cdp-port 9335] [--attach-only] [--launch-only] [--app <Codex.exe>] [--gui]
 *   sync      [--watch] [--codex-home <dir>] [--data-dir <dir>]
 *   mcp       [--codex-home <dir>] [--data-dir <dir>]
 *   companion [--port 3590] [--codex-home <dir>] [--data-dir <dir>]
 */

import { execFileSync } from 'node:child_process';
import { watch } from 'node:fs';
import { startCodexCompanionServer } from '../lib/companion.mjs';
import { DEFAULT_DREAM_SKIN_PORT, runCodexDesktopPromptDock } from '../lib/desktop-bridge.mjs';
import { resolveCodexHome, syncPresetsToCodex } from '../lib/sync-codex.mjs';
import { serveCodexStdio } from '../mcp/server.mjs';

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
const cmd = args[0] && !args[0].startsWith('-') ? args[0] : 'sync';
let codexHome;
let dataDir;
let watchMode = false;
let port = 3590;
let cdpPort = DEFAULT_DREAM_SKIN_PORT;
let attachOnly = false;
let launchOnly = false;
let explicitApp;
let userDataDir;
let guiMode = false;

for (let i = (args[0] === cmd ? 1 : 0); i < args.length; i += 1) {
  const a = args[i];
  if (a === '--codex-home' && args[i + 1]) codexHome = args[++i];
  else if (a === '--data-dir' && args[i + 1]) dataDir = args[++i];
  else if (a === '--watch' || a === '-w') watchMode = true;
  else if (a === '--port' && args[i + 1]) port = Number(args[++i]) || 3590;
  else if (a === '--cdp-port' && args[i + 1]) cdpPort = Number(args[++i]) || DEFAULT_DREAM_SKIN_PORT;
  else if (a === '--attach-only') attachOnly = true;
  else if (a === '--launch-only') launchOnly = true;
  else if (a === '--app' && args[i + 1]) explicitApp = args[++i];
  else if (a === '--user-data-dir' && args[i + 1]) userDataDir = args[++i];
  else if (a === '--gui') guiMode = true;
  else if (a === '--help' || a === '-h') {
    console.log([
      'codex-prompt-dock — Prompt Dock bridge & Desktop M1+D1 dock for OpenAI Codex',
      '',
      'Commands:',
      '  desktop                Attach to Codex Desktop (9335 Dream Skin or --remote-debugging-pipe) with M1+D1 composer dock',
      '  sync [--watch]         Sync ~/.prompt-dock/presets.json to CODEX_HOME/prompts/pdock-*.md & skill',
      '  mcp                    Run zero-dependency stdio MCP server for Codex',
      '  companion [--port N]   Start 127.0.0.1 token-protected M1+D1 companion UI',
      '',
      'Options:',
      '  --cdp-port <port>      Loopback CDP port to attach first (default: 9335 for CodexDreamSkin coexistence)',
      '  --attach-only          Only attach to an existing CDP port without launching Codex.exe',
      '  --launch-only          Always launch Codex.exe directly via --remote-debugging-pipe',
      '  --app <path>           Explicit path to Codex.exe',
      '  --user-data-dir <dir>  Dedicated Electron profile dir for pipe launch (default: %LOCALAPPDATA%\\prompt-dock\\codex-profile)',
      '  --codex-home <dir>     Override CODEX_HOME (default: $CODEX_HOME or ~/.codex)',
      '  --data-dir <dir>       Override shared Prompt Dock dir (default: ~/.prompt-dock)',
      '  --gui                  Show friendly Windows alert dialog if launch is blocked',
    ].join('\n'));
    process.exit(0);
  }
}

if (cmd === 'desktop') {
  const res = await runCodexDesktopPromptDock({
    cdpPort,
    attachOnly,
    launchOnly,
    app: explicitApp,
    dataDir,
    codexHome,
    userDataDir,
  });
  if (res.status === 'already-running') {
    const msg = 'Codex 快捷续行实例已在运行中。\n若想重新挂载，请先关闭当前 Codex 快捷续行窗口后重试。';
    console.error(`[codex-prompt-dock] ${msg}`);
    if (guiMode) showGuiAlert('Codex 快捷续行', msg);
    process.exit(2);
  }
  if (res.status !== 'closed') {
    const msg = res.message || `Codex Desktop 挂载结束（status=${res.status}）`;
    console.error(`[codex-prompt-dock] ${msg}`);
    if (guiMode) showGuiAlert('Codex 快捷续行', msg);
    process.exit(1);
  }
} else if (cmd === 'mcp') {
  serveCodexStdio({ dataDir, codexHome });
} else if (cmd === 'companion') {
  const inst = await startCodexCompanionServer({ port, dataDir, codexHome });
  console.log(`codex-prompt-dock companion: ${inst.url}`);
} else if (cmd === 'sync') {
  const runOnce = () => {
    const r = syncPresetsToCodex({ dataDir, codexHome });
    console.log(`[codex-prompt-dock] synced ${r.totalPresets} presets -> ${r.promptsDir} (written=${r.written.length}, removed=${r.removed.length})`);
    return r;
  };
  const initial = runOnce();
  if (watchMode) {
    console.log(`[codex-prompt-dock] watching ${initial.dataDir} (codexHome=${resolveCodexHome(codexHome)})...`);
    let debounce = null;
    watch(initial.dataDir, () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        debounce = null;
        try {
          runOnce();
        } catch (err) {
          console.error(`[codex-prompt-dock] sync error: ${err.message}`);
        }
      }, 250);
    });
  }
} else {
  console.error(`Unknown command: ${cmd}. Use --help.`);
  process.exit(1);
}
