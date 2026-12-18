# dsh-insight

[![Latest release](https://img.shields.io/github/v/release/Suguyun/dsh-insight)](https://github.com/Suguyun/dsh-insight/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A browser companion for dsh (DeepSeek Harness).** Select any text on a page and get an instant interpretation, then keep discussing it in the side panel — while giving the dsh agent eyes and hands on the browser: read pages, click, capture traffic, open tabs.

![side panel](docs/screenshot.png)

## Features

### Select-to-interpret

Select text and a small badge appears (label configurable, default "解读"). **Nothing is sent until you click it** — then the **selection text + page URL + title** go to your local dsh and the answer is rendered as Markdown.

**By default only the badge click triggers a model call. Selecting text costs no tokens.** An interpretation is a model request, so auto-interpreting would burn one on every selection; that step is deliberately kept manual.

There are exactly two exceptions, both of which mean you already said "I am looking at this right now":

- **the card is pinned** — a new selection updates that same card in place, no badge click needed;
- **the side panel is open** — you are sitting in front of the panel waiting for results, so the selection goes straight to dsh (`click` pops a page card, `click-sidebar` writes to the panel).

Outside those two states a selection only ever shows the badge. Selections inside inputs or text areas do not count — you are probably editing text, not asking for a reading.

Two ways to show the result:

| Mode | Where the result goes |
| --- | --- |
| `click` (default) | floating card on the page |
| `click-sidebar` | side panel only |

The old `auto` / `auto-sidebar` modes are gone; stale values in storage are normalized to `click` / `click-sidebar`, so an upgrade will not silently resume auto-interpreting.

The badge always follows the latest selection and never stacks up. The floating card can either follow the selection or stay pinned to the bottom-right. Answers in that card are **rendered as Markdown** as well, with inline styles so the page's CSS cannot interfere.

The 📌 button in the card's title bar pins it: clicking elsewhere no longer dismisses it, and the next selection **updates that same card in place** (no new card, no jumping position), with a brief border flash so you notice the swap. Hold the title bar (the `⠿` grip) to drag the card anywhere — **dragging pins it automatically**: moving the card by hand means you want to keep it.

The hatched handle in the bottom-right corner **resizes** the card (both width and height); the body scrolls inside its own box. The size you drag out is remembered and reused by the next card — your reading width rarely changes, so there is no point re-dragging it for every selection.

The `⧉` button on the title bar copies the current answer as plain text (the icon turns into `✓`). Scrolling to the end of the card does not drag the whole page along.

The badge appears **right above the pointer** — at mouse-up the cursor sits at the end of the selection, so the button grows above it and your eyes never have to hunt for it; if there is no room above (pointer near the top of the viewport) it flips below. Keyboard selections (`Shift`+arrows, `Cmd+A`) leave the pointer elsewhere, so the badge falls back to the selection box instead of jumping across the page.

The badge itself is tuned for hands: it highlights on hover, double-click word selection or triple-click paragraph selection will not fire a request, it disappears on page scroll, and it fades out after 3 seconds of neglect (the countdown pauses while the pointer is on it).

**When the side panel is closed, the sidebar-only `click-sidebar` mode shows no badge and interprets nothing** — there is nowhere to show the result, so firing a model call would be pointless. The page-card mode is unaffected: its result is drawn on the page and never needed the side panel.

### The selected text is collapsible — and editable

The "selection" block in the panel is folded to ~5 lines past 160 characters (with a fade), with an expand toggle; even expanded it stays capped so it cannot push the answer off-screen.

Selections are often imprecise — hit **Edit**, fix the text, then **re-interpret with this text**. The button stays disabled until you actually change something.

### Native multi-turn follow-up in the side panel

An input box sits right below the answer (`Enter` to send, `Shift+Enter` for a newline). Follow-ups are real multi-turn requests carrying the last 16 turns (4000 chars each) — no jumping elsewhere to start a new session.

### Settings live in the side panel

Click **设置** in the panel header to switch in place; the button becomes **返回解读**. No detour to the extension options page. The settings view is lazily loaded. The page is split into **Model / Read / Appearance** tabs with a sticky save bar; appearance changes still apply live.

### Configurable appearance

Panel background color and font size (11–20 px), following light/dark theme.

### Interpretation presets: built-in + custom

Six built-in presets: **默认解读**, **一句话讲清**, **直译 + 术语**, **代码 / 报错讲解**, **批判性审阅**, **讲给完全不懂的人**.

Built-ins are **editable** (edits are stored as an override layer and can be reset), and you can add any number of custom presets.

### Built-in API engine: no local dsh required

The settings page has a **Model service** section. The interpretation engine can be **Auto** (use the built-in API when an API key is set, otherwise local DSH), **Built-in API**, or **Local DSH**. With an OpenAI-compatible base URL, key and model name filled in, the extension calls `<base>/chat/completions` itself — no running `dsh web` needed.

- Fill in the base URL (`https://api.deepseek.com` or `https://xxx/v1`); `/chat/completions` is appended automatically, and an already-complete endpoint is used as-is. Only http/https is accepted.
- If a bare-host URL returns 404, the request is retried once at `/v1/chat/completions` with the same body and auth, covering gateways mounted only under `/v1`.
- Some gateways reject the browser extension's `Origin: chrome-extension://…` header with an empty 403. The extension registers a `declarativeNetRequest` rule scoped to the configured API origin only, removing the `Origin` header for that endpoint.
- The API key lives only in local `chrome.storage.local` and is sent directly to your provider — there is no proxy server and no telemetry.
- Requests mirror the dsh path: `system` (current preset) + selection prompt + up to 16 follow-up turns; `max_tokens = 4000`, a 120-second timeout, and a truncation note appended when `finish_reason=length`.
- Built-in presets (`presets.js`) are bundled with the extension, so the settings page works offline and no longer fetches presets from the host.
- Picking **Built-in API** without a key reports an error instead of silently falling back to dsh; the panel status line follows the active engine.
- Prompt assembly, presets and history trimming are shared with the host through `extension/src/presets.js`.

### Agent-side `browser_*` tools

With the host half installed, the dsh agent gets 8 tools: `browser_get_page`, `browser_list_tabs`, `browser_navigate`, `browser_click`, `browser_open_tab`, `browser_start_capture`, `browser_stop_capture`, `browser_capture_requests`.

Traffic capture uses CDP and **redacts credentials by default** (`redactCredentials: true`). Actions that mutate the page (navigate / click / open tab / start capture) additionally require explicit intent keywords in the current user message — that is a prompt-injection gate, not a bug.

## Layout

The extension handles selection, the side panel, the floating card and settings; the host half provides the local dsh bridge and agent tools.
For **Built-in API** selection interpretation, the extension alone is enough; install the host half when you want the Local DSH engine or `browser_*` tools.

| Path | Role |
| --- | --- |
| `extension/` | MV3 extension: side panel, selection, floating card, settings |
| `host/bridge.js` | WebSocket bridge between extension and dsh (`/dsh-insight/bridge`) |
| `host/browser-tools.js` | registers the `browser_*` tools |
| `host/insight.js` | the interpretation route, `POST /dsh-insight` |
| `host/page-injector.js` | injects "current page" into the session — **not mounted by default**, see below |

Protocol details: `docs/bridge-protocol.md` (Chinese).

## Requirements

- Built-in API mode only needs a browser; the Local DSH engine and `browser_*` tools need a running dsh with the web profile enabled (default `http://127.0.0.1:3080`)
- Node.js ≥ 18 and pnpm (`dsh plugin` shells out to it)
- Chrome or Edge ≥ 118

## Install

### 1. Host half

```bash
dsh plugin --profile web add github:Suguyun/dsh-insight
```

This installs the package and writes `dsh-insight` into that profile's `dsh.profile.bundles` (`dsh plugin` is a pnpm forwarder that reconciles the bundle list afterwards).

> **Why not `link:` to a local clone?** Node resolves dependencies by a module's *real path*. A symlinked package physically lives outside the profile and therefore cannot resolve dsh's own `@deepseek-ai/dsh-llm`, so the plugins fail to load.

If HTTPS access to github.com is restricted (so the `github:` spec cannot be fetched), clone over SSH **inside** the profile directory instead — that keeps it within the profile, so dependencies resolve:

```bash
cd ~/.dsh/profiles/web
git clone git@github.com:Suguyun/dsh-insight.git
dsh plugin --profile web add ./dsh-insight
```

### 2. Extension

**Option A — use the release package (no CLI needed)**

Download `dsh-insight-<version>.zip` from the [latest release](https://github.com/Suguyun/dsh-insight/releases/latest) and unzip it into a directory you will **keep in place** (`manifest.json` sits at the root of the unzipped folder).

**Option B — CLI**

```bash
npx github:Suguyun/dsh-insight install
```

It copies the extension to a stable per-user directory and prints the path.
Note: this package is **not published to npm**, so the `github:` prefix is required — a bare `npx dsh-insight` will fail.

Either way, then — **select the directory that directly contains `manifest.json`**:

1. Open `chrome://extensions` (or `edge://extensions`) and enable Developer mode;
2. Choose "Load unpacked" and select that directory;
3. Click the toolbar icon to open the side panel.

With the CLI the directory is `…/dsh-insight/` **itself**, with the manifest at its root — there is deliberately **no nested** `extension/` level. Picking the parent yields "manifest file is missing or unreadable"; Edge is right, that level has no `manifest.json`.

The extension is loaded **in place** from that directory: after editing sources (or upgrading), copy the files again and hit "Reload" on the extensions page. Do not delete the directory, or the extension breaks.

### 3. Verify

The panel header should read **「桥接已连接」** (bridge connected). If it says disconnected, make sure dsh is running, the URL is right, then reload the page.

## Data flow and privacy

- Selection interpretation POSTs the **selection text + page URL / title** to `{your dsh}/dsh-insight` by default, and dsh generates the answer with the model *you* configured; with the **Built-in API** engine the extension POSTs directly to the model service URL you entered. Whether that text leaves your machine depends on the provider you chose.
- The extension's own outbound requests are your configured dsh origin (default `127.0.0.1:3080`), the model API URL you enter, and the CDP endpoint `127.0.0.1:9222` used as a fallback for cross-extension pages. The API key is stored only in local `chrome.storage.local`; there is no proxy server and no telemetry.
- **Automatic page injection is off by default** (both layers: the host plugin is not mounted, and the extension push flag defaults to `false`). If you enable it, page bodies you browse will enter the model context.
- Capture is redacted by default; raw traffic requires explicitly setting `redactCredentials: false` in `cordis.patch.yml`.

## Permissions

| Permission | Why |
| --- | --- |
| `sidePanel` | the side panel itself |
| `storage` | settings and the last interpretation |
| `declarativeNetRequest` | remove the `Origin` header on requests to the configured API origin, for gateways that reject extension origins |
| `tabs` / `activeTab` | list tabs, read the active tab |
| `scripting` | inject scripts to read text/links and to click |
| `webNavigation` | push page changes on tab switch / navigation / SPA route change |
| `debugger` | capture network requests via CDP (`Network.enable`) |
| `<all_urls>` | the content script needs to run on any page you browse |

`debugger` is a strong permission and is used only for capture; it shows the "being debugged" banner on the target tab and detaches when capture stops.

Also note: **another extension's `chrome-extension://` pages** can be neither scripted nor read via `debugger`; the only channel is the browser remote debugging protocol, so reading those requires launching the browser with `--remote-debugging-port=9222`.

## Configuration

Settings (dsh URL, engine and model service URL/key/model, badge label, where results go, card position, panel background/font size, interpretation preset) live in `chrome.storage.local`:

| Key | Meaning |
| --- | --- |
| `dsh_url` | dsh origin |
| `insight_engine` | interpretation engine: `auto` / `api` / `dsh` |
| `insight_api_url` | built-in API base URL |
| `insight_api_key` | built-in API key (stored locally only) |
| `insight_api_model` | built-in API model name |
| `insight_mode` | `click` (page card) / `click-sidebar` (side panel only); legacy `auto` / `auto-sidebar` values are normalized |
| `insight_label` | badge text |
| `insight_position` | `follow` / `fixed` |
| `insight_preset` | selected preset id |
| `insight_system` | effective preset text |
| `insight_overrides` | edits to built-in presets |
| `insight_custom` | custom presets |
| `insight_thread` | follow-up thread |
| `last_insight` | last interpretation record |
| `panel_bg` / `panel_font_size` | panel appearance |
| `insight_autopush` | page push flag, **default `false`** |

```js
chrome.storage.local.set({ insight_mode: "click-sidebar" });
```

### Enabling automatic page injection

Both must be turned on — enabling only one silently does nothing:

1. Uncomment the `dsh-insight-page-injector` rows in `cordis.patch.yml`;
2. `chrome.storage.local.set({ insight_autopush: true })`.

The implementation here is **bounded**: at most 4000 chars per injection, whole injection skipped when the body contains its own marker (self-echo), and a 60000-char per-session budget.

## Known limitations

- Panel width is browser-controlled (Chrome's minimum is ~320 px); extensions cannot set it.
- The Markdown renderer is dependency-free and self-written: **no table support**; headings, lists, quotes, fenced code, inline code, bold and links are supported.
- `http(s)` pages only: `file://` files, the PDF viewer and the extension gallery cannot receive content scripts. **Pages whose body lives inside an iframe are supported** — the content script runs in every frame (including `srcdoc` / `about:blank` frames).
- Verified on Chrome / Edge (MV3) only, not on Firefox.
- Interpretation handles a single selection only; it does not summarize whole pages.
- Interpretation creates no session and writes no logs — it is a one-shot Q&A.

## Development

```bash
git clone https://github.com/Suguyun/dsh-insight
cd dsh-insight
node tests/run.mjs      # or: npm test
```

`tests/` holds 22 self-contained suites (**475** assertions when all run; `test-host-mt` and `test-presets` need an installed dsh and SKIP in a bare clone) covering manual-only triggering, the sidebar-open gate, the orphaned-content-script guard, panel views and follow-ups, Markdown rendering, the options page, presets, the built-in API engine, capture redaction and the installer's target layout.

Each suite ships its own DOM / chrome API stubs and imports repository sources directly — no build step. `test-host-mt` and `test-presets` exercise `host/insight.js` and need dsh's `@deepseek-ai/dsh-llm` to resolve; in a bare clone they print `SKIP` and count as skipped rather than failing.

The panel screenshot (`docs/screenshot.png`) is rendered with headless Edge + playwright-core.

## Credits

This project is a fork of [stuarthu/dsh-chrome](https://github.com/stuarthu/dsh-chrome) (MIT). Upstream provided the original bridge, browser tools and page injector; this repository adds select-to-interpret, native multi-turn follow-up, in-panel settings and appearance customization, and tightens page injection and body-size limits. The upstream copyright and permission notice is retained in `LICENSE` as MIT requires.

## License

MIT — see [`LICENSE`](LICENSE).
