# Prompt Dock（输入栏快捷续行 · 跨端 Monorepo）

围绕 AI 桌面/网页端对话输入框打造的轻量快捷续行套件，让 **DeepSeek Harness (DSH)**、**cc-haha**、**OpenAI Codex Desktop / CLI** 三端拥有统一的原生级输入体验，并实时共用同一份本机词条库。

- **零第三方 npm 依赖**（纯 Node.js 20+ 原生 API）
- **零修改原版客户端**（不解包 `app.asar`，不修改官方程序文件）
- **零凭据接触**（不读取 `auth.json` / API Key / 隐私配置）

---

## 效果预览

### 完整交互演示（M1 书签 · 框内灰字 `Tab` · D1 词条 · 草稿微提示 · 气泡纸单 · 折叠小耳 · 暗色主题）

![Prompt Dock 交互演示](./docs/assets/demo-interaction.gif)

### 浅色 / 深色双主题对比

![Prompt Dock 浅色与深色模式对比](./docs/assets/hero-light-dark.png)

### Codex 本地伴侣工作台（`127.0.0.1` 令牌保护 · 2×2 卡片）

<p align="center">
  <img src="./docs/assets/codex-companion-2x2.png" alt="Codex Companion 2×2 本地伴侣工作台" width="760" />
</p>

---

## 核心交互（四件套）

1. **上方 M1 手账探头书签（「猜你想说」）**：根据上一轮回复实时生成 2–4 条上下文分支（推进 / 排障 / 验收 / 换方案），贴合输入框上沿轻盈探头，支持 `Alt+1~4` 快捷填入、原地右对齐折叠成小耳。
2. **框内 Codex 式灰字补全**：输入框为空时直接在光标旁显示首推续行灰字，按 **`Tab`** 实体化填入（`Alt+]` / `Alt+[` 切换候选，`Esc` 隐藏），自动隐藏原生占位提示防叠印。
3. **下方 D1 居中灵动底岛（「常用词条」）**：高频口令（`继续`、`没问题了吗`、`跑一下测试`、`先给方案`、`自查挑刺`、`整理交接` 等）居中贴合输入框下沿，支持滚轮横滑、快速 `+` 新增、原地 `⌄` 收起。
4. **默认「填入」防误发 + 气泡纸单即改即存**：点击书签或词条默认安全填入输入框（`Ctrl+点击` 直发，或右键单条设为直发）；点 `···` 呼出圆角气泡纸单，在一端增删改，三端实时同步。

---

## 平台支持矩阵

| 平台目录 | 接入机制 | 核心能力 | 当前状态 |
| :--- | :--- | :--- | :--- |
| **[dsh-prompt-dock](./dsh-prompt-dock)** | DeepSeek Harness 官方 Cordis 4 槽位插件（Desktop + Web） | M1 探头书签（支持 `maid-atelier` 皮肤净空避让）+ 框内灰字 `Tab` + D1 居中底岛 + 混合模式（0ms 本地启发式 + 异步轻量 LLM 精修）+ 气泡纸单 | ✅ 活跃维护 · 单测 + 原版浅/暗 & 女仆皮肤浏览器实测通过 |
| **[cchaha-prompt-dock](./cchaha-prompt-dock)** | `cc-haha` 零修改 `--remote-debugging-pipe` 隔离世界注入（零 TCP 端口） | 1:1 M1 探头书签 + 框内灰字 `Tab` + D1 居中底岛 + 气泡纸单，自动跟随 `--cc-*` 主题变量，ProseMirror 原生填入 | ✅ 活跃维护 · 单测 + `cc-haha v0.9.3` 真机挂载与填入实测通过 |
| **[codex-prompt-dock](./codex-prompt-dock)** | Codex Desktop 零修改直挂注入（自动兼容 `CodexDreamSkin` 9335 端口 / 零端口 `--remote-debugging-pipe`）+ 官方 Stdio MCP + `prompts/pdock-*.md` 同步 + `127.0.0.1` 伴侣页 | 1:1 M1 探头书签 + 框内灰字 `Tab` + D1 居中底岛直接长在 Codex Desktop 输入框上下；同时非破坏性同步原生 prompts/skill 与 MCP 工具 | ✅ 活跃维护 · 单测 + `Codex Desktop 26.1123` 真机挂载与填入 + CLI `mcp list` + 2×2 伴侣页实测通过 |
| **[archived/agy-prompt-dock](./archived/agy-prompt-dock)** | Antigravity 官方插件 + SEP-1865 MCP App 侧边面板 | 仅支持侧边栏/全局分屏（Antigravity 官方插件暂未开放输入栏插槽） | ❄️ **已冻结归档**（待官方开放输入框插槽再重启） |

