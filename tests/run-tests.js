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

  const btnSave = new MockEl("button", { "aria-label": "Save to playlist" }, "Save to playlist");
  const inpSearch = new MockEl("input", { type: "search", placeholder: "Search songs" }, "");
  const inpPass = new MockEl("input", { type: "password", placeholder: "Password" }, "");
  elements.push(btnSave, inpSearch, inpPass);
  elements.forEach((e) => body.appendChild(e));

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

  return { runAgent, btnSave, inpSearch, inpPass, doc, getClickedCount: () => clickedCount };
}

test("page-agent inspect assigns stable fingerprints and filters password inputs", () => {
  const page = createMockPage();
  const res = page.runAgent({ mode: "inspect" });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.elements.length, 2, "Password input should be excluded");
  assert.strictEqual(res.elements[0].ref, "e1");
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
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
