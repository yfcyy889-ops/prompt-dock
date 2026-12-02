---
name: prompt-dock-companion
description: >-
  Open and manage the cross-platform Prompt Dock ("快捷续行") side-pane companion
  in Antigravity, sharing ~/.prompt-dock/presets.json with DSH, cc-haha, and Codex.
  Use when the user asks to open Prompt Dock, manage shared quick prompts, or get
  branching next-step prompt suggestions in the side pane.
---

# Prompt Dock Companion (Antigravity)

Use this skill when the user wants to open or use the **快捷续行 (Prompt Dock)** side pane inside Antigravity.

## Tools
- `agy-prompt-dock_dock:prompt_dock_open` — Opens or refreshes the interactive M1+D1 Prompt Dock panel in the side pane (`aux_pane`) or global sidebar (`global`).
- `agy-prompt-dock_dock:prompt_dock_suggest` — Reads the shared `~/.prompt-dock/presets.json` and produces contextual next-step choices from the latest turn or supplied snippet.

## Interaction Notes
- In the side pane (`aux_pane`), clicking a choice or preset attaches it safely to the user's next message (`updateModelContext`, equivalent to DSH's default「填入」), while the secondary action sends immediately (`sendMessage`) or copies to clipboard.
- Edits to presets write atomically to `%USERPROFILE%\.prompt-dock\presets.json` and sync automatically with DSH, cc-haha, and Codex.