---

## 仓库结构

```text
prompt-dock/
├── core/                         # 三端 100% 共享零依赖内核（schema / 原子写与 .bak 备份 / 本地启发式 / LLM 精修解析）
├── dsh-prompt-dock/              # DeepSeek Harness 官方插件（支持 #path:/dsh-prompt-dock 远程直装）
├── cchaha-prompt-dock/           # cc-haha 零修改无损管道启动器 + 隔离世界渲染器
├── codex-prompt-dock/            # Codex Desktop 零修改直挂引擎 + Stdio MCP + prompts/skill 同步 + 本地伴侣页
├── docs/
│   └── assets/                   # 脱敏高清预览图与交互演示 GIF
├── scripts/
│   ├── sync-core.mjs             # 单源同步 core/ 到各活跃子包 lib/core/（支持 --check SHA-256 校验）
│   ├── install-dsh.ps1           # DSH Desktop & Web 一键安装/卸载（-DryRun / -Link / -Uninstall）
│   ├── install-codex.ps1         # Codex 词条同步与 MCP 注册指引（-DryRun）
│   └── create-desktop-shortcuts.ps1 # Windows 桌面一键生成「cc-haha 快捷续行」与「Codex 快捷续行」静默快捷方式
├── archived/
│   └── agy-prompt-dock/          # ❄️ 已冻结的 Antigravity 侧边伴侣原型
└── package.json                  # 根测试入口（Node.js 20+，零外部依赖）
```

---

## 快速安装与使用

### 1. DeepSeek Harness (Desktop & Web)

在 DSH 插件管理里直接安装远程子目录：
```text
github:yfcyy889-ops/prompt-dock#path:/dsh-prompt-dock
```
或克隆本仓库后本地一键安装（装 Desktop 前先退出 DSH 桌面版）：
```powershell
# 预演检查
powershell -ExecutionPolicy Bypass -File scripts\install-dsh.ps1 -DryRun

# 安装到 Desktop + Web（-Link 便于本地热更新）
powershell -ExecutionPolicy Bypass -File scripts\install-dsh.ps1 -Profile both -Link
```

### 2. cc-haha（零修改原版）

先完全退出已有 `cc-haha`（含托盘图标），再运行：
```bash
node cchaha-prompt-dock/bin/cchaha-prompt-dock.mjs
```
（完整说明见 [cchaha-prompt-dock/README.md](./cchaha-prompt-dock/README.md)）

### 3. OpenAI Codex (Desktop & CLI)

```powershell
# 方式 A：Codex Desktop 输入框上下直挂 M1+D1（若已开 CodexDreamSkin 9335 端口自动共存附着，否则零端口管道直启）
node codex-prompt-dock/bin/codex-prompt-dock.mjs desktop

# 方式 B：同步共享词条到 CODEX_HOME/prompts/pdock-*.md 与技能目录，并打印 MCP 注册指引
powershell -ExecutionPolicy Bypass -File scripts\install-codex.ps1

# 方式 C：启动 127.0.0.1 随机令牌保护的伴侣网页工作台
node codex-prompt-dock/bin/codex-prompt-dock.mjs companion --port 3590
```
（完整说明见 [codex-prompt-dock/README.md](./codex-prompt-dock/README.md)）

### 4. Windows 桌面一键静默快捷方式（推荐）

