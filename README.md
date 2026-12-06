# Zen AI Commander

An AI-powered command palette mod for **Zen Browser** (Sine / Cosine) that lets you control tabs, auto-group folders, and summarize web pages or entire tab folders using **DeepSeek** or any OpenAI-compatible API (OpenRouter, OpenAI, Gemini, or local Ollama).

## Features

- **Natural Language Tab Control** — Open multiple tabs, run site-specific searches, close tabs by domain/title, close duplicates, pin, mute, reload, or switch tabs (supports English, Sinhala, and Sinhlish prompts).
- **Smart Zen Folder Grouping** — Automatically groups tabs into Zen folders and integrates directly with **Zen Tab Group Colors** to apply folder colors and icons.
- **Page & Folder Summarizer** — Extracts readable text from the active tab or multiple tabs inside a Zen folder (with 3-tier extraction: direct DOM, live remote frame script, and HTTP fetch fallback for sleeping tabs) and renders clean Markdown summaries with one-click copy.
- **Multi-Provider Support** — Built-in presets for DeepSeek (`deepseek-chat`), OpenRouter, OpenAI, Gemini (OpenAI-compatible endpoint), local Ollama (free, no key required), or any custom OpenAI-compatible URL.
- **Safe Execution** — Prompts for inline confirmation before closing multiple tabs (configurable threshold, default ≥ 3) or opening ≥ 8 tabs at once.
- **Local-Only Credentials** — Your API key is stored only in Firefox `about:config` preferences (`extensions.zenaicommander.*`) and never written to the repository.

## Installation (Sine / Zen Browser)

1. Load `/mnt/ssd/zen-ai-commander` as a local mod in **Sine** (or push to GitHub and install via your repo URL).
2. Restart Zen Browser.
3. Open the command bar via **`Alt + Shift + K`** or click the **sparkle icon** in the Zen sidebar/toolbar.
4. Click the **Settings (gear)** icon, choose **DeepSeek** (or another provider), paste your API key, and click **Save Settings**.

## Example Commands

- `YouTube tabs 5k open karanna`
- `Summarize this page in 5 bullet points`
- `Me article eke Sinhala summary ekak denna`
- `Summarize all tabs in the CyberZone folder`
- `Close all duplicate tabs`
- `Close all YouTube tabs`
- `Group my coding tabs into a folder called Dev with blue color and code icon`
- `Search YouTube for Zen Browser tips and React 19 tutorial in 2 tabs`

## Preferences (`about:config`)

| Preference | Default | Description |
| :--- | :--- | :--- |
| `extensions.zenaicommander.provider` | `deepseek` | Provider preset key |
| `extensions.zenaicommander.baseUrl` | `https://api.deepseek.com/v1` | OpenAI-compatible API base URL |
| `extensions.zenaicommander.model` | `deepseek-chat` | Model name |
| `extensions.zenaicommander.apiKey` | *(empty)* | Your API key |
| `extensions.zenaicommander.shortcut` | `Alt+Shift+K` | Global toggle shortcut |
| `extensions.zenaicommander.confirmThreshold` | `3` | Confirm before closing ≥ N tabs |
# zen-ai-commander
