# dsh-prompt-dock

DeepSeek Harness（DSH Desktop & Web）官方 Cordis 四槽位「输入栏快捷续行」插件，与 `cchaha-prompt-dock`、`codex-prompt-dock` 实时共用 `~/.prompt-dock/presets.json`。

## 功能亮点

- **上方 M1 手账探头书签（「猜你想说」）**：根据本轮回复自动给出 2–4 条续行/排障/验收/换方案分支，悬停微浮并联动框内预览，支持 `Alt+1~4` 快捷填入；遇到 `maid-atelier` 女仆皮肤蝴蝶结装饰时自动切为净空浮签避让。
- **框内 Codex 式灰字推荐**：空框自动浮现首推续行灰字，按 `Tab` 实体化填入，`Alt+]` / `Alt+[` 切换候选，`Esc` 临时隐藏。
- **下方 D1 居中灵动底岛（「常用词条」）**：内置 6 条高频词条，默认安全填入（`Ctrl+点击` 直发，右键或 `···` 气泡纸单可自由增删改与单条设为直发），支持原地右对齐折叠成小耳。
- **混合模式（0ms + 异步精修）**：任务结束 0ms 瞬出本地启发式分支，后台可异步调用 DSH 已配置模型轻量精修（不写入聊天历史、不污染上下文）。

## 安装方式

- **DSH 远程直装**：在 DSH 插件市场 / 安装源填入：
  ```text
  github:yfcyy889-ops/prompt-dock#path:/dsh-prompt-dock
  ```
- **本地脚本安装**（仓库根目录执行）：
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\install-dsh.ps1 -Profile both -Link
  ```

## 测试

```bash
npm run test:dsh
```
