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
  assert(ucSource.includes("gemini-2.5-flash-preview-tts"), "Missing free Gemini neural TTS model");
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

  // 4. Gemini Live WebSocket helper & 4-tab settings exist
  assert(ucSource.includes("function toggleGeminiLiveCall("), "Missing Gemini Live Call");
  assert(ucSource.includes("zac-set-tabs"), "Missing 4-tab Settings Hub");

  // 5. theme.json validity & v1.0.0
  const theme = JSON.parse(fs.readFileSync(path.join(root, "theme.json"), "utf8"));
  assert.strictEqual(theme.version, "1.0.0");
  assert.strictEqual(theme.id, "zen-ai-commander");
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
