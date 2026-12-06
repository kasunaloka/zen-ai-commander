# Zen AI Commander

A keyboard-first agentic AI command bar for **Zen Browser** (Sine / Cosine) — powered by **DeepSeek** or any OpenAI-compatible API (OpenRouter, OpenAI, Gemini, or local Ollama).

## Redesigned UI/UX & Mechanics (v0.2.0)

- **Adaptive Frosted Glass Shell + Luminous Edge** — Starts as a compact Spotlight-style command launcher with live active-tab context, quick command cards, and recent prompts, then transitions cleanly into a full conversation thread with an **Expand / Compact (`600px` ↔ `760px`)** toggle and animated top progress beam while generating.
- **Dynamic Active-Folder Color Sync** — Mirrors your active Zen folder's accent color (via Zen Tab Group Colors or `--zen-primary-color`) across the luminous top edge, badges, user bubbles, focus glow, and send button — with 9 pastel fallback swatches.
- **`/` Slash Command Palette** — Type `/` (or click `/`) for instant keyboard-navigable commands (`/summarize`, `/folder`, `/group`, `/dupes`, `/sinhala`, `/tabs`, `/model`, `/new`, `/settings`).
- **`@` Tab & Folder Context Attachments** — Type `@` (or click `@` / the header live pill) to fuzzy-search and attach open tabs or entire Zen folders as removable chips directly inside the composer.
- **Connected Run Timeline + 1-Click `Undo`** — Reasoning (`deepseek-reasoner` / R1) and every browser tool call render along a vertical timeline with live elapsed timers (`0.4s`), expandable JSON Input/Output inspectors, and **1-click `Undo`** on reversible browser actions (re-closing opened tabs, restoring closed tabs, reverting pin/mute/duplicate, or ungrouping folders). Undone actions automatically inform the AI on your next turn.
- **Message Editing, History Cycling & Smart Scroll** — Press `↑` / `↓` in an empty composer to cycle recent prompts, hover any user message to **Edit & Re-run** from that turn, and scroll freely while streaming with an automatic jump-to-latest button.
- **Per-Provider API Keys + Connection Tester** — Keys are stored locally per provider (`extensions.zenaicommander.apiKey.<provider>`) with a visibility toggle and live **Test Connection** check, plus seamless migration from v0.1.0 keys.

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
4. Open **Settings** (gear icon or `/settings`), pick **DeepSeek** (or another provider), enter your API key, click **Test Connection**, and **Save Changes**.

## Preferences (`about:config`)

| Preference | Default | Description |
| :--- | :--- | :--- |
| `extensions.zenaicommander.provider` | `deepseek` | Active provider preset |
| `extensions.zenaicommander.baseUrl` | `https://api.deepseek.com/v1` | OpenAI-compatible API base URL |
| `extensions.zenaicommander.model` | `deepseek-chat` | Active model |
| `extensions.zenaicommander.apiKey.<provider>` | *(empty)* | Per-provider API key (stored locally) |
| `extensions.zenaicommander.shortcut` | `Alt+Shift+K` | Global toggle shortcut |
| `extensions.zenaicommander.confirmThreshold` | `3` | Confirm before closing ≥ N tabs |
| `extensions.zenaicommander.syncFolderColor` | `true` | Auto-sync accent with active Zen folder |
