#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const ucPath = path.join(root, "zen-ai-commander.uc.js");
const cssPath = path.join(root, "zen-ai-commander.css");
const agentPath = path.join(root, "src", "page-agent.js");

const ucSource = fs.readFileSync(ucPath, "utf8");
const cssSource = fs.readFileSync(cssPath, "utf8");
const agentSource = fs.readFileSync(agentPath, "utf8").trim();

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error("       ", err && err.stack ? err.stack : err);
    failed++;
  }
}

console.log("Running Zen AI Commander test suite...\n");

// 1. Static, syntax, sync & security checks
test("zen-ai-commander.uc.js parses cleanly", () => {
  new vm.Script(ucSource, { filename: "zen-ai-commander.uc.js" });
});

test("src/page-agent.js parses cleanly and stays synced with uc.js", () => {
  new Function(agentSource);
  const m = ucSource.match(/const FRAME_PAGE_AGENT_SOURCE = `([\s\S]*?)`;/);
  assert(m, "FRAME_PAGE_AGENT_SOURCE not found");
  const embedded = m[1].replace(/\\\\/g, "\\").replace(/\\`/g, "`").replace(/\\\$\{/g, "${").trim();
  assert.strictEqual(embedded, agentSource, "src/page-agent.js is out of sync — run `node scripts/sync-frame-agent.js`");
});

test("Zero innerHTML in JS and zero shadcn in JS/CSS", () => {
  assert(!/innerHTML/i.test(ucSource), "Found innerHTML in zen-ai-commander.uc.js");
  assert(!/innerHTML/i.test(agentSource), "Found innerHTML in src/page-agent.js");
  assert(!/shadcn/i.test(ucSource + cssSource), "Found forbidden shadcn reference");
});

test("CSS braces are balanced", () => {
  const open = (cssSource.match(/\{/g) || []).length;
  const close = (cssSource.match(/\}/g) || []).length;
  assert.strictEqual(open, close, `CSS brace mismatch: ${open} vs ${close}`);
});

// 2. Mock DOM harness for src/page-agent.js
function createMockPage() {
  const elements = [];
  let clickedCount = 0;

  class MockEl {
    constructor(tag, attrs = {}, text = "") {
      this.tagName = tag.toUpperCase();
      this.attrs = { ...attrs };
      this.innerText = text;
      this.textContent = text;
      this.value = attrs.value || "";
      this.style = { cssText: "" };
      this.children = [];
      this.parentElement = null;
      this.id = attrs.id || "";
      this.rect = attrs._rect || { left: 20, top: 30, width: 120, height: 32, right: 140, bottom: 62 };
    }
    getAttribute(k) { return k in this.attrs ? String(this.attrs[k]) : null; }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === "id") this.id = String(v); }
    removeAttribute(k) { delete this.attrs[k]; }
    getBoundingClientRect() { return this.rect; }
    scrollIntoView() {}
    focus() { doc.activeElement = this; }
    dispatchEvent() { return true; }
    click() {
      clickedCount++;
      doc.body.innerText += " [clicked:" + this.textContent + "]";
    }
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      if (child.id) idMap.set(child.id, child);
      return child;
    }
    closest(sel) {
      let cur = this;
      const parts = sel.split(",").map((s) => s.trim().toLowerCase());
      while (cur) {
        const tag = (cur.tagName || "").toLowerCase();
        for (const p of parts) {
          if (p === tag) return cur;
          if (p === "[hidden]" && "hidden" in cur.attrs) return cur;
          if (p === "[aria-hidden='true']" && cur.attrs["aria-hidden"] === "true") return cur;
          if (p === "[role='listitem']" && cur.attrs.role === "listitem") return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    }
    remove() {
      if (this.id) idMap.delete(this.id);
    }
    querySelector(sel) {
      if (sel.startsWith(".")) {
        const cls = sel.slice(1);
        return this.children.find((c) => c.className === cls) || null;
      }
      return null;
    }
    querySelectorAll() { return []; }
  }

  const idMap = new Map();
  const body = new MockEl("body", {}, "Welcome to YouTube Music");
  const docEl = new MockEl("html", {});
  docEl.appendChild(body);

  const row1 = new MockEl("li", {}, "Akon - Lonely");
  const btnSave = new MockEl("button", { "aria-label": "Save to playlist" }, "Save to playlist");
  row1.appendChild(btnSave);
  const inpSearch = new MockEl("input", { type: "search", placeholder: "Search songs" }, "");
  const inpPass = new MockEl("input", { type: "password", placeholder: "Password" }, "");
  const oldStaleEl = new MockEl("button", { "data-zac-ref": "e1", "aria-hidden": "true" }, "Hidden Ghost");
  elements.push(btnSave, inpSearch, inpPass, oldStaleEl);
  body.appendChild(row1);
  body.appendChild(inpSearch);
  body.appendChild(inpPass);
  body.appendChild(oldStaleEl);

  const doc = {
    title: "YouTube Music",
    body,
    documentElement: docEl,
    activeElement: body,
    getElementById(id) { return idMap.get(id) || null; },
    createElement(tag) { return new MockEl(tag); },
    querySelector(sel) {
      const m = sel.match(/^\[data-zac-ref="([^"]+)"\]$/);
      if (m) return elements.find((e) => e.getAttribute("data-zac-ref") === m[1]) || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel.includes("button")) return elements;
      if (sel.includes("[data-zac-ref]")) return elements.filter((e) => e.getAttribute("data-zac-ref"));
      return [];
    },
    createTreeWalker() {
      const nodes = [{ nodeValue: "Sri Lanka economy and tourism overview", parentElement: btnSave }];
      let i = 0;
      return { nextNode: () => nodes[i++] || null };
    }
  };

  class MockEvent { constructor(type, opts) { this.type = type; Object.assign(this, opts); } }
  const win = {
    location: { href: "https://music.youtube.com/" },
    innerWidth: 1280,
    innerHeight: 800,
    scrollY: 0,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1", overflowY: "visible" }),
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    Event: MockEvent,
    InputEvent: MockEvent,
    MouseEvent: MockEvent,
    PointerEvent: MockEvent,
    KeyboardEvent: MockEvent,
    HTMLInputElement: { prototype: {} },
    HTMLTextAreaElement: { prototype: {} }
  };

  function runAgent(req) {
    let reply = null;
    const code = agentSource
      .replace("__REQ_ID__", JSON.stringify("req_1"))
      .replace("__REQ_JSON__", JSON.stringify({ skipIdleWait: true, ...req }));
    const sandbox = {
      content: win,
      sendAsyncMessage: (_msg, payload) => { reply = payload; }
    };
    win.document = doc;
    vm.runInNewContext(code, sandbox);
    return reply;
  }

  return { runAgent, btnSave, inpSearch, inpPass, oldStaleEl, doc, getClickedCount: () => clickedCount };
}

