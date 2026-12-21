# dsh-insight

[![Latest release](https://img.shields.io/github/v/release/Suguyun/dsh-insight)](https://github.com/Suguyun/dsh-insight/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Select text anywhere in your browser and let a model explain it — or hand the whole browser to the dsh agent.**

- **Just want selection insights?** Point it at an OpenAI-compatible API; no local dsh required.
- **Want your local DSH model or browser tools?** Add the optional host half and let the dsh agent read pages, click, capture traffic and open tabs.

<img src="docs/screenshot.png" alt="side panel" width="360" />

## What it does

### Select to interpret

Select text on a page and a small badge appears; **nothing is sent until you click it**, so idle selections cost no tokens. Selections inside input fields are ignored.

- Results appear in a page card by default, or only in the side panel. In side-panel-only mode, a closed panel shows no badge and sends no request.
- Only two cases interpret automatically: a pinned card updates in place on new selections, or an open side panel receives results directly.

### Page card

- Markdown rendering: headings, lists, quotes, code blocks and links stay readable.
- Copy the result, 📌 pin it, drag it by its title bar, or resize it from the bottom-right corner (size is remembered).
- Follows the selection, or stays fixed in the bottom-right corner.

### Side panel

- Interpretations and follow-ups are rendered as Markdown, with an elapsed timer while generating.
- Keep up to 16 turns of context while following up; a new selection starts a new thread.
- Long quoted selections collapse automatically and can be expanded or edited before re-interpreting.
- Settings open right inside the side panel, with no separate tab needed.

### Settings

- Three tabs — Model / Prompt / Appearance — with a persistent save bar at the bottom.
- **Model**: choose Auto (uses Built-in API when an API key is set, otherwise Local DSH), Built-in API, or Local DSH. Built-in API needs only a URL, key and model name.
  - Enter either a full endpoint or a bare host: `/chat/completions` is appended automatically, and a 404 triggers a retry at `/v1/chat/completions`.
  - For the configured API origin, a DNR rule removes the `Origin` request header, which keeps extensions working with gateways that reject `chrome-extension://` origins.
- **Prompt**: badge text, result location, card position, and six editable built-in presets (default, one-liner, literal translation with terms, code/error walkthrough, critical review, plain-language explanation), plus custom presets.
- **Appearance**: side-panel background color and font size apply immediately; embedded settings follow the panel colors too.

### Hand it to the dsh agent

With the host half installed, dsh gains eight tools: `browser_get_page`, `browser_list_tabs`, `browser_navigate`, `browser_click`, `browser_open_tab`, `browser_start_capture`, `browser_stop_capture` and `browser_capture_requests`.

- Capture runs over CDP and redacts credentials by default.
- Navigate, click, open-tab and start-capture require explicit intent words in the current user message.
- Optional automatic page injection is off by default and requires enabling both the host and extension sides (see Configuration).

## Layout

| Path | Contents |
| --- | --- |
| `extension/` | MV3 extension: selection, page card, side panel, settings, Built-in API client |
| `host/bridge.js` | WebSocket bridge between the extension and local dsh |
| `host/insight.js` | Local DSH interpretation route `POST /dsh-insight` |
| `host/browser-tools.js` | `browser_*` agent tools |
| `host/page-injector.js` | Optional page injection (not mounted by default) |

With the Built-in API engine, the extension alone is enough; the Local DSH engine and `browser_*` tools need the host half.

## Install

### Option A: Built-in API only (extension only)

For when you don't want to run dsh and only need selection insights and side-panel follow-ups. Chrome / Edge ≥ 118.

1. Get the extension:
   - Download and unzip `dsh-insight-<version>.zip` from the [latest release](https://github.com/Suguyun/dsh-insight/releases/latest); or
   - Run `npx github:Suguyun/dsh-insight install` (not published to npm, so the `github:` prefix is required). It copies the extension and prints the directory to load.
2. Open `chrome://extensions` (or `edge://extensions`), enable Developer mode, choose "Load unpacked", and select the directory that **directly contains `manifest.json`**.
3. Click the dsh-insight toolbar icon to open the side panel, go to Settings → Model, select Built-in API (or leave Auto), fill in the API URL, API key and model name, then save.

### Option B: Local DSH (host + extension)

For local DSH interpretations or the `browser_*` agent tools. Requires Node.js ≥ 18, pnpm and a dsh web profile (default `http://127.0.0.1:3080`).

```bash
dsh plugin --profile web add github:Suguyun/dsh-insight
```

If GitHub HTTPS is restricted, clone with SSH inside `~/.dsh/profiles/web` and run `dsh plugin --profile web add ./dsh-insight` (do not use `link:`).

Install the extension as in Option A steps 1–2. To verify: with the Local DSH engine, the side panel header should show 「桥接已连接」 (bridge connected). If it shows disconnected, make sure `dsh web` is running and `dsh_url` points to it.

> The extension is loaded in place: after updating, copy the files again, click "Reload" on the extensions page, and refresh open tabs.

## Data and permissions

- Selection text and page URL/title go to your configured model API or local dsh; the API key stays in local `chrome.storage.local`.
- Outbound requests only go to your configured model API URL, your configured dsh URL (Local DSH engine or agent tools), and the `127.0.0.1:9222` CDP endpoint used as a fallback for cross-extension pages. No telemetry.
- Automatic page injection is off by default; capture is redacted by default; mutating tools accept only explicit intent words from the current user message.

| Permission | Why |
| --- | --- |
| `sidePanel` / `storage` | open the side panel, save settings |
| `tabs` / `activeTab` / `scripting` / `webNavigation` | read page info, list tabs, navigation and injection |
| `declarativeNetRequest` | remove the `Origin` header only for the configured API origin |
| `debugger` | CDP capture (shows a debugging banner on the tab) |
| `<all_urls>` | content script runs on any web page |

## Configuration

Settings live in `chrome.storage.local`: `dsh_url`, `insight_engine` (`auto` / `api` / `dsh`), `insight_api_url`, `insight_api_key`, `insight_api_model`, `insight_mode`, `insight_label`, `insight_position`, `insight_card_size`, `insight_preset`, `insight_system`, `insight_overrides`, `insight_custom`, `insight_thread`, `last_insight`, `panel_bg`, `panel_font_size`, `insight_autopush` (default `false`).

Automatic page injection requires both: uncomment `dsh-insight-page-injector` in `cordis.patch.yml`, and set `insight_autopush: true`. Injection is capped at 4,000 characters per push and 60,000 characters per session.

## Development

```bash
node tests/run.mjs   # 22 self-contained suites, 475 assertions with dsh installed
```

Known limits: Markdown rendering has no tables; content scripts run on `http(s)` pages only; targets Chrome / Edge ≥ 118 MV3, Firefox untested.

Forked from [stuarthu/dsh-chrome](https://github.com/stuarthu/dsh-chrome); its MIT copyright notice is preserved in [`LICENSE`](LICENSE).
