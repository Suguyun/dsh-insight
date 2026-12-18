# dsh-insight

[![Latest release](https://img.shields.io/github/v/release/Suguyun/dsh-insight)](https://github.com/Suguyun/dsh-insight/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**dsh（DeepSeek Harness）的浏览器伴侣。** 在网页上选中任意一段文字即时解读，并在侧栏就这段解读继续追问；同时把浏览器交给 dsh 智能体 —— 读页面、点击、抓包、开标签页。

![侧栏](docs/screenshot.png)

## 功能

### 划词解读：点浮标才发请求

选中文字后浮现一个小浮标（文字可自定义，默认「解读」），**点它才发起解读** —— 把**选区文本 + 页面 URL + 标题**发给本机 dsh，结果用 Markdown 渲染出来。

**默认只有点浮标才会解读，划词本身不消耗任何 token。** 解读是一次模型调用，自动触发会让每次选词都烧一次 token，所以这里刻意保留这一步。

例外只有两种，都是你已经明确表示「我现在就在看这个」：

- **浮窗被钉住**：划新词直接就地更新这张卡片，不用再点浮标；
- **侧边栏正展开**：人就在面板前等着接结果，划词即发给 dsh，`click` 模式弹页面浮窗、`click-sidebar` 模式直接进侧栏。

两种情况之外，划词一律只弹浮标。在输入框、文本框里划词不算 —— 那多半是在改字。

两种结果展示方式：

| 模式 | 结果去哪 |
| --- | --- |
| `click`（默认） | 页面浮窗 |
| `click-sidebar` | 只进侧栏 |

旧版的 `auto` / `auto-sidebar`（划词即解读）已移除；存储里残留的老值会自动归一成 `click` / `click-sidebar`，升级后不会又开始自动跑。

连续划词时浮标只跟着最新选区走，不会堆积。浮窗位置可选「跟随选区」或「固定在右下角」。浮窗里的结果同样是 **Markdown 渲染**的（样式写成行内样式，不受页面 CSS 干扰）。

浮窗标题栏右侧有个 📌：钉住之后，点页面别处不会把它收掉，再划新词会把新结果**就地更新**进这张卡片（不新建、不跳位置），更新完会闪一下边框提醒。按住标题栏（左边的 `⠿` 是把手）可以把浮窗拖到任意位置 —— **拖一下就自动钉住**：愿意花力气挪位置，说明这张卡片要留着。

右下角的斜纹把手可以**拉宽拉高**浮窗，正文在自己那块区域里滚动。拉出来的尺寸会被记住，下次新卡片直接沿用 —— 同一个人的阅读宽度基本固定，不用每划一次词重拉一遍。

标题栏上的 `⧉` 复制当前解读的纯文本（复制成功图标变成 `✓`）。浮窗内容区滚到底不会带着整页一起滚。

浮标出现在**指针正上方** —— 松手那一刻光标就落在选区末尾，按钮长在它头顶，眼睛不用回头去找；上面放不下（指针贴着视口顶）就翻到指针下方。键盘选词（`Shift`+方向键、`Cmd+A`）时指针不在选区旁边，浮标改按选区定位，不会跑到页面另一头。

浮标本身也照顾手感：鼠标移上去会变色，双击选词/三击选段不会顺手发请求，页面一滚动就收起，没人理会 3 秒后自己消失（鼠标停在上面时不计时）。

**侧栏没打开时，「只进侧栏」的 `click-sidebar` 不会弹浮标，也不发起解读** —— 结果没有地方能显示，白跑一次模型没有意义。页面浮窗模式不受影响：它的结果画在页面上，本来就不需要侧栏。

### 选区原文可折叠，也能就地改

侧栏里那条「选区原文」超过 160 字默认折叠成约 5 行（底部渐隐），点「展开」看全文；展开态本身也有上限，不会把解读挤出屏幕。

划词常常选得不精确 —— 点「编辑」直接改文字，再点「用这段重新解读」就按改过的内容重来一遍。没改动时按钮是禁用的。

### 侧栏原生多轮追问

解读结果下方就是追问输入框（`Enter` 发送 · `Shift+Enter` 换行）。追问走原生多轮，携带最近 16 轮、每轮上限 4000 字符的历史，不跳转到别处开新会话。

### 设置就在侧栏里

点侧栏右上角「设置」就地切换，不再跳独立的扩展选项页；按钮会变成「返回解读」。设置页是懒加载的，没点开不会加载。设置页按「模型 / 解读 / 外观」分标签，底部常驻保存栏；外观改动仍然即时生效。

### 外观可配置

侧栏背景色与字号（11–20px）可调，跟随浅色 / 深色主题。

### 解读口径：内置 + 自定义

内置六种口径：**默认解读**、**一句话讲清**、**直译 + 术语**、**代码 / 报错讲解**、**批判性审阅**、**讲给完全不懂的人**。

内置口径**也可以改**（改动作为覆盖层保存，可恢复默认），另可新建任意多个自定义口径。

### 内置 API 直连：不依赖本机 dsh

设置页新增「模型服务」：解读引擎可选 **自动**（配置了 API Key 就走内置 API，否则走本机 DSH）、**内置 API**、**本机 DSH**。填好 OpenAI 兼容的 API 地址、Key 与模型名后，扩展会**自己直接调用 `<地址>/chat/completions`**，不需要启动 `dsh web`。

- 地址填基础地址即可（如 `https://api.deepseek.com` 或 `https://xxx/v1`），扩展自动补 `/chat/completions`；已经是完整端点则原样使用，只接受 http/https。
- 若填入裸域名且首次返回 404，会自动再用同一请求重试一次 `/v1/chat/completions`，兼容只挂 `/v1` 的网关。
- 部分网关的来源围栏会拒绝浏览器扩展带上的 `Origin: chrome-extension://…`（403 空响应）。扩展会按你填写的 API origin 动态注册一条 `declarativeNetRequest` 规则，仅对该地址移除 `Origin` 请求头。
- API Key 只保存在本机 `chrome.storage.local`，随请求直接发给你的服务商，不经过扩展自身的服务器。
- 请求形状与走 dsh 时一致：`system`（当前解读口径）+ 划词提示 + 最多 16 轮追问历史；`max_tokens = 4000`，120 秒超时，`finish_reason=length` 时自动追加截断提示。
- 内置口径（`presets.js`）直接随扩展打包，设置页**离线也能用**，不再向 host 请求预设。
- 选「内置 API」但没填 Key 时会直接报错，不会悄悄回落去调本机 dsh；侧栏状态栏也会随引擎显示「内置 API 已就绪」或「未配置」。
- 划词提示词、口径与历史裁剪逻辑与 host 共用同一个 `extension/src/presets.js`，保证两条链路行为一致。

### 智能体侧：`browser_*` 工具

装上宿主半边后，dsh 智能体获得 8 个工具：`browser_get_page`、`browser_list_tabs`、`browser_navigate`、`browser_click`、`browser_open_tab`、`browser_start_capture`、`browser_stop_capture`、`browser_capture_requests`。

抓包走 CDP，**默认对凭据脱敏**（`redactCredentials: true`）。会改动页面的动作（导航 / 点击 / 开标签 / 开始抓包）要求本轮用户消息里含明确意图词才放行 —— 这是防提示注入的闸门，不是 bug。

## 组成

扩展本体负责划词、侧栏、浮窗与设置；宿主半边负责本机 dsh 桥接与智能体工具。
只用「内置 API」做划词解读时，**只装扩展也能用**；要连本机 dsh 或让智能体驱动浏览器，再装宿主半边。

| 路径 | 作用 |
| --- | --- |
| `extension/` | MV3 扩展：侧栏、划词、浮窗、设置 |
| `host/bridge.js` | 扩展 ↔ dsh 的 WebSocket 桥接（路由 `/dsh-insight/bridge`） |
| `host/browser-tools.js` | 注册 `browser_*` 工具 |
| `host/insight.js` | 划词解读路由 `POST /dsh-insight` |
| `host/page-injector.js` | 把「当前页面」注入会话 —— **默认不挂载**，见下 |

协议细节见 `docs/bridge-protocol.md`。

## 环境要求

- 用内置 API 模式时只需浏览器；用本机 DSH 引擎或 `browser_*` 工具时，需要一个跑得起来的 dsh，且启用了 web profile（默认 `http://127.0.0.1:3080`）
- Node.js ≥ 18，以及 pnpm（`dsh plugin` 依赖它）
- Chrome 或 Edge ≥ 118

## 安装

### 1. 装宿主半边

```bash
dsh plugin --profile web add github:Suguyun/dsh-insight
```

这条命令会安装本包，并自动把 `dsh-insight` 写进该 profile 的 `dsh.profile.bundles`（`dsh plugin` 是 pnpm 的转发器，装完会对齐 bundles 列表）。

> **为什么不用 `link:` 指向本地克隆？** Node 按模块的**真实路径**向上解析依赖，符号链接进来的包实际留在 profile 之外，解析不到 dsh 自己的 `@deepseek-ai/dsh-llm`，插件会加载失败。

若访问 github.com 的 HTTPS 受限（`github:` 规格拉不动），可改用 SSH 克隆到 profile 目录**内部**再安装 —— 这样它就在 profile 里，依赖能正常解析：

```bash
cd ~/.dsh/profiles/web
git clone git@github.com:Suguyun/dsh-insight.git
dsh plugin --profile web add ./dsh-insight
```

### 2. 装扩展

**方式 A：用发布包（不需要命令行）**

从 [最新版 Releases](https://github.com/Suguyun/dsh-insight/releases/latest) 下载 `dsh-insight-<版本>.zip`，解压到一个**固定不动**的目录（`manifest.json` 就在解压出的那一层）。

**方式 B：命令行**

```bash
npx github:Suguyun/dsh-insight install
```

它会把扩展复制到一个稳定的用户目录并打印该路径。
注意：本包**没有发布到 npm**，所以必须带 `github:` 前缀，直接 `npx dsh-insight` 会失败。

两种方式之后都一样 —— **要选的是「里面直接就有 `manifest.json`」的那一层**：

1. 打开 `chrome://extensions`（Edge 是 `edge://extensions`），打开「开发者模式」；
2. 点「加载已解压的扩展程序」，选中那一层；
3. 点工具栏图标打开侧栏。

命令行方式装的目录就是 `…/dsh-insight/` **本身**，清单在它根部 —— 这里有意**不嵌套** `extension/` 子目录。选成上一层会报「清单文件丢失或不可读取」，Edge 没说错：那一层确实没有 `manifest.json`。

扩展是从该目录**就地加载**的：改完源码（或换了新版本）后，重新复制一次文件，并在扩展页点一次「重新加载」。注意别删掉这个目录，否则扩展会失效。

### 3. 验证

侧栏顶部应显示 **「桥接已连接」**。若显示「未连接」，确认 dsh 在跑、地址填对，然后刷新页面。

## 数据流向与隐私

- 划词解读默认会把**选区文本 + 页面 URL / 标题** POST 到 `{你的 dsh}/dsh-insight`，由 dsh 用它自己配置的模型生成解读；切换为「内置 API」引擎后，扩展会直接 POST 到你填写的模型服务地址。这段文本是否离开你的机器，取决于你选的模型服务商（dsh 的或扩展设置里的）。
- 「模型服务」里的 API Key 只存在本机 `chrome.storage.local`，只随解读请求发给上面的 API 地址，扩展没有自己的中转服务器，也没有任何遥测。
- 扩展自身的对外请求只有：你配置的 dsh 地址（默认 `127.0.0.1:3080`）、你配置的模型 API 地址，以及跨扩展页面回退用的 CDP 端点 `127.0.0.1:9222`。没有遥测，没有第三方端点。
- **页面自动注入默认关闭**（两层都关：宿主不挂载 + 扩展推送开关默认 `false`）。开启后你浏览的页面正文会进模型上下文，是否接受请自行判断。
- 抓包默认脱敏；要抓未脱敏的原始流量需在 `cordis.patch.yml` 里显式把 `redactCredentials` 设为 `false`。

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `sidePanel` | 侧栏本身 |
| `storage` | 保存设置与最近一次解读 |
| `declarativeNetRequest` | 按配置的 API origin 移除出站请求的 `Origin` 头，兼容拒绝扩展来源的网关 |
| `tabs` / `activeTab` | 列出标签页、读取活动标签页 |
| `scripting` | 注入脚本读取正文与链接、执行点击 |
| `webNavigation` | 标签切换 / 导航 / SPA 路由变化时推送页面变化 |
| `debugger` | 用 CDP 抓取网络请求（`Network.enable`） |
| `<all_urls>` | 内容脚本需要能作用于你浏览的任意页面 |

`debugger` 是强权限，这里只用于抓包。它会让被调试的标签页顶部出现「正在调试」提示条，停止抓包即断开。

另外，**别的扩展的 `chrome-extension://` 页面**既不能注入脚本、也不能用 `debugger` 读，唯一通道是浏览器远程调试协议。要读这类页面，需要用 `--remote-debugging-port=9222` 启动浏览器。

## 配置

侧栏「设置」里可改：dsh 地址、解读引擎与 API 地址/Key/模型名、浮标文字、结果展示位置、浮窗位置、侧栏背景色与字号、解读口径。

设置存在 `chrome.storage.local`，键名如下（便于脚本化改写）：

| 键 | 含义 |
| --- | --- |
| `dsh_url` | dsh 地址 |
| `insight_engine` | 解读引擎：`auto` / `api` / `dsh` |
| `insight_api_url` | 内置 API 地址（基础地址即可） |
| `insight_api_key` | 内置 API Key（只存本机） |
| `insight_api_model` | 内置 API 模型名 |
| `insight_mode` | `click`（页面浮窗）/ `click-sidebar`（只进侧栏）；旧值 `auto` / `auto-sidebar` 会被归一 |
| `insight_label` | 浮标文字 |
| `insight_position` | `follow` / `fixed` |
| `insight_preset` | 当前选中的口径 id |
| `insight_system` | 当前生效的口径全文 |
| `insight_overrides` | 对内置口径的修改 |
| `insight_custom` | 自定义口径列表 |
| `insight_thread` | 追问线程 |
| `last_insight` | 最近一次解读记录 |
| `panel_bg` / `panel_font_size` | 侧栏外观 |
| `insight_autopush` | 页面推送开关，**默认 `false`** |

例：

```js
chrome.storage.local.set({ insight_mode: "click-sidebar" });
```

### 想打开页面自动注入

需要**两处一起开**，只开一处会静默空转（生产端与消费端互不感知，不报错）：

1. `cordis.patch.yml` 里把 `dsh-insight-page-injector` 那两行取消注释；
2. `chrome.storage.local.set({ insight_autopush: true })`。

本仓库的实现是**有界**的：单次最多 4000 字符、正文里出现注入标记（自身回声）就整条跳过、单会话累计 60000 字符封顶。

## 已知限制

- 侧栏宽度由浏览器决定（Chrome 最小约 320px），扩展无法控制。
- Markdown 渲染器是零依赖自研的，**不支持表格**；支持标题、列表、引用、代码块、行内代码、加粗、链接。
- 只在 `http(s)` 页面上工作：`file://` 本地文件、PDF 阅读器、扩展商店等页面注入不了内容脚本。**正文嵌在 iframe 里的页面是支持的** —— 内容脚本会在所有帧里运行（含 `srcdoc` / `about:blank` 帧）。
- 只在 Chrome / Edge（MV3）上验证过，未测 Firefox。
- 划词解读只处理单段选区，不做整页摘要。
- 划词解读不建会话、不写日志，是一次性的问答。

## 开发

```bash
git clone https://github.com/Suguyun/dsh-insight
cd dsh-insight
node tests/run.mjs      # 或 npm test
```

`tests/` 下是 22 个自包含套件（装好 dsh 时全部运行、合计 **475** 项断言；`test-host-mt` 与 `test-presets` 需要装好 dsh 才会跑，裸克隆里自动 SKIP），覆盖「划词不自动发请求」、侧栏开合闸门、孤儿脚本守卫、侧栏视图与追问、Markdown 渲染、设置页、口径预设、内置 API 引擎、抓包脱敏、安装器目录层级等。

每个套件自带 DOM / chrome API 打桩并直接 import 仓库源码，不需要构建。其中 `test-host-mt` 与 `test-presets` 直接测 `host/insight.js`，需要能解析到 dsh 的 `@deepseek-ai/dsh-llm`；裸克隆里它们会打印 `SKIP` 并计为跳过，而不是失败。

侧栏截图（`docs/screenshot.png`）由 headless Edge + playwright-core 渲染生成。

## 致谢

本项目 fork 自 [stuarthu/dsh-chrome](https://github.com/stuarthu/dsh-chrome)（MIT）。上游提供了桥接、浏览器工具与页面注入的原始实现；本仓库在其之上做了划词解读、侧栏原生多轮追问、设置内嵌、外观定制等改造，并收紧了页面注入与正文上限。上游的版权与许可声明按 MIT 要求保留在 `LICENSE` 中。

## License

MIT，见 [`LICENSE`](LICENSE)。
