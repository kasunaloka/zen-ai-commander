#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const srcPath = path.join(root, "src", "page-agent.js");
const targetPath = path.join(root, "zen-ai-commander.uc.js");

const agentSource = fs.readFileSync(srcPath, "utf8").trim();
const ucSource = fs.readFileSync(targetPath, "utf8");

// Validate src/page-agent.js compiles cleanly before syncing
new Function(agentSource);

const startMarker = "  const FRAME_PAGE_AGENT_SOURCE = ";
const startIdx = ucSource.indexOf(startMarker);
if (startIdx === -1) {
  throw new Error("Could not find FRAME_PAGE_AGENT_SOURCE declaration in zen-ai-commander.uc.js");
}

// Find end of template literal or JSON string literal
let endIdx = -1;
const afterMarker = ucSource.slice(startIdx + startMarker.length);
if (afterMarker.startsWith("`")) {
  const m = afterMarker.match(/^`[\s\S]*?\n  `;/);
  if (!m) throw new Error("Could not find closing template literal for FRAME_PAGE_AGENT_SOURCE");
  endIdx = startIdx + startMarker.length + m[0].length;
} else if (afterMarker.startsWith("\"")) {
  const m = afterMarker.match(/^"(?:\\.|[^"\\])*";/);
  if (!m) throw new Error("Could not find closing string literal for FRAME_PAGE_AGENT_SOURCE");
  endIdx = startIdx + startMarker.length + m[0].length;
} else {
  throw new Error("Unexpected FRAME_PAGE_AGENT_SOURCE literal format");
}

// Escape safely into a template literal so diffs stay readable and never suffer manual double-escaping bugs
const escaped = agentSource
  .replace(/\\/g, "\\\\")
  .replace(/`/g, "\\`")
  .replace(/\$\{/g, "\\${");

const replacement = `${startMarker}\`\n${escaped}\n  \`;`;
const updated = ucSource.slice(0, startIdx) + replacement + ucSource.slice(endIdx);

fs.writeFileSync(targetPath, updated, "utf8");
console.log(`Synced src/page-agent.js (${agentSource.split("\n").length} lines) -> zen-ai-commander.uc.js`);