test("page-agent inspect assigns stable fingerprints, row context, clears stale refs & filters hidden/password", () => {
  const page = createMockPage();
  const res = page.runAgent({ mode: "inspect" });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.elements.length, 2, "Password and aria-hidden elements should be excluded");
  assert.strictEqual(page.oldStaleEl.getAttribute("data-zac-ref"), null, "Old stale data-zac-ref must be cleared");
  assert.strictEqual(res.elements[0].ref, "e1");
  assert.strictEqual(res.elements[0].near, "Akon - Lonely", "Row context should disambiguate repeated buttons");
  assert(res.elements[0].fp && res.elements[0].fp.includes("save to playlist"), "Expected stable fingerprint");
});

test("page-agent click verifies DOM change and recovers stale ref via fingerprint", () => {
  const page = createMockPage();
  const insp = page.runAgent({ mode: "inspect" });
  const fp = insp.elements[0].fp;

  // Simulate SPA re-render stripping data-zac-ref
  page.btnSave.removeAttribute("data-zac-ref");

  const act = page.runAgent({ mode: "act", action: "click", ref: "e1", fp });
  assert.strictEqual(act.ok, true);
  assert.strictEqual(page.getClickedCount(), 1);
  assert.strictEqual(act.verified.changed, true);
  assert.strictEqual(act.verified.recoveredByFingerprint, true);
});

test("page-agent blocks password typing with SENSITIVE_FIELD_BLOCKED and types into search input", () => {
  const page = createMockPage();
  page.runAgent({ mode: "inspect" });
  page.inpPass.setAttribute("data-zac-ref", "e99");

  const blocked = page.runAgent({ mode: "act", action: "type", ref: "e99", text: "secret123" });
  assert.strictEqual(blocked.ok, false);
  assert.strictEqual(blocked.code, "SENSITIVE_FIELD_BLOCKED");

  const typed = page.runAgent({ mode: "act", action: "type", ref: "e2", text: "Akon Lonely" });
  assert.strictEqual(typed.ok, true);
  assert.strictEqual(page.inpSearch.value, "Akon Lonely");
  assert.strictEqual(typed.verified.valueChanged, true);
});

