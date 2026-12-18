# dsh-insight

[![Latest release](https://img.shields.io/github/v/release/Suguyun/dsh-insight)](https://github.com/Suguyun/dsh-insight/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**dsh（DeepSeek Harness）的浏览器伴侣。** 在网页上选词即时解读、在侧栏继续追问，并让 dsh 智能体读页面、点击、抓包、开标签页。

<img src="docs/screenshot.png" alt="侧栏" width="360" />

## 功能

- **划词解读**：选中文字后出现浮标，点它才发请求（默认不自动消耗 token）。
  - 结果可选「页面浮窗」（`click`，默认）或「只进侧栏」（`click-sidebar`）。
  - 两种例外会自动解读：浮窗被钉住后划新词就地更新；侧栏打开时直接出结果。
  - 输入框内划词不触发；侧栏关闭时 `click-sidebar` 不弹浮标也不发请求。
- **页面浮窗**：Markdown 渲染、📌 钉住、拖动、拉伸并记住尺寸、复制、随选区或固定右下角。
- **侧栏**：原生多轮追问（16 轮历史）、Markdown、复制解读；选区原文可折叠，可编辑后重新解读。
- **设置内嵌侧栏**：「模型 / 解读 / 外观」三标签；背景色、字号可调，内置六种解读口径可改，也可自定义。
- **内置 API 直连**：无需本机 dsh。设置里选引擎并填 OpenAI 兼容地址 / Key / 模型名即可。
  - 自动补 `/chat/completions`；裸域名 404 时自动重试 `/v1/chat/completions`。
  - 网关拒绝 `chrome-extension://` 来源时，按配置的 API origin 用 DNR 规则移除 `Origin` 头。
- **智能体工具**：`browser_get_page`、`browser_list_tabs`、`browser_navigate`、`browser_click`、`browser_open_tab`、`browser_start_capture`、`browser_stop_capture`、`browser_capture_requests`。
  抓包默认脱敏；写操作要求本轮用户消息含明确意图词。

## 组成

- `extension/`：MV3 扩展（侧栏、划词、浮窗、设置）。
- `host/bridge.js`、`host/browser-tools.js`、`host/insight.js`：本机 dsh 桥接、智能体工具与解读路由；`host/page-injector.js` 默认不挂载。

只用内置 API 解读时只装扩展即可；用本机 DSH 引擎或 `browser_*` 工具需要安装宿主半边。

## 安装

**1. 宿主半边**（需要 dsh web profile，默认 `http://127.0.0.1:3080`；另需 Node.js ≥ 18、pnpm）：

```bash
dsh plugin --profile web add github:Suguyun/dsh-insight
```

访问 GitHub HTTPS 受限时，可先 `cd ~/.dsh/profiles/web && git clone git@github.com:Suguyun/dsh-insight.git`，再执行 `dsh plugin --profile web add ./dsh-insight`（不要用 `link:`）。

**2. 扩展**（Chrome / Edge ≥ 118）：

- 发布包：从 [最新版 Releases](https://github.com/Suguyun/dsh-insight/releases/latest) 下载 `dsh-insight-<版本>.zip` 并解压；
- 或命令行：`npx github:Suguyun/dsh-insight install`（本包未发布到 npm，必须带 `github:` 前缀）。

在 `chrome://extensions`（Edge 为 `edge://extensions`）开启开发者模式，点「加载已解压的扩展程序」，选择**直接包含 `manifest.json`** 的那一层。扩展为就地加载，更新后需重新复制并点「重新加载」。

**3. 验证**：用本机 DSH 时侧栏顶部应显示「桥接已连接」。

## 数据与权限

- 划词内容与页面 URL / 标题发给本机 dsh 或你配置的模型 API；API Key 仅存本机 `chrome.storage.local`。
- 对外请求只有：配置的 dsh 地址、配置的模型 API 地址、跨扩展页面回退用的 `127.0.0.1:9222` CDP 端点。无遥测。
- 页面自动注入默认关闭；抓包默认脱敏。

| 权限 | 用途 |
| --- | --- |
| `sidePanel` / `storage` | 侧栏、保存设置 |
| `tabs` / `activeTab` / `scripting` / `webNavigation` | 读页面、列标签页、导航与注入 |
| `declarativeNetRequest` | 仅对配置的 API origin 移除 `Origin` 头 |
| `debugger` | CDP 抓包（抓包时标签页会显示调试提示条） |
| `<all_urls>` | 内容脚本作用于任意网页 |

## 配置与开发

设置项存在 `chrome.storage.local`：`dsh_url`、`insight_engine`（`auto`/`api`/`dsh`）、`insight_api_url`、`insight_api_key`、`insight_api_model`、`insight_mode`、`insight_label`、`insight_position`、`insight_preset`、`insight_system`、`insight_overrides`、`insight_custom`、`insight_thread`、`last_insight`、`panel_bg`、`panel_font_size`、`insight_autopush`（默认 `false`）。

- 页面自动注入需两处同开：`cordis.patch.yml` 取消注释 `dsh-insight-page-injector`，并设置 `insight_autopush: true`。
- 已知限制：不支持表格；仅 `http(s)` 页面；Chrome/Edge MV3；未测 Firefox。

```bash
node tests/run.mjs   # 22 个自包含套件，装好 dsh 时共 475 项断言
```

本项目 fork 自 [stuarthu/dsh-chrome](https://github.com/stuarthu/dsh-chrome)，保留其 MIT 版权声明；详见 [`LICENSE`](LICENSE)。
