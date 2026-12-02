# cchaha-prompt-dock

Zero-modification Prompt Dock extension for [cc-haha](https://github.com/NanmiCoder/cc-haha) (0.7.3–0.7.8+), matching the DSH master UI (M1 Peeking Vellum Tabs + Codex Ghost Text + D1 Centered Adaptive Tactile Dock) and sharing `%USERPROFILE%\.prompt-dock\presets.json` live across DSH, cc-haha, Antigravity, and Codex.

## Security & Architecture
- **Zero disk modification**: Official `Claude Code Haha.exe` is never patched or unpacked.
- **Zero open TCP ports**: Uses Electron's `--remote-debugging-pipe` over inherited `stdio[3/4]` pipes only.
- **Isolated Chromium world**: UI runs in `cc-haha-prompt-dock` isolated world; host bridge validates every JSON message and never accepts filesystem paths or arbitrary shell commands.
- **Theme native**: Reads cc-haha's `--cc-*` CSS token contract automatically (works across all 6 built-in palettes and custom skins).

## Quick Start
1. Fully quit any running cc-haha instance (including tray icon).
2. Run:
   ```bash
   node cchaha-prompt-dock/bin/cchaha-prompt-dock.mjs
   ```
   Optionally pass `--app "C:\path\to\Claude Code Haha.exe"` or set `CC_HAHA_EXE`.
