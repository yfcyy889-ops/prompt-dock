#!/usr/bin/env node
/**
 * CLI entry for `codex-prompt-dock`.
 * Subcommands:
 *   sync [--watch] [--codex-home <dir>] [--data-dir <dir>]
 *   mcp  [--codex-home <dir>] [--data-dir <dir>]
 *   companion [--port 3590] [--codex-home <dir>] [--data-dir <dir>]
 */

import { watch } from 'node:fs';
import { startCodexCompanionServer } from '../lib/companion.mjs';
import { resolveCodexHome, syncPresetsToCodex } from '../lib/sync-codex.mjs';
import { serveCodexStdio } from '../mcp/server.mjs';

const args = process.argv.slice(2);
const cmd = args[0] && !args[0].startsWith('-') ? args[0] : 'sync';
let codexHome;
let dataDir;
let watchMode = false;
let port = 3590;

for (let i = (args[0] === cmd ? 1 : 0); i < args.length; i += 1) {
  const a = args[i];
  if (a === '--codex-home' && args[i + 1]) codexHome = args[++i];
  else if (a === '--data-dir' && args[i + 1]) dataDir = args[++i];
  else if (a === '--watch' || a === '-w') watchMode = true;
  else if (a === '--port' && args[i + 1]) port = Number(args[++i]) || 3590;
  else if (a === '--help' || a === '-h') {
    console.log([
      'codex-prompt-dock — Prompt Dock bridge for OpenAI Codex',
      '',
      'Commands:',
      '  sync [--watch]         Sync ~/.prompt-dock/presets.json to CODEX_HOME/prompts/pdock-*.md & skill',
      '  mcp                    Run zero-dependency stdio MCP server for Codex',
      '  companion [--port N]   Start 127.0.0.1 token-protected M1+D1 companion UI',
      '',
      'Options:',
      '  --codex-home <dir>     Override CODEX_HOME (default: $CODEX_HOME or ~/.codex)',
      '  --data-dir <dir>       Override shared Prompt Dock dir (default: ~/.prompt-dock)',
    ].join('\n'));
    process.exit(0);
  }
}

if (cmd === 'mcp') {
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
