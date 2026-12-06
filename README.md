# Zen AI Commander

An agentic AI command palette for **Zen Browser** (Sine / Cosine) styled after **shadcn/ui AI Elements** — powered by **DeepSeek** or any OpenAI-compatible API (OpenRouter, OpenAI, Gemini, or local Ollama).

## Features & UI/UX Design

- **Tab Group Colors × shadcn/ui AI Elements** — Mirrors Zen Tab Group Colors' signature silhouette (solid colored top header pill with auto-contrast text + `1.5px` soft tinted card outline + pastel swatch picker) combined with shadcn/ui AI Elements agentic patterns.
- **Dynamic Active-Folder Color Sync** — Automatically adapts its header pill, card outline, user bubbles, focus ring, and send button to match whichever colored Zen folder your active tab belongs to (toggleable in Settings, with 9 pastel fallback swatches).
- **Live SSE Streaming + Shimmer** — Responses stream token-by-token into a clean `Chat` / `Message Scroller` thread with animated shimmer states.
- **Collapsible `Trace` (`Reasoning` & `Tool`)** — DeepSeek reasoning (`deepseek-reasoner` / R1) renders in an expandable **Reasoning** trace, and every browser tool call renders as a collapsible **Tool** trace with live spinner/status icons and expandable JSON Input/Output inspector.
- **Clickable `Sources`** — When summarizing tabs or folders, read pages appear as clickable source pills that jump straight to that tab in Zen Browser.
- **Inline `Model Selector` & `Context` Pill** — Switch providers/models directly inside the `Prompt Input` composer card and monitor estimated context window usage.
- **Tool `Confirmation` Card** — Prompts Approve / Deny before closing multiple tabs (configurable threshold, default ≥ 3) or opening ≥ 8 tabs at once.
- **Smart Browser & Folder Control** — Open/close/duplicate/pin/mute/switch tabs, group tabs into Zen folders with automatic **Zen Tab Group Colors** integration (color + icon), and extract text from active or sleeping tabs via 3-tier extraction.
- **Local-Only Credentials** — API keys are stored strictly in Firefox `about:config` prefs (`extensions.zenaicommander.*`).

## Installation (Sine / Zen Browser)

1. Load `/mnt/ssd/zen-ai-commander` as a local mod in **Sine** (or push to GitHub and install via repo URL).
2. Restart Zen Browser.
3. Press **`Alt + Shift + K`** or click the **sparkle icon** in the Zen sidebar/toolbar.
4. Click the **Settings (gear)** icon (or the inline **Model Selector** inside the prompt bar), choose **DeepSeek** (or another provider), add your API key, and click **Save**.

## Example Commands

- `YouTube tabs 5k open karanna`
- `Summarize this page in 5 bullet points`
- `Me article eke Sinhala summary ekak denna`
- `Summarize all tabs in the CyberZone folder`
- `Close all duplicate tabs`
- `Group my coding tabs into a folder called Dev with blue color and code icon`
- `Search YouTube for Zen Browser tips and React 19 tutorial in 2 tabs`

## Preferences (`about:config`)

| Preference | Default | Description |
| :--- | :--- | :--- |
| `extensions.zenaicommander.provider` | `deepseek` | Provider preset key |
| `extensions.zenaicommander.baseUrl` | `https://api.deepseek.com/v1` | OpenAI-compatible API base URL |
| `extensions.zenaicommander.model` | `deepseek-chat` | Active model |
| `extensions.zenaicommander.apiKey` | *(empty)* | Your API key (stored locally) |
| `extensions.zenaicommander.shortcut` | `Alt+Shift+K` | Global toggle shortcut |
| `extensions.zenaicommander.confirmThreshold` | `3` | Confirm before closing ≥ N tabs |