不想每次开终端敲命令？运行下面脚本，会在桌面自动生成 **「cc-haha 快捷续行」** 和 **「Codex 快捷续行」** 两个带原版图标的零黑框静默快捷方式：
```powershell
powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcuts.ps1 -Target both
```
卸载快捷方式：
```powershell
powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcuts.ps1 -Target both -Uninstall
```

---

## 跨端共享数据与安全边界

- **统一数据目录**（可通过环境变量 `PROMPT_DOCK_DIR` 覆盖）：
  - Windows：`%USERPROFILE%\.prompt-dock\`
  - macOS / Linux：`~/.prompt-dock/`
  - `presets.json`：共享常用词条（Windows 原子写重命名重试 + 坏 JSON 自动备份 `.corrupt-*.bak`）
  - `settings.json`：显示开关、色标模式、联想方式与默认动作
- **安全红线**：
  - 绝不读写任何客户端的 `auth.json`、Token 或 API 密钥；
  - `cchaha-prompt-dock` 与 `codex-prompt-dock desktop` 均运行在 Chromium 隔离世界（Isolated World），桥接层严格白名单校验消息、拒绝路径与命令参数；
  - `codex-prompt-dock` 同步 `prompts/` 时严格只管理同时带有 `pdock-` 前缀与 `<!-- managed-by: codex-prompt-dock -->` 标记的文件，绝不删除用户自建提示词；
  - `codex-prompt-dock companion` 严格仅监听 `127.0.0.1`、校验 loopback `Host` 与每次启动随机令牌（无令牌直接 `403 Forbidden`）。

---

## 快捷键与手势速查

| 操作 | 效果 |
| :--- | :--- |
| `Tab`（空框时） | 将框内灰字首推建议实体化填入输入框 |
| `Alt + ]` / `Alt + [` | 切换框内灰字候选建议 |
| `Alt + 1~4` | 快速填入上方第 1~4 条「猜你想说」书签 |
| `Esc` | 临时隐藏本轮框内灰字 |
| 单击书签 / 词条 | **安全填入**输入框（默认不误发） |
| `Ctrl + 单击`（macOS 为 `Cmd + 单击`） | 填入并**立即发送** |
| `Shift + 单击` | 强制仅填入（即使该条设为默认直发） |
| 右键任意词条 / 点击 `···` | 打开圆角气泡纸单即改即存（三端实时同步） |
| 点击右上 / 右下 `⌄` | 原地右对齐折成小耳（`✦ 猜你想说 ⌃` / `✦ 常用词条 ⌃`） |

---

## 常见问题（FAQ）

- **双击 `cc-haha 快捷续行` 提示已在运行？**
  `cc-haha` 为单实例 Electron 应用，请先从右下角系统托盘右键完全退出原版 `cc-haha`，再通过快捷方式或命令行启动。
- **Codex Desktop 已经装了 `CodexDreamSkin` 会打架吗？**
  不会。先开 `CodexDreamSkin`（默认监听 `127.0.0.1:9335`），再点 `Codex 快捷续行`，会自动通过环回 WebSocket 附着进独立隔离世界，无需重启、互不覆盖样式。
- **支持 macOS / Linux 吗？**
  `core/`、DSH 远程安装、`cchaha-prompt-dock` 与 `codex-prompt-dock` 核心 Node 脚本均为跨平台零依赖 ESM；`scripts/*.ps1` 为 Windows 便捷安装/快捷方式脚本，macOS/Linux 直接用 `node ...` 命令即可运行。

---

## 自动化测试

全仓零第三方依赖，仅需 Node.js 20+：

```bash
npm test
```

将自动执行 `core/` 三端 SHA-256 一致性校验与 DSH / `cc-haha` / Codex 全部单元测试。

## 为什么 Antigravity 端处于冻结状态？

Antigravity（反重力）当前官方插件系统仅提供独立侧边栏 / 全屏 MCP App 面板，未开放聊天输入框上下 UI 插槽；出于合规边界我们不对其客户端做外挂注入，因此将早期完成的侧边伴侣原型冻结归档至 [archived/agy-prompt-dock](./archived/agy-prompt-dock)，待官方开放输入栏插槽后再视需求恢复。

## License

[MIT](./LICENSE)
