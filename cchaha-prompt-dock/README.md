# cchaha-prompt-dock

Zero-modification Prompt Dock extension for [cc-haha](https://github.com/NanmiCoder/cc-haha) (verified on `v0.9.3` / Electron 42 / Chromium 148), delivering 1:1 visual and interaction parity with the DSH master UI (**M1 Peeking Vellum Tabs + Codex Ghost Text `Tab` + D1 Centered Adaptive Tactile Dock + Concentric Bubble Sheet**) while live-syncing `%USERPROFILE%\.prompt-dock\presets.json` with DSH and Codex.

## Security & Architecture
- **Zero disk modification**: Official `Claude Code Haha.exe` and `app.asar` are never patched or unpacked.
- **Zero open TCP ports**: Uses Electron's `--remote-debugging-pipe` over inherited `stdio[3/4]` pipes only.
- **Isolated Chromium world**: UI runs inside the `cc-haha-prompt-dock` isolated world (`window.self === window.top` only); host bridge validates every JSON message and never accepts filesystem paths or shell commands.
- **Theme & ProseMirror native**: Automatically inherits cc-haha's `--cc-*` CSS theme tokens, hides native `[data-composer-editor]::before` placeholders while Ghost Text is visible, and fills ProseMirror safely (default click = fill, `Ctrl+Click` = send).

## Quick Start
1. Fully quit any running cc-haha instance (including tray icon).
2. Launch directly:
   ```bash
   node cchaha-prompt-dock/bin/cchaha-prompt-dock.mjs
   ```
   Or create a silent one-click Windows Desktop shortcut (`cc-haha 快捷续行.lnk`):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcuts.ps1 -Target cchaha
   ```
   Optionally pass `--app "C:\path\to\Claude Code Haha.exe"` or set `CC_HAHA_EXE`.
