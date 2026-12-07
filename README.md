# Zen AI Commander

A monochrome obsidian, keyboard-first agentic AI command bar for **Zen Browser** (Sine / Cosine) — powered by **DeepSeek** or any OpenAI-compatible API (OpenRouter, OpenAI, Gemini, or local Ollama).

## UI/UX & Mechanics (v0.2.0)

- **Customizable Accent & Background Colors, Position Lock & Sizing** — Pick from 9 curated accent colors and 9 surface backgrounds (from Pitch Black & Obsidian to Midnight, Forest, Plum, and Paper Light) or any custom hex color with automatic surface/text contrast, toggle **Panel Position** between **Fixed (Top Center)** and **Movable (Inside Zen Window)**, adjust font size (`11px`–`17px`) and icon size (`12px`–`20px`) with live sliders, and switch panel width (`Compact 520px`, `Default 600px`, `Wide 720px`, `XL 860px`) directly inside Settings.
- **Calm Centered Home → Thread → Settings** — Opens with a centered time-of-day greeting, monochrome pill quick actions, active-tab context bar (with 1-click attach pills), and recent prompts; transitions smoothly into a clean conversation thread with an **Expand / Compact (`600px` ↔ `760px`)** toggle.
- **`/` Slash Command Palette + Custom Commands** — Type `/` (or click `/`) for built-in commands (`/summarize`, `/folder`, `/group`, `/dupes`, `/sleep`, `/split`, `/sinhala`, `/tabs`, `/model`, `/new`, `/settings`) plus your own **Custom Slash Commands** created in Settings.
- **Website Control & Visual Automation (`inspect_page` + `page_action` + `capture_tab`)** — Ask AI to interact with live websites (e.g. create a YouTube playlist & save videos, fill forms, scroll down feeds/modals, wait for popups, search inside pages) with viewport-aware scroll & visible text inspection, smart modal/SPA container scrolling, `wait_for` polling, auto-inspect after each action, automatic **Visual Screenshot Mode** on vision-capable models (Gemini 2.5 Flash, GPT-4o, Qwen-VL, etc.), per-site session permission prompts, password-field blocking, and confirmation prompts on risky/destructive clicks.
- **Floating Bottom-Right Minimize / Live-Agent Button** — Minimize the panel into a sleek circular Zen `Z` button at the bottom-right corner of the page area. Auto-minimizes during Website Control with a live step pill, accent pulse ring, and 1-click **Stop**.
- **Zen Split View & Tab Sleep Control** — Tile tabs side-by-side (`vsep`), stacked (`hsep`), or grid via `/split` or natural prompts (`"split YouTube and Notion"`), and unload inactive tabs from RAM via instant `/sleep` or `"sleep all tabs"`.
- **`@` Tab & Folder Context Attachments** — Type `@` (or click `@` / the header status pill) to fuzzy-search and attach open tabs or entire Zen folders as removable pill chips inside the composer.
- **Connected Run Timeline + 1-Click `Undo`** — Reasoning (`deepseek-reasoner` / R1) and every browser tool call render along a vertical timeline with live elapsed timers (`0.4s`), expandable JSON Input/Output inspectors, and **1-click `Undo`** on reversible actions (`open_tabs`, `close_tabs`, `manage_tabs`, `group_tabs`).
- **Message Editing, History Cycling & Smart Scroll** — Press `↑` / `↓` in an empty composer to cycle recent prompts, hover any user message to **Edit & Re-run** from that turn, and scroll freely while streaming with a floating jump-to-latest button.
- **Per-Provider API Keys + Connection Tester** — Keys are stored locally per provider (`extensions.zenaicommander.apiKey.<provider>`) with a visibility toggle, live **Test Connection** check, and a monochrome toggle switch for default wide layout.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Alt + Shift + K` | Toggle Zen AI Commander (customizable) |
| `/` | Open Slash Command menu |
| `@` | Attach open tab or Zen folder |
| `Ctrl / Cmd + M` | Quick Model Switcher |
| `Ctrl / Cmd + L` | Start New Chat |
| `↑` / `↓` | Navigate menus, or cycle recent prompts when empty |
| `Esc` | Dismiss menu → close settings / cancel confirm → double-Esc stops streaming → close panel |

## Installation (Sine / Zen Browser)

1. Load `/mnt/ssd/zen-ai-commander` as a local mod in **Sine** (or install via GitHub repo URL).
2. Restart Zen Browser.
3. Press **`Alt + Shift + K`** or click the **sparkle icon** in the Zen sidebar/toolbar.
4. Open **Settings** (gear icon or `/settings`), pick **DeepSeek** (or another provider), enter your API key, click **Test Connection**, and **Save Settings**.

## Preferences (`about:config`)

| Preference | Default | Description |
| :--- | :--- | :--- |
| `extensions.zenaicommander.provider` | `deepseek` | Active provider preset |
| `extensions.zenaicommander.baseUrl` | `https://api.deepseek.com/v1` | OpenAI-compatible API base URL |
| `extensions.zenaicommander.model` | `deepseek-chat` | Active model |
| `extensions.zenaicommander.apiKey.<provider>` | *(empty)* | Per-provider API key (stored locally) |
| `extensions.zenaicommander.shortcut` | `Alt+Shift+K` | Global toggle shortcut |
| `extensions.zenaicommander.confirmThreshold` | `3` | Confirm before closing ≥ N tabs |
| `extensions.zenaicommander.accent` | `#8B7CFF` | Accent color hex (or `#F2F2F2` monochrome) |
| `extensions.zenaicommander.bgColor` | `#131315` | Panel background color hex (auto-derives surfaces & text contrast) |
| `extensions.zenaicommander.panelMove` | `movable` | Panel positioning mode (`fixed` top-center or `movable` inside Zen window) |
| `extensions.zenaicommander.webControl` | `true` | Enable interactive Website Control (`inspect_page` & `page_action`) |
| `extensions.zenaicommander.fontSize` | `13` | Base UI font size in px (`11`–`17`) |
| `extensions.zenaicommander.iconSize` | `14` | Base icon size in px (`12`–`20`) |
| `extensions.zenaicommander.uiSize` | `default` | Panel size (`compact`, `default`, `wide`, `xl`) |
| `extensions.zenaicommander.customCommands` | `[]` | JSON array of user-defined custom `/` slash commands |
| `extensions.zenaicommander.blockedHosts` | `[]` | JSON array of permanently blocked domains that Website Control will never automate |
| `extensions.zenaicommander.fallbackModel` | *(empty)* | Optional backup model ID used automatically if the primary model returns HTTP `429` or `503` |
| `extensions.zenaicommander.sidebarActions` | `["summarize","sleep","split","settings"]` | JSON array of 4 command IDs shown in the Zen Sidebar AI Controller |
| `extensions.zenaicommander.threadsJson` | `[]` | Saved recent chat threads persisted locally in your profile |
| `extensions.zenaicommander.sidebarDock` | `false` | Dock Zen AI Commander as a persistent split sidebar |
| `extensions.zenaicommander.sidebarSide` | `right` | Docked sidebar placement (`right` or `left`) |
| `extensions.zenaicommander.pageAware` | `true` | Automatically include active tab context in chat prompts |
| `extensions.zenaicommander.auditLog` | `[]` | Timestamped audit log of recent AI website/tab actions (last 80 entries) |
| `extensions.zenaicommander.voiceEnabled` | `true` | Master toggle to enable or completely disable Voice (hides Dot-Circle Orb, Mic & Speaker icons when `false`) |
| `extensions.zenaicommander.voiceAutoSpeak` | `true` | Automatically read aloud voice-triggered AI replies via free neural TTS |
| `extensions.zenaicommander.voiceSpeakAll` | `false` | Speak all AI replies aloud (even typed prompts) |
| `extensions.zenaicommander.voiceEngine` | `fast` | Voice TTS engine (`fast` ~0.3s neural or `studio` pipelined Gemini TTS) |
| `extensions.zenaicommander.voiceName` | `Zephyr` | Free Gemini neural TTS voice preset (`Zephyr`, `Kore`, `Aoede`, `Puck`, `Leda`, `Fenrir`) |
| `extensions.zenaicommander.voiceSilenceMs` | `950` | Auto-stop silence threshold in milliseconds (`600`–`2000`) |
| `extensions.zenaicommander.voiceShortcut` | `Alt+Shift+V` | Global hands-free voice toggle shortcut |
| `extensions.zenaicommander.aiPersona` | `balanced` | AI Persona preset (`balanced`, `concise`, `developer`, `sinhala`, `agent`) |
| `extensions.zenaicommander.responseLang` | `auto` | Preferred reply language (`auto`, `en`, `si`, `sinhlish`) |
| `extensions.zenaicommander.temperature` | `0.3` | Model creativity / temperature (`0.0`–`1.0`) |
| `extensions.zenaicommander.maxAgentSteps` | `40` | Maximum autonomous tool rounds per turn (`15`–`60`) |
| `extensions.zenaicommander.customInstructions` | *(empty)* | Persistent custom system instructions |
| `extensions.zenaicommander.userMemoryJson` | `[]` | Personal Memory items remembered across sessions |
| `extensions.zenaicommander.showSidebarController` | `true` | Show the Zen Sidebar AI Controller pill & dot-circle orb above Media Controls |

