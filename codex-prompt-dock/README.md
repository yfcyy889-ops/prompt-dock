# codex-prompt-dock

Official-compliant Prompt Dock bridge for **OpenAI Codex** (Desktop & CLI), sharing `%USERPROFILE%\.prompt-dock\presets.json` with DSH, cc-haha, and Antigravity.

## What It Provides
1. **Non-Destructive Prompts & Skill Sync (`sync`)**:
   - Mirrors shared presets into `${CODEX_HOME}/prompts/pdock-*.md` and `${CODEX_HOME}/skills/prompt-dock-presets/SKILL.md`.
   - Strict safety boundary: ONLY creates/updates/cleans files carrying the `pdock-` prefix AND `<!-- managed-by: codex-prompt-dock -->` marker. Never touches user prompts or `auth.json`.
2. **Zero-Dependency Stdio MCP Server (`mcp`)**:
   - Exposes `prompt_dock_list_presets`, `prompt_dock_save_preset`, `prompt_dock_suggest_next`, and `prompt_dock_sync_codex`.
   - Register in Codex via:
     ```bash
     codex mcp add prompt-dock -- node /path/to/prompt-dock/codex-prompt-dock/mcp/server.mjs
     ```
3. **Loopback M1+D1 Companion UI (`companion`)**:
   - Bound strictly to `127.0.0.1` with a per-launch random session token and Host-header check.
   - Reads latest non-secret Codex session text to offer M1 branching choices and D1 shared preset chips.