test("page-agent returns ELEMENT_NOT_FOUND for unknown ref", () => {
  const page = createMockPage();
  const res = page.runAgent({ mode: "act", action: "click", ref: "e999" });
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, "ELEMENT_NOT_FOUND");
});

test("page-agent find mode locates text snippets", () => {
  const page = createMockPage();
  const res = page.runAgent({ mode: "find", query: "economy" });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.totalMatches, 1);
  assert(res.matches[0].snippet.toLowerCase().includes("economy"));
});

test("page-agent agent_hud creates and cleans up overlay elements", () => {
  const page = createMockPage();
  page.runAgent({ mode: "agent_hud", active: true, status: "Testing HUD" });
  assert(page.doc.getElementById("zac-agent-border"), "Missing #zac-agent-border");
  assert(page.doc.getElementById("zac-agent-hud"), "Missing #zac-agent-hud");
  page.runAgent({ mode: "agent_hud", active: false });
  assert.strictEqual(page.doc.getElementById("zac-agent-border"), null);
  assert.strictEqual(page.doc.getElementById("zac-agent-hud"), null);
});

// 3. Compact DOM token-reduction test
test("formatCompactDom reduces payload size significantly vs JSON", () => {
  const fnMatch = ucSource.match(/function formatCompactDom\(elements\) \{[\s\S]*?\n  \}/);
  assert(fnMatch, "formatCompactDom not found");
  const formatCompactDom = new Function(`${fnMatch[0]}; return formatCompactDom;`)();
  const sample = Array.from({ length: 30 }, (_, i) => ({
    ref: `e${i + 1}`,
    fp: `button||action item ${i + 1}|1x1`,
    tag: "button",
    role: "button",
    label: `Add song ${i + 1} to playlist`,
    inViewport: true,
    x: 100 + i,
    y: 200 + i
  }));
  const jsonLen = JSON.stringify(sample).length;
  const compactLen = formatCompactDom(sample).length;
  const reduction = Math.round((1 - compactLen / jsonLen) * 100);
  assert(reduction >= 50, `Expected >=50% size reduction, got ${reduction}%`);

  const grouped = formatCompactDom([
    { ref: "e1", tag: "button", label: "Create", inDialog: true, inViewport: true, x: 50, y: 50 },
    { ref: "e2", tag: "button", label: "Action menu", near: "Coldplay - Yellow", inViewport: true, x: 800, y: 200 }
  ]);
  assert(grouped.includes("=== OPEN DIALOG / MENU"), "Dialog section header missing");
  assert(grouped.includes('[in: "Coldplay - Yellow"]'), "Row context [in: ...] missing");
});

test("Voice engine, free neural TTS & animated dot-circle orb helpers exist cleanly", () => {
  assert(ucSource.includes("function buildDotCircleOrbSvg("), "Missing buildDotCircleOrbSvg");
  assert(ucSource.includes("function toggleVoiceInput("), "Missing toggleVoiceInput");
  assert(ucSource.includes("function stopVoiceAll("), "Missing stopVoiceAll");
  assert(ucSource.includes("const MODEL_CONFIG = {"), "Missing centralized MODEL_CONFIG");
  assert(ucSource.includes("gemini-3.8-flash-tts"), "Missing Gemini 3.8 Flash TTS model");
  assert(ucSource.includes("gemini-3.8-flash-lite-tts"), "Missing Gemini 3.8 Flash-Lite TTS fallback model");
  assert(ucSource.includes("gemini-3.5-flash-lite"), "Missing Gemini 3.5 Flash-Lite chat/STT model");
  assert(!ucSource.includes("gemini-2.5-flash-preview-tts"), "Stale deprecated gemini-2.5-flash-preview-tts reference found");
  assert(!ucSource.includes('"gemini-2.0-flash"'), "Stale gemini-2.0-flash reference found");
  assert(ucSource.includes("function synthesizeFreeGoogleTtsChunk("), "Missing zero-key free Google TTS fallback");
  assert(ucSource.includes("function playPipelinedTts("), "Missing pipelined low-latency TTS player");
  assert(cssSource.includes("@keyframes zac-orb-spin"), "Missing dot-circle orb keyframes");

  const stripMatch = ucSource.match(/function stripMarkdownForSpeech\(md\) \{[\s\S]*?\n  \}/);
  assert(stripMatch, "stripMarkdownForSpeech not found");
  const strip = new Function(`${stripMatch[0]}; return stripMarkdownForSpeech;`)();
  assert.strictEqual(strip("**Hello** [world](https://example.com) `code`"), "Hello world code");

  const wavMatch = ucSource.match(/function pcm16ToWavBytes\(pcmBytes[\s\S]*?\n  \}/);
  assert(wavMatch, "pcm16ToWavBytes not found");
  const pcm16ToWavBytes = new Function(`${wavMatch[0]}; return pcm16ToWavBytes;`)();
  const wav = pcm16ToWavBytes(new Uint8Array([1, 2, 3, 4]), 24000, 1);
  assert.strictEqual(wav.byteLength, 48, "WAV should be 44-byte header + 4 bytes PCM");
  assert.strictEqual(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), "RIFF");
  assert.strictEqual(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), "WAVE");
  assert.strictEqual(String.fromCharCode(wav[36], wav[37], wav[38], wav[39]), "data");
});

