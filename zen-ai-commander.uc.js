// ==UserScript==
// @name           Zen AI Commander
// @description    shadcn/ui AI Elements command palette for Zen Browser (DeepSeek / OpenAI-compatible) with streaming, tool traces, reasoning, sources, and tab control.
// @include        main
// ==/UserScript==

(() => {
  "use strict";

  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const SVG_NS = "http://www.w3.org/2000/svg";

  const PANEL_ID = "zac-panel";
  const BUTTON_ID = "zac-toolbar-button";
  const PREF_PREFIX = "extensions.zenaicommander.";
  const ZTGC_PREF = "extensions.zentabgroupcolors.map";
  const MAX_TOOL_ROUNDS = 5;

  const ACCENT_PRESETS = [
    "#8B7CFF", "#A8BCFF", "#FFB078", "#CC96FC",
    "#8AEB82", "#F38BD1", "#FF8989", "#FFDC72", "#80DDE2"
  ];

  const PROVIDERS = {
    deepseek: {
      label: "DeepSeek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      models: ["deepseek-chat", "deepseek-reasoner"],
      contextWindow: 64000,
      needsKey: true
    },
    openrouter: {
      label: "OpenRouter",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "deepseek/deepseek-chat",
      models: ["deepseek/deepseek-chat", "deepseek/deepseek-r1", "openai/gpt-4o-mini"],
      contextWindow: 128000,
      needsKey: true
    },
    openai: {
      label: "OpenAI",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      models: ["gpt-4o-mini", "gpt-4.1-mini", "o4-mini"],
      contextWindow: 128000,
      needsKey: true
    },
    gemini: {
      label: "Gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      models: ["gemini-2.5-flash", "gemini-2.5-pro"],
      contextWindow: 1000000,
      needsKey: true
    },
    ollama: {
      label: "Ollama (Local)",
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      models: ["qwen2.5:7b", "llama3.1", "deepseek-r1:8b"],
      contextWindow: 32000,
      needsKey: false
    },
    custom: {
      label: "Custom",
      baseUrl: "",
      model: "",
      models: [],
      contextWindow: 64000,
      needsKey: true
    }
  };

  const SUGGESTIONS = [
    { icon: "file", label: "Summarize this tab", prompt: "Summarize the currently active tab in clear bullet points." },
    { icon: "folder", label: "Summarize folder", prompt: "Summarize all tabs inside the current folder and highlight key takeaways." },
    { icon: "layers", label: "Auto-group tabs", prompt: "Group my ungrouped open tabs into clean Zen folders by topic with fitting colors and icons." },
    { icon: "trash", label: "Close duplicates", prompt: "Find and close duplicate open tabs." }
  ];

  const SYSTEM_PROMPT = [
    "You are Zen AI Commander, an agent embedded inside Zen Browser.",
    "You control browser tabs, organize tabs into Zen folders (with optional colors and icons), and read web pages or folders to summarize them.",
    "Reply concisely in the same language/style the user uses (English, Sinhala, or Sinhlish).",
    "Rules:",
    "1. For tab actions (opening, closing, switching, pinning, muting, grouping), ALWAYS call the provided tools.",
    "2. Check the open tabs list in context before referencing tab indices.",
    "3. When asked to open multiple tabs (e.g., 'YouTube tabs 5k open karanna'), call open_tabs with url and count.",
    "4. When asked to summarize the active tab, a specific tab, or a folder, call read_tab_content or read_folder_content first, then write a crisp Markdown summary.",
    "5. When grouping tabs with group_tabs, pick a short folder name, a hex color (#A8BCFF, #FFB078, #8AEB82, #FF8989, #CC96FC, #80DDE2, #FFDC72), and a matching icon id from: folder, home, briefcase, code, chat, star, heart, gamepad, music, video, book, cart, globe, bolt, flame, shield, rocket, terminal, sparkles, bookmark.",
    "6. Never invent page contents if reading failed — state clearly what could not be read."
  ].join("\n");

  const TOOLS_SCHEMA = [
    {
      type: "function",
      function: {
        name: "list_tabs",
        description: "List all open tabs and Zen tab folders in the current browser window.",
        parameters: { type: "object", properties: {}, additionalProperties: false }
      }
    },
    {
      type: "function",
      function: {
        name: "open_tabs",
        description: "Open one or more tabs by URL, repeated URL count, or search queries. Optionally group them into a Zen folder.",
        parameters: {
          type: "object",
          properties: {
            url: { type: "string", description: "Single URL to open. Can combine with count." },
            count: { type: "integer", minimum: 1, maximum: 20, description: "Copies of url to open (default 1, max 20)." },
            urls: { type: "array", items: { type: "string" }, description: "Distinct URLs to open." },
            searchQueries: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  query: { type: "string" },
                  site: { type: "string", enum: ["google", "youtube", "github", "wikipedia", "reddit"] }
                },
                required: ["query"]
              }
            },
            groupName: { type: "string" },
            groupColor: { type: "string" },
            groupIcon: { type: "string" },
            background: { type: "boolean" }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "close_tabs",
        description: "Close matching tabs by index list, domain substring, title substring, or duplicate URLs.",
        parameters: {
          type: "object",
          properties: {
            tabIndices: { type: "array", items: { type: "integer" } },
            domain: { type: "string" },
            titleIncludes: { type: "string" },
            duplicates: { type: "boolean" }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "manage_tabs",
        description: "Activate, pin, unpin, mute, unmute, reload, or duplicate tabs by index.",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["activate", "pin", "unpin", "mute", "unmute", "reload", "duplicate"] },
            tabIndices: { type: "array", items: { type: "integer" } }
          },
          required: ["action", "tabIndices"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "group_tabs",
        description: "Group existing open tabs into a new Zen folder with optional color and icon.",
        parameters: {
          type: "object",
          properties: {
            tabIndices: { type: "array", items: { type: "integer" } },
            name: { type: "string" },
            color: { type: "string" },
            icon: { type: "string" }
          },
          required: ["tabIndices", "name"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "read_tab_content",
        description: "Extract readable text from the active tab or a specific tab index.",
        parameters: {
          type: "object",
          properties: {
            tabIndex: { type: "integer" },
            maxChars: { type: "integer", minimum: 1000, maximum: 24000 }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "read_folder_content",
        description: "Extract readable text from tabs inside a Zen folder.",
        parameters: {
          type: "object",
          properties: {
            folderName: { type: "string" },
            maxTabs: { type: "integer", minimum: 1, maximum: 8 }
          }
        }
      }
    }
  ];

  // ---------------- Lucide Icon Definitions ----------------

  const ICONS = {
    sparkle: [
      ["path", { d: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" }],
      ["path", { d: "M19 3l.8 2.2L22 6l-2.2.8L19 9l-.8-2.2L16 6l2.2-.8z" }]
    ],
    gear: [
      ["circle", { cx: "12", cy: "12", r: "3" }],
      ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }]
    ],
    arrowUp: [
      ["path", { d: "M12 19V5" }],
      ["path", { d: "m5 12 7-7 7 7" }]
    ],
    stop: [
      ["rect", { x: "6", y: "6", width: "12", height: "12", rx: "2", fill: "currentColor" }]
    ],
    trash: [
      ["path", { d: "M3 6h18" }],
      ["path", { d: "M8 6V4h8v2" }],
      ["path", { d: "M6 6l1 14h10l1-14" }]
    ],
    close: [
      ["path", { d: "M18 6L6 18" }],
      ["path", { d: "M6 6l12 12" }]
    ],
    copy: [
      ["rect", { x: "9", y: "9", width: "13", height: "13", rx: "2" }],
      ["path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }]
    ],
    check: [
      ["path", { d: "M20 6 9 17l-5-5" }]
    ],
    chevron: [
      ["path", { d: "m9 18 6-6-6-6" }]
    ],
    brain: [
      ["path", { d: "M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" }],
      ["path", { d: "M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" }]
    ],
    wrench: [
      ["path", { d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" }]
    ],
    alert: [
      ["path", { d: "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" }],
      ["path", { d: "M12 9v4" }],
      ["path", { d: "M12 17h.01" }]
    ],
    globe: [
      ["circle", { cx: "12", cy: "12", r: "9" }],
      ["path", { d: "M3 12h18" }],
      ["path", { d: "M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18z" }]
    ],
    file: [
      ["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }],
      ["path", { d: "M14 2v6h6" }],
      ["path", { d: "M8 13h8M8 17h6" }]
    ],
    folder: [
      ["path", { d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" }]
    ],
    layers: [
      ["path", { d: "m12 2 9 5-9 5-9-5 9-5z" }],
      ["path", { d: "m3 12 9 5 9-5" }],
      ["path", { d: "m3 17 9 5 9-5" }]
    ],
    refresh: [
      ["path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }],
      ["path", { d: "M21 3v6h-6" }]
    ],
    loader: [
      ["path", { d: "M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" }]
    ],
    book: [
      ["path", { d: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z" }],
      ["path", { d: "M4 5.5V22" }]
    ]
  };

  // ---------------- Prefs / Settings ----------------

  function getStrPref(name, fallback = "") {
    try {
      return Services.prefs.getStringPref(PREF_PREFIX + name, fallback);
    } catch {
      return fallback;
    }
  }

  function setStrPref(name, value) {
    Services.prefs.setStringPref(PREF_PREFIX + name, String(value ?? ""));
  }

  function getIntPref(name, fallback = 3) {
    try {
      return Services.prefs.getIntPref(PREF_PREFIX + name, fallback);
    } catch {
      return fallback;
    }
  }

  function setIntPref(name, value) {
    Services.prefs.setIntPref(PREF_PREFIX + name, Number(value) || 0);
  }

  function getBoolPref(name, fallback = true) {
    try {
      return Services.prefs.getBoolPref(PREF_PREFIX + name, fallback);
    } catch {
      return fallback;
    }
  }

  function setBoolPref(name, value) {
    Services.prefs.setBoolPref(PREF_PREFIX + name, Boolean(value));
  }

  function validHex(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim());
  }

  function getContrastColor(hex) {
    if (!validHex(hex)) return "#171717";
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 150 ? "#171717" : "#F8F9FA";
  }

  function getConfig() {
    const providerKey = getStrPref("provider", "deepseek");
    const preset = PROVIDERS[providerKey] || PROVIDERS.deepseek;
    const baseUrl = (getStrPref("baseUrl", preset.baseUrl) || preset.baseUrl).replace(/\/+$/, "");
    const model = getStrPref("model", preset.model) || preset.model;
    const apiKey = getStrPref("apiKey", "").trim();
    const shortcut = getStrPref("shortcut", "Alt+Shift+K") || "Alt+Shift+K";
    const confirmThreshold = Math.max(1, getIntPref("confirmThreshold", 3));
    const rawAccent = getStrPref("accent", ACCENT_PRESETS[0]);
    const accent = validHex(rawAccent) ? rawAccent.trim().toUpperCase() : ACCENT_PRESETS[0];
    const syncFolderColor = getBoolPref("syncFolderColor", true);
    return { providerKey, preset, baseUrl, model, apiKey, shortcut, confirmThreshold, accent, syncFolderColor };
  }

  // ---------------- DOM Helpers ----------------

  function make(tag, attrs = {}) {
    const el = document.createElementNS(HTML_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") el.textContent = v;
      else if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    return el;
  }

  function icon(name, size = 14, className = "") {
    const shapes = ICONS[name] || ICONS.sparkle;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    if (className) svg.setAttribute("class", className);
    for (const [tag, attrs] of shapes) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      svg.append(node);
    }
    return svg;
  }

  function copyToClipboard(text) {
    try {
      const clipboard = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
      clipboard.copyString(String(text || ""));
      return true;
    } catch {
      navigator.clipboard?.writeText?.(String(text || ""));
      return true;
    }
  }

  // ---------------- Safe Markdown + shadcn Code Block Renderer ----------------

  function appendInlineMarkdown(parent, text) {
    const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    let last = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > last) {
        parent.append(document.createTextNode(text.slice(last, match.index)));
      }
      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        parent.append(make("strong", { text: token.slice(2, -2) }));
      } else if (token.startsWith("`") && token.endsWith("`")) {
        parent.append(make("code", { class: "zac-inline-code", text: token.slice(1, -1) }));
      }
      last = regex.lastIndex;
    }
    if (last < text.length) {
      parent.append(document.createTextNode(text.slice(last)));
    }
  }

  function createCodeBlock(codeText, lang = "") {
    const wrap = make("div", { class: "zac-codeblock" });
    const bar = make("div", { class: "zac-codeblock-header" });
    bar.append(make("span", { class: "zac-codeblock-lang", text: lang || "code" }));

    const copyBtn = make("button", { class: "zac-ghost-btn zac-codeblock-copy", type: "button", title: "Copy code" });
    copyBtn.append(icon("copy", 12), make("span", { text: "Copy" }));
    copyBtn.addEventListener("click", () => {
      copyToClipboard(codeText);
      copyBtn.replaceChildren(icon("check", 12), make("span", { text: "Copied" }));
      setTimeout(() => {
        copyBtn.replaceChildren(icon("copy", 12), make("span", { text: "Copy" }));
      }, 1400);
    });
    bar.append(copyBtn);

    const pre = make("pre", { class: "zac-codeblock-pre" });
    pre.append(make("code", { text: codeText }));
    wrap.append(bar, pre);
    return wrap;
  }

  function renderMarkdown(container, markdownText) {
    container.replaceChildren();
    const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().startsWith("```")) {
        const lang = line.trim().slice(3).trim();
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        container.append(createCodeBlock(codeLines.join("\n"), lang));
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const h = make("div", { class: `zac-md-h zac-md-h${level}` });
        appendInlineMarkdown(h, headingMatch[2].trim());
        container.append(h);
        i++;
        continue;
      }

      if (/^\s*[-*•]\s+/.test(line)) {
        const ul = make("ul", { class: "zac-md-list" });
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          const li = make("li");
          appendInlineMarkdown(li, lines[i].replace(/^\s*[-*•]\s+/, "").trim());
          ul.append(li);
          i++;
        }
        container.append(ul);
        continue;
      }

      if (/^\s*\d+[.)]\s+/.test(line)) {
        const ol = make("ol", { class: "zac-md-list" });
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          const li = make("li");
          appendInlineMarkdown(li, lines[i].replace(/^\s*\d+[.)]\s+/, "").trim());
          ol.append(li);
          i++;
        }
        container.append(ol);
        continue;
      }

      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith("```") &&
        !/^(#{1,3})\s+/.test(lines[i]) &&
        !/^\s*[-*•]\s+/.test(lines[i]) &&
        !/^\s*\d+[.)]\s+/.test(lines[i])
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      const p = make("p", { class: "zac-md-p" });
      appendInlineMarkdown(p, pLines.join(" "));
      container.append(p);
    }
  }

  // ---------------- Browser / Zen Utilities ----------------

  function normalizeUrl(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;
    if (/^(https?|about|file|moz-extension):/i.test(s)) return s;
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(s)) return "https://" + s;
    return "https://www.google.com/search?q=" + encodeURIComponent(s);
  }

  function buildSearchUrl(query, site = "google") {
    const q = encodeURIComponent(String(query || "").trim());
    switch (site) {
      case "youtube": return `https://www.youtube.com/results?search_query=${q}`;
      case "github": return `https://github.com/search?q=${q}`;
      case "wikipedia": return `https://en.wikipedia.org/w/index.php?search=${q}`;
      case "reddit": return `https://www.reddit.com/search/?q=${q}`;
      default: return `https://www.google.com/search?q=${q}`;
    }
  }

  function safeHostname(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url || "";
    }
  }

  function getFolderLabel(folder) {
    if (!folder) return null;
    const el = folder.querySelector(":scope > .tab-group-label-container > .tab-group-label");
    return (el?.textContent || folder.label || "Folder").trim();
  }

  function getTabsSnapshot() {
    const tabs = Array.from(gBrowser.tabs || []);
    const tabList = tabs.map((tab, index) => {
      const folder = tab.closest?.("zen-folder") || null;
      return {
        index,
        title: (tab.label || "Untitled").trim(),
        url: tab.linkedBrowser?.currentURI?.spec || "",
        active: tab === gBrowser.selectedTab,
        pinned: Boolean(tab.pinned),
        muted: Boolean(tab.muted),
        folderId: folder?.id || null,
        folderName: folder ? getFolderLabel(folder) : null
      };
    });

    const folders = Array.from(document.querySelectorAll("zen-folder")).map((folder) => ({
      id: folder.id || "",
      name: getFolderLabel(folder),
      collapsed: folder.hasAttribute("collapsed"),
      tabCount: folder.querySelectorAll(".tabbrowser-tab").length
    }));

    return { activeTabIndex: tabs.indexOf(gBrowser.selectedTab), tabs: tabList, folders };
  }

  function openSingleTab(url, inBackground = false) {
    let tab;
    try {
      if (typeof gBrowser.addTrustedTab === "function") {
        tab = gBrowser.addTrustedTab(url);
      } else {
        tab = gBrowser.addTab(url, {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
        });
      }
    } catch {
      tab = gBrowser.addTab(url, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
      });
    }
    if (!inBackground && tab) {
      gBrowser.selectedTab = tab;
    }
    return tab;
  }

  function applyZtgcStyle(folder, color, iconVal) {
    if (!folder) return;
    const cleanColor = typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color.trim())
      ? color.trim().toUpperCase()
      : null;
    const cleanIcon = typeof iconVal === "string" && iconVal.trim() ? iconVal.trim() : null;
    if (!cleanColor && !cleanIcon) return;

    try {
      if (!folder.id) folder.id = `ztgc-folder-${Date.now()}`;
      let map = {};
      try {
        map = JSON.parse(Services.prefs.getStringPref(ZTGC_PREF, "{}")) || {};
      } catch {
        map = {};
      }
      map[folder.id] = {
        color: cleanColor || map[folder.id]?.color || "#A8BCFF",
        icon: cleanIcon || map[folder.id]?.icon || null
      };
      Services.prefs.setStringPref(ZTGC_PREF, JSON.stringify(map));

      if (cleanColor) {
        folder.style.setProperty("--zen-primary-color", cleanColor);
        folder.style.setProperty("--ztgc-folder-color", cleanColor);
        folder.setAttribute("ztgc-colored", "true");
      }
    } catch {}
  }

  function createZenFolderForTabs(tabs, name, color, iconVal) {
    const validTabs = tabs.filter((t) => t && !t.closing);
    if (!validTabs.length) return null;
    let folder = null;

    try {
      if (typeof gZenFolders !== "undefined" && typeof gZenFolders.createFolder === "function") {
        folder = gZenFolders.createFolder(validTabs, {
          label: name || "AI Group",
          renameFolder: false
        });
      }
    } catch {
      folder = null;
    }

    if (!folder) {
      try {
        if (typeof gBrowser.addTabGroup === "function") {
          folder = gBrowser.addTabGroup(validTabs, { label: name || "AI Group" });
        }
      } catch {
        folder = null;
      }
    }

    if (folder) {
      setTimeout(() => applyZtgcStyle(folder, color, iconVal), 80);
    }
    return folder;
  }

  // ---------------- 3-Tier Page Content Extraction ----------------

  const FRAME_EXTRACTOR_SOURCE = `
    (function() {
      const reqId = __REQ_ID__;
      const maxChars = __MAX_CHARS__;
      try {
        const doc = content && content.document;
        if (!doc) {
          sendAsyncMessage("ZAC:PageText", { reqId, ok: false, error: "No content document" });
          return;
        }
        const title = (doc.title || "").trim();
        const desc = doc.querySelector('meta[name="description"]')?.getAttribute("content") || "";
        const mainEl = doc.querySelector("article, main, [role='main']") || doc.body;
        let raw = "";
        if (mainEl && mainEl.innerText && mainEl.innerText.trim().length > 220) {
          raw = mainEl.innerText;
        } else if (doc.body && doc.body.innerText) {
          raw = doc.body.innerText;
        }
        const cleaned = raw.replace(/[ \\t]+/g, " ").replace(/\\n{3,}/g, "\\n\\n").trim();
        const combined = (desc ? ("Description: " + desc.trim() + "\\n\\n") : "") + cleaned;
        sendAsyncMessage("ZAC:PageText", {
          reqId,
          ok: true,
          title,
          text: combined.slice(0, maxChars)
        });
      } catch (err) {
        sendAsyncMessage("ZAC:PageText", { reqId, ok: false, error: String(err) });
      }
    })();
  `;

  function cleanHtmlToText(html, maxChars) {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("script, style, noscript, svg, template, iframe, nav, footer").forEach((n) => n.remove());
      const title = (doc.title || "").trim();
      const target = doc.querySelector("article, main, [role='main']") || doc.body;
      const text = (target?.textContent || "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, maxChars);
      return { title, text };
    } catch {
      return { title: "", text: "" };
    }
  }

  async function extractTabText(tab, maxChars = 14000) {
    if (!tab || !tab.linkedBrowser) return { ok: false, error: "Tab is unavailable." };
    const browser = tab.linkedBrowser;
    const url = browser.currentURI?.spec || "";
    const tabTitle = (tab.label || "").trim();

    if (!browser.isRemoteBrowser && browser.contentDocument?.body) {
      const raw = (browser.contentDocument.body.innerText || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
      if (raw.length > 40) {
        return { ok: true, title: browser.contentDocument.title || tabTitle, url, source: "direct-dom", text: raw.slice(0, maxChars) };
      }
    }

    if (browser.messageManager && typeof browser.messageManager.loadFrameScript === "function") {
      const liveResult = await new Promise((resolve) => {
        const reqId = `zac_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        let done = false;
        const mm = browser.messageManager;
        const finish = (val) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          try { mm.removeMessageListener("ZAC:PageText", onMsg); } catch {}
          resolve(val);
        };
        const onMsg = (msg) => {
          if (msg?.data?.reqId !== reqId) return;
          finish(msg.data);
        };
        const timer = setTimeout(() => finish({ ok: false, error: "Frame script timed out" }), 2500);
        try {
          mm.addMessageListener("ZAC:PageText", onMsg);
          const src = FRAME_EXTRACTOR_SOURCE
            .replace("__REQ_ID__", JSON.stringify(reqId))
            .replace("__MAX_CHARS__", String(maxChars));
          mm.loadFrameScript("data:text/javascript;charset=utf-8," + encodeURIComponent(src), false);
        } catch (err) {
          finish({ ok: false, error: String(err) });
        }
      });

      if (liveResult?.ok && liveResult.text && liveResult.text.length >= 60) {
        return { ok: true, title: liveResult.title || tabTitle, url, source: "live-dom", text: liveResult.text };
      }
    }

    if (/^https?:\/\//i.test(url)) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (res.ok) {
          const html = await res.text();
          const parsed = cleanHtmlToText(html, maxChars);
          if (parsed.text.length >= 40) {
            return { ok: true, title: parsed.title || tabTitle, url, source: "http-fetch", text: parsed.text };
          }
        }
      } catch {}
    }

    return {
      ok: false,
      title: tabTitle,
      url,
      error: "Could not extract text from this tab (it may be an internal page, PDF, or still loading)."
    };
  }

  // ---------------- Tool Execution Engine ----------------

  function describeToolRunning(name, args = {}) {
    switch (name) {
      case "list_tabs": return "Listing open tabs…";
      case "open_tabs": {
        const count = args.count || args.urls?.length || args.searchQueries?.length || 1;
        return `Opening ${count} tab${count === 1 ? "" : "s"}…`;
      }
      case "close_tabs": return args.duplicates ? "Finding duplicate tabs…" : "Closing tabs…";
      case "manage_tabs": return `Running ${args.action || "tab"} action…`;
      case "group_tabs": return `Grouping tabs into "${args.name || "Folder"}"…`;
      case "read_tab_content": return "Reading page content…";
      case "read_folder_content": return `Reading folder "${args.folderName || "active"}"…`;
      default: return `Running ${name}…`;
    }
  }

  async function executeTool(name, args = {}, { requestConfirm, addSource }) {
    const config = getConfig();
    const tabs = Array.from(gBrowser.tabs || []);

    if (name === "list_tabs") {
      const snap = getTabsSnapshot();
      return {
        summary: `Listed ${snap.tabs.length} tabs & ${snap.folders.length} folders`,
        status: "done",
        payload: snap
      };
    }

    if (name === "open_tabs") {
      const toOpen = [];
      if (Array.isArray(args.urls)) {
        for (const u of args.urls) {
          const norm = normalizeUrl(u);
          if (norm) toOpen.push(norm);
        }
      }
      if (args.url) {
        const norm = normalizeUrl(args.url);
        const count = Math.max(1, Math.min(20, Number(args.count) || 1));
        if (norm) for (let i = 0; i < count; i++) toOpen.push(norm);
      }
      if (Array.isArray(args.searchQueries)) {
        for (const sq of args.searchQueries) {
          if (sq?.query) toOpen.push(buildSearchUrl(sq.query, sq.site));
        }
      }

      if (!toOpen.length) {
        return { summary: "No valid URLs provided", status: "error", payload: { ok: false, error: "No valid URLs provided." } };
      }

      const capped = toOpen.slice(0, 20);
      if (capped.length >= 8) {
        const approved = await requestConfirm(
          `Allow opening ${capped.length} new tabs?`,
          capped.slice(0, 5).map((u) => `• ${u}`).join("\n") + (capped.length > 5 ? `\n…and ${capped.length - 5} more` : ""),
          "Approve"
        );
        if (!approved) {
          return { summary: "Cancelled opening tabs", status: "cancelled", payload: { ok: false, cancelled: true } };
        }
      }

      const openedTabs = [];
      const bg = Boolean(args.background);
      capped.forEach((url, idx) => {
        const tab = openSingleTab(url, bg || idx > 0);
        if (tab) openedTabs.push(tab);
      });

      let groupedInto = null;
      if (args.groupName && openedTabs.length) {
        const folder = createZenFolderForTabs(openedTabs, args.groupName, args.groupColor, args.groupIcon);
        if (folder) groupedInto = args.groupName;
      }

      const label = groupedInto
        ? `Opened ${openedTabs.length} tab${openedTabs.length === 1 ? "" : "s"} in "${groupedInto}"`
        : `Opened ${openedTabs.length} tab${openedTabs.length === 1 ? "" : "s"}`;

      return {
        summary: label,
        status: "done",
        payload: { ok: true, openedCount: openedTabs.length, urls: capped, groupedInto }
      };
    }

    if (name === "close_tabs") {
      const targets = new Set();

      if (Array.isArray(args.tabIndices)) {
        for (const idx of args.tabIndices) if (tabs[idx]) targets.add(tabs[idx]);
      }
      if (args.domain) {
        const needle = String(args.domain).toLowerCase();
        for (const tab of tabs) {
          if ((tab.linkedBrowser?.currentURI?.spec || "").toLowerCase().includes(needle)) targets.add(tab);
        }
      }
      if (args.titleIncludes) {
        const needle = String(args.titleIncludes).toLowerCase();
        for (const tab of tabs) {
          if ((tab.label || "").toLowerCase().includes(needle)) targets.add(tab);
        }
      }
      if (args.duplicates) {
        const seen = new Map();
        const ordered = [gBrowser.selectedTab, ...tabs.filter((t) => t !== gBrowser.selectedTab)].filter(Boolean);
        for (const tab of ordered) {
          const spec = tab.linkedBrowser?.currentURI?.spec || "";
          if (!spec || spec === "about:blank" || spec === "about:newtab") continue;
          if (seen.has(spec)) targets.add(tab);
          else seen.set(spec, tab);
        }
      }

      const targetList = Array.from(targets).filter((t) => !t.closing);
      if (!targetList.length) {
        return { summary: "No matching tabs to close", status: "done", payload: { ok: true, closedCount: 0 } };
      }

      if (targetList.length >= config.confirmThreshold || targetList.length >= tabs.length) {
        const preview = targetList
          .slice(0, 5)
          .map((t) => `• ${(t.label || t.linkedBrowser?.currentURI?.spec || "Untitled").slice(0, 62)}`)
          .join("\n") + (targetList.length > 5 ? `\n…and ${targetList.length - 5} more` : "");
        const approved = await requestConfirm(`Close ${targetList.length} tab${targetList.length === 1 ? "" : "s"}?`, preview, "Close tabs", true);
        if (!approved) {
          return { summary: "Denied closing tabs", status: "cancelled", payload: { ok: false, cancelled: true } };
        }
      }

      const closedTitles = [];
      for (const tab of targetList) {
        closedTitles.push(tab.label || "Untitled");
        try { gBrowser.removeTab(tab, { animate: true }); } catch {}
      }

      return {
        summary: `Closed ${closedTitles.length} tab${closedTitles.length === 1 ? "" : "s"}`,
        status: "done",
        payload: { ok: true, closedCount: closedTitles.length, closedTitles }
      };
    }

    if (name === "manage_tabs") {
      const action = args.action;
      const indices = Array.isArray(args.tabIndices) ? args.tabIndices : [];
      const targetTabs = indices.map((i) => tabs[i]).filter(Boolean);
      if (!targetTabs.length) {
        return { summary: "No valid tabs matched", status: "error", payload: { ok: false, error: "No valid tab indices." } };
      }

      let affected = 0;
      for (const tab of targetTabs) {
        try {
          if (action === "activate") { gBrowser.selectedTab = tab; affected++; break; }
          if (action === "pin") { if (!tab.pinned) gBrowser.pinTab(tab); affected++; }
          if (action === "unpin") { if (tab.pinned) gBrowser.unpinTab(tab); affected++; }
          if (action === "mute") { if (!tab.muted) tab.toggleMuteAudio(); affected++; }
          if (action === "unmute") { if (tab.muted) tab.toggleMuteAudio(); affected++; }
          if (action === "reload") { gBrowser.reloadTab(tab); affected++; }
          if (action === "duplicate") { gBrowser.duplicateTab(tab); affected++; }
        } catch {}
      }

      return {
        summary: `${action[0].toUpperCase() + action.slice(1)}d ${affected} tab${affected === 1 ? "" : "s"}`,
        status: "done",
        payload: { ok: true, action, affected }
      };
    }

    if (name === "group_tabs") {
      const indices = Array.isArray(args.tabIndices) ? args.tabIndices : [];
      const targetTabs = indices.map((i) => tabs[i]).filter((t) => t && !t.pinned);
      if (!targetTabs.length) {
        return { summary: "No groupable tabs matched", status: "error", payload: { ok: false, error: "No groupable tabs matched." } };
      }
      const folderName = (args.name || "AI Group").trim();
      const folder = createZenFolderForTabs(targetTabs, folderName, args.color, args.icon);
      if (!folder) {
        return { summary: "Zen folder API unavailable", status: "error", payload: { ok: false, error: "Zen folder API unavailable." } };
      }
      return {
        summary: `Grouped ${targetTabs.length} tabs → "${folderName}"`,
        status: "done",
        payload: { ok: true, folderName, tabCount: targetTabs.length, color: args.color || null, icon: args.icon || null }
      };
    }

    if (name === "read_tab_content") {
      const tab = Number.isInteger(args.tabIndex) ? tabs[args.tabIndex] : gBrowser.selectedTab;
      if (!tab) return { summary: "Tab not found", status: "error", payload: { ok: false, error: "Tab index not found." } };
      const maxChars = Math.max(1000, Math.min(24000, Number(args.maxChars) || 14000));
      const res = await extractTabText(tab, maxChars);
      if (res.ok) {
        addSource({ title: res.title, url: res.url, tab });
        return {
          summary: `Read "${(res.title || "tab").slice(0, 34)}" (${(res.text.length / 1000).toFixed(1)}k chars)`,
          status: "done",
          payload: res
        };
      }
      return { summary: "Could not read tab content", status: "error", payload: res };
    }

    if (name === "read_folder_content") {
      const folders = Array.from(document.querySelectorAll("zen-folder"));
      let targetFolder = null;
      if (args.folderName) {
        const needle = String(args.folderName).trim().toLowerCase();
        targetFolder = folders.find((f) => getFolderLabel(f).toLowerCase() === needle)
          || folders.find((f) => getFolderLabel(f).toLowerCase().includes(needle));
      } else {
        targetFolder = gBrowser.selectedTab?.closest?.("zen-folder") || null;
      }

      if (!targetFolder) {
        return {
          summary: "Folder not found",
          status: "error",
          payload: { ok: false, error: args.folderName ? `Folder "${args.folderName}" not found.` : "Active tab is not inside a Zen folder." }
        };
      }

      const folderTabs = Array.from(targetFolder.querySelectorAll(".tabbrowser-tab"));
      const maxTabs = Math.max(1, Math.min(8, Number(args.maxTabs) || 5));
      const slice = folderTabs.slice(0, maxTabs);
      const perTabChars = Math.floor(16000 / Math.max(1, slice.length));
      const results = [];

      for (const tab of slice) {
        const data = await extractTabText(tab, perTabChars);
        if (data.ok) addSource({ title: data.title, url: data.url, tab });
        results.push({
          tabIndex: tabs.indexOf(tab),
          title: data.title || tab.label || "Untitled",
          url: data.url || tab.linkedBrowser?.currentURI?.spec || "",
          ok: data.ok,
          text: data.ok ? data.text : undefined,
          error: data.ok ? undefined : data.error
        });
      }

      const folderLabel = getFolderLabel(targetFolder);
      const okCount = results.filter((r) => r.ok).length;
      return {
        summary: `Read ${okCount}/${slice.length} tabs in "${folderLabel}"`,
        status: okCount > 0 ? "done" : "error",
        payload: { ok: true, folderName: folderLabel, totalTabsInFolder: folderTabs.length, tabsRead: results }
      };
    }

    return { summary: `Unknown tool: ${name}`, status: "error", payload: { ok: false, error: `Unknown tool: ${name}` } };
  }

  // ---------------- Streaming OpenAI-Compatible API Client ----------------

  async function streamChatCompletion(messages, config, signal, callbacks = {}) {
    if (!config.baseUrl) {
      throw new Error("API Base URL is empty. Open Settings to configure DeepSeek or another provider.");
    }
    if (config.preset.needsKey && !config.apiKey) {
      throw new Error(`No API key configured for ${config.preset.label}. Click Settings to add your key.`);
    }

    const endpoint = `${config.baseUrl}/chat/completions`;
    const headers = { "Content-Type": "application/json" };
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
    if (config.providerKey === "openrouter") {
      headers["HTTP-Referer"] = "https://zen-browser.app";
      headers["X-Title"] = "Zen AI Commander";
    }

    const body = {
      model: config.model,
      messages,
      tools: TOOLS_SCHEMA,
      tool_choice: "auto",
      temperature: 0.3,
      stream: true
    };

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal
    });

    const contentType = (res.headers.get("content-type") || "").toLowerCase();

    if (!res.ok) {
      const errText = await res.text();
      let errMsg = errText.slice(0, 240);
      try {
        const parsed = JSON.parse(errText);
        errMsg = parsed?.error?.message || parsed?.message || errMsg;
      } catch {}
      throw new Error(`API Error (${res.status}): ${errMsg}`);
    }

    // Graceful fallback if endpoint returned standard JSON instead of SSE
    if (!contentType.includes("text/event-stream") || !res.body) {
      const data = await res.json();
      const msg = data?.choices?.[0]?.message;
      if (!msg) throw new Error("API returned an empty response.");
      if (msg.reasoning_content) callbacks.onReasoning?.(msg.reasoning_content);
      if (msg.content) callbacks.onContent?.(msg.content);
      return {
        role: "assistant",
        content: msg.content || "",
        reasoning_content: msg.reasoning_content || "",
        tool_calls: Array.isArray(msg.tool_calls) ? msg.tool_calls : []
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let content = "";
    let reasoning = "";
    const toolMap = new Map();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;

        let chunk;
        try {
          chunk = JSON.parse(payload);
        } catch {
          continue;
        }

        const delta = chunk?.choices?.[0]?.delta;
        if (!delta) continue;

        if (typeof delta.reasoning_content === "string" && delta.reasoning_content) {
          reasoning += delta.reasoning_content;
          callbacks.onReasoning?.(reasoning);
        }

        if (typeof delta.content === "string" && delta.content) {
          content += delta.content;
          callbacks.onContent?.(content);
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = Number.isInteger(tc.index) ? tc.index : 0;
            if (!toolMap.has(idx)) {
              toolMap.set(idx, { id: tc.id || `call_${idx}`, type: "function", function: { name: "", arguments: "" } });
            }
            const entry = toolMap.get(idx);
            if (tc.id) entry.id = tc.id;
            if (tc.function?.name) entry.function.name += tc.function.name;
            if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
          }
        }
      }
    }

    const toolCalls = Array.from(toolMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v)
      .filter((tc) => tc.function.name);

    return {
      role: "assistant",
      content,
      reasoning_content: reasoning,
      tool_calls: toolCalls
    };
  }

  // ---------------- shadcn/ui AI Elements UI Components ----------------

  let panel;
  let promptInput;
  let sendBtn;
  let chatScroller;
  let emptyState;
  let confirmSlot;
  let settingsDrawer;
  let providerSelect;
  let baseUrlInput;
  let modelInput;
  let apiKeyInput;
  let shortcutInput;
  let thresholdInput;
  let modelSelectorBtn;
  let modelPopover;
  let contextBadge;
  let folderPill;
  let syncFolderCheckbox;
  let selectedAccent = ACCENT_PRESETS[0];

  function resolveActiveFolderTheme() {
    const cfg = getConfig();
    const folder = gBrowser.selectedTab?.closest?.("zen-folder") || null;
    const folderName = folder ? getFolderLabel(folder) : null;

    if (cfg.syncFolderColor && folder) {
      const inlineColor =
        folder.style.getPropertyValue("--ztgc-folder-color")?.trim() ||
        folder.style.getPropertyValue("--zen-primary-color")?.trim();
      if (validHex(inlineColor)) {
        return { color: inlineColor.toUpperCase(), folderName, synced: true };
      }

      if (folder.id) {
        try {
          const map = JSON.parse(Services.prefs.getStringPref(ZTGC_PREF, "{}")) || {};
          const entry = map[folder.id];
          const savedColor = typeof entry === "string" ? entry : entry?.color;
          if (validHex(savedColor)) {
            return { color: savedColor.toUpperCase(), folderName, synced: true };
          }
        } catch {}
      }
    }

    return { color: cfg.accent, folderName, synced: false };
  }

  function applyThemeAccent(overrideColor = null) {
    if (!panel) return;
    const resolved = overrideColor && validHex(overrideColor)
      ? { color: overrideColor.toUpperCase(), folderName: resolveActiveFolderTheme().folderName, synced: false }
      : resolveActiveFolderTheme();

    panel.style.setProperty("--zac-accent", resolved.color);
    panel.style.setProperty("--zac-accent-fg", getContrastColor(resolved.color));

    if (folderPill) {
      folderPill.replaceChildren(
        icon(resolved.folderName ? "folder" : "sparkle", 11),
        make("span", { text: resolved.folderName || "All Tabs" })
      );
      folderPill.title = resolved.synced
        ? `Synced with "${resolved.folderName}" folder color (${resolved.color})`
        : resolved.folderName
          ? `Active folder: ${resolved.folderName}`
          : "Active context: all open tabs";
    }
  }

  let conversation = [];
  let isBusy = false;
  let activeAbort = null;
  let pendingConfirmResolver = null;
  let settingsOpen = false;
  let modelMenuOpen = false;
  let lastUserPrompt = "";

  function estimateTokens(str) {
    return Math.ceil(String(str || "").length / 4);
  }

  function updateContextIndicator() {
    if (!contextBadge) return;
    const cfg = getConfig();
    const ctxWindow = cfg.preset.contextWindow || 64000;
    const snap = getTabsSnapshot();
    const historyChars = conversation.reduce((acc, m) => acc + String(m.content || "").length, 0);
    const estTokens = estimateTokens(SYSTEM_PROMPT) + Math.min(snap.tabs.length, 40) * 28 + Math.ceil(historyChars / 4);
    const pct = Math.min(100, Math.round((estTokens / ctxWindow) * 100));
    const formatted = estTokens >= 1000 ? `${(estTokens / 1000).toFixed(1)}k` : String(estTokens);
    contextBadge.textContent = `${formatted} ctx`;
    contextBadge.title = `Estimated context: ~${estTokens.toLocaleString()} / ${ctxWindow.toLocaleString()} tokens (${pct}%) · ${snap.tabs.length} tabs in window`;
  }

  function updateModelSelectorUI() {
    if (!modelSelectorBtn) return;
    const cfg = getConfig();
    const ready = !cfg.preset.needsKey || Boolean(cfg.apiKey);
    modelSelectorBtn.replaceChildren(
      make("span", { class: `zac-dot ${ready ? "zac-dot-ok" : "zac-dot-warn"}` }),
      make("span", { class: "zac-model-name", text: cfg.model || cfg.preset.label }),
      icon("chevron", 12, "zac-chevron-down")
    );
    modelSelectorBtn.title = ready
      ? `${cfg.preset.label} · ${cfg.model}`
      : `${cfg.preset.label} · API key required`;
    updateContextIndicator();
  }

  function buildModelPopoverMenu() {
    if (!modelPopover) return;
    modelPopover.replaceChildren();
    const cfg = getConfig();

    for (const [key, info] of Object.entries(PROVIDERS)) {
      if (key === "custom") continue;
      const groupLabel = make("div", { class: "zac-menu-group", text: info.label });
      modelPopover.append(groupLabel);
      for (const m of info.models) {
        const active = cfg.providerKey === key && cfg.model === m;
        const item = make("button", { class: `zac-menu-item${active ? " active" : ""}`, type: "button" });
        item.append(make("span", { text: m }));
        if (active) item.append(icon("check", 12));
        item.addEventListener("click", () => {
          setStrPref("provider", key);
          setStrPref("baseUrl", info.baseUrl);
          setStrPref("model", m);
          toggleModelMenu(false);
          updateModelSelectorUI();
          syncSettingsUI();
          if (info.needsKey && !getConfig().apiKey) {
            toggleSettings(true);
          }
        });
        modelPopover.append(item);
      }
    }

    const divider = make("div", { class: "zac-menu-sep" });
    const openSet = make("button", { class: "zac-menu-item zac-menu-footer", type: "button" });
    openSet.append(icon("gear", 12), make("span", { text: "Configure API Key & Base URL…" }));
    openSet.addEventListener("click", () => {
      toggleModelMenu(false);
      toggleSettings(true);
    });
    modelPopover.append(divider, openSet);
  }

  function toggleModelMenu(force) {
    modelMenuOpen = typeof force === "boolean" ? force : !modelMenuOpen;
    if (modelMenuOpen) buildModelPopoverMenu();
    modelPopover.style.display = modelMenuOpen ? "flex" : "none";
  }

  function setBusy(busy) {
    isBusy = busy;
    sendBtn.replaceChildren(icon(busy ? "stop" : "arrowUp", 15));
    sendBtn.title = busy ? "Stop generating" : "Send message (Enter)";
    sendBtn.classList.toggle("zac-send-stop", busy);
    promptInput.disabled = busy;
  }

  function autoResizePrompt() {
    promptInput.style.height = "auto";
    promptInput.style.height = Math.min(120, Math.max(38, promptInput.scrollHeight)) + "px";
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      if (chatScroller) chatScroller.scrollTop = chatScroller.scrollHeight;
    });
  }

  // shadcn Pattern: Trace (shared collapsible primitive for Reasoning & Tool)
  function createTraceElement({ iconName, label, status = "running", defaultOpen = false }) {
    const root = make("div", { class: "zac-trace", "data-status": status, "data-open": defaultOpen ? "true" : "false" });
    const trigger = make("button", { class: "zac-trace-trigger", type: "button" });
    const iconSlot = make("span", { class: "zac-trace-icon" });
    const labelEl = make("span", { class: "zac-trace-label", text: label });
    const chevronEl = make("span", { class: "zac-trace-chevron" });
    chevronEl.append(icon("chevron", 12));
    trigger.append(iconSlot, labelEl, chevronEl);

    const body = make("div", { class: "zac-trace-body" });
    body.style.display = defaultOpen ? "block" : "none";

    trigger.addEventListener("click", () => {
      const next = root.dataset.open !== "true";
      root.dataset.open = next ? "true" : "false";
      body.style.display = next ? "block" : "none";
    });

    root.append(trigger, body);

    const setStatus = (nextStatus, nextLabel) => {
      root.dataset.status = nextStatus;
      if (nextLabel) labelEl.textContent = nextLabel;
      iconSlot.replaceChildren();
      if (nextStatus === "running") {
        iconSlot.append(icon("loader", 13, "zac-spin"));
        labelEl.classList.add("zac-shimmer");
      } else {
        labelEl.classList.remove("zac-shimmer");
        if (nextStatus === "done") iconSlot.append(icon(iconName || "check", 13));
        else if (nextStatus === "cancelled") iconSlot.append(icon("alert", 13));
        else if (nextStatus === "error") iconSlot.append(icon("close", 13));
        else iconSlot.append(icon(iconName || "wrench", 13));
      }
    };

    setStatus(status, label);

    return { root, body, setStatus };
  }

  // shadcn Pattern: Message (User Turn)
  function appendUserMessage(text) {
    emptyState.style.display = "none";
    const turn = make("div", { class: "zac-turn zac-turn-user" });
    turn.append(make("div", { class: "zac-user-bubble", text }));
    chatScroller.append(turn);
    scrollChatToBottom();
  }

  // shadcn Pattern: Message (Assistant Turn with Reasoning, Tool Traces, Sources, Answer, Actions)
  function createAssistantMessage() {
    emptyState.style.display = "none";
    const turn = make("div", { class: "zac-turn zac-turn-ai" });
    const tracesWrap = make("div", { class: "zac-traces" });
    const thinkingBanner = make("div", { class: "zac-thinking-line zac-shimmer", text: "Thinking…" });
    const contentBox = make("div", { class: "zac-ai-content" });
    const sourcesWrap = make("div", { class: "zac-sources" });
    sourcesWrap.style.display = "none";
    const actionsRow = make("div", { class: "zac-msg-actions" });
    actionsRow.style.display = "none";

    let rawAnswer = "";
    let reasoningTrace = null;
    let reasoningStart = 0;
    const collectedSources = [];

    const copyBtn = make("button", { class: "zac-ghost-btn", type: "button", title: "Copy response" });
    copyBtn.append(icon("copy", 12), make("span", { text: "Copy" }));
    copyBtn.addEventListener("click", () => {
      if (!rawAnswer) return;
      copyToClipboard(rawAnswer);
      copyBtn.replaceChildren(icon("check", 12), make("span", { text: "Copied" }));
      setTimeout(() => copyBtn.replaceChildren(icon("copy", 12), make("span", { text: "Copy" })), 1400);
    });

    const retryBtn = make("button", { class: "zac-ghost-btn", type: "button", title: "Regenerate" });
    retryBtn.append(icon("refresh", 12), make("span", { text: "Retry" }));
    retryBtn.addEventListener("click", () => {
      if (!isBusy && lastUserPrompt) runUserPrompt(lastUserPrompt, true);
    });

    actionsRow.append(copyBtn, retryBtn);
    turn.append(tracesWrap, thinkingBanner, contentBox, sourcesWrap, actionsRow);
    chatScroller.append(turn);
    scrollChatToBottom();

    return {
      updateReasoning(text) {
        thinkingBanner.style.display = "none";
        if (!reasoningTrace) {
          reasoningStart = Date.now();
          reasoningTrace = createTraceElement({ iconName: "brain", label: "Reasoning…", status: "running", defaultOpen: false });
          tracesWrap.prepend(reasoningTrace.root);
        }
        reasoningTrace.body.replaceChildren(make("div", { class: "zac-reasoning-text", text }));
        scrollChatToBottom();
      },
      finishReasoning() {
        if (!reasoningTrace) return;
        const secs = Math.max(0.1, (Date.now() - reasoningStart) / 1000).toFixed(1);
        reasoningTrace.setStatus("done", `Thought for ${secs}s`);
      },
      addToolTrace(name, args) {
        thinkingBanner.style.display = "none";
        const trace = createTraceElement({
          iconName: "wrench",
          label: describeToolRunning(name, args),
          status: "running",
          defaultOpen: false
        });
        tracesWrap.append(trace.root);
        scrollChatToBottom();

        return {
          complete(status, summary, payload) {
            trace.setStatus(status, summary);
            trace.body.replaceChildren();
            const ioGrid = make("div", { class: "zac-tool-io" });
            const inSec = make("div", { class: "zac-tool-io-sec" });
            inSec.append(
              make("div", { class: "zac-tool-io-label", text: `Input · ${name}` }),
              make("pre", { class: "zac-tool-io-pre", text: JSON.stringify(args || {}, null, 2) })
            );
            const outSec = make("div", { class: "zac-tool-io-sec" });
            // Keep large extracted page text compact inside trace inspector
            const previewPayload = payload?.text
              ? { ...payload, text: payload.text.slice(0, 320) + (payload.text.length > 320 ? "…" : "") }
              : payload;
            outSec.append(
              make("div", { class: "zac-tool-io-label", text: "Output" }),
              make("pre", { class: "zac-tool-io-pre", text: JSON.stringify(previewPayload ?? {}, null, 2) })
            );
            ioGrid.append(inSec, outSec);
            trace.body.append(ioGrid);
          }
        };
      },
      addSource(src) {
        if (!src?.url || collectedSources.some((s) => s.url === src.url)) return;
        collectedSources.push(src);
        sourcesWrap.style.display = "flex";
        sourcesWrap.replaceChildren();

        const header = make("div", { class: "zac-sources-header" });
        header.append(icon("book", 12), make("span", { text: `Sources (${collectedSources.length})` }));

        const list = make("div", { class: "zac-sources-list" });
        for (const item of collectedSources) {
          const pill = make("button", { class: "zac-source-pill", type: "button", title: item.url });
          pill.append(
            icon("globe", 11),
            make("span", { class: "zac-source-title", text: (item.title || safeHostname(item.url)).slice(0, 34) }),
            make("span", { class: "zac-source-host", text: safeHostname(item.url) })
          );
          pill.addEventListener("click", () => {
            if (item.tab && !item.tab.closing) {
              gBrowser.selectedTab = item.tab;
            }
          });
          list.append(pill);
        }
        sourcesWrap.append(header, list);
        scrollChatToBottom();
      },
      setContent(markdownText, streaming = false) {
        thinkingBanner.style.display = "none";
        rawAnswer = markdownText || "";
        renderMarkdown(contentBox, rawAnswer);
        actionsRow.style.display = !streaming && rawAnswer ? "flex" : "none";
        scrollChatToBottom();
      },
      setError(errText) {
        thinkingBanner.style.display = "none";
        contentBox.classList.add("zac-ai-error");
        contentBox.replaceChildren(make("p", { class: "zac-md-p", text: errText }));
        actionsRow.style.display = "flex";
        scrollChatToBottom();
      },
      clearThinking() {
        thinkingBanner.style.display = "none";
      }
    };
  }

  // shadcn Pattern: Confirmation (Tool Approval Card)
  function requestConfirm(title, details, approveText = "Approve", destructive = false) {
    return new Promise((resolve) => {
      pendingConfirmResolver = resolve;
      confirmSlot.replaceChildren();

      const card = make("div", { class: "zac-confirm-card" });
      const head = make("div", { class: "zac-confirm-head" });
      head.append(icon("alert", 13), make("span", { text: title }));

      const inner = make("div", { class: "zac-confirm-inner" });
      const body = make("pre", { class: "zac-confirm-body", text: details || "" });
      const footer = make("div", { class: "zac-confirm-footer" });

      const denyBtn = make("button", { class: "zac-btn zac-btn-outline", type: "button", text: "Deny" });
      denyBtn.addEventListener("click", () => resolveConfirm(false));

      const okBtn = make("button", {
        class: `zac-btn ${destructive ? "zac-btn-destructive" : "zac-btn-primary"}`,
        type: "button",
        text: approveText
      });
      okBtn.addEventListener("click", () => resolveConfirm(true));

      footer.append(denyBtn, okBtn);
      inner.append(body, footer);
      card.append(head, inner);
      confirmSlot.append(card);
      confirmSlot.style.display = "block";
      scrollChatToBottom();
    });
  }

  function resolveConfirm(choice) {
    confirmSlot.style.display = "none";
    confirmSlot.replaceChildren();
    if (pendingConfirmResolver) {
      const fn = pendingConfirmResolver;
      pendingConfirmResolver = null;
      fn(choice);
    }
  }

  function clearConversation() {
    if (isBusy && activeAbort) activeAbort.abort();
    resolveConfirm(false);
    conversation = [];
    lastUserPrompt = "";
    chatScroller.replaceChildren();
    emptyState.style.display = "flex";
    updateContextIndicator();
  }

  function buildContextSnapshotMessage() {
    const snap = getTabsSnapshot();
    const active = snap.tabs[snap.activeTabIndex];
    const compactTabs = snap.tabs.slice(0, 40).map((t) => (
      `[${t.index}]${t.active ? " (ACTIVE)" : ""}${t.folderName ? ` {${t.folderName}}` : ""} ${t.title} — ${t.url}`
    ));
    const folderSummary = snap.folders.length
      ? snap.folders.map((f) => `"${f.name}" (${f.tabCount} tabs)`).join(", ")
      : "None";

    return [
      `Current Browser Context (${snap.tabs.length} open tabs):`,
      active ? `Active Tab: [${active.index}] ${active.title} — ${active.url}` : "Active Tab: none",
      `Zen Folders: ${folderSummary}`,
      "Open Tabs:",
      ...compactTabs
    ].join("\n");
  }

  async function runUserPrompt(text, isRetry = false) {
    const clean = String(text || "").trim();
    if (!clean || isBusy) return;

    const config = getConfig();
    if (config.preset.needsKey && !config.apiKey) {
      toggleSettings(true);
      return;
    }

    lastUserPrompt = clean;
    if (!isRetry) {
      promptInput.value = "";
      autoResizePrompt();
      appendUserMessage(clean);
      conversation.push({ role: "user", content: clean });
    } else if (conversation.length && conversation[conversation.length - 1].role === "assistant") {
      conversation.pop();
    }

    if (conversation.length > 20) conversation = conversation.slice(-20);
    updateContextIndicator();

    const uiTurn = createAssistantMessage();
    activeAbort = new AbortController();
    setBusy(true);

    try {
      const workingMessages = [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "system", content: buildContextSnapshotMessage() },
        ...conversation
      ];

      let finalText = "";

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        let renderScheduled = false;
        let latestContent = "";

        const assistantMsg = await streamChatCompletion(workingMessages, config, activeAbort.signal, {
          onReasoning(rText) {
            uiTurn.updateReasoning(rText);
          },
          onContent(cText) {
            latestContent = cText;
            if (!renderScheduled) {
              renderScheduled = true;
              requestAnimationFrame(() => {
                renderScheduled = false;
                uiTurn.setContent(latestContent, true);
              });
            }
          }
        });

        uiTurn.finishReasoning();

        const cleanHistoryMsg = {
          role: "assistant",
          content: assistantMsg.content || null
        };
        if (assistantMsg.tool_calls?.length) {
          cleanHistoryMsg.tool_calls = assistantMsg.tool_calls;
        }
        workingMessages.push(cleanHistoryMsg);

        if (!assistantMsg.tool_calls?.length) {
          finalText = (assistantMsg.content || "").trim() || "Done.";
          break;
        }

        for (const call of assistantMsg.tool_calls) {
          const fnName = call?.function?.name || "";
          let parsedArgs = {};
          try {
            parsedArgs = call?.function?.arguments ? JSON.parse(call.function.arguments) : {};
          } catch {}

          const toolUi = uiTurn.addToolTrace(fnName, parsedArgs);
          const result = await executeTool(fnName, parsedArgs, {
            requestConfirm,
            addSource: uiTurn.addSource
          });

          toolUi.complete(result.status, result.summary, result.payload);

          workingMessages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(result.payload)
          });
        }
      }

      if (!finalText) finalText = "Completed the requested browser actions.";
      conversation.push({ role: "assistant", content: finalText });
      uiTurn.setContent(finalText, false);
      updateContextIndicator();
    } catch (err) {
      uiTurn.finishReasoning();
      if (err?.name === "AbortError") {
        uiTurn.clearThinking();
        uiTurn.setContent("Generation stopped.", false);
      } else {
        uiTurn.setError(err?.message || String(err));
      }
    } finally {
      activeAbort = null;
      setBusy(false);
      promptInput.focus();
    }
  }

  // ---------------- Settings Drawer ----------------

  function syncSettingsUI() {
    const cfg = getConfig();
    providerSelect.value = PROVIDERS[cfg.providerKey] ? cfg.providerKey : "custom";
    baseUrlInput.value = cfg.baseUrl;
    modelInput.value = cfg.model;
    apiKeyInput.value = cfg.apiKey;
    shortcutInput.value = cfg.shortcut;
    thresholdInput.value = String(cfg.confirmThreshold);
    selectedAccent = cfg.accent;
    if (syncFolderCheckbox) syncFolderCheckbox.checked = cfg.syncFolderColor;
    panel?.querySelectorAll(".zac-swatch").forEach((sw) => {
      sw.classList.toggle("selected", sw.dataset.color.toUpperCase() === selectedAccent.toUpperCase());
    });
    updateModelSelectorUI();
    applyThemeAccent();
  }

  function toggleSettings(forceState) {
    settingsOpen = typeof forceState === "boolean" ? forceState : !settingsOpen;
    settingsDrawer.style.display = settingsOpen ? "flex" : "none";
    if (settingsOpen) {
      toggleModelMenu(false);
      syncSettingsUI();
    }
  }

  function saveSettings() {
    setStrPref("provider", providerSelect.value);
    setStrPref("baseUrl", baseUrlInput.value.trim());
    setStrPref("model", modelInput.value.trim());
    setStrPref("apiKey", apiKeyInput.value.trim());
    setStrPref("shortcut", shortcutInput.value.trim() || "Alt+Shift+K");
    setIntPref("confirmThreshold", Math.max(1, Number(thresholdInput.value) || 3));
    setStrPref("accent", selectedAccent);
    if (syncFolderCheckbox) setBoolPref("syncFolderColor", syncFolderCheckbox.checked);
    updateModelSelectorUI();
    applyThemeAccent();
    toggleSettings(false);
    promptInput.focus();
  }

  // ---------------- Build Command Palette Panel ----------------

  function buildPanel() {
    panel = document.createXULElement("panel");
    panel.id = PANEL_ID;
    panel.setAttribute("level", "top");
    panel.setAttribute("noautohide", "false");
    panel.setAttribute("consumeoutsideclicks", "false");

    const shell = make("div", { class: "zac-shell" });

    // Header Pill (inspired by Zen Tab Group Colors folder header)
    const header = make("div", { class: "zac-header" });
    const brand = make("div", { class: "zac-brand" });
    const brandMark = make("span", { class: "zac-brand-mark" });
    brandMark.append(icon("sparkle", 14));
    folderPill = make("span", { class: "zac-live-pill" });
    brand.append(brandMark, make("span", { class: "zac-brand-title", text: "Zen AI" }), folderPill);

    const headerActions = make("div", { class: "zac-header-actions" });
    const clearBtn = make("button", { class: "zac-icon-btn", type: "button", title: "New chat" });
    clearBtn.append(icon("trash", 14));
    clearBtn.addEventListener("click", clearConversation);

    const gearBtn = make("button", { class: "zac-icon-btn", type: "button", title: "Settings" });
    gearBtn.append(icon("gear", 14));
    gearBtn.addEventListener("click", () => toggleSettings());

    const closeBtn = make("button", { class: "zac-icon-btn", type: "button", title: "Close (Esc)" });
    closeBtn.append(icon("close", 14));
    closeBtn.addEventListener("click", () => panel.hidePopup());

    headerActions.append(clearBtn, gearBtn, closeBtn);
    header.append(brand, headerActions);

    // Settings Drawer
    settingsDrawer = make("div", { class: "zac-settings" });
    settingsDrawer.style.display = "none";

    const makeField = (labelText, inputEl) => {
      const wrap = make("label", { class: "zac-field" });
      wrap.append(make("span", { class: "zac-field-label", text: labelText }), inputEl);
      return wrap;
    };

    providerSelect = make("select", { class: "zac-input" });
    for (const [key, info] of Object.entries(PROVIDERS)) {
      providerSelect.append(make("option", { value: key, text: info.label }));
    }
    providerSelect.addEventListener("change", () => {
      const p = PROVIDERS[providerSelect.value];
      if (p && providerSelect.value !== "custom") {
        baseUrlInput.value = p.baseUrl;
        modelInput.value = p.model;
      }
    });

    baseUrlInput = make("input", { class: "zac-input", type: "text", placeholder: "https://api.deepseek.com/v1" });
    modelInput = make("input", { class: "zac-input", type: "text", placeholder: "deepseek-chat" });
    apiKeyInput = make("input", { class: "zac-input", type: "password", placeholder: "sk-..." });
    shortcutInput = make("input", { class: "zac-input", type: "text", placeholder: "Alt+Shift+K" });
    thresholdInput = make("input", { class: "zac-input", type: "number", min: "1", max: "50", value: "3" });

    const grid = make("div", { class: "zac-settings-grid" });
    grid.append(
      makeField("Provider", providerSelect),
      makeField("Model", modelInput),
      makeField("Base URL", baseUrlInput),
      makeField("API Key (local pref)", apiKeyInput),
      makeField("Shortcut", shortcutInput),
      makeField("Confirm closing ≥ N tabs", thresholdInput)
    );

    // Accent Theme Row (inspired by Zen Tab Group Colors swatch picker)
    const themeRow = make("div", { class: "zac-theme-row" });
    const themeTop = make("div", { class: "zac-theme-top" });
    themeTop.append(make("span", { class: "zac-field-label", text: "Accent Color" }));

    const syncLabel = make("label", { class: "zac-sync-toggle" });
    syncFolderCheckbox = make("input", { type: "checkbox" });
    syncFolderCheckbox.addEventListener("change", () => {
      if (syncFolderCheckbox.checked) applyThemeAccent();
      else applyThemeAccent(selectedAccent);
    });
    syncLabel.append(syncFolderCheckbox, make("span", { text: "Sync with active folder color" }));
    themeTop.append(syncLabel);

    const swatchRow = make("div", { class: "zac-palette" });
    for (const color of ACCENT_PRESETS) {
      const sw = make("button", { class: "zac-swatch", type: "button", title: color });
      sw.dataset.color = color;
      sw.style.background = color;
      sw.addEventListener("click", () => {
        selectedAccent = color;
        swatchRow.querySelectorAll(".zac-swatch").forEach((s) => s.classList.toggle("selected", s === sw));
        if (syncFolderCheckbox && !syncFolderCheckbox.checked) applyThemeAccent(color);
        else applyThemeAccent(color);
      });
      swatchRow.append(sw);
    }
    themeRow.append(themeTop, swatchRow);

    const setFooter = make("div", { class: "zac-settings-footer" });
    const cancelBtn = make("button", { class: "zac-btn zac-btn-outline", type: "button", text: "Cancel" });
    cancelBtn.addEventListener("click", () => toggleSettings(false));
    const saveBtn = make("button", { class: "zac-btn zac-btn-primary", type: "button", text: "Save" });
    saveBtn.addEventListener("click", saveSettings);
    setFooter.append(cancelBtn, saveBtn);
    settingsDrawer.append(grid, themeRow, setFooter);

    // Main Thread Viewport (Empty State + Message Scroller)
    const bodyWrap = make("div", { class: "zac-body" });

    emptyState = make("div", { class: "zac-empty" });
    emptyState.append(
      make("div", { class: "zac-empty-title", text: "What would you like to do?" }),
      make("div", { class: "zac-empty-sub", text: "Control Zen tabs, organize folders, or summarize pages." })
    );

    const suggestionGrid = make("div", { class: "zac-suggestions" });
    for (const item of SUGGESTIONS) {
      const chip = make("button", { class: "zac-suggestion", type: "button" });
      chip.append(icon(item.icon, 13), make("span", { text: item.label }));
      chip.addEventListener("click", () => runUserPrompt(item.prompt));
      suggestionGrid.append(chip);
    }
    emptyState.append(suggestionGrid);

    chatScroller = make("div", { class: "zac-scroller" });
    confirmSlot = make("div", { class: "zac-confirm-slot" });
    confirmSlot.style.display = "none";

    bodyWrap.append(emptyState, chatScroller, confirmSlot);

    // shadcn Pattern: Prompt Input Card (Textarea + Inline Model Selector + Context Pill + Send)
    const composerWrap = make("div", { class: "zac-composer-wrap" });
    const composer = make("div", { class: "zac-composer" });

    promptInput = make("textarea", {
      class: "zac-textarea",
      rows: "1",
      placeholder: "Ask anything… e.g. 'YouTube tabs 5k open karanna' or 'Summarize this tab'"
    });
    promptInput.addEventListener("input", autoResizePrompt);
    promptInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        runUserPrompt(promptInput.value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (modelMenuOpen) toggleModelMenu(false);
        else panel.hidePopup();
      }
    });

    const composerBar = make("div", { class: "zac-composer-bar" });
    const composerLeft = make("div", { class: "zac-composer-left" });

    const modelSelectorWrap = make("div", { class: "zac-model-wrap" });
    modelSelectorBtn = make("button", { class: "zac-model-trigger", type: "button" });
    modelSelectorBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleModelMenu();
    });
    modelPopover = make("div", { class: "zac-model-menu" });
    modelPopover.style.display = "none";
    modelSelectorWrap.append(modelSelectorBtn, modelPopover);

    contextBadge = make("span", { class: "zac-context-pill" });
    composerLeft.append(modelSelectorWrap, contextBadge);

    sendBtn = make("button", { class: "zac-send-btn", type: "button", title: "Send message (Enter)" });
    sendBtn.append(icon("arrowUp", 15));
    sendBtn.addEventListener("click", () => {
      if (isBusy && activeAbort) activeAbort.abort();
      else runUserPrompt(promptInput.value);
    });

    composerBar.append(composerLeft, sendBtn);
    composer.append(promptInput, composerBar);
    composerWrap.append(composer);

    shell.addEventListener("click", () => {
      if (modelMenuOpen) toggleModelMenu(false);
    });

    const cardBody = make("div", { class: "zac-card-body" });
    cardBody.append(settingsDrawer, bodyWrap, composerWrap);

    shell.append(header, cardBody);
    panel.append(shell);

    panel.addEventListener("popupshown", () => {
      applyThemeAccent();
      updateModelSelectorUI();
      promptInput.focus();
    });

    panel.addEventListener("popuphidden", () => {
      toggleModelMenu(false);
      resolveConfirm(false);
    });

    (document.getElementById("mainPopupSet") || document.documentElement).append(panel);
    syncSettingsUI();
  }

  function openCommander() {
    if (!panel) buildPanel();
    if (panel.state === "open") {
      panel.hidePopup();
      return;
    }

    const panelWidth = 600;
    const x = Math.round(window.screenX + Math.max(20, (window.outerWidth - panelWidth) / 2));
    const y = Math.round(window.screenY + Math.max(68, Math.min(124, window.outerHeight * 0.13)));
    panel.openPopupAtScreen(x, y, false);
  }

  // ---------------- Shortcut & Toolbar Trigger ----------------

  function matchesShortcut(e, shortcutStr) {
    const parts = String(shortcutStr || "Alt+Shift+K")
      .split("+")
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return false;

    const key = parts[parts.length - 1];
    const mods = new Set(parts.slice(0, -1));
    if (e.ctrlKey !== (mods.has("ctrl") || mods.has("control"))) return false;
    if (e.altKey !== mods.has("alt")) return false;
    if (e.shiftKey !== mods.has("shift")) return false;
    if (e.metaKey !== (mods.has("meta") || mods.has("cmd") || mods.has("super"))) return false;

    const pressed = (e.key || "").toLowerCase();
    const codeKey = (e.code || "").toLowerCase().replace(/^key/, "");
    return pressed === key || codeKey === key;
  }

  function injectToolbarButton() {
    if (document.getElementById(BUTTON_ID)) return;

    const target =
      document.getElementById("zen-sidebar-top-buttons") ||
      document.getElementById("zen-sidebar-foot-buttons") ||
      document.getElementById("nav-bar-customization-target") ||
      document.getElementById("TabsToolbar");

    if (!target) return;

    const btn = document.createXULElement("toolbarbutton");
    btn.id = BUTTON_ID;
    btn.className = "toolbarbutton-1 chromeclass-toolbar-additional zac-trigger-btn";
    btn.setAttribute("tooltiptext", `Zen AI Commander (${getConfig().shortcut})`);
    btn.setAttribute("aria-label", "Zen AI Commander");
    btn.append(icon("sparkle", 15));
    btn.addEventListener("command", () => openCommander());
    target.append(btn);
  }

  function init() {
    window.addEventListener("keydown", (e) => {
      if (matchesShortcut(e, getConfig().shortcut)) {
        e.preventDefault();
        e.stopPropagation();
        openCommander();
      }
    }, true);

    gBrowser.tabContainer?.addEventListener("TabSelect", () => {
      if (panel?.state === "open") {
        applyThemeAccent();
        updateContextIndicator();
      }
    });

    injectToolbarButton();
    setTimeout(injectToolbarButton, 1200);
  }

  if (document.readyState === "complete") init();
  else window.addEventListener("load", init, { once: true });
})();
