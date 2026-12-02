# Prompt Dock（输入栏快捷续行 · 跨 4 端 Monorepo）

围绕 AI 聊天输入栏打造的跨平台快捷续行套件：**M1 手账探头书签（「猜你想说」）** + **Codex 式框内灰字 `Tab` 上屏** + **D1 居中灵动底岛（「常用词条」）** + **无后台气泡即改即存纸单**。

四端共用同一份零依赖内核（`core/`）与同一份本机用户共享数据（`~/.prompt-dock/{presets.json, settings.json}`），在一端增删改常用词条，四端实时同步。

## 跨平台支持矩阵

| 平台目录 | 扩展机制 | 核心能力 | 当前验证状态 |
| :--- | :--- | :--- | :--- |
| **[dsh-prompt-dock](./dsh-prompt-dock)** | DeepSeek Harness 官方 Cordis 4 槽位插件（Desktop + Web） | 上方 M1 探头书签（支持 `maid-atelier` 自动净空避让）+ 框内灰字 `Tab` + 下方 D1 居中底岛 + 混合模式（0ms 本地 + 异步轻量 LLM 精修）+ 气泡纸单 | ✅ 离线单测 + 原版浅/深色 & `maid-atelier` 浏览器实测通过 |
| **[cchaha-prompt-dock](./cchaha-prompt-dock)** | `cc-haha` 零修改 `--remote-debugging-pipe` 隔离世界注入（零 TCP 端口） | 1:1 复刻 M1 探头书签 + 框内灰字 `Tab` + D1 居中底岛 + 气泡纸单，自动跟随 `--cc-*` 主题变量 | ✅ 离线单测 + `cc-haha v0.9.3` 真机管道挂载与 ProseMirror 填入实测通过 |
| **[agy-prompt-dock](./agy-prompt-dock)** | Antigravity 官方插件 + SEP-1865 MCP App（侧边栏 `aux_pane` + 全局 `global`） | 同源 M1+D1 侧边伴侣面板，支持官方 `updateModelContext` 附着填入、`sendMessage` 可选直发、只读最近 `transcript.jsonl` 生成分支 | ✅ 离线单测 + 本机热链 stdio MCP 实机冒烟通过（宿主 GUI 重载由用户确认） |
| **[codex-prompt-dock](./codex-prompt-dock)** | Codex Desktop 零修改直挂注入（自动兼容 `CodexDreamSkin` 9335 / 零端口 `--remote-debugging-pipe`）+ 官方 Stdio MCP + `prompts/pdock-*.md` 同步 + `127.0.0.1` 伴侣页 | 1:1 复刻 M1 探头书签 + 框内灰字 `Tab` + D1 居中底岛直接长在 Codex Desktop 输入框上下；同时支持非破坏性同步原生 prompts/skill 与 MCP | ✅ 离线单测 + `Codex Desktop 26.1123` 真机首页/对话页 M1+D1 与 ProseMirror 填入 + CLI `mcp list` + 2×2 伴侣页实测通过 |

## 仓库结构

```text
prompt-dock/
├── core/                    # 四端 100% 共享内核（schema / 原子写与 .bak 备份 / 本地启发式 / LLM 精修解析）
├── dsh-prompt-dock/         # DeepSeek Harness 官方插件（支持 #path:/dsh-prompt-dock 直接安装）
├── cchaha-prompt-dock/      # cc-haha 零修改无损管道启动器 + 隔离世界渲染器
├── agy-prompt-dock/         # Antigravity 官方 MCP App 侧边伴侣插件
├── codex-prompt-dock/       # Codex MCP Server + prompts/skill 同步桥 + 127.0.0.1 伴侣工作台
├── scripts/
│   ├── sync-core.mjs        # 单源同步 core/ 到 4 个子包 lib/core/（支持 --check SHA-256 校验）
│   ├── install-dsh.ps1      # DSH Desktop & Web 一键安装/卸载（支持 -DryRun / -Link / -Uninstall）
│   ├── install-agy.ps1      # Antigravity 插件一键安装/卸载（支持 -DryRun / -Link / -Uninstall）
│   ├── install-codex.ps1    # Codex 词条一键同步与 MCP 注册指引（支持 -DryRun）
│   └── create-desktop-shortcuts.ps1 # 一键生成 cc-haha 与 Codex 静默桌面快捷方式（零黑框）
└── package.json             # 根测试入口（node >= 20，全仓零第三方 npm 依赖）
```

## 默认交互设计原则
- **默认「填入」防误发**：上方 M1 书签与下方 D1 常用词条默认均只安全填入（或附着），需要立刻发出时按 `Ctrl+点击` 或在 `···` 面板里为单条开启直发。
- **原地右对齐收起**：点击右上 / 右下 `⌄` 即在鼠标手边原地收成小折耳 `✦ 猜你想说 ⌃` / `✦ 常用词条 ⌃`，0ms 乐观响应。
- **零凭据接触、零修改原版程序**：绝不读写任何 `auth.json` / API Key / 密钥文件，不修改 DSH / `cc-haha` / Antigravity / Codex 原版安装包。

## 跨端共享目录

所有平台默认读写同一用户目录（可通过环境变量 `PROMPT_DOCK_DIR` 覆盖）：
- Windows：`%USERPROFILE%\.prompt-dock\`
- macOS / Linux：`~/.prompt-dock/`
  - `presets.json`：自定义常用词条（Windows 原子写 + 坏文件自动留 `.bak`）
  - `settings.json`：显示开关、色标模式、联想方式与默认动作

## 快速安装与使用

### 1. DeepSeek Harness (Desktop & Web)
```powershell
# 预演检查
powershell -ExecutionPolicy Bypass -File scripts\install-dsh.ps1 -DryRun

# 一键安装到 Desktop + Web（-Link 适合本地热更新；装 desktop 前请先退出 DSH 桌面版）
powershell -ExecutionPolicy Bypass -File scripts\install-dsh.ps1 -Profile both -Link
```
也可直接通过 DSH 插件安装 GitHub 子目录：`github:yfcyy889-ops/prompt-dock#path:/dsh-prompt-dock`。

### 2. cc-haha（零修改原版）
先完全退出已有 cc-haha（含托盘图标），然后启动（或直接双击桌面快捷方式）：
```bash
node cchaha-prompt-dock/bin/cchaha-prompt-dock.mjs
```

### 3. Antigravity（反重力）
```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-agy.ps1
```
（注意：Windows 上请使用默认真实目录拷贝安装，勿用 Junction 软链，否则 Antigravity 插件扫描器会跳过重解析点。）
重载 Antigravity 后，在右侧边栏 `+` 菜单或左侧 `Plugins` 栏打开 **快捷续行 (Prompt Dock)**。

### 4. Codex (Desktop / CLI)
```powershell
# 方式 A：Codex Desktop 输入框上下直挂 M1+D1（自动兼容 CodexDreamSkin 9335 端口，否则零端口管道直启）
node codex-prompt-dock/bin/codex-prompt-dock.mjs desktop

# 方式 B：同步共享词条到 CODEX_HOME/prompts/pdock-*.md 与技能目录，并打印 MCP 注册命令
powershell -ExecutionPolicy Bypass -File scripts\install-codex.ps1

# 一键在桌面生成「cc-haha 快捷续行」与「Codex 快捷续行」静默快捷方式（无黑框）
powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcuts.ps1 -Target both
```

## 运行全仓自动化测试

全仓零第三方依赖，仅需 Node.js 20+：

```bash
npm test
```