## Development & Tests

- Page agent source lives in `src/page-agent.js`. After editing it, sync into `zen-ai-commander.uc.js` with:
  ```bash
  node scripts/sync-frame-agent.js
  ```
- Run the automated verification suite:
  ```bash
  node tests/run-tests.js
  ```


---

## Local Sidecar Backend (`server/` — Node.js v24 + Built-in SQLite FTS5)

For maximum speed, cross-provider free fallback (**DeepSeek → Gemini Free → OpenRouter `:free`**), SSRF-hardened parallel search caching, and SQLite FTS5 memory/playbooks, run the zero-dependency local daemon:

```bash
cp server/.env.example server/.env
chmod 600 server/.env
# Add your DEEPSEEK_API_KEY, GEMINI_API_KEY, and/or OPENROUTER_API_KEY in server/.env
node --env-file=server/.env server/index.js
```

On first launch, the daemon prints your local auth token (`~/.local/share/zen-ai-commander/token`, mode `0600`). In Zen AI Commander **Settings → AI & Models**:
1. Select **Provider:** `Zen Local Sidecar (SQLite + Router)`
2. Paste the printed token into **API Key** and click **Test Connection**

### Optional: Linux Auto-Start (`systemd --user`)
Save to `~/.config/systemd/user/zen-ai-sidecar.service`:
```ini
[Unit]
Description=Zen AI Commander Local Sidecar
After=network-online.target

[Service]
WorkingDirectory=/mnt/ssd/zen-ai-commander
ExecStart=/usr/bin/env node --env-file=/mnt/ssd/zen-ai-commander/server/.env /mnt/ssd/zen-ai-commander/server/index.js
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
```
Enable with:
```bash
systemctl --user daemon-reload && systemctl --user enable --now zen-ai-sidecar
```