test("v1.0.0: Streaming sentence extractor, YT captions parser, safe backup & theme.json", () => {
  // 1. Streaming sentence extractor
  const stripMatch = ucSource.match(/function stripMarkdownForSpeech\(md\) \{[\s\S]*?\n  \}/);
  const extMatch = ucSource.match(/function extractReadySentences\(fullMarkdown[\s\S]*?\n  \}/);
  assert(stripMatch && extMatch, "Streaming sentence extractor missing");
  const extractReady = new Function(`${stripMatch[0]}; ${extMatch[0]}; return extractReadySentences;`)();
  const r1 = extractReady("Here is the first complete sentence. And here is the second sentence! Trailing partial", 0);
  assert.strictEqual(r1.sentences.length, 2, "Expected 2 complete sentences extracted");
  assert(r1.sentences[0].includes("first complete sentence"));
  assert(r1.nextIndex > 40);

  // 2. YouTube caption parser (JSON3 and XML)
  const ytMatch = ucSource.match(/function parseYoutubeCaptionsText\(rawBody\) \{[\s\S]*?\n  \}/);
  assert(ytMatch, "parseYoutubeCaptionsText missing");
  const parseYt = new Function(`${ytMatch[0]}; return parseYoutubeCaptionsText;`)();
  const json3 = JSON.stringify({ events: [{ segs: [{ utf8: "Hello " }, { utf8: "world" }] }, { segs: [{ utf8: "from Zen!" }] }] });
  assert.strictEqual(parseYt(json3), "Hello world from Zen!");
  assert.strictEqual(parseYt("<transcript><text start='0'>Test &amp; learn</text></transcript>"), "Test & learn");

  // 3. Safe settings backup strictly excludes API keys
  const bakMatch = ucSource.match(/function buildSafeSettingsBackup\(cfg[\s\S]*?\n  \}/);
  assert(bakMatch, "buildSafeSettingsBackup missing");
  const buildBackup = new Function(`
    const getSidebarQuickActionIds = () => ["summarize","sleep","split","settings"];
    const getCustomCommands = () => [];
    const getBlockedHosts = () => ["bank.com"];
    const getUserMemory = () => ["Prefer Sinhlish"];
    ${bakMatch[0]};
    return buildSafeSettingsBackup;
  `)();
  const exported = buildBackup({
    providerKey: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    apiKey: "SUPER_SECRET_KEY_12345",
    accent: "#8B7CFF"
  });
  const exportedStr = JSON.stringify(exported);
  assert(!exportedStr.includes("SUPER_SECRET_KEY_12345"), "Backup MUST NOT leak apiKey!");
  assert.strictEqual(exported.schema, "zen-ai-commander-backup-v1");
  assert.deepStrictEqual(exported.userMemory, ["Prefer Sinhlish"]);

  // 4. 4-tab settings exist
  assert(ucSource.includes("zac-set-tabs"), "Missing 4-tab Settings Hub");

  // 5. theme.json validity & v1.0.0
  const theme = JSON.parse(fs.readFileSync(path.join(root, "theme.json"), "utf8"));
  assert.strictEqual(theme.version, "1.0.0");
  assert.strictEqual(theme.id, "zen-ai-commander");
});

