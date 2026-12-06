// ==UserScript==
// @name           Zen AI Commander
// @description    AI command bar for Zen Browser (DeepSeek / OpenAI-compatible) to control tabs, group folders, and summarize pages.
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

  const PROVIDERS = {
    deepseek: {
      label: "DeepSeek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      needsKey: true
    },
    openrouter: {
      label: "OpenRouter",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "deepseek/deepseek-chat",
      needsKey: true
    },
    openai: {
      label: "OpenAI",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      needsKey: true
    },
    gemini: {
      label: "Gemini (OpenAI API)",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      needsKey: true
    },
    ollama: {
      label: "Ollama (Local)",
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      needsKey: false
    },
    custom: {
      label: "Custom OpenAI-Compatible",
      baseUrl: "",
      model: "",
      needsKey: true
    }
  };

  const QUICK_PROMPTS = [
    { label: "Summarize this tab", prompt: "Summarize the currently active tab in clean bullet points." },
    { label: "Summarize folder", prompt: "Summarize all tabs inside the current folder and highlight key takeaways." },
    { label: "Close duplicates", prompt: "Find and close duplicate open tabs." },
    { label: "Auto-group tabs", prompt: "Group my ungrouped open tabs into clean Zen folders by topic with fitting colors and icons." }
  ];

  const SYSTEM_PROMPT = [
    "You are Zen AI Commander, an assistant embedded directly inside Zen Browser.",
    "You can control browser tabs, organize tabs into Zen folders (with optional colors and icons), and read web pages or folders to summarize them.",
    "Reply concisely in the same language/style the user writes in (English, Sinhala, or Sinhlish).",
    "Rules:",
    "1. For tab actions (opening, closing, switching, pinning, muting, grouping), ALWAYS use the provided tools instead of saying you cannot.",
    "2. Before closing, switching, or grouping existing tabs, check the current tab list provided in context or call list_tabs if needed.",
    "3. When the user asks to open multiple tabs (e.g., 'YouTube tabs 5k open karanna'), call open_tabs with url and count.",
    "4. When the user asks for a summary of the current page or a specific tab/folder, call read_tab_content or read_folder_content first, then produce a crisp, well-structured Markdown summary with key points.",
    "5. When grouping tabs with group_tabs, pick a short clear folder name, a tasteful hex color (like #A8BCFF, #FFB078, #8AEB82, #FF8989, #CC96FC, #80DDE2, #FFDC72), and a matching icon id from: folder, home, briefcase, code, chat, star, heart, gamepad, music, video, book, cart, globe, bolt, flame, shield, rocket, terminal, sparkles, bookmark.",
    "6. Never fabricate page contents if reading failed — clearly explain what could not be read."
  ].join("\n");

  const TOOLS_SCHEMA = [
    {
      type: "function",
      function: {
        name: "list_tabs",
        description: "List all open tabs and existing Zen tab folders in the current browser window.",
        parameters: {
          type: "object",
          properties: {},
          additionalProperties: false
        }
      }
    },
    {
      type: "function",
      function: {
        name: "open_tabs",
        description: "Open one or more new tabs by URL, repeated URL count, or search queries. Optionally group the opened tabs into a Zen folder.",
        parameters: {
          type: "object",
          properties: {
            url: {
              type: "string",
              description: "A single URL to open (e.g. 'https://www.youtube.com'). Can be combined with count."
            },
            count: {
              type: "integer",
              minimum: 1,
              maximum: 20,
              description: "How many copies of `url` to open (default 1, max 20)."
            },
            urls: {
              type: "array",
              items: { type: "string" },
              description: "List of distinct URLs to open."
            },
            searchQueries: {
              type: "array",
              description: "Search queries to open in new tabs.",
              items: {
                type: "object",
                properties: {
                  query: { type: "string" },
                  site: {
                    type: "string",
                    enum: ["google", "youtube", "github", "wikipedia", "reddit"],
                    description: "Target site to search (default: google)."
                  }
                },
                required: ["query"]
              }
            },
            groupName: {
              type: "string",
              description: "Optional Zen folder name to place all newly opened tabs into."
            },
            groupColor: {
              type: "string",
              description: "Optional hex color (#RRGGBB) for the new folder."
            },
            groupIcon: {
              type: "string",
              description: "Optional icon id or single emoji for the new folder."
            },
            background: {
              type: "boolean",
              description: "If true, open tabs in the background without switching focus."
            }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "close_tabs",
        description: "Close matching open tabs by index list, domain substring, title substring, or duplicate URLs.",
        parameters: {
          type: "object",
          properties: {
            tabIndices: {
              type: "array",
              items: { type: "integer" },
              description: "Exact tab indices from list_tabs to close."
            },
            domain: {
              type: "string",
              description: "Close tabs whose URL hostname/spec contains this string (e.g. 'youtube.com')."
            },
            titleIncludes: {
              type: "string",
              description: "Close tabs whose title contains this case-insensitive substring."
            },
            duplicates: {
              type: "boolean",
              description: "If true, close duplicate tabs with the same URL (keeping one copy)."
            }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "manage_tabs",
        description: "Activate (switch to), pin, unpin, mute, unmute, reload, or duplicate tabs by index.",
        parameters: {
          type: "object",
          properties: {
            action: {
              type: "string",
              enum: ["activate", "pin", "unpin", "mute", "unmute", "reload", "duplicate"]
            },
            tabIndices: {
              type: "array",
              items: { type: "integer" },
              description: "Target tab indices."
            }
          },
          required: ["action", "tabIndices"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "group_tabs",
        description: "Group existing open tabs into a new Zen folder and optionally apply a custom color and icon.",
        parameters: {
          type: "object",
          properties: {
            tabIndices: {
              type: "array",
              items: { type: "integer" },
              description: "Tab indices to group together."
            },
            name: {
              type: "string",
              description: "Folder name."
            },
            color: {
              type: "string",
              description: "Optional hex color (#RRGGBB)."
            },
            icon: {
              type: "string",
              description: "Optional icon id or emoji."
            }
          },
          required: ["tabIndices", "name"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "read_tab_content",
        description: "Extract readable text from the active tab or a specific tab index so you can summarize or answer questions about it.",
        parameters: {
          type: "object",
          properties: {
            tabIndex: {
              type: "integer",
              description: "Optional tab index. Omit to read the currently active tab."
            },
            maxChars: {
              type: "integer",
              minimum: 1000,
              maximum: 24000,
              description: "Maximum characters to return (default 14000)."
            }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "read_folder_content",
        description: "Extract readable text from tabs inside a Zen folder so you can summarize or compare them.",
        parameters: {
          type: "object",
          properties: {
            folderName: {
              type: "string",
              description: "Optional folder name (case-insensitive). Omit to use the active tab's folder."
            },
            maxTabs: {
              type: "integer",
              minimum: 1,
              maximum: 8,
              description: "Maximum number of tabs to read from the folder (default 5)."
            }
          }
        }
      }
    }
  ];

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

  function getConfig() {
    const providerKey = getStrPref("provider", "deepseek");
    const preset = PROVIDERS[providerKey] || PROVIDERS.deepseek;
    const baseUrl = (getStrPref("baseUrl", preset.baseUrl) || preset.baseUrl).replace(/\/+$/, "");
    const model = getStrPref("model", preset.model) || preset.model;
    const apiKey = getStrPref("apiKey", "").trim();
    const shortcut = getStrPref("shortcut", "Alt+Shift+K") || "Alt+Shift+K";
    const confirmThreshold = Math.max(1, getIntPref("confirmThreshold", 3));
    return { providerKey, preset, baseUrl, model, apiKey, shortcut, confirmThreshold };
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

  function makeSvg(shapes, size = 16) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    for (const [tag, attrs] of shapes) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      svg.append(node);
    }
    return svg;
  }

  const ICON_SPARKLE = [
    ["path", { d: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" }],
    ["path", { d: "M19 3l.8 2.2L22 6l-2.2.8L19 9l-.8-2.2L16 6l2.2-.8z" }]
  ];

  const ICON_GEAR = [
    ["circle", { cx: "12", cy: "12", r: "3" }],
    ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }]
  ];

  const ICON_SEND = [
    ["path", { d: "M22 2L11 13" }],
    ["path", { d: "M22 2l-7 20-4-9-9-4 20-7z" }]
  ];

  const ICON_STOP = [
    ["rect", { x: "6", y: "6", width: "12", height: "12", rx: "2", fill: "currentColor" }]
  ];

  const ICON_TRASH = [
    ["path", { d: "M3 6h18" }],
    ["path", { d: "M8 6V4h8v2" }],
    ["path", { d: "M6 6l1 14h10l1-14" }]
  ];

  const ICON_CLOSE = [
    ["path", { d: "M18 6L6 18" }],
    ["path", { d: "M6 6l12 12" }]
  ];

  const ICON_COPY = [
    ["rect", { x: "9", y: "9", width: "13", height: "13", rx: "2" }],
    ["path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }]
  ];

  // Safe Markdown renderer using pure DOM creation (no innerHTML).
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

  function renderMarkdown(container, markdownText) {
    container.replaceChildren();
    const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      if (line.trim().startsWith("```")) {
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        const pre = make("pre", { class: "zac-code-block" });
        pre.append(make("code", { text: codeLines.join("\n") }));
        container.append(pre);
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      // Headings
      const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const h = make("div", { class: `zac-md-h zac-md-h${level}` });
        appendInlineMarkdown(h, headingMatch[2].trim());
        container.append(h);
        i++;
        continue;
      }

      // Unordered list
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

      // Ordered list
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

      // Paragraph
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
      case "youtube":
        return `https://www.youtube.com/results?search_query=${q}`;
      case "github":
        return `https://github.com/search?q=${q}`;
      case "wikipedia":
        return `https://en.wikipedia.org/w/index.php?search=${q}`;
      case "reddit":
        return `https://www.reddit.com/search/?q=${q}`;
      default:
        return `https://www.google.com/search?q=${q}`;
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

  function applyZtgcStyle(folder, color, icon) {
    if (!folder) return;
    const cleanColor = typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color.trim())
      ? color.trim().toUpperCase()
      : null;
    const cleanIcon = typeof icon === "string" && icon.trim() ? icon.trim() : null;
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

      // Apply immediate visual styling in case zen-tab-group-colors isn't listening to pref changes live.
      if (cleanColor) {
        folder.style.setProperty("--zen-primary-color", cleanColor);
        folder.style.setProperty("--ztgc-folder-color", cleanColor);
        folder.setAttribute("ztgc-colored", "true");
      }
    } catch {
      // Ignore if preference write fails.
    }
  }

  function createZenFolderForTabs(tabs, name, color, icon) {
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
      // Give Zen a tick to mount folder label/id, then apply color/icon.
      setTimeout(() => applyZtgcStyle(folder, color, icon), 80);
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
    if (!tab || !tab.linkedBrowser) {
      return { ok: false, error: "Tab is unavailable." };
    }
    const browser = tab.linkedBrowser;
    const url = browser.currentURI?.spec || "";
    const tabTitle = (tab.label || "").trim();

    // Tier 1: Non-remote document (local/chrome/about pages)
    if (!browser.isRemoteBrowser && browser.contentDocument?.body) {
      const raw = (browser.contentDocument.body.innerText || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
      if (raw.length > 40) {
        return {
          ok: true,
          title: browser.contentDocument.title || tabTitle,
          url,
          source: "direct-dom",
          text: raw.slice(0, maxChars)
        };
      }
    }

    // Tier 2: Remote browser live DOM via frame script
    if (browser.messageManager && typeof browser.messageManager.loadFrameScript === "function") {
      const liveResult = await new Promise((resolve) => {
        const reqId = `zac_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        let done = false;
        const mm = browser.messageManager;

        const finish = (val) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          try {
            mm.removeMessageListener("ZAC:PageText", onMsg);
          } catch {}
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
        return {
          ok: true,
          title: liveResult.title || tabTitle,
          url,
          source: "live-dom",
          text: liveResult.text
        };
      }
    }

    // Tier 3: HTTP(S) fetch fallback (great for sleeping/unloaded tabs in folders)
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
            return {
              ok: true,
              title: parsed.title || tabTitle,
              url,
              source: "http-fetch",
              text: parsed.text
            };
          }
        }
      } catch {
        // Fall through to error return.
      }
    }

    return {
      ok: false,
      title: tabTitle,
      url,
      error: "Could not extract text from this tab (it may be an internal browser page, PDF, or still loading)."
    };
  }

  // ---------------- Tool Execution Engine ----------------

  async function executeTool(name, args = {}, { requestConfirm, logPill }) {
    const config = getConfig();
    const tabs = Array.from(gBrowser.tabs || []);

    if (name === "list_tabs") {
      const snap = getTabsSnapshot();
      logPill(`Inspected ${snap.tabs.length} tabs & ${snap.folders.length} folders`);
      return snap;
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
        if (norm) {
          for (let i = 0; i < count; i++) toOpen.push(norm);
        }
      }
      if (Array.isArray(args.searchQueries)) {
        for (const sq of args.searchQueries) {
          if (sq?.query) toOpen.push(buildSearchUrl(sq.query, sq.site));
        }
      }

      if (!toOpen.length) {
        return { ok: false, error: "No valid URLs or search queries provided." };
      }

      const capped = toOpen.slice(0, 20);
      if (capped.length >= 8) {
        const approved = await requestConfirm(
          `Open ${capped.length} new tabs?`,
          capped.slice(0, 4).join("\n") + (capped.length > 4 ? `\n…and ${capped.length - 4} more` : "")
        );
        if (!approved) {
          logPill("Cancelled opening tabs", "warn");
          return { ok: false, cancelled: true, message: "User cancelled opening tabs." };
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

      logPill(
        groupedInto
          ? `Opened ${openedTabs.length} tab(s) in "${groupedInto}"`
          : `Opened ${openedTabs.length} tab(s)`
      );
      return {
        ok: true,
        openedCount: openedTabs.length,
        urls: capped,
        groupedInto
      };
    }

    if (name === "close_tabs") {
      const targets = new Set();

      if (Array.isArray(args.tabIndices)) {
        for (const idx of args.tabIndices) {
          if (tabs[idx]) targets.add(tabs[idx]);
        }
      }
      if (args.domain) {
        const needle = String(args.domain).toLowerCase();
        for (const tab of tabs) {
          const spec = (tab.linkedBrowser?.currentURI?.spec || "").toLowerCase();
          if (spec.includes(needle)) targets.add(tab);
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
        // Prefer keeping the active tab if it has duplicates.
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
        return { ok: true, closedCount: 0, message: "No matching tabs found to close." };
      }

      // Avoid closing the very last tab in the window unexpectedly without confirmation.
      if (targetList.length >= config.confirmThreshold || targetList.length >= tabs.length) {
        const preview = targetList
          .slice(0, 5)
          .map((t) => `• ${(t.label || t.linkedBrowser?.currentURI?.spec || "Untitled").slice(0, 56)}`)
          .join("\n") + (targetList.length > 5 ? `\n…and ${targetList.length - 5} more` : "");
        const approved = await requestConfirm(`Close ${targetList.length} tab(s)?`, preview);
        if (!approved) {
          logPill("Cancelled closing tabs", "warn");
          return { ok: false, cancelled: true, message: "User cancelled closing tabs." };
        }
      }

      const closedTitles = [];
      for (const tab of targetList) {
        closedTitles.push(tab.label || "Untitled");
        try {
          gBrowser.removeTab(tab, { animate: true });
        } catch {}
      }

      logPill(`Closed ${closedTitles.length} tab(s)`);
      return { ok: true, closedCount: closedTitles.length, closedTitles };
    }

    if (name === "manage_tabs") {
      const action = args.action;
      const indices = Array.isArray(args.tabIndices) ? args.tabIndices : [];
      const targetTabs = indices.map((i) => tabs[i]).filter(Boolean);
      if (!targetTabs.length) {
        return { ok: false, error: "No valid tab indices provided." };
      }

      let affected = 0;
      for (const tab of targetTabs) {
        try {
          if (action === "activate") {
            gBrowser.selectedTab = tab;
            affected++;
            break;
          } else if (action === "pin") {
            if (!tab.pinned) gBrowser.pinTab(tab);
            affected++;
          } else if (action === "unpin") {
            if (tab.pinned) gBrowser.unpinTab(tab);
            affected++;
          } else if (action === "mute") {
            if (!tab.muted) tab.toggleMuteAudio();
            affected++;
          } else if (action === "unmute") {
            if (tab.muted) tab.toggleMuteAudio();
            affected++;
          } else if (action === "reload") {
            gBrowser.reloadTab(tab);
            affected++;
          } else if (action === "duplicate") {
            gBrowser.duplicateTab(tab);
            affected++;
          }
        } catch {}
      }

      logPill(`${action[0].toUpperCase() + action.slice(1)}d ${affected} tab(s)`);
      return { ok: true, action, affected };
    }

    if (name === "group_tabs") {
      const indices = Array.isArray(args.tabIndices) ? args.tabIndices : [];
      const targetTabs = indices.map((i) => tabs[i]).filter((t) => t && !t.pinned);
      if (!targetTabs.length) {
        return { ok: false, error: "No groupable (unpinned) tabs matched those indices." };
      }

      const folderName = (args.name || "AI Group").trim();
      const folder = createZenFolderForTabs(targetTabs, folderName, args.color, args.icon);
      if (!folder) {
        return { ok: false, error: "Zen folder API is unavailable in this window." };
      }

      logPill(`Grouped ${targetTabs.length} tab(s) → "${folderName}"`);
      return {
        ok: true,
        folderName,
        tabCount: targetTabs.length,
        color: args.color || null,
        icon: args.icon || null
      };
    }

    if (name === "read_tab_content") {
      const tab = Number.isInteger(args.tabIndex) ? tabs[args.tabIndex] : gBrowser.selectedTab;
      if (!tab) return { ok: false, error: "Requested tab index does not exist." };
      const maxChars = Math.max(1000, Math.min(24000, Number(args.maxChars) || 14000));
      const res = await extractTabText(tab, maxChars);
      if (res.ok) {
        logPill(`Read "${(res.title || "tab").slice(0, 28)}" (${(res.text.length / 1000).toFixed(1)}k chars)`);
      } else {
        logPill(`Could not read tab`, "warn");
      }
      return res;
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
          ok: false,
          error: args.folderName
            ? `Folder "${args.folderName}" was not found.`
            : "The active tab is not inside a Zen folder. Specify a folderName instead."
        };
      }

      const folderTabs = Array.from(targetFolder.querySelectorAll(".tabbrowser-tab"));
      const maxTabs = Math.max(1, Math.min(8, Number(args.maxTabs) || 5));
      const slice = folderTabs.slice(0, maxTabs);
      const perTabChars = Math.floor(16000 / Math.max(1, slice.length));
      const results = [];

      for (const tab of slice) {
        const data = await extractTabText(tab, perTabChars);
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
      logPill(`Read ${results.filter((r) => r.ok).length}/${slice.length} tabs in "${folderLabel}"`);
      return {
        ok: true,
        folderName: folderLabel,
        totalTabsInFolder: folderTabs.length,
        tabsRead: results
      };
    }

    return { ok: false, error: `Unknown tool: ${name}` };
  }

  // ---------------- OpenAI-Compatible API Client (DeepSeek / etc.) ----------------

  async function callChatCompletion(messages, config, signal) {
    if (!config.baseUrl) {
      throw new Error("API Base URL is empty. Open Settings (gear icon) to configure DeepSeek or another provider.");
    }
    if (config.preset.needsKey && !config.apiKey) {
      throw new Error(`No API key set for ${config.preset.label}. Click the gear icon to add your API key.`);
    }

    const endpoint = `${config.baseUrl}/chat/completions`;
    const headers = { "Content-Type": "application/json" };
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }
    if (config.providerKey === "openrouter") {
      headers["HTTP-Referer"] = "https://zen-browser.app";
      headers["X-Title"] = "Zen AI Commander";
    }

    const body = {
      model: config.model,
      messages,
      tools: TOOLS_SCHEMA,
      tool_choice: "auto",
      temperature: 0.3
    };

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal
    });

    const rawText = await res.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 220)}`);
    }

    if (!res.ok) {
      const msg = data?.error?.message || data?.message || rawText.slice(0, 220);
      throw new Error(`API Error (${res.status}): ${msg}`);
    }

    const choice = data?.choices?.[0];
    if (!choice?.message) {
      throw new Error("API returned an empty response.");
    }
    return choice.message;
  }

  // ---------------- UI & Conversation State ----------------

  let panel;
  let promptInput;
  let sendBtn;
  let chatArea;
  let quickRow;
  let statusBar;
  let confirmBox;
  let confirmTitle;
  let confirmDetails;
  let settingsDrawer;
  let providerSelect;
  let baseUrlInput;
  let modelInput;
  let apiKeyInput;
  let shortcutInput;
  let thresholdInput;
  let modelBadge;

  let conversation = [];
  let isBusy = false;
  let activeAbort = null;
  let pendingConfirmResolver = null;
  let settingsOpen = false;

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

  function setStatus(text, type = "idle") {
    if (!statusBar) return;
    statusBar.textContent = text;
    statusBar.dataset.state = type;
    statusBar.style.display = text ? "flex" : "none";
  }

  function updateModelBadge() {
    if (!modelBadge) return;
    const cfg = getConfig();
    const ready = !cfg.preset.needsKey || Boolean(cfg.apiKey);
    modelBadge.textContent = ready ? `${cfg.preset.label} · ${cfg.model}` : `${cfg.preset.label} · Key needed`;
    modelBadge.classList.toggle("warn", !ready);
  }

  function setBusy(busy) {
    isBusy = busy;
    sendBtn.replaceChildren(makeSvg(busy ? ICON_STOP : ICON_SEND, 15));
    sendBtn.title = busy ? "Stop" : "Send (Enter)";
    sendBtn.classList.toggle("stop", busy);
    promptInput.disabled = busy;
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      if (chatArea) chatArea.scrollTop = chatArea.scrollHeight;
    });
  }

  function appendUserBubble(text) {
    quickRow.style.display = "none";
    const row = make("div", { class: "zac-msg zac-msg-user" });
    row.append(make("div", { class: "zac-bubble zac-bubble-user", text }));
    chatArea.append(row);
    scrollChatToBottom();
  }

  function createAssistantTurn() {
    quickRow.style.display = "none";
    const row = make("div", { class: "zac-msg zac-msg-ai" });
    const pillsWrap = make("div", { class: "zac-tool-pills" });
    const bubble = make("div", { class: "zac-bubble zac-bubble-ai" });
    const actions = make("div", { class: "zac-bubble-actions" });
    const copyBtn = make("button", { class: "zac-mini-btn", type: "button", title: "Copy response" });
    copyBtn.append(makeSvg(ICON_COPY, 12), make("span", { text: "Copy" }));
    let rawAnswer = "";

    copyBtn.addEventListener("click", () => {
      if (!rawAnswer) return;
      try {
        const clipboard = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
        clipboard.copyString(rawAnswer);
        copyBtn.lastChild.textContent = "Copied!";
        setTimeout(() => { copyBtn.lastChild.textContent = "Copy"; }, 1400);
      } catch {
        navigator.clipboard?.writeText?.(rawAnswer);
      }
    });
    actions.append(copyBtn);
    actions.style.display = "none";

    row.append(pillsWrap, bubble, actions);
    chatArea.append(row);
    scrollChatToBottom();

    return {
      logPill(label, variant = "ok") {
        const pill = make("span", { class: `zac-pill zac-pill-${variant}`, text: label });
        pillsWrap.append(pill);
        scrollChatToBottom();
      },
      setAnswer(markdownText) {
        rawAnswer = markdownText || "";
        renderMarkdown(bubble, rawAnswer);
        actions.style.display = rawAnswer ? "flex" : "none";
        scrollChatToBottom();
      },
      setError(errText) {
        bubble.classList.add("zac-bubble-error");
        bubble.textContent = errText;
        scrollChatToBottom();
      }
    };
  }

  function requestConfirm(title, details) {
    return new Promise((resolve) => {
      pendingConfirmResolver = resolve;
      confirmTitle.textContent = title;
      confirmDetails.textContent = details || "";
      confirmBox.style.display = "flex";
      scrollChatToBottom();
    });
  }

  function resolveConfirm(choice) {
    confirmBox.style.display = "none";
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
    chatArea.replaceChildren();
    quickRow.style.display = "flex";
    setStatus("");
  }

  async function runUserPrompt(text) {
    const clean = String(text || "").trim();
    if (!clean || isBusy) return;

    const config = getConfig();
    if (config.preset.needsKey && !config.apiKey) {
      toggleSettings(true);
      setStatus(`Add your ${config.preset.label} API key in Settings to get started.`, "error");
      return;
    }

    promptInput.value = "";
    appendUserBubble(clean);
    const turn = createAssistantTurn();
    conversation.push({ role: "user", content: clean });

    // Keep rolling history bounded so requests stay fast & cheap.
    if (conversation.length > 20) {
      conversation = conversation.slice(-20);
    }

    activeAbort = new AbortController();
    setBusy(true);
    setStatus(`Thinking with ${config.model}…`, "loading");

    try {
      const contextMsg = { role: "system", content: buildContextSnapshotMessage() };
      const workingMessages = [
        { role: "system", content: SYSTEM_PROMPT },
        contextMsg,
        ...conversation
      ];

      let finalAssistantText = "";

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const msg = await callChatCompletion(workingMessages, config, activeAbort.signal);
        workingMessages.push(msg);

        const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
        if (!toolCalls.length) {
          finalAssistantText = (msg.content || "").trim() || "Done.";
          break;
        }

        for (const call of toolCalls) {
          const fnName = call?.function?.name || "";
          let parsedArgs = {};
          try {
            parsedArgs = call?.function?.arguments ? JSON.parse(call.function.arguments) : {};
          } catch {
            parsedArgs = {};
          }

          setStatus(`Running ${fnName}…`, "loading");
          const result = await executeTool(fnName, parsedArgs, {
            requestConfirm,
            logPill: turn.logPill
          });

          workingMessages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(result)
          });
        }

        setStatus(`Finishing response…`, "loading");
      }

      if (!finalAssistantText) {
        finalAssistantText = "Completed the requested browser actions.";
      }

      conversation.push({ role: "assistant", content: finalAssistantText });
      turn.setAnswer(finalAssistantText);
      setStatus("");
    } catch (err) {
      if (err?.name === "AbortError") {
        turn.setError("Stopped.");
        setStatus("Request cancelled.", "warn");
      } else {
        turn.setError(err?.message || String(err));
        setStatus("Request failed.", "error");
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
    updateModelBadge();
  }

  function toggleSettings(forceState) {
    settingsOpen = typeof forceState === "boolean" ? forceState : !settingsOpen;
    settingsDrawer.style.display = settingsOpen ? "flex" : "none";
    if (settingsOpen) syncSettingsUI();
  }

  function saveSettings() {
    const providerKey = providerSelect.value;
    setStrPref("provider", providerKey);
    setStrPref("baseUrl", baseUrlInput.value.trim());
    setStrPref("model", modelInput.value.trim());
    setStrPref("apiKey", apiKeyInput.value.trim());
    setStrPref("shortcut", shortcutInput.value.trim() || "Alt+Shift+K");
    setIntPref("confirmThreshold", Math.max(1, Number(thresholdInput.value) || 3));
    updateModelBadge();
    toggleSettings(false);
    setStatus("Settings saved.", "ok");
    setTimeout(() => {
      if (!isBusy) setStatus("");
    }, 1800);
  }

  // ---------------- Build Floating Command Palette ----------------

  function buildPanel() {
    panel = document.createXULElement("panel");
    panel.id = PANEL_ID;
    panel.setAttribute("level", "top");
    panel.setAttribute("noautohide", "false");
    panel.setAttribute("consumeoutsideclicks", "false");

    const shell = make("div", { class: "zac-shell" });

    // Top Header
    const header = make("div", { class: "zac-header" });
    const brand = make("div", { class: "zac-brand" });
    const brandIcon = make("span", { class: "zac-brand-icon" });
    brandIcon.append(makeSvg(ICON_SPARKLE, 15));
    const brandTitle = make("span", { class: "zac-brand-title", text: "Zen AI Commander" });
    modelBadge = make("span", { class: "zac-model-badge" });
    brand.append(brandIcon, brandTitle, modelBadge);

    const headerBtns = make("div", { class: "zac-header-btns" });
    const clearBtn = make("button", { class: "zac-icon-btn", type: "button", title: "Clear chat" });
    clearBtn.append(makeSvg(ICON_TRASH, 14));
    clearBtn.addEventListener("click", clearConversation);

    const gearBtn = make("button", { class: "zac-icon-btn", type: "button", title: "AI Settings" });
    gearBtn.append(makeSvg(ICON_GEAR, 14));
    gearBtn.addEventListener("click", () => toggleSettings());

    const closeBtn = make("button", { class: "zac-icon-btn", type: "button", title: "Close (Esc)" });
    closeBtn.append(makeSvg(ICON_CLOSE, 14));
    closeBtn.addEventListener("click", () => panel.hidePopup());

    headerBtns.append(clearBtn, gearBtn, closeBtn);
    header.append(brand, headerBtns);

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
      makeField("API Base URL", baseUrlInput),
      makeField("API Key (stored locally)", apiKeyInput),
      makeField("Shortcut", shortcutInput),
      makeField("Confirm closing ≥ N tabs", thresholdInput)
    );

    const settingsActions = make("div", { class: "zac-settings-actions" });
    const cancelSetBtn = make("button", { class: "zac-btn", type: "button", text: "Cancel" });
    cancelSetBtn.addEventListener("click", () => toggleSettings(false));
    const saveSetBtn = make("button", { class: "zac-btn zac-btn-primary", type: "button", text: "Save Settings" });
    saveSetBtn.addEventListener("click", saveSettings);
    settingsActions.append(cancelSetBtn, saveSetBtn);

    settingsDrawer.append(grid, settingsActions);

    // Quick Action Chips
    quickRow = make("div", { class: "zac-quick-row" });
    for (const item of QUICK_PROMPTS) {
      const chip = make("button", { class: "zac-chip", type: "button", text: item.label });
      chip.addEventListener("click", () => runUserPrompt(item.prompt));
      quickRow.append(chip);
    }

    // Chat Area
    chatArea = make("div", { class: "zac-chat" });

    // Inline Confirmation Box
    confirmBox = make("div", { class: "zac-confirm" });
    confirmBox.style.display = "none";
    confirmTitle = make("div", { class: "zac-confirm-title" });
    confirmDetails = make("pre", { class: "zac-confirm-details" });
    const confirmBtns = make("div", { class: "zac-confirm-btns" });
    const confirmNo = make("button", { class: "zac-btn", type: "button", text: "Cancel" });
    confirmNo.addEventListener("click", () => resolveConfirm(false));
    const confirmYes = make("button", { class: "zac-btn zac-btn-danger", type: "button", text: "Confirm" });
    confirmYes.addEventListener("click", () => resolveConfirm(true));
    confirmBtns.append(confirmNo, confirmYes);
    confirmBox.append(confirmTitle, confirmDetails, confirmBtns);

    // Status Bar
    statusBar = make("div", { class: "zac-status" });
    statusBar.style.display = "none";

    // Prompt Input Row
    const inputRow = make("div", { class: "zac-input-row" });
    promptInput = make("input", {
      class: "zac-prompt-input",
      type: "text",
      placeholder: "Ask AI: e.g. 'YouTube tabs 5k open karanna' or 'Summarize this page'…"
    });
    promptInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        runUserPrompt(promptInput.value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        panel.hidePopup();
      }
    });

    sendBtn = make("button", { class: "zac-send-btn", type: "button", title: "Send (Enter)" });
    sendBtn.append(makeSvg(ICON_SEND, 15));
    sendBtn.addEventListener("click", () => {
      if (isBusy && activeAbort) {
        activeAbort.abort();
      } else {
        runUserPrompt(promptInput.value);
      }
    });

    inputRow.append(promptInput, sendBtn);
    shell.append(header, settingsDrawer, quickRow, chatArea, confirmBox, statusBar, inputRow);
    panel.append(shell);

    panel.addEventListener("popupshown", () => {
      updateModelBadge();
      promptInput.focus();
    });

    panel.addEventListener("popuphidden", () => {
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

    const panelWidth = 580;
    const x = Math.round(window.screenX + Math.max(20, (window.outerWidth - panelWidth) / 2));
    const y = Math.round(window.screenY + Math.max(72, Math.min(130, window.outerHeight * 0.14)));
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
    const needCtrl = mods.has("ctrl") || mods.has("control");
    const needAlt = mods.has("alt");
    const needShift = mods.has("shift");
    const needMeta = mods.has("meta") || mods.has("cmd") || mods.has("super");

    if (e.ctrlKey !== needCtrl) return false;
    if (e.altKey !== needAlt) return false;
    if (e.shiftKey !== needShift) return false;
    if (e.metaKey !== needMeta) return false;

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
    btn.append(makeSvg(ICON_SPARKLE, 15));
    btn.addEventListener("command", () => openCommander());

    target.append(btn);
  }

  function init() {
    window.addEventListener("keydown", (e) => {
      const cfg = getConfig();
      if (matchesShortcut(e, cfg.shortcut)) {
        e.preventDefault();
        e.stopPropagation();
        openCommander();
      }
    }, true);

    injectToolbarButton();
    // Retry once after Zen finishes assembling sidebar chrome.
    setTimeout(injectToolbarButton, 1200);
  }

  if (document.readyState === "complete") {
    init();
  } else {
    window.addEventListener("load", init, { once: true });
  }
})();
