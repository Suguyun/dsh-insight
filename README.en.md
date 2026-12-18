# dsh-insight

[![Latest release](https://img.shields.io/github/v/release/Suguyun/dsh-insight)](https://github.com/Suguyun/dsh-insight/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A browser companion for dsh (DeepSeek Harness).** Select text for an instant interpretation, follow up in the side panel, and give the dsh agent eyes and hands in the browser: read pages, click, capture traffic and open tabs.

<img src="docs/screenshot.png" alt="side panel" width="360" />

## Features

- **Select-to-interpret**: a badge appears on selection and nothing is sent until you click it (no automatic token use by default).
  - Results go to a **page card** (`click`, default) or the **side panel only** (`click-sidebar`).
  - Two exceptions auto-interpret: a **pinned card** updates in place on new selections, and an **open side panel** receives results directly.
  - Selections inside inputs are ignored; `click-sidebar` does nothing while the panel is closed.
- **Page card**: Markdown, 📌 pin, drag, resize (remembered), copy, follow-selection or fixed position.
- **Side panel**: native multi-turn follow-ups (16 turns of history), Markdown, copy; the quoted selection can be collapsed and edited before re-interpreting.
- **Embedded settings**: Model / Prompt / Appearance tabs, panel background and font size, six editable built-in presets plus custom ones.
- **Built-in API engine**: no local dsh required. Pick an engine and enter an OpenAI-compatible URL, key and model.
  - Appends `/chat/completions` automatically; retries `/v1/chat/completions` when a bare-host URL returns 404.
  - For gateways that reject `chrome-extension://` origins, a DNR rule removes the `Origin` header scoped to the configured API origin.
- **Agent tools**: `browser_get_page`, `browser_list_tabs`, `browser_navigate`, `browser_click`, `browser_open_tab`, `browser_start_capture`, `browser_stop_capture`, `browser_capture_requests`.
  Capture is redacted by default; mutating actions require explicit intent words in the current user message.

## Layout

- `extension/`: MV3 extension (side panel, selection, page card, settings).
- `host/bridge.js`, `host/browser-tools.js`, `host/insight.js`: local dsh bridge, agent tools and interpretation route; `host/page-injector.js` is not mounted by default.

With the Built-in API engine, the extension alone is enough; the Local DSH engine and `browser_*` tools need the host half.

## Install

**1. Host half** (needs a dsh web profile, default `http://127.0.0.1:3080`, plus Node.js ≥ 18 and pnpm):

```bash
dsh plugin --profile web add github:Suguyun/dsh-insight
```

If GitHub HTTPS is restricted, clone with SSH inside `~/.dsh/profiles/web` and run `dsh plugin --profile web add ./dsh-insight` (do not use `link:`).

**2. Extension** (Chrome / Edge ≥ 118):

- Release zip: download `dsh-insight-<version>.zip` from the [latest release](https://github.com/Suguyun/dsh-insight/releases/latest) and unzip it;
- Or CLI: `npx github:Suguyun/dsh-insight install` (not published to npm, so the `github:` prefix is required).

In `chrome://extensions` (or `edge://extensions`) enable Developer mode, choose "Load unpacked", and select the directory that **directly contains `manifest.json`**. The extension is loaded in place; after updating, copy the files again and click "Reload".

**3. Verify**: with the Local DSH engine, the panel header should show 「桥接已连接」 (bridge connected).

## Data and permissions

- Selection text and page URL/title go to your local dsh or the model API you configured; the API key stays in local `chrome.storage.local`.
- Outbound requests only go to your configured dsh URL, your configured model API URL, and the `127.0.0.1:9222` CDP endpoint used as a fallback for cross-extension pages. No telemetry.
- Automatic page injection is off by default; capture is redacted by default.

| Permission | Why |
| --- | --- |
| `sidePanel` / `storage` | side panel, settings storage |
| `tabs` / `activeTab` / `scripting` / `webNavigation` | read pages, list tabs, navigation and injection |
| `declarativeNetRequest` | remove the `Origin` header only for the configured API origin |
| `debugger` | CDP capture (shows a debugging banner on the tab) |
| `<all_urls>` | content script runs on any web page |

## Configuration and development

Settings are stored in `chrome.storage.local`: `dsh_url`, `insight_engine` (`auto`/`api`/`dsh`), `insight_api_url`, `insight_api_key`, `insight_api_model`, `insight_mode`, `insight_label`, `insight_position`, `insight_preset`, `insight_system`, `insight_overrides`, `insight_custom`, `insight_thread`, `last_insight`, `panel_bg`, `panel_font_size`, `insight_autopush` (default `false`).

- Automatic page injection requires both: uncomment `dsh-insight-page-injector` in `cordis.patch.yml`, and set `insight_autopush: true`.
- Known limits: no tables in Markdown; `http(s)` pages only; Chrome/Edge MV3; Firefox untested.

```bash
node tests/run.mjs   # 22 self-contained suites, 475 assertions with dsh installed
```

Forked from [stuarthu/dsh-chrome](https://github.com/stuarthu/dsh-chrome); its MIT copyright notice is preserved in [`LICENSE`](LICENSE).