test("Phase 0: 404/model-not-found fallback detection & RIFF WAV safeguard", () => {
  const errMatch = ucSource.match(/function isModelNotFoundError\(status, msg\) \{[\s\S]*?\n  \}/);
  assert(errMatch, "isModelNotFoundError not found");
  const isModelNotFoundError = new Function(`${errMatch[0]}; return isModelNotFoundError;`)();
  assert.strictEqual(isModelNotFoundError(404, "Not Found"), true);
  assert.strictEqual(isModelNotFoundError(400, "models/gemini-2.5-flash-preview-tts is not found for API version v1beta"), true);
  assert.strictEqual(isModelNotFoundError(400, "NOT_FOUND: model does not exist"), true);
  assert.strictEqual(isModelNotFoundError(429, "Resource exhausted"), false);
  assert.strictEqual(isModelNotFoundError(500, "Internal error"), false);

  const wavMatch = ucSource.match(/function pcm16ToWavBytes\(pcmBytes[\s\S]*?\n  \}/);
  const resMatch = ucSource.match(/function resolveGeminiTtsAudioBytes\(rawBytes, mime\) \{[\s\S]*?\n  \}/);
  assert(wavMatch && resMatch, "resolveGeminiTtsAudioBytes not found");
  const resolveGeminiTtsAudioBytes = new Function(`${wavMatch[0]}; ${resMatch[0]}; return resolveGeminiTtsAudioBytes;`)();

  // Already-RIFF WAV bytes must NOT be double-wrapped even if MIME falls back to L16
  const riffSample = new Uint8Array([0x52, 0x49, 0x46, 0x46, 36, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 1, 2, 3, 4]);
  const wavOut = resolveGeminiTtsAudioBytes(riffSample, "audio/L16;codec=pcm;rate=24000");
  assert.strictEqual(wavOut.type, "audio/wav");
  assert.strictEqual(wavOut.bytes.byteLength, riffSample.byteLength, "RIFF WAV should not be double-wrapped");

  // Headerless PCM should be wrapped into 44-byte RIFF WAV
  const pcmOut = resolveGeminiTtsAudioBytes(new Uint8Array([1, 2, 3, 4]), "audio/L16;codec=pcm;rate=24000");
  assert.strictEqual(pcmOut.type, "audio/wav");
  assert.strictEqual(pcmOut.bytes.byteLength, 48, "Raw PCM should be wrapped with 44-byte WAV header");
});

test("Memory v2: migration, Jaccard dedup/update, and relevance + domain scoring", () => {
  const fnBlock = [
    ucSource.match(/const MAX_USER_MEMORIES = \d+;/)[0],
    ucSource.match(/const MEMORY_CATEGORIES = \[[\s\S]*?\];/)[0],
    ucSource.match(/function tokenizeForMemory\(text\) \{[\s\S]*?\n  \}/)[0],
    ucSource.match(/function memorySimilarity\(a, b\) \{[\s\S]*?\n  \}/)[0],
    ucSource.match(/function normalizeMemoryEntry\(item[\s\S]*?\n  \}/)[0],
    ucSource.match(/function upsertMemoryEntry\(entries, input\) \{[\s\S]*?\n  \}/)[0],
    ucSource.match(/function selectRelevantMemories\(entries[\s\S]*?\n  \}/)[0]
  ].join("\n");
  const mem = new Function(`${fnBlock}; return { normalizeMemoryEntry, upsertMemoryEntry, selectRelevantMemories };`)();

  // v1 string migration
  const migrated = mem.normalizeMemoryEntry("Prefer concise Sinhlish replies");
  assert.strictEqual(migrated.text, "Prefer concise Sinhlish replies");
  assert.strictEqual(migrated.category, "fact");

  // Dedup/update in place on high overlap
  let entries = [mem.normalizeMemoryEntry({ text: "Always use React and Tailwind for dashboard project", category: "project" })];
  const up = mem.upsertMemoryEntry(entries, { text: "Always use React and Tailwind CSS for dashboard project", category: "project", tags: ["frontend"] });
  assert.strictEqual(up.updated, true, "High-overlap memory should update in-place");
  assert.strictEqual(up.entries.length, 1);

  // Domain + pinned relevance retrieval
  const pool = [
    mem.normalizeMemoryEntry({ text: "Always reply concisely", category: "preference", pinned: true }),
    mem.normalizeMemoryEntry({ text: "Check Actions tab first on GitHub", category: "site", domain: "github.com" }),
    ...Array.from({ length: 15 }, (_, i) => mem.normalizeMemoryEntry({ text: `Unrelated note number ${i}`, category: "fact" }))
  ];
  const selected = mem.selectRelevantMemories(pool, "open pull requests", "https://github.com/user/repo", 5);
  assert(selected.some((e) => e.pinned), "Pinned memory must always be included");
  assert(selected.some((e) => e.domain === "github.com"), "Site memory matching active hostname must surface");
});

