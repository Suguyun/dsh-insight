# dsh-insight

[![Latest release](https://img.shields.io/github/v/release/Suguyun/dsh-insight)](https://github.com/Suguyun/dsh-insight/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**在浏览器里选中文字，让模型帮你读懂；也可以把整个浏览器交给 dsh 智能体。**

- **只想划词解读**：填一个 OpenAI 兼容的 API 地址就能用，不需要运行本机 dsh。
- **想用本机模型或浏览器工具**：再装上可选的宿主半边，让 dsh 智能体读页面、点击、抓包、开标签页。

<img src="docs/screenshot.png" alt="侧栏" width="360" />

## 能做什么

### 划词解读

选中网页文字，旁边出现浮标；**点它才发请求**，不点击不消耗 token。输入框内选中不触发。

- 结果默认弹在页面浮窗，也可以设为只进侧边栏；侧栏未打开时，后者不弹浮标也不发请求。
- 只有两种情况会自动解读：浮窗已钉住（划新词就地更新），或侧边栏正打开（结果直接进入侧栏）。

### 页面浮窗

- Markdown 渲染：标题、列表、引用、代码块、链接都能正常阅读。
- 可以复制结果、📌 钉住、按住标题栏拖动、拖右下角改尺寸（尺寸会记住）。
- 位置跟随选区，或固定在右下角。

### 侧边栏

- 解读与追问都用 Markdown 展示，进行中显示计时。
- 就当前解读继续追问，保留最近 16 轮上下文；新选区会开启新话题。
- 选区原文过长自动折叠，可展开，也可编辑后重新解读。
- 设置直接在侧边栏内打开，不用跳到单独页面。

### 设置

- 「模型 / 解读 / 外观」三标签，底部常驻保存栏。
- **模型**：引擎可选「自动」（填了 API Key 走内置 API，否则本机 DSH）、「内置 API」或「本机 DSH」；内置 API 填写地址、Key、模型名即可直连。
  - 地址可填完整接口或裸域名，自动补 `/chat/completions`；404 时自动尝试 `/v1/chat/completions`。
  - 对配置的 API origin，DNR 规则会移除 `Origin` 请求头，兼容拒绝扩展来源的网关。
- **解读**：浮标文字、展示位置、浮窗位置，以及六种内置解读口径（默认解读、一句话讲清、直译 + 术语、代码 / 报错讲解、批判性审阅、讲给完全不懂的人），都可修改，也可新增自定义口径。
- **外观**：侧栏背景色与正文字号，改动即时生效；内嵌设置同步跟随侧栏配色。

### 交给 dsh 智能体

装好宿主半边后，dsh 获得 `browser_get_page`、`browser_list_tabs`、`browser_navigate`、`browser_click`、`browser_open_tab`、`browser_start_capture`、`browser_stop_capture`、`browser_capture_requests` 八个工具。

- 抓包走 CDP，默认对凭据脱敏。
- 导航、点击、打开标签页和开始抓包要求本轮用户消息中出现明确意图词。
- 可选的「页面自动注入」默认关闭，需要宿主与扩展两侧同时开启（见下方配置）。

## 组成

| 路径 | 内容 |
| --- | --- |
| `extension/` | MV3 扩展：划词、浮窗、侧栏、设置、内置 API 调用 |
| `host/bridge.js` | 扩展 ↔ 本机 dsh 的 WebSocket 桥接 |
| `host/insight.js` | 本机 DSH 解读路由 `POST /dsh-insight` |
| `host/browser-tools.js` | `browser_*` 智能体工具 |
| `host/page-injector.js` | 可选的页面自动注入（默认不挂载） |

只使用内置 API 引擎时，只装扩展就能用；本机 DSH 引擎与 `browser_*` 工具需要安装宿主半边。

## 安装

### 方式一：只用内置 API（仅扩展）

适合不想跑 dsh，只要划词解读和侧栏追问的场景。支持 Chrome / Edge ≥ 118。

1. 获取扩展：
   - 从 [最新 Release](https://github.com/Suguyun/dsh-insight/releases/latest) 下载 `dsh-insight-<版本>.zip` 并解压；或
   - 运行 `npx github:Suguyun/dsh-insight install`（本包未发布到 npm，必须带 `github:` 前缀），它会复制扩展并打印加载目录。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启开发者模式，点「加载已解压的扩展程序」，选择**直接包含 `manifest.json`** 的目录。
3. 点工具栏的 dsh-insight 图标打开侧栏，进入「设置 → 模型」，引擎选「内置 API」（或保持「自动」），填写 API 地址、API Key 与模型名并保存。

### 方式二：接入本机 DSH（宿主 + 扩展）

适合作本机 DSH 解读，或要使用 `browser_*` 智能体工具的场景。需要 Node.js ≥ 18、pnpm 和一个 dsh web profile（默认 `http://127.0.0.1:3080`）。

```bash
dsh plugin --profile web add github:Suguyun/dsh-insight
```

GitHub HTTPS 访问受限时，可先 `cd ~/.dsh/profiles/web && git clone git@github.com:Suguyun/dsh-insight.git`，再执行 `dsh plugin --profile web add ./dsh-insight`（不要用 `link:`）。

扩展按方式一的第 1、2 步安装。验证：用本机 DSH 引擎时，侧栏顶部应显示「桥接已连接」；若显示未连接，确认 `dsh web` 正在运行且 `dsh_url` 指向它。

> 扩展是就地加载的：更新后需要重新复制文件，在扩展页点「重新加载」，再刷新已打开的网页。

## 数据与权限

- 划词文本与页面 URL / 标题会发给你配置的模型 API 或本机 dsh；API Key 只保存在本机 `chrome.storage.local`。
- 对外请求只有：配置的模型 API 地址、配置的 dsh 地址（本机 DSH 引擎或智能体工具），以及跨扩展页面回退用的 `127.0.0.1:9222` CDP 端点。没有遥测。
- 页面自动注入默认关闭；抓包默认脱敏；写操作工具只认本轮用户消息里的明确意图词。

| 权限 | 用途 |
| --- | --- |
| `sidePanel` / `storage` | 打开侧栏、保存设置 |
| `tabs` / `activeTab` / `scripting` / `webNavigation` | 读取页面信息、列标签页、导航与注入 |
| `declarativeNetRequest` | 只对配置的 API origin 移除 `Origin` 请求头 |
| `debugger` | CDP 抓包（抓包时标签页会显示调试提示条） |
| `<all_urls>` | 内容脚本作用于任意网页 |

## 配置

设置保存在 `chrome.storage.local`：`dsh_url`、`insight_engine`（`auto` / `api` / `dsh`）、`insight_api_url`、`insight_api_key`、`insight_api_model`、`insight_mode`、`insight_label`、`insight_position`、`insight_card_size`、`insight_preset`、`insight_system`、`insight_overrides`、`insight_custom`、`insight_thread`、`last_insight`、`panel_bg`、`panel_font_size`、`insight_autopush`（默认 `false`）。

开启页面自动注入需要两处同开：在 `cordis.patch.yml` 中取消 `dsh-insight-page-injector` 的注释，并设置 `insight_autopush: true`。注入有单次 4000 字符、单会话 60000 字符上限。

## 开发

```bash
node tests/run.mjs   # 22 个自包含套件，装好 dsh 时共 475 项断言
```

已知限制：Markdown 渲染不支持表格；内容脚本只作用于 `http(s)` 页面；目标浏览器为 Chrome / Edge ≥ 118 的 MV3，Firefox 未测试。

本项目 fork 自 [stuarthu/dsh-chrome](https://github.com/stuarthu/dsh-chrome)，保留其 MIT 版权声明；详见 [`LICENSE`](LICENSE)。
