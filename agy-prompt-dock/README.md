# agy-prompt-dock

Official **Antigravity Plugin + MCP App (SEP-1865)** for Prompt Dock (`快捷续行`).

## Capabilities
- **Side Pane (`aux_pane`) & Global Sidebar (`global`)**: Opens cleanly alongside any Antigravity conversation without modifying Antigravity binaries or bypassing any host boundary.
- **Live Shared Presets**: Reads and atomically writes the exact same `%USERPROFILE%\.prompt-dock\presets.json` & `settings.json` used by DSH, cc-haha, and Codex.
- **Safe Attach ("填入") + Optional Send ("直发") + Copy**: Uses official MCP App capabilities (`ui/update-model-context` to attach a prompt pill to your next message, `ui/message` for direct send, and clipboard fallback in global view).
- **Contextual M1 "猜你想说"**: Optionally reads the latest turn from local Antigravity `transcript.jsonl` (strictly read-only, zero credentials accessed) to synthesize branching next-step prompts.

## Install
Copy or link this folder to `~/.gemini/config/plugins/agy-prompt-dock` (or run `scripts/install-agy.ps1`).