test("Web Search v2: URL canonicalization, Bing RSS parser, and clean HTML extraction", () => {
  const fnBlock = [
    ucSource.match(/function canonicalizeSearchUrl\(rawUrl\) \{[\s\S]*?\n  \}/)[0],
    ucSource.match(/function decodeHtmlEntitiesBasic\(str\) \{[\s\S]*?\n  \}/)[0],
    ucSource.match(/function parseBingRssXml\(xmlText[\s\S]*?\n  \}/)[0],
    ucSource.match(/function extractReadableHtmlText\(html[\s\S]*?\n  \}/)[0],
    ucSource.match(/function wrapUntrustedPageContent\(text[\s\S]*?\n  \}/)[0]
  ].join("\n");
  const ws = new Function(`${fnBlock}; return { canonicalizeSearchUrl, parseBingRssXml, extractReadableHtmlText, wrapUntrustedPageContent };`)();

  assert.strictEqual(
    ws.canonicalizeSearchUrl("https://example.com/post/?utm_source=twitter&id=42#top"),
    "https://example.com/post/?id=42"
  );

  const rss = `<rss><channel><item><title>Zen Browser &amp; AI</title><link>https://zen-browser.app/docs</link><description>Fast browser guide</description></item></channel></rss>`;
  const items = ws.parseBingRssXml(rss, 5);
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].title, "Zen Browser & AI");
  assert.strictEqual(items[0].url, "https://zen-browser.app/docs");

  const html = `<html><body><nav>Menu</nav><script>alert(1)</script><article><h1>Title</h1><p>Main article body.</p></article><footer>Copyright</footer></body></html>`;
  const extracted = ws.extractReadableHtmlText(html, 500);
  assert(extracted.includes("Main article body."), "Should extract article body");
  assert(!extracted.includes("alert(1)"), "Should strip script tags");
  assert(!extracted.includes("Menu"), "Should strip nav tags");

  const wrapped = ws.wrapUntrustedPageContent("Hello", "https://example.com");
  assert(wrapped.startsWith('<untrusted_page_content source="https://example.com">'));
});

test("Browser Automation v2: DOM diff, wait_for(gone/urlContains), hit_test, and Sinhala RISKY_CLICK_RE", () => {
  const diffMatch = ucSource.match(/function formatCompactDomDiff\(prevElements, nextElements\) \{[\s\S]*?\n  \}/);
  assert(diffMatch, "formatCompactDomDiff not found");
  const formatCompactDomDiff = new Function(`${diffMatch[0]}; return formatCompactDomDiff;`)();

  const prev = Array.from({ length: 12 }, (_, i) => ({
    ref: `e${i + 1}`, fp: `button||btn ${i + 1}|1x1`, tag: "button", label: `Btn ${i + 1}`
  }));
  const next = [
    ...prev,
    { ref: "e13", fp: "button||save playlist|2x2", tag: "button", label: "Save Playlist", inDialog: true }
  ];
  const diff = formatCompactDomDiff(prev, next);
  assert(diff && diff.includes("DOM DIFF (1 added, 0 changed, 0 removed"), "Expected concise DOM diff");
  assert(diff.includes('+ [e13] button "Save Playlist"'), "Added element missing from diff");

  const riskyMatch = ucSource.match(/const RISKY_CLICK_RE = (\/[\s\S]*?\/i);/);
  assert(riskyMatch, "RISKY_CLICK_RE not found");
  const RISKY_CLICK_RE = new Function(`return ${riskyMatch[1]};`)();
  assert.strictEqual(RISKY_CLICK_RE.test("Delete account"), true);
  assert.strictEqual(RISKY_CLICK_RE.test("ගෙවන්න"), true, "Sinhala payment button should trigger confirmation");
  assert.strictEqual(RISKY_CLICK_RE.test("මකන්න"), true, "Sinhala delete button should trigger confirmation");

  const page = createMockPage();
  const waitUrl = page.runAgent({ mode: "act", action: "wait_for", urlContains: "music.youtube.com" });
  assert.strictEqual(waitUrl.ok, true);
  assert.strictEqual(waitUrl.matched, true);

  const waitGone = page.runAgent({ mode: "act", action: "wait_for", gone: "Nonexistent Spinner" });
  assert.strictEqual(waitGone.ok, true);
  assert.strictEqual(waitGone.matched, true);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
