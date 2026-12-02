# ❄️ agy-prompt-dock（已冻结归档 / Frozen）

> **状态：已冻结（Frozen / Archived）**
> 本目录保留早期完成的 Antigravity 官方插件 + SEP-1865 MCP App 侧边伴侣原型，目前**不在主仓库活跃维护与默认测试范围内**。

## 冻结原因

- Antigravity 当前官方插件 API 仅提供侧边分屏（`aux_pane`）与左侧全局页面（`global`），**未开放聊天输入框上下 UI 插槽**；
- 遵循合规边界，本项目不对 Antigravity 客户端做外挂注入或二进制修改；
- 与直接贴合输入框上下的 DSH、`cc-haha`、Codex 三端相比，侧边独立面板在日常续行体验上落差较大，因此先行冻结归档。

若未来 Antigravity 官方开放输入框 UI 插槽（或需要改做原生 `/` 斜杠快捷指令桥接），可基于本目录恢复开发。
