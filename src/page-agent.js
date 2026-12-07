(function() {
      const req = __REQ_JSON__;
      const send = (payload) => sendAsyncMessage("ZAC:PageAgentResult", Object.assign({ reqId: req.reqId }, payload));
      try {
        const win = content;
        const doc = win && win.document;
        if (!doc) { send({ ok: false, error: "No content document" }); return; }

        const INTERACTIVE_SEL = [
          "button", "a[href]", "input:not([type='hidden'])", "textarea", "select",
          "[role='button']", "[role='menuitem']", "[role='option']", "[role='checkbox']",
          "[role='tab']", "[role='link']", "[role='textbox']", "[contenteditable='true']",
          "ytd-menu-service-item-renderer", "tp-yt-paper-item", "yt-button-shape button",
          "ytmusic-menu-service-item-renderer", "ytmusic-menu-navigation-item-renderer",
          "ytmusic-toggle-menu-service-item-renderer", "ytmusic-playlist-add-to-option-renderer"
        ].join(",");

        const DIALOG_SEL = [
          "[role='dialog']", "[role='menu']", "[role='listbox']", "[aria-modal='true']", "dialog[open]",
          "tp-yt-paper-dialog", "tp-yt-iron-dropdown:not([aria-hidden='true'])",
          "ytd-popup-container tp-yt-iron-dropdown", "ytd-add-to-playlist-renderer",
          "ytmusic-popup-container tp-yt-iron-dropdown", "ytmusic-menu-popup-renderer",
          "ytmusic-add-to-playlist-renderer", "ytmusic-playlist-form"
        ].join(", ");

        const ROW_CTX_SEL = [
          "ytmusic-responsive-list-item-renderer",
          "ytmusic-two-row-item-renderer",
          "ytmusic-playlist-add-to-option-renderer",
          "ytd-video-renderer",
          "ytd-compact-video-renderer",
          "ytd-playlist-panel-video-renderer",
          "[role='listitem']",
          "[role='row']",
          "tr",
          "li",
          "article"
        ].join(",");

        const isVisible = (el) => {
          if (!el || !el.getBoundingClientRect) return false;
          if (el.closest) {
            try {
              const hiddenAnc = el.closest("[hidden], [inert], [aria-hidden='true']");
              if (hiddenAnc) return false;
            } catch {}
          }
          const style = win.getComputedStyle(el);
          if (!style || style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) return false;
          const r = el.getBoundingClientRect();
          return r.width > 2 && r.height > 2;
        };

        const frameOffsetMap = new WeakMap();

        const getElementRectInTop = (el) => {
          const r = el.getBoundingClientRect();
          const off = frameOffsetMap.get(el);
          if (!off) return r;
          return {
            left: r.left + off.dx,
            top: r.top + off.dy,
            right: r.right + off.dx,
            bottom: r.bottom + off.dy,
            width: r.width,
            height: r.height
          };
        };

        const clearAllRefs = (root) => {
          if (!root) return;
          try {
            const old = root.querySelectorAll("[data-zac-ref]");
            for (const el of old) el.removeAttribute("data-zac-ref");
          } catch {}
          try {
            const all = root.querySelectorAll("*");
            for (const el of all) {
              if (el.shadowRoot) clearAllRefs(el.shadowRoot);
              if ((el.tagName || "").toUpperCase() === "IFRAME") {
                try {
                  if (el.contentDocument) clearAllRefs(el.contentDocument);
                } catch {}
              }
            }
          } catch {}
        };

        const getRowContext = (el, ownLabel) => {
          if (!el || !el.closest) return "";
          try {
            const row = el.closest(ROW_CTX_SEL);
            if (!row || row === el) return "";
            const titleNode = row.querySelector && (
              row.querySelector(".title, .title-column, yt-formatted-string.title, h1, h2, h3, h4, a[title], a[href]") ||
              row.querySelector("yt-formatted-string")
            );
            const raw = (titleNode && (titleNode.innerText || titleNode.textContent || titleNode.getAttribute?.("title")))
              || row.innerText
              || row.textContent
              || "";
            const clean = String(raw).replace(/\s+/g, " ").trim().slice(0, 52);
            if (!clean) return "";
            if (ownLabel && clean.toLowerCase() === ownLabel.toLowerCase()) return "";
            return clean;
          } catch {
            return "";
          }
        };

        const collectElements = (root, out, seen, offsetX = 0, offsetY = 0, depth = 0) => {
          if (!root || depth > 4) return;
          let nodes = [];
          try { nodes = root.querySelectorAll(INTERACTIVE_SEL); } catch {}
          for (const el of nodes) {
            if (!seen.has(el) && isVisible(el)) {
              seen.add(el);
              if (offsetX || offsetY) frameOffsetMap.set(el, { dx: offsetX, dy: offsetY });
              out.push(el);
            }
          }
          let all = [];
          try { all = root.querySelectorAll("*"); } catch {}
          for (const el of all) {
            if (el.shadowRoot) collectElements(el.shadowRoot, out, seen, offsetX, offsetY, depth + 1);
            if ((el.tagName || "").toUpperCase() === "IFRAME" && isVisible(el)) {
              try {
                const subDoc = el.contentDocument;
                if (subDoc) {
                  const fr = el.getBoundingClientRect();
                  collectElements(subDoc, out, seen, offsetX + fr.left, offsetY + fr.top, depth + 1);
                }
              } catch {}
            }
          }
        };

        const findByRef = (root, ref, depth = 0) => {
          if (!root || depth > 4) return null;
          let found = null;
          try { found = root.querySelector('[data-zac-ref="' + ref + '"]'); } catch {}
          if (found) return found;
          let all = [];
          try { all = root.querySelectorAll("*"); } catch {}
          for (const el of all) {
            if (el.shadowRoot) {
              found = findByRef(el.shadowRoot, ref, depth + 1);
              if (found) return found;
            }
            if ((el.tagName || "").toUpperCase() === "IFRAME") {
              try {
                if (el.contentDocument) {
                  found = findByRef(el.contentDocument, ref, depth + 1);
                  if (found) return found;
                }
              } catch {}
            }
          }
          return null;
        };

        const getLabel = (el) => {
          const raw = el.getAttribute("aria-label")
            || el.getAttribute("title")
            || el.innerText
            || el.textContent
            || el.getAttribute("placeholder")
            || el.getAttribute("name")
            || "";
          return String(raw).replace(/\s+/g, " ").trim().slice(0, 80);
        };

        const flashEl = (el, accent, actionText) => {
          try {
            const color = accent || "#8B7CFF";
            const prevOutline = el.style.outline;
            const prevOffset = el.style.outlineOffset;
            el.style.outline = "2px solid " + color;
            el.style.outlineOffset = "2px";
            win.setTimeout(() => {
              try { el.style.outline = prevOutline; el.style.outlineOffset = prevOffset; } catch {}
            }, 900);
            if (actionText && doc.body) {
              const old = doc.getElementById("zac-live-badge");
              if (old) old.remove();
              const pill = doc.createElement("div");
              pill.id = "zac-live-badge";
              pill.textContent = String(actionText).slice(0, 64);
              pill.style.cssText = [
                "position:fixed", "top:14px", "right:14px", "z-index:2147483647",
                "pointer-events:none", "padding:6px 12px", "border-radius:999px",
                "background:#141417", "color:#f5f5f7", "font:600 12px/1.2 system-ui,sans-serif",
                "border:1.5px solid " + color, "box-shadow:0 8px 24px rgba(0,0,0,0.42)",
                "transition:opacity 0.25s ease"
              ].join(";");
              doc.body.appendChild(pill);
              win.setTimeout(() => { try { pill.style.opacity = "0"; } catch {} }, 1350);
              win.setTimeout(() => { try { pill.remove(); } catch {} }, 1650);
            }
          } catch {}
        };

        const deepElementFromPoint = (x, y) => {
          let curDoc = doc;
          let cx = x;
          let cy = y;
          let el = curDoc.elementFromPoint ? curDoc.elementFromPoint(cx, cy) : null;
          let guard = 0;
          while (el && guard++ < 8) {
            if (el.shadowRoot && el.shadowRoot.elementFromPoint) {
              const inner = el.shadowRoot.elementFromPoint(cx, cy);
              if (inner && inner !== el) { el = inner; continue; }
            }
            if ((el.tagName || "").toUpperCase() === "IFRAME") {
              try {
                const subDoc = el.contentDocument;
                if (subDoc && subDoc.elementFromPoint) {
                  const fr = el.getBoundingClientRect();
                  cx -= fr.left;
                  cy -= fr.top;
                  const inner = subDoc.elementFromPoint(cx, cy);
                  if (inner) { curDoc = subDoc; el = inner; continue; }
                }
              } catch {}
            }
            break;
          }
          return el;
        };

        if (req.mode === "hit_test") {
          const x = Number(req.x);
          const y = Number(req.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) {
            send({ ok: false, error: "hit_test requires numeric x and y." });
            return;
          }
          const ptEl = deepElementFromPoint(x, y);
          if (!ptEl) {
            send({ ok: true, found: false });
            return;
          }
          const lbl = getLabel(ptEl);
          send({
            ok: true,
            found: true,
            tag: (ptEl.tagName || "").toLowerCase(),
            role: ptEl.getAttribute?.("role") || "",
            label: lbl,
            near: getRowContext(ptEl, lbl),
            inForm: Boolean(ptEl.closest && ptEl.closest("form"))
          });
          return;
        }

        if (req.mode === "som_clear") {
          const old = doc.getElementById("zac-som-overlay");
          if (old) old.remove();
          send({ ok: true, cleared: true });
          return;
        }

        if (req.mode === "yt_transcript") {
          let pr = null;
          try {
            pr = (win.wrappedJSObject && win.wrappedJSObject.ytInitialPlayerResponse) || win.ytInitialPlayerResponse || null;
          } catch {}
          if (!pr) {
            try {
              const scripts = Array.from(doc.querySelectorAll("script"));
              for (const s of scripts) {
                const txt = s.textContent || "";
                const idx = txt.indexOf("ytInitialPlayerResponse");
                if (idx === -1) continue;
                const eq = txt.indexOf("{", idx);
                if (eq === -1) continue;
                // Extract balanced JSON object safely
                let depth = 0;
                let inStr = false;
                let esc = false;
                let end = -1;
                for (let i = eq; i < Math.min(txt.length, eq + 350000); i++) {
                  const ch = txt[i];
                  if (inStr) {
                    if (esc) esc = false;
                    else if (ch === "\\") esc = true;
                    else if (ch === "\"") inStr = false;
                  } else {
                    if (ch === "\"") inStr = true;
                    else if (ch === "{") depth++;
                    else if (ch === "}") {
                      depth--;
                      if (depth === 0) { end = i + 1; break; }
                    }
                  }
                }
                if (end > eq) {
                  pr = JSON.parse(txt.slice(eq, end));
                  break;
                }
              }
            } catch {}
          }
          const vd = (pr && pr.videoDetails) || {};
          const rawTracks = (pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks) || [];
          const tracks = Array.from(rawTracks || []).slice(0, 12).map((t) => ({
            lang: String(t.languageCode || ""),
            name: String((t.name && (t.name.simpleText || (t.name.runs && t.name.runs[0] && t.name.runs[0].text))) || t.languageCode || ""),
            baseUrl: String(t.baseUrl || ""),
            kind: String(t.kind || "")
          })).filter((t) => t.baseUrl);
          send({
            ok: true,
            title: String(vd.title || doc.title || "").trim(),
            author: String(vd.author || "").trim(),
            lengthSeconds: Number(vd.lengthSeconds || 0),
            shortDescription: String(vd.shortDescription || "").slice(0, 1800),
            url: String(win.location && win.location.href || ""),
            tracks
          });
          return;
        }

        if (req.mode === "agent_hud") {
          const oldBorder = doc.getElementById("zac-agent-border");
          const oldHud = doc.getElementById("zac-agent-hud");
          const oldStyle = doc.getElementById("zac-agent-hud-style");
          if (!req.active) {
            if (oldBorder) oldBorder.remove();
            if (oldHud) oldHud.remove();
            if (oldStyle) oldStyle.remove();
            send({ ok: true, cleared: true });
            return;
          }
          const accent = req.accent || "#38BDF8";
          const root = doc.body || doc.documentElement;
          if (!root) { send({ ok: false }); return; }

          if (!oldStyle) {
            const st = doc.createElement("style");
            st.id = "zac-agent-hud-style";
            st.textContent = [
              "@keyframes zacCometShift {",
              "  0% { background-position: 0% 50%; filter: hue-rotate(0deg); }",
              "  50% { background-position: 100% 50%; filter: hue-rotate(28deg); }",
              "  100% { background-position: 0% 50%; filter: hue-rotate(0deg); }",
              "}",
              "@keyframes zacCometBreathe {",
              "  0%, 100% { box-shadow: inset 0 0 18px 2px rgba(56,189,248,0.42), inset 0 0 32px 0px rgba(139,92,246,0.22); }",
              "  33% { box-shadow: inset 0 0 22px 3px rgba(139,92,246,0.46), inset 0 0 34px 0px rgba(244,114,182,0.24); }",
              "  66% { box-shadow: inset 0 0 20px 2px rgba(45,212,191,0.44), inset 0 0 32px 0px rgba(56,189,248,0.24); }",
              "}",
              "@keyframes zacDotPulse {",
              "  0%, 100% { transform: scale(0.9); opacity: 0.78; }",
              "  50% { transform: scale(1.22); opacity: 1; }",
              "}",
              "#zac-agent-border {",
              "  position: fixed; inset: 0; z-index: 2147483644; pointer-events: none;",
              "  border-radius: 6px; animation: zacCometBreathe 3.8s ease-in-out infinite;",
              "}",
              "#zac-agent-border::before {",
              "  content: ''; position: absolute; inset: 0; padding: 2.5px; border-radius: inherit;",
              "  background: linear-gradient(120deg, #38bdf8, #818cf8, #c084fc, #f472b6, #2dd4bf, #38bdf8);",
              "  background-size: 300% 300%;",
              "  animation: zacCometShift 4.5s ease infinite;",
              "  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);",
              "  -webkit-mask-composite: xor;",
              "  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);",
              "  mask-composite: exclude;",
              "}",
              "#zac-agent-hud {",
              "  position: fixed; top: 12px; left: 50%; transform: translateX(-50%);",
              "  z-index: 2147483647; pointer-events: none; display: flex; align-items: center; gap: 8px;",
              "  padding: 6px 14px; border-radius: 999px;",
              "  background: rgba(14,14,18,0.84); color: #F5F5F7;",
              "  font: 600 12px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;",
              "  border: 1px solid rgba(165,180,252,0.34);",
              "  box-shadow: 0 8px 28px rgba(0,0,0,0.45), 0 0 16px rgba(129,140,248,0.22);",
              "  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);",
              "}"
            ].join("\n");
            (doc.head || root).appendChild(st);
          }

          let border = oldBorder;
          if (!border) {
            border = doc.createElement("div");
            border.id = "zac-agent-border";
            root.appendChild(border);
          }

          let hud = oldHud;
          if (!hud) {
            hud = doc.createElement("div");
            hud.id = "zac-agent-hud";
            const dot = doc.createElement("span");
            dot.style.cssText = "width:7px;height:7px;border-radius:999px;background:linear-gradient(135deg,#38bdf8,#c084fc,#f472b6);box-shadow:0 0 8px rgba(129,140,248,0.85);display:inline-block;animation:zacDotPulse 1.6s ease-in-out infinite;";
            const lbl = doc.createElement("span");
            lbl.className = "zac-hud-text";
            hud.appendChild(dot);
            hud.appendChild(lbl);
            root.appendChild(hud);
          }
          const lblEl = hud.querySelector(".zac-hud-text");
          if (lblEl) lblEl.textContent = "Zen Agent · " + String(req.status || "Controlling page…");
          send({ ok: true });
          return;
        }

        if (req.mode === "find") {
          const needle = String(req.query || "").trim();
          if (!needle) {
            send({ ok: false, error: "query is required." });
            return;
          }
          const lower = needle.toLowerCase();
          const maxMatches = Math.max(1, Math.min(40, Number(req.maxMatches) || 15));
          const highlightIdx = Math.max(0, Number(req.highlightIndex) || 0);
          const matches = [];
          let totalCount = 0;
          let targetNode = null;
          try {
            const walker = doc.createTreeWalker(doc.body || doc.documentElement, 4);
            let node;
            while ((node = walker.nextNode())) {
              const parent = node.parentElement;
              if (!parent || !isVisible(parent)) continue;
              const tag = (parent.tagName || "").toLowerCase();
              if (tag === "script" || tag === "style" || tag === "noscript") continue;
              const text = String(node.nodeValue || "");
              const textLower = text.toLowerCase();
              let pos = 0;
              while (true) {
                const idx = textLower.indexOf(lower, pos);
                if (idx === -1) break;
                if (totalCount === highlightIdx) targetNode = parent;
                if (matches.length < maxMatches) {
                  const start = Math.max(0, idx - 50);
                  const end = Math.min(text.length, idx + needle.length + 70);
                  matches.push({
                    index: totalCount,
                    snippet: text.slice(start, end).replace(/\s+/g, " ").trim(),
                    tag
                  });
                }
                totalCount++;
                pos = idx + lower.length;
              }
            }
          } catch {}
          if (targetNode) {
            try {
              targetNode.scrollIntoView({ behavior: "smooth", block: "center" });
              flashEl(targetNode, "Match " + (highlightIdx + 1) + "/" + totalCount);
            } catch {}
          }
          send({
            ok: true,
            query: needle,
            totalMatches: totalCount,
            highlightedIndex: targetNode ? highlightIdx : -1,
            matches,
            title: (doc.title || "").trim(),
            url: String(win.location && win.location.href || "")
          });
          return;
        }

        if (req.mode === "extract") {
          const kind = String(req.kind || "all").toLowerCase();
          const q = String(req.query || "").trim().toLowerCase();
          const maxItems = Math.max(5, Math.min(100, Number(req.maxItems) || 50));
          const result = {
            ok: true,
            kind,
            title: (doc.title || "").trim(),
            url: String(win.location && win.location.href || "")
          };

          const getSelectionText = () => {
            try { return String((win.getSelection && win.getSelection().toString()) || "").trim().slice(0, 6000); } catch { return ""; }
          };

          const getTables = () => {
            const tables = [];
            try {
              const tNodes = Array.from(doc.querySelectorAll("table")).filter(isVisible).slice(0, 6);
              for (const tbl of tNodes) {
                const rows = [];
                const trList = Array.from(tbl.querySelectorAll("tr")).slice(0, 40);
                for (const tr of trList) {
                  const cells = Array.from(tr.querySelectorAll("th, td")).slice(0, 14).map((c) =>
                    String(c.innerText || c.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120)
                  );
                  if (cells.some(Boolean)) rows.push(cells);
                }
                if (rows.length) {
                  const caption = String((tbl.caption && tbl.caption.innerText) || "").trim().slice(0, 80);
                  tables.push({ caption: caption || undefined, rowCount: rows.length, rows });
                }
              }
            } catch {}
            return tables;
          };

          const getLinks = () => {
            const links = [];
            const seenHref = new Set();
            try {
              for (const a of doc.querySelectorAll("a[href]")) {
                if (!isVisible(a)) continue;
                const href = String(a.href || "").trim();
                if (!href || href.startsWith("javascript:") || seenHref.has(href)) continue;
                const text = String(a.innerText || a.getAttribute("aria-label") || a.getAttribute("title") || "").replace(/\s+/g, " ").trim().slice(0, 110);
                if (q && !(text + " " + href).toLowerCase().includes(q)) continue;
                seenHref.add(href);
                links.push({ text: text || href.slice(0, 60), href });
                if (links.length >= maxItems) break;
              }
            } catch {}
            return links;
          };

          const getHeadings = () => {
            const out = [];
            try {
              for (const h of doc.querySelectorAll("h1, h2, h3, h4")) {
                if (!isVisible(h)) continue;
                const text = String(h.innerText || h.textContent || "").replace(/\s+/g, " ").trim().slice(0, 140);
                if (!text) continue;
                if (q && !text.toLowerCase().includes(q)) continue;
                out.push({ level: Number(h.tagName.slice(1)) || 2, text });
                if (out.length >= maxItems) break;
              }
            } catch {}
            return out;
          };

          const getImages = () => {
            const out = [];
            const seenSrc = new Set();
            try {
              for (const img of doc.querySelectorAll("img[src]")) {
                if (!isVisible(img)) continue;
                const src = String(img.currentSrc || img.src || "").trim();
                if (!src || src.startsWith("data:") || seenSrc.has(src)) continue;
                const r = img.getBoundingClientRect();
                if (r.width < 32 || r.height < 32) continue;
                const alt = String(img.alt || img.title || "").replace(/\s+/g, " ").trim().slice(0, 120);
                if (q && !(alt + " " + src).toLowerCase().includes(q)) continue;
                seenSrc.add(src);
                out.push({ alt, src, width: Math.round(r.width), height: Math.round(r.height) });
                if (out.length >= Math.min(maxItems, 40)) break;
              }
            } catch {}
            return out;
          };

          if (kind === "selection") result.selection = getSelectionText();
          else if (kind === "tables") result.tables = getTables();
          else if (kind === "links") result.links = getLinks();
          else if (kind === "headings") result.headings = getHeadings();
          else if (kind === "images") result.images = getImages();
          else {
            result.selection = getSelectionText() || undefined;
            result.headings = getHeadings().slice(0, 25);
            result.tables = getTables().slice(0, 3);
            result.links = getLinks().slice(0, 25);
          }
          send(result);
          return;
        }

        if (req.mode === "inspect" || req.mode === "som_show") {
          clearAllRefs(doc);
          const isSom = req.mode === "som_show";
          const maxEl = Math.max(10, Math.min(120, Number(req.maxElements) || (isSom ? 55 : 80)));
          const q = String(req.query || "").trim().toLowerCase();
          const vh = Math.round(win.innerHeight || 800);
          const vw = Math.round(win.innerWidth || 1280);
          const scrollY = Math.round(win.scrollY || (doc.documentElement && doc.documentElement.scrollTop) || 0);
          const docH = Math.round(Math.max(
            (doc.documentElement && doc.documentElement.scrollHeight) || 0,
            (doc.body && doc.body.scrollHeight) || 0
          ));
          const maxY = Math.max(0, docH - vh);
          const scrollInfo = {
            y: scrollY,
            maxY,
            viewportHeight: vh,
            percent: maxY > 0 ? Math.min(100, Math.round((scrollY / maxY) * 100)) : 100,
            canScrollUp: scrollY > 10,
            canScrollDown: scrollY < maxY - 10
          };

          const inViewport = (el) => {
            const r = el.getBoundingClientRect();
            return r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
          };

          // Collect readable text currently visible inside the viewport so AI knows what's on screen after scrolling
          const vpChunks = [];
          let vpLen = 0;
          try {
            const textNodes = doc.querySelectorAll("h1, h2, h3, h4, p, li, yt-formatted-string, [role='heading'], [role='dialog'] *");
            const seenTxt = new Set();
            for (const n of textNodes) {
              if (vpLen >= 1400) break;
              if (!isVisible(n) || !inViewport(n)) continue;
              const t = String(n.innerText || n.textContent || "").replace(/\s+/g, " ").trim();
              if (t.length < 3 || t.length > 260 || seenTxt.has(t)) continue;
              seenTxt.add(t);
              vpChunks.push(t);
              vpLen += t.length + 3;
            }
          } catch {}

          const dialogEls = [];
          const pageEls = [];
          const seen = new Set();

          let dialogs = [];
          try { dialogs = Array.from(doc.querySelectorAll(DIALOG_SEL)).filter(isVisible); } catch {}
          for (const dlg of dialogs) collectElements(dlg, dialogEls, seen);
          collectElements(doc, pageEls, seen);

          const vpPageEls = [];
          const offPageEls = [];
          for (const el of pageEls) {
            if (inViewport(el)) vpPageEls.push(el);
            else offPageEls.push(el);
          }

          const ordered = isSom
            ? [
                ...dialogEls.map((el) => ({ el, inDialog: true, inVp: true })),
                ...vpPageEls.map((el) => ({ el, inDialog: false, inVp: true }))
              ]
            : [
                ...dialogEls.map((el) => ({ el, inDialog: true, inVp: true })),
                ...vpPageEls.map((el) => ({ el, inDialog: false, inVp: true })),
                ...offPageEls.map((el) => ({ el, inDialog: false, inVp: false }))
              ];

          let somLayer = null;
          if (isSom && doc.body) {
            const oldSom = doc.getElementById("zac-som-overlay");
            if (oldSom) oldSom.remove();
            somLayer = doc.createElement("div");
            somLayer.id = "zac-som-overlay";
            somLayer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646;";
          }

          const makeFingerprint = (el, tag, role, label, x, y) => {
            const normLbl = String(label || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 48);
            const normRole = String(role || "").toLowerCase().trim();
            return tag + "|" + normRole + "|" + normLbl + "|" + Math.round((x || 0) / 80) + "x" + Math.round((y || 0) / 80);
          };

          const items = [];
          const fpMap = {};
          const dedupKeys = new Set();
          let focusedRef = null;
          let idx = 1;
          for (const entry of ordered) {
            const el = entry.el;
            const tag = (el.tagName || "").toLowerCase();
            const type = (el.getAttribute("type") || "").toLowerCase();
            if (type === "password") continue;
            const label = getLabel(el);
            const placeholder = (el.getAttribute("placeholder") || "").trim().slice(0, 60);
            const val = (tag === "input" || tag === "textarea" || tag === "select")
              ? String(el.value || "").slice(0, 50)
              : "";
            if (!isSom && !label && !placeholder && !val && tag !== "input" && tag !== "textarea") continue;
            const near = getRowContext(el, label);
            if (q && !(label + " " + near + " " + placeholder + " " + tag + " " + val).toLowerCase().includes(q)) continue;

            const r = getElementRectInTop(el);
            const cx = Math.round(r.left + r.width / 2);
            const cy = Math.round(r.top + r.height / 2);
            // Deduplicate nested interactive wrappers occupying the exact same button box with same label
            const dKey = (label || placeholder).toLowerCase() + "@" + Math.round(cx / 10) + "," + Math.round(cy / 10);
            if ((label || placeholder) && dedupKeys.has(dKey)) continue;
            if (label || placeholder) dedupKeys.add(dKey);

            const ref = "e" + idx++;
            const role = el.getAttribute("role") || "";
            const fp = makeFingerprint(el, tag, role, (label || placeholder) + (near ? "|" + near : ""), cx, cy);
            el.setAttribute("data-zac-ref", ref);
            if (doc.activeElement === el) focusedRef = ref;
            fpMap[ref] = fp;
            const item = {
              ref,
              fp,
              tag,
              type: type || undefined,
              role: role || undefined,
              label,
              near: near || undefined,
              placeholder: placeholder || undefined,
              value: val || undefined,
              checked: el.checked === true || el.getAttribute("aria-checked") === "true" ? true : undefined,
              inDialog: entry.inDialog || undefined,
              inViewport: entry.inVp,
              x: cx,
              y: cy
            };
            if (tag === "select" && el.options) {
              item.options = Array.from(el.options).slice(0, 20).map((o) => ({
                value: String(o.value || ""),
                label: String(o.text || o.label || "").trim().slice(0, 48)
              }));
            }
            items.push(item);

            if (somLayer && entry.inVp && r.top >= -4 && r.left >= -4 && r.top < vh - 8 && r.left < vw - 14) {
              const tagEl = doc.createElement("div");
              tagEl.textContent = ref;
              tagEl.style.cssText = [
                "position:fixed",
                "left:" + Math.max(2, Math.round(r.left)) + "px",
                "top:" + Math.max(2, Math.round(r.top)) + "px",
                "padding:1px 5px",
                "border-radius:4px",
                "background:" + (req.accent || "#8B7CFF"),
                "color:#111114",
                "font:700 10px/1.25 ui-monospace,monospace",
                "box-shadow:0 1px 4px rgba(0,0,0,0.55)",
                "border:1px solid rgba(255,255,255,0.85)"
              ].join(";");
              somLayer.appendChild(tagEl);
            }
            if (items.length >= maxEl) break;
          }

          try { win.__zacRefFp = fpMap; } catch {}
          if (somLayer && doc.body) doc.body.appendChild(somLayer);

          send({
            ok: true,
            title: (doc.title || "").trim(),
            url: String(win.location && win.location.href || ""),
            hasDialog: dialogs.length > 0,
            focusedRef: focusedRef || undefined,
            scroll: scrollInfo,
            viewportText: vpChunks.join(" | ").slice(0, 1400),
            count: items.length,
            elements: items
          });
          return;
        }

        if (req.mode === "act") {
          const action = req.action;
          if (action === "scroll") {
            const dir = req.direction || "down";
            const isScrollable = (el) => {
              if (!el || el === doc.body || el === doc.documentElement) return false;
              const st = win.getComputedStyle(el);
              if (!st) return false;
              const oy = st.overflowY;
              return (oy === "auto" || oy === "scroll" || oy === "overlay") && el.scrollHeight > el.clientHeight + 20;
            };
            const findScrollableContainer = () => {
              if (req.ref) {
                let cur = findByRef(doc, req.ref);
                while (cur) {
                  if (isScrollable(cur)) return cur;
                  cur = cur.parentElement;
                }
              }
              let dialogs = [];
              try { dialogs = Array.from(doc.querySelectorAll(DIALOG_SEL)).filter(isVisible); } catch {}
              for (const dlg of dialogs) {
                if (isScrollable(dlg)) return dlg;
                const inner = Array.from(dlg.querySelectorAll("*")).find((c) => isVisible(c) && isScrollable(c));
                if (inner) return inner;
              }
              const docCanScroll = ((doc.documentElement && doc.documentElement.scrollHeight) || 0) > (win.innerHeight || 800) + 20;
              if (docCanScroll) return null; // use window
              // Fallback for full-viewport SPAs (Gmail, WhatsApp, Discord, Notion)
              let best = null;
              let bestArea = 0;
              try {
                for (const el of doc.querySelectorAll("main, section, div, ul")) {
                  if (!isVisible(el) || !isScrollable(el)) continue;
                  const r = el.getBoundingClientRect();
                  const area = r.width * r.height;
                  if (area > bestArea) { bestArea = area; best = el; }
                }
              } catch {}
              return best;
            };

            const container = findScrollableContainer();
            if (container) {
              const step = Math.max(260, Math.round(container.clientHeight * 0.78));
              if (dir === "top") container.scrollTo({ top: 0, behavior: "smooth" });
              else if (dir === "bottom") container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
              else container.scrollBy({ top: dir === "up" ? -step : step, behavior: "smooth" });
              flashEl(container, req.accent, "Scrolling " + dir + "…");
              send({
                ok: true,
                action: "scroll",
                direction: dir,
                target: "container",
                scrollTop: Math.round(container.scrollTop),
                maxScroll: Math.max(0, Math.round(container.scrollHeight - container.clientHeight))
              });
            } else {
              const step = Math.max(420, Math.round((win.innerHeight || 800) * 0.78));
              if (dir === "top") win.scrollTo({ top: 0, behavior: "smooth" });
              else if (dir === "bottom") win.scrollTo({ top: doc.documentElement.scrollHeight, behavior: "smooth" });
              else win.scrollBy({ top: dir === "up" ? -step : step, behavior: "smooth" });
              if (doc.body) flashEl(doc.body, req.accent, "Scrolling " + dir + "…");
              send({ ok: true, action: "scroll", direction: dir, target: "window" });
            }
            return;
          }

          if (action === "wait_for") {
            const needle = String(req.text || "").trim().toLowerCase();
            const goneNeedle = String(req.gone || "").trim().toLowerCase();
            const urlNeedle = String(req.urlContains || "").trim().toLowerCase();
            const selNeedle = String(req.selector || "").trim();
            const timeoutMs = Math.max(500, Math.min(8000, Number(req.ms) || 3500));
            const start = Date.now();
            const check = () => {
              let matched = false;
              if (urlNeedle) {
                matched = String((win.location && win.location.href) || "").toLowerCase().includes(urlNeedle);
              } else if (goneNeedle) {
                const bodyText = String((doc.body && doc.body.innerText) || "").toLowerCase();
                matched = !bodyText.includes(goneNeedle);
              } else if (selNeedle) {
                try {
                  const node = doc.querySelector(selNeedle);
                  matched = Boolean(node && isVisible(node));
                } catch {}
              } else if (needle) {
                const bodyText = String((doc.body && doc.body.innerText) || "").toLowerCase();
                if (bodyText.includes(needle)) matched = true;
              } else {
                try { matched = Array.from(doc.querySelectorAll(DIALOG_SEL)).some(isVisible); } catch {}
              }
              if (matched || (Date.now() - start) >= timeoutMs) {
                send({ ok: true, action: "wait_for", text: req.text || req.gone || req.urlContains || req.selector || "dialog", matched, elapsedMs: Date.now() - start });
                return;
              }
              win.setTimeout(check, 160);
            };
            check();
            return;
          }

          const capturePageState = () => {
            let dialogCount = 0;
            try { dialogCount = Array.from(doc.querySelectorAll(DIALOG_SEL)).filter(isVisible).length; } catch {}
            const bodyLen = ((doc.body && (doc.body.innerText || doc.body.textContent)) || "").length;
            return {
              url: String(win.location && win.location.href || ""),
              dialogCount,
              bodyLen,
              activeTag: (doc.activeElement && doc.activeElement.tagName) || ""
            };
          };

          const diffPageState = (before, after, extraChanged = false) => {
            const urlChanged = before.url !== after.url;
            const dialogChanged = before.dialogCount !== after.dialogCount;
            const textChanged = Math.abs(after.bodyLen - before.bodyLen) >= 8;
            const focusChanged = before.activeTag !== after.activeTag;
            return {
              changed: Boolean(extraChanged || urlChanged || dialogChanged || textChanged || focusChanged),
              urlChanged,
              dialogChanged,
              textChanged
            };
          };

          const waitDomIdle = (done, quietMs = 160, maxMs = 900) => {
            if (req.skipIdleWait || typeof win.MutationObserver !== "function" || !doc.documentElement) {
              done();
              return;
            }
            let finished = false;
            let quietTimer = null;
            let maxTimer = null;
            let obs = null;
            const finish = () => {
              if (finished) return;
              finished = true;
              if (quietTimer) win.clearTimeout(quietTimer);
              if (maxTimer) win.clearTimeout(maxTimer);
              if (obs) { try { obs.disconnect(); } catch {} }
              done();
            };
            try {
              obs = new win.MutationObserver(() => {
                if (quietTimer) win.clearTimeout(quietTimer);
                quietTimer = win.setTimeout(finish, quietMs);
              });
              obs.observe(doc.documentElement, { childList: true, subtree: true, attributes: true });
              quietTimer = win.setTimeout(finish, quietMs);
              maxTimer = win.setTimeout(finish, maxMs);
            } catch {
              finish();
            }
          };

          const resolveTargetWithFp = (ref, fpHint) => {
            if (!ref) return { el: doc.activeElement, recovered: false };
            const direct = findByRef(doc, ref);
            if (direct) return { el: direct, recovered: false };
            const wantFp = fpHint || (win.__zacRefFp && win.__zacRefFp[ref]) || "";
            if (!wantFp) return { el: null, recovered: false };
            const parts = String(wantFp).split("|");
            const wantTag = parts[0] || "";
            const wantRole = parts[1] || "";
            const wantLbl = parts[2] || "";
            const hasNear = parts.length >= 5;
            const wantNear = hasNear ? (parts[3] || "") : "";
            const gridStr = parts[parts.length - 1] || "";
            const gm = gridStr.match(/^(\d+)x(\d+)$/);
            const wantGx = gm ? Number(gm[1]) : null;
            const wantGy = gm ? Number(gm[2]) : null;

            const candidates = [];
            collectElements(doc, candidates, new Set());
            let bestEl = null;
            let bestScore = 0;

            for (const c of candidates) {
              const cTag = (c.tagName || "").toLowerCase();
              if (wantTag && cTag !== wantTag) continue;
              const cRole = String(c.getAttribute("role") || "").toLowerCase();
              if (wantRole && cRole !== wantRole) continue;
              const rawLbl = getLabel(c);
              const cLbl = rawLbl.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 48);
              const cNear = getRowContext(c, rawLbl).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 48);

              let score = 0;
              const exactLbl = Boolean(wantLbl && cLbl === wantLbl);
              const fuzzyLbl = Boolean(wantLbl && !exactLbl && cLbl && (cLbl.startsWith(wantLbl) || wantLbl.startsWith(cLbl) || cLbl.includes(wantLbl)));
              const exactNear = Boolean(wantNear && cNear && (cNear === wantNear || cNear.includes(wantNear) || wantNear.includes(cNear)));

              if (exactLbl && exactNear) score = 100;
              else if (exactLbl && !wantNear) score = 90;
              else if (fuzzyLbl && exactNear) score = 80;
              else if (exactLbl) score = 55;
              else if (fuzzyLbl && !wantNear) score = 45;
              if (!score) continue;

              if (wantGx !== null && wantGy !== null && c.getBoundingClientRect) {
                const r = getElementRectInTop(c);
                const gx = Math.round((r.left + r.width / 2) / 80);
                const gy = Math.round((r.top + r.height / 2) / 80);
                const dist = Math.abs(gx - wantGx) + Math.abs(gy - wantGy);
                score += Math.max(0, 8 - dist * 2);
              }
              if (score > bestScore) {
                bestScore = score;
                bestEl = c;
              }
            }
            if (bestEl) {
              bestEl.setAttribute("data-zac-ref", ref);
              return { el: bestEl, recovered: true };
            }
            return { el: null, recovered: false };
          };

          if (action === "click_at") {
            const x = Number(req.x);
            const y = Number(req.y);
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
              send({ ok: false, code: "INVALID_ARGS", error: "click_at requires numeric x and y viewport coordinates." });
              return;
            }
            const ptEl = deepElementFromPoint(x, y);
            if (!ptEl) {
              send({ ok: false, code: "ELEMENT_NOT_FOUND", error: "No element found at (" + x + ", " + y + ")." });
              return;
            }
            const before = capturePageState();
            const lbl = getLabel(ptEl);
            flashEl(ptEl, req.accent, "Clicking (" + Math.round(x) + "," + Math.round(y) + ")");
            const evOpts = { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y };
            try { ptEl.dispatchEvent(new win.PointerEvent("pointerdown", evOpts)); } catch {}
            try { ptEl.dispatchEvent(new win.MouseEvent("mousedown", evOpts)); } catch {}
            try { ptEl.dispatchEvent(new win.PointerEvent("pointerup", evOpts)); } catch {}
            try { ptEl.dispatchEvent(new win.MouseEvent("mouseup", evOpts)); } catch {}
            if (typeof ptEl.click === "function") ptEl.click();
            waitDomIdle(() => {
              const verified = diffPageState(before, capturePageState());
              send({ ok: true, action: "click_at", x: Math.round(x), y: Math.round(y), label: lbl, tag: (ptEl.tagName || "").toLowerCase(), verified });
            });
            return;
          }

          const resolved = resolveTargetWithFp(req.ref, req.fp);
          const target = resolved.el;
          if (!target && action !== "press_key") {
            send({ ok: false, code: "ELEMENT_NOT_FOUND", error: "Element ref '" + req.ref + "' not found. Call inspect_page to get fresh refs." });
            return;
          }

          if (action === "hover") {
            target.scrollIntoView({ block: "center", inline: "nearest" });
            const lbl = getLabel(target);
            flashEl(target, req.accent, "Hovering " + (lbl || req.ref || "element"));
            const r = target.getBoundingClientRect();
            const evOpts = { bubbles: true, cancelable: true, view: win, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
            try { target.dispatchEvent(new win.PointerEvent("pointerover", evOpts)); } catch {}
            try { target.dispatchEvent(new win.PointerEvent("pointerenter", { ...evOpts, bubbles: false })); } catch {}
            try { target.dispatchEvent(new win.MouseEvent("mouseover", evOpts)); } catch {}
            try { target.dispatchEvent(new win.MouseEvent("mouseenter", { ...evOpts, bubbles: false })); } catch {}
            try { target.dispatchEvent(new win.MouseEvent("mousemove", evOpts)); } catch {}
            send({ ok: true, action: "hover", ref: req.ref, label: lbl });
            return;
          }

          if (action === "select_option") {
            const want = String(req.value ?? req.text ?? "").trim();
            if (!want) {
              send({ ok: false, error: "select_option requires value or text." });
              return;
            }
            target.scrollIntoView({ block: "center", inline: "nearest" });
            if (target.tagName === "SELECT" && target.options) {
              const opts = Array.from(target.options);
              const lower = want.toLowerCase();
              const match = opts.find((o) => o.value === want || String(o.text || "").trim() === want)
                || opts.find((o) => String(o.text || "").toLowerCase().includes(lower) || String(o.value || "").toLowerCase().includes(lower));
              if (!match) {
                send({ ok: false, error: "Option '" + want + "' not found in select.", available: opts.slice(0, 15).map((o) => o.text.trim()) });
                return;
              }
              flashEl(target, req.accent, "Selecting " + match.text.trim());
              target.value = match.value;
              match.selected = true;
              target.dispatchEvent(new win.Event("input", { bubbles: true }));
              target.dispatchEvent(new win.Event("change", { bubbles: true }));
              send({ ok: true, action: "select_option", ref: req.ref, value: match.value, label: match.text.trim() });
              return;
            }
            send({ ok: false, error: "Target element is not a <select> dropdown (tag: " + target.tagName + "). Use click instead." });
            return;
          }

          if (action === "check") {
            target.scrollIntoView({ block: "center", inline: "nearest" });
            const lbl = getLabel(target);
            const cur = target.checked === true || target.getAttribute("aria-checked") === "true";
            const desired = typeof req.checked === "boolean" ? req.checked : !cur;
            flashEl(target, req.accent, (desired ? "Checking " : "Unchecking ") + (lbl || req.ref || "box"));
            if (cur !== desired) {
              target.click();
            }
            const after = target.checked === true || target.getAttribute("aria-checked") === "true";
            send({ ok: true, action: "check", ref: req.ref, label: lbl, checked: after });
            return;
          }

          if (action === "click") {
            const before = capturePageState();
            target.scrollIntoView({ block: "center", inline: "nearest" });
            const lbl = getLabel(target);
            flashEl(target, req.accent, "Clicking " + (lbl || req.ref || "element"));
            const r = target.getBoundingClientRect ? target.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
            const evOpts = { bubbles: true, cancelable: true, view: win, clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2) };
            try { target.dispatchEvent(new win.PointerEvent("pointerdown", evOpts)); } catch {}
            try { target.dispatchEvent(new win.MouseEvent("mousedown", evOpts)); } catch {}
            try { target.dispatchEvent(new win.PointerEvent("pointerup", evOpts)); } catch {}
            try { target.dispatchEvent(new win.MouseEvent("mouseup", evOpts)); } catch {}
            target.click();
            waitDomIdle(() => {
              const verified = diffPageState(before, capturePageState());
              if (resolved.recovered) verified.recoveredByFingerprint = true;
              send({ ok: true, action: "click", ref: req.ref, label: lbl, verified });
            });
            return;
          }

          if (action === "type") {
            const typeAttr = (target.getAttribute && (target.getAttribute("type") || "").toLowerCase()) || "";
            const acAttr = (target.getAttribute && (target.getAttribute("autocomplete") || "").toLowerCase()) || "";
            if (typeAttr === "password" || acAttr.includes("cc-") || acAttr.includes("password")) {
              send({ ok: false, code: "SENSITIVE_FIELD_BLOCKED", error: "Blocked: typing into password or payment fields is not allowed." });
              return;
            }
            const before = capturePageState();
            target.scrollIntoView({ block: "center", inline: "nearest" });
            const lbl = getLabel(target);
            flashEl(target, req.accent, "Typing into " + (lbl || req.ref || "field"));
            target.focus();
            const incoming = String(req.text ?? "");
            const append = Boolean(req.append) || req.clear === false;
            const prevVal = target.isContentEditable ? String(target.textContent || "") : String(target.value || "");
            const nextVal = append ? (prevVal + incoming) : incoming;
            if (target.isContentEditable) {
              let insertedViaExec = false;
              try {
                if (typeof doc.execCommand === "function") {
                  if (!append && win.getSelection && doc.createRange) {
                    const range = doc.createRange();
                    range.selectNodeContents(target);
                    const sel = win.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(range);
                  }
                  try { target.dispatchEvent(new win.InputEvent("beforeinput", { bubbles: true, cancelable: true, data: incoming, inputType: "insertText" })); } catch {}
                  insertedViaExec = Boolean(doc.execCommand("insertText", false, incoming));
                }
              } catch {}
              if (!insertedViaExec || String(target.textContent || "") === prevVal) {
                target.textContent = nextVal;
              }
            } else {
              const proto = target.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
              if (setter) setter.call(target, nextVal);
              else target.value = nextVal;
            }
            target.dispatchEvent(new win.InputEvent("input", { bubbles: true, data: incoming, inputType: "insertText" }));
            target.dispatchEvent(new win.Event("change", { bubbles: true }));
            if (req.pressEnter) {
              target.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
              target.dispatchEvent(new win.KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
              if (target.form && typeof target.form.requestSubmit === "function") {
                try { target.form.requestSubmit(); } catch {}
              }
            }
            waitDomIdle(() => {
              const curVal = target.isContentEditable ? String(target.textContent || "") : String(target.value || "");
              const verified = diffPageState(before, capturePageState(), curVal !== prevVal);
              verified.valueChanged = curVal !== prevVal;
              if (resolved.recovered) verified.recoveredByFingerprint = true;
              send({ ok: true, action: "type", ref: req.ref, label: lbl, length: nextVal.length, verified });
            });
            return;
          }

          if (action === "press_key") {
            const before = capturePageState();
            const k = String(req.key || "Enter");
            const KEY_MAP = {
              Enter: { code: "Enter", keyCode: 13 },
              Escape: { code: "Escape", keyCode: 27 },
              Tab: { code: "Tab", keyCode: 9 },
              Backspace: { code: "Backspace", keyCode: 8 },
              Delete: { code: "Delete", keyCode: 46 },
              ArrowUp: { code: "ArrowUp", keyCode: 38 },
              ArrowDown: { code: "ArrowDown", keyCode: 40 },
              ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
              ArrowRight: { code: "ArrowRight", keyCode: 39 },
              " ": { code: "Space", keyCode: 32 },
              Space: { code: "Space", keyCode: 32 }
            };
            const km = KEY_MAP[k] || { code: k.length === 1 ? "Key" + k.toUpperCase() : k, keyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0 };
            const el = target || doc.activeElement || doc.body;
            flashEl(el, req.accent, "Pressing " + k);
            const kOpts = { key: k === "Space" ? " " : k, code: km.code, keyCode: km.keyCode, which: km.keyCode, bubbles: true, cancelable: true };
            el.dispatchEvent(new win.KeyboardEvent("keydown", kOpts));
            el.dispatchEvent(new win.KeyboardEvent("keyup", { ...kOpts, cancelable: false }));
            if (k === "Enter" && el && el.form && typeof el.form.requestSubmit === "function") {
              try { el.form.requestSubmit(); } catch {}
            }
            waitDomIdle(() => {
              const verified = diffPageState(before, capturePageState());
              send({ ok: true, action: "press_key", key: k, verified });
            });
            return;
          }

          send({ ok: false, code: "UNSUPPORTED_ACTION", error: "Unsupported page action: " + action });
        }
      } catch (err) {
        send({ ok: false, code: "INTERNAL_ERROR", error: String(err) });
      }
    })();
