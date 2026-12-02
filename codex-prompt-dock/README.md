# codex-prompt-dock

Zero-modification Prompt Dock suite for **OpenAI Codex** (Desktop & CLI), sharing `%USERPROFILE%\.prompt-dock\presets.json` live with DSH and cc-haha.

## What It Provides
1. **Codex Desktop In-Composer M1+D1 Dock (`desktop`)**:
   - Injects 1:1 **M1 Peeking Vellum Tabs + Codex Ghost Text (`Tab`) + D1 Centered Adaptive Tactile Dock + Concentric Bubble Sheet** directly around Codex Desktop's composer inside an isolated Chromium world (`codex-prompt-dock`).
   - Dual-mode zero-conflict attach: automatically attaches over loopback WebSocket to an already-running `CodexDreamSkin` CDP port (`127.0.0.1:9335`) without restarting Codex, OR launches Microsoft Store `OpenAI.Codex` (`app\ChatGPT.exe`) directly over zero-port `--remote-debugging-pipe` with a dedicated `--user-data-dir` (preserving 100% of real `CODEX_HOME`).
   - Verified on Windows `OpenAI.Codex 26.1123` (ProseMirror `data-codex-composer`, native placeholder hiding, clean 6-chip layout).
   - Run via:
     ```bash
     node codex-prompt-dock/bin/codex-prompt-dock.mjs desktop
     ```
   - Or create a silent one-click Windows Desktop shortcut (`Codex 快捷续行.lnk`):
     ```powershell
     powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcuts.ps1 -Target codex
     ```
2. **Non-Destructive Prompts & Skill Sync (`sync`)**:
   - Mirrors shared presets into `${CODEX_HOME}/prompts/pdock-*.md` and `${CODEX_HOME}/skills/prompt-dock-presets/SKILL.md`.
   - Strict safety boundary: ONLY creates/updates/cleans files carrying both the `pdock-` prefix AND `<!-- managed-by: codex-prompt-dock -->` marker. Never touches user prompts or `auth.json`.
3. **Zero-Dependency Stdio MCP Server (`mcp`)**:
   - Exposes `prompt_dock_list_presets`, `prompt_dock_save_preset`, `prompt_dock_suggest_next`, and `prompt_dock_sync_codex`.
   - Register in Codex via:
     ```bash
     codex mcp add prompt-dock -- node /path/to/prompt-dock/codex-prompt-dock/mcp/server.mjs
     ```
4. **Loopback M1+D1 Companion UI (`companion`)**:
   - Bound strictly to `127.0.0.1` with a per-launch random session token (`403 Forbidden` without token) and Host-header check.
   - Reads latest non-secret Codex session text (skipping `guardian_review` internal threads) to offer a symmetric 2×2 M1 card grid and D1 shared preset chips.

   ![Codex Companion 2×2 Workbench](../docs/assets/codex-companion-2x2.png)
