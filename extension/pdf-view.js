// Original visual PDF viewer using bundled PDF.js with lazy page rendering,
// aligned selectable TextLayer, in-place sentence + word highlights, and
// Edge-style PDF navigation, editing, annotation, offline export, and printing.

import {
  createPdfEditor,
  exportAnnotatedPdfBytes,
  HIGHLIGHT_COLORS,
  INK_COLORS,
  INK_WIDTHS,
  TEXT_SIZES
} from "./pdf-editor.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_RENDERED_PAGES = 8;
const MAX_CANVAS_PIXELS = 12_000_000;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3.0;
const ZOOM_STEP = 0.2;
const MAX_CHUNK = 320;

let pdfLibPromise;
async function getPdfLib() {
  if (!pdfLibPromise) {
    pdfLibPromise = import("./vendor/pdf.min.mjs").then(pdf => {
      if (typeof browser !== "undefined" && browser.runtime?.getURL) {
        pdf.GlobalWorkerOptions.workerSrc = browser.runtime.getURL("vendor/pdf.worker.min.mjs");
      }
      return pdf;
    });
  }
  return pdfLibPromise;
}

function pdfIcon(key) {
  const paths = {
    sidebar: "M3 5h18v14H3ZM9 5v14",
    minus: "M5 12h14",
    plus: "M12 5v14M5 12h14",
    rotate: "M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5",
    spread: "M3 5h8v14H3ZM13 5h8v14h-8Z",
    select: "M5 4l7 16 2.5-6.5L21 11 5 4Z",
    highlight: "M15 4l5 5-9.5 9.5H5.5v-5L15 4ZM4 20h16",
    draw: "M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z",
    text: "M5 6h14M12 6v13M9 19h6",
    comment: "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3v-3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
    erase: "M7 19h13M4.5 14.5l7.5-7.5a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L14 19H8.5L4.5 14.5Z",
    undo: "M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2",
    redo: "M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h2",
    save: "M5 4h11l3 3v13H5ZM8 4v5h7V4M8 20v-6h8v6",
    print: "M6 9V4h12v5M6 15H4v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5h-2M6 13h12v7H6Z"
  };
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("stroke-linecap", "round");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", paths[key] || "");
  svg.append(path);
  return svg;
}

// Build an element tree without innerHTML so the markup stays out of the
// extension's HTML-parsing surface.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (name === "class") node.className = value;
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child == null || child === false) continue;
    node.append(child);
  }
  return node;
}

function itemFontSize(item) {
  const t = item.transform || [12, 0, 0, 12, 0, 0];
  return Math.hypot(t[0], t[1]) || Math.hypot(t[2], t[3]) || item.height || 12;
}

/**
 * Normalize a page's PDF.js textContent into paragraphs and sentence chunks,
 * preserving exact linear character-run mappings back to textLayer.textDivs[itemIndex].
 */
export function extractPageSentences(pageNum, textContent, segmenter) {
  const textItems = textContent.items.filter(item => typeof item.str === "string");
  if (!textItems.length) return { sentences: [], blocks: [] };

  const chars = [];
  const sources = [];
  let prevItem = null;

  const pushChar = (ch, src) => {
    if (ch === " " || ch === "\t" || ch === "\u00a0") {
      if (!chars.length || chars.at(-1) === " " || chars.at(-1) === "\n") return;
      chars.push(" ");
      sources.push(src);
      return;
    }
    if (ch === "\n") {
      while (chars.length && chars.at(-1) === " ") {
        chars.pop();
        sources.pop();
      }
      if (!chars.length || chars.at(-1) === "\n") return;
      chars.push("\n");
      sources.push(null);
      return;
    }
    chars.push(ch);
    sources.push(src);
  };

  for (let itemIndex = 0; itemIndex < textItems.length; itemIndex++) {
    const item = textItems[itemIndex];
    const str = item.str;
    if (!str) {
      if (item.hasEOL && prevItem && chars.length && chars.at(-1) !== "\n") {
        prevItem = { ...prevItem, hasEOL: true };
      }
      continue;
    }

    if (prevItem) {
      const prevFont = itemFontSize(prevItem);
      const nextFont = itemFontSize(item);
      const maxFont = Math.max(prevFont, nextFont);
      const minFont = Math.max(1, Math.min(prevFont, nextFont));
      const prevTx = prevItem.transform || [0, 0, 0, 0, 0, 0];
      const nextTx = item.transform || [0, 0, 0, 0, 0, 0];
      const dy = Math.abs(nextTx[5] - prevTx[5]);
      const sameLine = !prevItem.hasEOL && dy <= maxFont * 0.5;

      if (sameLine) {
        const gap = nextTx[4] - (prevTx[4] + (prevItem.width || 0));
        const needsSpace =
          !/\s$/.test(prevItem.str) &&
          !/^\s/.test(str) &&
          (gap > maxFont * 0.16 || gap < -maxFont * 0.5);
        if (needsSpace) pushChar(" ", null);
      } else {
        const prevEndsHyphen =
          chars.length >= 2 &&
          chars.at(-1) === "-" &&
          /[A-Za-z]/.test(chars.at(-2)) &&
          /^[a-z]/.test(str);
        if (prevEndsHyphen) {
          chars.pop();
          sources.pop();
        } else if (dy > maxFont * 1.65 || maxFont / minFont > 1.32) {
          pushChar("\n", null);
        } else {
          pushChar(" ", null);
        }
      }
    }

    for (let offset = 0; offset < str.length; offset++) {
      const ch = str[offset];
      if (ch === "\r" || ch === "\n") pushChar(" ", { itemIndex, offset });
      else pushChar(ch, { itemIndex, offset });
    }

    prevItem = item;
  }

  while (chars.length && (chars.at(-1) === " " || chars.at(-1) === "\n")) {
    chars.pop();
    sources.pop();
  }

  const fullText = chars.join("");
  if (!fullText.trim()) return { sentences: [], blocks: [] };

  const sentences = [];
  const blocks = [];
  let lineStart = 0;

  while (lineStart <= fullText.length) {
    let lineEnd = fullText.indexOf("\n", lineStart);
    if (lineEnd < 0) lineEnd = fullText.length;
    const line = fullText.slice(lineStart, lineEnd);
    const trimmedLine = line.trim();
    if (trimmedLine) {
      const blockIndex = blocks.length;
      blocks.push(trimmedLine);

      for (const { segment, index: segOffset } of segmenter.segment(line)) {
        let localStart = 0;
        while (localStart < segment.length) {
          let n = Math.min(MAX_CHUNK, segment.length - localStart);
          if (segment.length - localStart > n) {
            const slice = segment.slice(localStart, localStart + n);
            const sp = slice.lastIndexOf(" ");
            if (sp > 100) n = sp + 1;
          }

          let rawStart = lineStart + segOffset + localStart;
          let rawEnd = rawStart + n;
          while (rawStart < rawEnd && /\s/.test(fullText[rawStart])) rawStart++;
          while (rawEnd > rawStart && /\s/.test(fullText[rawEnd - 1])) rawEnd--;

          if (rawEnd > rawStart) {
            const text = fullText.slice(rawStart, rawEnd);
            const runs = buildRuns(sources, rawStart, rawEnd);
            if (runs.length) {
              sentences.push({ text, pageNum, blockIndex, runs });
            }
          }
          localStart += n;
        }
      }
    }
    if (lineEnd === fullText.length) break;
    lineStart = lineEnd + 1;
  }

  return { sentences, blocks };
}

function buildRuns(sources, start, end) {
  const runs = [];
  let current = null;
  for (let i = start; i < end; i++) {
    const src = sources[i];
    if (!src) {
      current = null;
      continue;
    }
    const textPos = i - start;
    if (
      current &&
      current.itemIndex === src.itemIndex &&
      current.end === src.offset &&
      current.textEnd === textPos
    ) {
      current.end = src.offset + 1;
      current.textEnd = textPos + 1;
    } else {
      current = {
        itemIndex: src.itemIndex,
        start: src.offset,
        end: src.offset + 1,
        textStart: textPos,
        textEnd: textPos + 1
      };
      runs.push(current);
    }
  }
  return runs;
}

export function splitSentenceRuns(sentence, offset) {
  const beforeRuns = [];
  const afterRuns = [];
  for (const run of sentence.runs) {
    if (run.textEnd <= offset) {
      beforeRuns.push({ ...run });
    } else if (run.textStart >= offset) {
      afterRuns.push({
        itemIndex: run.itemIndex,
        start: run.start,
        end: run.end,
        textStart: run.textStart - offset,
        textEnd: run.textEnd - offset
      });
    } else {
      const cut = offset - run.textStart;
      beforeRuns.push({
        itemIndex: run.itemIndex,
        start: run.start,
        end: run.start + cut,
        textStart: run.textStart,
        textEnd: offset
      });
      afterRuns.push({
        itemIndex: run.itemIndex,
        start: run.start + cut,
        end: run.end,
        textStart: 0,
        textEnd: run.textEnd - offset
      });
    }
  }
  return {
    before: {
      ...sentence,
      text: sentence.text.slice(0, offset),
      runs: beforeRuns
    },
    after: {
      ...sentence,
      text: sentence.text.slice(offset),
      runs: afterRuns
    }
  };
}

function mapTextRangeToDomRanges(sentence, textStart, textEnd, textDivs) {
  const ranges = [];
  if (!sentence?.runs || !textDivs?.length) return ranges;
  for (const run of sentence.runs) {
    const overlapStart = Math.max(textStart, run.textStart);
    const overlapEnd = Math.min(textEnd, run.textEnd);
    if (overlapEnd <= overlapStart) continue;
    const div = textDivs[run.itemIndex];
    const node = div?.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) continue;
    const len = node.data.length;
    const domStart = Math.min(len, run.start + (overlapStart - run.textStart));
    const domEnd = Math.min(len, run.start + (overlapEnd - run.textStart));
    if (domEnd > domStart) {
      const range = document.createRange();
      range.setStart(node, domStart);
      range.setEnd(node, domEnd);
      ranges.push(range);
    }
  }
  return ranges;
}

function mergeLineRects(rects, pageRect) {
  const boxes = [];
  for (const r of rects) {
    if (r.width < 0.5 || r.height < 0.5) continue;
    boxes.push({
      left: r.left - pageRect.left,
      top: r.top - pageRect.top,
      right: r.right - pageRect.left,
      bottom: r.bottom - pageRect.top
    });
  }
  boxes.sort((a, b) => (Math.abs(a.top - b.top) < 3 ? a.left - b.left : a.top - b.top));
  const merged = [];
  for (const box of boxes) {
    const prev = merged.at(-1);
    if (
      prev &&
      Math.abs(prev.top - box.top) < Math.min(prev.bottom - prev.top, box.bottom - box.top) * 0.45 &&
      Math.abs(prev.bottom - box.bottom) < Math.min(prev.bottom - prev.top, box.bottom - box.top) * 0.45 &&
      box.left <= prev.right + 4
    ) {
      prev.left = Math.min(prev.left, box.left);
      prev.right = Math.max(prev.right, box.right);
      prev.top = Math.min(prev.top, box.top);
      prev.bottom = Math.max(prev.bottom, box.bottom);
    } else {
      merged.push(box);
    }
  }
  return merged;
}

function sanitizeFilename(name) {
  const base = String(name || "document")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return (base || "document") + "-annotated.pdf";
}

export function createPdfViewer(container, { onPageChange } = {}) {
  let doc = null;
  let originalBytes = null;
  const snapshot = () => JSON.stringify(editor.getState(getPageRotationsMap()));
  let savedSnapshot;
  window.addEventListener("beforeunload", event => {
    if (!api.hasUnsavedEdits()) return;
    event.preventDefault();
    event.returnValue = true;
  });
  let docTitle = "PDF";
  let pages = [];
  let zoomMode = "fit-width"; // "fit-width" | "fit-page" | "custom"
  let customScale = 1;
  let spreadMode = false;
  let extraRotation = 0; // 0 | 90 | 180 | 270
  let currentPageNum = 1;
  let printing = false;
  let outlineLoaded = false;

  let intersectionObserver = null;
  let thumbObserver = null;
  let resizeObserver = null;
  let resizeTimer = null;
  let activeSentence = null;
  let activeWord = null;
  let visiblePages = new Set();
  let useCounter = 0;
  let sessionToken = 0;

  // Build slim single-row toolbar + popovers + sidebar + pages container
  const bar = document.createElement("div");
  bar.className = "pdf-bar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "PDF tools");
  bar.append(
    el("div", { class: "pdf-bar-group" },
      el("button", { type: "button", id: "pdf-sidebar-toggle", "aria-expanded": "false", "aria-label": "Thumbnails and contents", title: "Thumbnails & Contents" }, pdfIcon("sidebar")),
      el("div", { class: "pdf-page-jump" },
        el("input", { id: "pdf-page-input", type: "number", min: "1", value: "1", "aria-label": "Page number", title: "Jump to page" }),
        el("span", { class: "pdf-page-total" }, "/ 1")
      )
    ),
    el("span", { class: "pdf-sep", "aria-hidden": "true" }),
    el("div", { class: "pdf-bar-group pdf-zoom", role: "group", "aria-label": "Zoom and view" },
      el("button", { type: "button", "data-zoom": "out", "aria-label": "Zoom out", title: "Zoom out" }, pdfIcon("minus")),
      el("span", { id: "pdf-zoom-readout", class: "pdf-zoom-readout", "aria-live": "polite" }, "100%"),
      el("button", { type: "button", "data-zoom": "in", "aria-label": "Zoom in", title: "Zoom in" }, pdfIcon("plus")),
      el("button", { type: "button", "data-zoom": "fit-width", "aria-label": "Fit width", title: "Fit page width", "aria-pressed": "true" }, "Width"),
      el("button", { type: "button", "data-zoom": "fit-page", "aria-label": "Fit page", title: "Fit whole page", "aria-pressed": "false" }, "Page"),
      el("button", { type: "button", id: "pdf-rotate", "aria-label": "Rotate 90 degrees clockwise", title: "Rotate 90\u00b0 clockwise" }, pdfIcon("rotate")),
      el("button", { type: "button", id: "pdf-spread", "aria-pressed": "false", "aria-label": "Two-page view", title: "Two-page spread" }, pdfIcon("spread"))
    ),
    el("span", { class: "pdf-sep", "aria-hidden": "true" }),
    el("div", { class: "pdf-bar-group pdf-tools", role: "group", "aria-label": "Annotation tools" },
      el("button", { type: "button", "data-tool": "select", "aria-pressed": "true", "aria-label": "Select and read", title: "Select & Read" }, pdfIcon("select")),
      el("div", { class: "pdf-tool-wrap" },
        el("button", { type: "button", "data-tool": "highlight", "aria-pressed": "false", "aria-label": "Highlight", title: "Highlight text or region" }, pdfIcon("highlight"), el("i", { class: "pdf-swatch-dot", "data-dot": "highlight" })),
        el("div", { class: "pdf-popover", "data-popover": "highlight", hidden: true, role: "dialog", "aria-label": "Highlight color" },
          el("div", { class: "pdf-pop-label" }, "Highlight color"),
          el("div", { class: "pdf-swatches", "data-swatches": "highlight" })
        )
      ),
      el("div", { class: "pdf-tool-wrap" },
        el("button", { type: "button", "data-tool": "draw", "aria-pressed": "false", "aria-label": "Draw", title: "Freehand draw" }, pdfIcon("draw"), el("i", { class: "pdf-swatch-dot", "data-dot": "draw" })),
        el("div", { class: "pdf-popover", "data-popover": "draw", hidden: true, role: "dialog", "aria-label": "Pen options" },
          el("div", { class: "pdf-pop-label" }, "Ink color"),
          el("div", { class: "pdf-swatches", "data-swatches": "draw" }),
          el("div", { class: "pdf-pop-label" }, "Thickness"),
          el("div", { class: "pdf-thickness-row" },
            el("div", { class: "pdf-width-presets", "data-widths": "draw" }),
            el("input", { type: "range", id: "pdf-ink-width", min: "1", max: "16", value: "4", "aria-label": "Stroke thickness" })
          )
        )
      ),
      el("div", { class: "pdf-tool-wrap" },
        el("button", { type: "button", "data-tool": "text", "aria-pressed": "false", "aria-label": "Add text", title: "Add text box" }, pdfIcon("text"), el("i", { class: "pdf-swatch-dot", "data-dot": "text" })),
        el("div", { class: "pdf-popover", "data-popover": "text", hidden: true, role: "dialog", "aria-label": "Text options" },
          el("div", { class: "pdf-pop-label" }, "Text color"),
          el("div", { class: "pdf-swatches", "data-swatches": "text" }),
          el("div", { class: "pdf-pop-label" }, "Font size"),
          el("div", { class: "pdf-size-presets", "data-sizes": "text" })
        )
      ),
      el("button", { type: "button", "data-tool": "comment", "aria-pressed": "false", "aria-label": "Add comment", title: "Add sticky note comment" }, pdfIcon("comment")),
      el("button", { type: "button", "data-tool": "erase", "aria-pressed": "false", "aria-label": "Erase", title: "Erase annotations" }, pdfIcon("erase"))
    ),
    el("span", { class: "pdf-sep", "aria-hidden": "true" }),
    el("div", { class: "pdf-bar-group pdf-actions" },
      el("button", { type: "button", id: "pdf-undo", disabled: true, "aria-label": "Undo", title: "Undo (Ctrl+Z)" }, pdfIcon("undo")),
      el("button", { type: "button", id: "pdf-redo", disabled: true, "aria-label": "Redo", title: "Redo (Ctrl+Y)" }, pdfIcon("redo")),
      el("button", { type: "button", id: "pdf-save", "aria-label": "Save PDF", title: "Save annotated PDF" }, pdfIcon("save")),
      el("button", { type: "button", id: "pdf-print", "aria-label": "Print PDF", title: "Print PDF" }, pdfIcon("print"))
    )
  );

  const sidebarToggleBtn = bar.querySelector("#pdf-sidebar-toggle");
  const pageInputEl = bar.querySelector("#pdf-page-input");
  const pageTotalEl = bar.querySelector(".pdf-page-total");
  const zoomReadoutEl = bar.querySelector("#pdf-zoom-readout");
  const fitWidthBtn = bar.querySelector('[data-zoom="fit-width"]');
  const fitPageBtn = bar.querySelector('[data-zoom="fit-page"]');
  const rotateBtn = bar.querySelector("#pdf-rotate");
  const spreadBtn = bar.querySelector("#pdf-spread");
  const undoBtn = bar.querySelector("#pdf-undo");
  const redoBtn = bar.querySelector("#pdf-redo");
  const saveBtn = bar.querySelector("#pdf-save");
  const printBtn = bar.querySelector("#pdf-print");

  const workspaceEl = document.createElement("div");
  workspaceEl.className = "pdf-workspace";

  const sidebarEl = document.createElement("aside");
  sidebarEl.className = "pdf-sidebar";
  sidebarEl.hidden = true;
  sidebarEl.setAttribute("aria-label", "Document navigation");
  sidebarEl.innerHTML =
    '<div class="pdf-sidebar-tabs" role="tablist">' +
      '<button type="button" role="tab" data-tab="thumbnails" aria-selected="true">Thumbnails</button>' +
      '<button type="button" role="tab" data-tab="outline" aria-selected="false">Contents</button>' +
    "</div>" +
    '<div class="pdf-sidebar-panel pdf-thumbs" data-panel="thumbnails"></div>' +
    '<div class="pdf-sidebar-panel pdf-outline" data-panel="outline" hidden></div>';

  const thumbsPanel = sidebarEl.querySelector('[data-panel="thumbnails"]');
  const outlinePanel = sidebarEl.querySelector('[data-panel="outline"]');

  const pagesEl = document.createElement("div");
  pagesEl.id = "pdf-pages";
  pagesEl.className = "pdf-pages";
  pagesEl.dataset.layout = "single";

  workspaceEl.append(sidebarEl, pagesEl);
  container.dataset.tool = "select";
  container.replaceChildren(bar, workspaceEl);

  const editor = createPdfEditor({
    getPages: () => pages,
    getExtraRotation: () => extraRotation,
    setAllPagesRotation: rot => applyExtraRotation(rot),
    onToolChange: nextTool => {
      container.dataset.tool = nextTool;
      bar.querySelectorAll("button[data-tool]").forEach(btn => {
        btn.setAttribute("aria-pressed", String(btn.dataset.tool === nextTool));
      });
    },
    onHistoryChange: ({ canUndo, canRedo }) => {
      undoBtn.disabled = !canUndo;
      redoBtn.disabled = !canRedo;
    }
  });

  // Populate lightweight tool popovers
  function buildSwatches(containerSelector, colors, activeValue, onPick) {
    const host = bar.querySelector(containerSelector);
    host.replaceChildren();
    for (const c of colors) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pdf-swatch";
      btn.dataset.color = c.value;
      btn.style.setProperty("--swatch", c.value);
      btn.title = c.name;
      btn.setAttribute("aria-label", c.name);
      btn.setAttribute("aria-pressed", String(c.value === activeValue));
      btn.onclick = e => {
        e.stopPropagation();
        host.querySelectorAll(".pdf-swatch").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
        onPick(c.value);
      };
      host.append(btn);
    }
  }

  function updateColorDots() {
    bar.querySelector('[data-dot="highlight"]').style.background = editor.highlightColor;
    bar.querySelector('[data-dot="draw"]').style.background = editor.inkColor;
    bar.querySelector('[data-dot="text"]').style.background = editor.textColor;
  }

  buildSwatches('[data-swatches="highlight"]', HIGHLIGHT_COLORS, editor.highlightColor, color => {
    editor.highlightColor = color;
    updateColorDots();
    closeAllPopovers();
  });
  buildSwatches('[data-swatches="draw"]', INK_COLORS, editor.inkColor, color => {
    editor.inkColor = color;
    updateColorDots();
  });
  buildSwatches('[data-swatches="text"]', INK_COLORS, editor.textColor, color => {
    editor.textColor = color;
    updateColorDots();
  });

  const widthPresetsEl = bar.querySelector('[data-widths="draw"]');
  const inkWidthRange = bar.querySelector("#pdf-ink-width");
  for (const w of INK_WIDTHS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pdf-width-btn";
    btn.dataset.width = String(w);
    btn.setAttribute("aria-label", w + "px stroke");
    btn.setAttribute("aria-pressed", String(w === editor.inkWidth));
    const dot = document.createElement("span");
    dot.style.width = Math.min(14, w + 3) + "px";
    dot.style.height = Math.min(14, w + 3) + "px";
    btn.replaceChildren(dot);
    btn.onclick = e => {
      e.stopPropagation();
      editor.inkWidth = w;
      inkWidthRange.value = String(w);
      widthPresetsEl.querySelectorAll(".pdf-width-btn").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
    };
    widthPresetsEl.append(btn);
  }
  inkWidthRange.oninput = () => {
    editor.inkWidth = Number(inkWidthRange.value);
    widthPresetsEl.querySelectorAll(".pdf-width-btn").forEach(b => {
      b.setAttribute("aria-pressed", String(Number(b.dataset.width) === editor.inkWidth));
    });
  };

  const sizePresetsEl = bar.querySelector('[data-sizes="text"]');
  for (const sz of TEXT_SIZES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pdf-size-btn";
    btn.dataset.size = String(sz);
    btn.textContent = sz + "px";
    btn.setAttribute("aria-pressed", String(sz === editor.textSize));
    btn.onclick = e => {
      e.stopPropagation();
      editor.textSize = sz;
      sizePresetsEl.querySelectorAll(".pdf-size-btn").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
      closeAllPopovers();
    };
    sizePresetsEl.append(btn);
  }
  updateColorDots();

  function closeAllPopovers(except = null) {
    bar.querySelectorAll(".pdf-popover").forEach(pop => {
      if (pop !== except) pop.hidden = true;
    });
  }

  document.addEventListener("pointerdown", e => {
    if (!e.target.closest(".pdf-tool-wrap")) closeAllPopovers();
    if (!e.target.closest(".pdf-comment-pin, .pdf-comment-popover")) editor.closeCommentPopover();
  });

  // Keyboard shortcuts for Undo / Redo
  document.addEventListener("keydown", e => {
    if (!doc || container.hidden) return;
    if (e.target.matches("input, textarea, select") || e.target.isContentEditable) return;
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) {
      if (editor.undo()) e.preventDefault();
    } else if (key === "y" || (key === "z" && e.shiftKey)) {
      if (editor.redo()) e.preventDefault();
    }
  });

  // Toolbar click handlers
  bar.addEventListener("click", e => {
    const zoomBtn = e.target.closest("button[data-zoom]");
    if (zoomBtn && doc) {
      closeAllPopovers();
      const action = zoomBtn.dataset.zoom;
      const curScale = pages[currentPageNum - 1]?.targetScale || customScale || 1;
      if (action === "fit-width") {
        zoomMode = "fit-width";
      } else if (action === "fit-page") {
        zoomMode = "fit-page";
      } else if (action === "in") {
        zoomMode = "custom";
        customScale = Math.min(MAX_ZOOM, Math.round((curScale + ZOOM_STEP) * 100) / 100);
      } else if (action === "out") {
        zoomMode = "custom";
        customScale = Math.max(MIN_ZOOM, Math.round((curScale - ZOOM_STEP) * 100) / 100);
      }
      rescaleAllPages();
      return;
    }

    const toolBtn = e.target.closest("button[data-tool]");
    if (toolBtn && doc) {
      const targetTool = toolBtn.dataset.tool;
      if (targetTool === "comment") {
        closeAllPopovers();
        if (editor.addCommentFromSelection()) {
          editor.setTool("select");
          return;
        }
        editor.setTool(editor.tool === "comment" ? "select" : "comment");
        return;
      }

      const pop = toolBtn.parentElement?.querySelector(".pdf-popover");
      const wasActive = editor.tool === targetTool;
      editor.setTool(targetTool);
      if (pop) {
        const shouldOpen = wasActive ? pop.hidden : true;
        closeAllPopovers(shouldOpen ? pop : null);
        pop.hidden = !shouldOpen;
      } else {
        closeAllPopovers();
      }
    }
  });

  sidebarToggleBtn.onclick = () => {
    if (!doc) return;
    closeAllPopovers();
    const opening = sidebarEl.hidden;
    sidebarEl.hidden = !opening;
    sidebarToggleBtn.setAttribute("aria-expanded", String(opening));
    if (opening) {
      highlightActiveThumb(currentPageNum);
      if (!outlineLoaded) loadOutline();
    }
    requestAnimationFrame(() => rescaleAllPages());
  };

  sidebarEl.querySelector(".pdf-sidebar-tabs").addEventListener("click", e => {
    const tab = e.target.closest("button[data-tab]");
    if (!tab) return;
    const target = tab.dataset.tab;
    sidebarEl.querySelectorAll("button[data-tab]").forEach(b => {
      b.setAttribute("aria-selected", String(b === tab));
    });
    thumbsPanel.hidden = target !== "thumbnails";
    outlinePanel.hidden = target !== "outline";
    if (target === "outline" && !outlineLoaded) loadOutline();
  });

  function jumpToPage(pageNum) {
    if (!doc || !pages.length) return;
    const clamped = Math.max(1, Math.min(doc.numPages, Math.floor(Number(pageNum) || 1)));
    const meta = pages[clamped - 1];
    if (!meta) return;
    updatePageBadge(clamped);
    meta.el.scrollIntoView({ behavior: "smooth", block: "start" });
    renderPage(clamped);
  }

  pageInputEl.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      jumpToPage(pageInputEl.value);
      pageInputEl.blur();
    }
  });
  pageInputEl.addEventListener("change", () => {
    jumpToPage(pageInputEl.value);
  });

  rotateBtn.onclick = () => {
    if (!doc) return;
    closeAllPopovers();
    const prev = extraRotation;
    const next = (extraRotation + 90) % 360;
    editor.recordRotation(prev, next);
  };

  spreadBtn.onclick = () => {
    if (!doc) return;
    closeAllPopovers();
    spreadMode = !spreadMode;
    spreadBtn.setAttribute("aria-pressed", String(spreadMode));
    pagesEl.dataset.layout = spreadMode ? "spread" : "single";
    rescaleAllPages();
  };

  undoBtn.onclick = () => {
    closeAllPopovers();
    editor.undo();
  };
  redoBtn.onclick = () => {
    closeAllPopovers();
    editor.redo();
  };
  saveBtn.onclick = () => {
    closeAllPopovers();
    saveAnnotatedPdf().catch(error => alert("Could not save this PDF. Your edits are still open. " + error.message));
  };
  printBtn.onclick = () => {
    closeAllPopovers();
    printDocument().catch(() => {});
  };

  // Ctrl+Wheel zoom on #pdf-pages
  pagesEl.addEventListener(
    "wheel",
    e => {
      if (!doc || (!e.ctrlKey && !e.metaKey)) return;
      e.preventDefault();
      const curScale = pages[currentPageNum - 1]?.targetScale || customScale || 1;
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      zoomMode = "custom";
      customScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round((curScale + delta) * 100) / 100));
      rescaleAllPages();
    },
    { passive: false }
  );

  function updateZoomUI(effectiveScale) {
    zoomReadoutEl.textContent = Math.round((effectiveScale || 1) * 100) + "%";
    fitWidthBtn.setAttribute("aria-pressed", String(zoomMode === "fit-width"));
    fitPageBtn.setAttribute("aria-pressed", String(zoomMode === "fit-page"));
  }

  function updatePageBadge(pageNum) {
    if (!doc) return;
    currentPageNum = pageNum;
    if (document.activeElement !== pageInputEl) {
      pageInputEl.value = String(pageNum);
    }
    pageTotalEl.textContent = "/ " + doc.numPages;
    highlightActiveThumb(pageNum);
    onPageChange?.(pageNum, doc.numPages);
  }

  function highlightActiveThumb(pageNum) {
    thumbsPanel.querySelectorAll(".pdf-thumb").forEach(btn => {
      const isActive = Number(btn.dataset.page) === pageNum;
      btn.classList.toggle("active", isActive);
      if (isActive && !sidebarEl.hidden && !thumbsPanel.hidden) {
        btn.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function computeScale(meta) {
    const availW = Math.max(
      240,
      (pagesEl.clientWidth || workspaceEl.clientWidth || container.clientWidth || Math.min(window.innerWidth - 32, 960)) - 16
    );
    const twoUp = spreadMode && availW >= 680;
    const slotW = twoUp ? Math.floor((availW - 20) / 2) : Math.min(920, availW);

    if (zoomMode === "custom") {
      return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, customScale));
    }
    if (zoomMode === "fit-page") {
      const availH = Math.max(300, window.innerHeight - 190);
      return Math.max(MIN_ZOOM, Math.min(2.2, Math.min(slotW / meta.baseWidth, availH / meta.baseHeight)));
    }
    // fit-width
    return Math.max(MIN_ZOOM, Math.min(1.85, slotW / meta.baseWidth));
  }

  function applyPageSize(meta) {
    const scale = computeScale(meta);
    meta.targetScale = scale;
    const w = Math.floor(meta.baseWidth * scale);
    const h = Math.floor(meta.baseHeight * scale);
    meta.el.style.setProperty("--scale-factor", String(scale));
    meta.el.style.width = w + "px";
    meta.el.style.height = h + "px";
    meta.el.style.setProperty("--print-scale", String(Math.min(696 / w, 912 / h)));
  }

  function rescaleAllPages() {
    if (!pages.length) return;
    for (const meta of pages) {
      const prevScale = meta.targetScale || 0;
      applyPageSize(meta);
      editor.renderPageAnnotations(meta);
      if (meta.renderedScale && Math.abs(meta.renderedScale - meta.targetScale) > 0.015) {
        if (visiblePages.has(meta.pageNum) || activeSentence?.pageNum === meta.pageNum) {
          renderPage(meta.pageNum);
        } else {
          evictPage(meta);
        }
      } else if (Math.abs(prevScale - meta.targetScale) > 0.005 && activeSentence?.pageNum === meta.pageNum) {
        redrawActiveMarks();
      }
    }
    updateZoomUI(pages[currentPageNum - 1]?.targetScale || pages[0]?.targetScale || 1);
  }

  function applyExtraRotation(nextRot) {
    extraRotation = ((nextRot % 360) + 360) % 360;
    for (const meta of pages) {
      const swapped = extraRotation === 90 || extraRotation === 270;
      meta.baseWidth = swapped ? meta.origHeight : meta.origWidth;
      meta.baseHeight = swapped ? meta.origWidth : meta.origHeight;
      meta.renderedScale = 0;
      applyPageSize(meta);
      editor.renderPageAnnotations(meta);
      if (visiblePages.has(meta.pageNum) || activeSentence?.pageNum === meta.pageNum) {
        renderPage(meta.pageNum);
      } else {
        evictPage(meta);
      }
    }
    updateZoomUI(pages[currentPageNum - 1]?.targetScale || pages[0]?.targetScale || 1);

    // Re-render visible thumbnails at new rotation
    thumbsPanel.querySelectorAll(".pdf-thumb").forEach(btn => {
      btn.dataset.thumbRendered = "false";
    });
    if (!sidebarEl.hidden && !thumbsPanel.hidden) {
      thumbsPanel.querySelectorAll(".pdf-thumb").forEach(btn => {
        const r = btn.getBoundingClientRect();
        const pr = thumbsPanel.getBoundingClientRect();
        if (r.bottom >= pr.top - 100 && r.top <= pr.bottom + 100) {
          renderThumbnail(Number(btn.dataset.page), btn);
        }
      });
    }
  }

  function cancelPageTasks(meta) {
    if (meta.renderTask) {
      try { meta.renderTask.cancel(); } catch {}
      meta.renderTask = null;
    }
    if (meta.textTask) {
      try { meta.textTask.cancel(); } catch {}
      meta.textTask = null;
    }
    meta.renderPromise = null;
  }

  function evictPage(meta) {
    cancelPageTasks(meta);
    if (meta.canvasEl) {
      meta.canvasEl.width = 0;
      meta.canvasEl.height = 0;
      meta.canvasEl.remove();
      meta.canvasEl = null;
    }
    meta.textLayerEl.replaceChildren();
    meta.highlightsEl.replaceChildren();
    meta.textDivs = [];
    meta.renderedScale = 0;
    meta.el.dataset.rendered = "false";
    meta.pdfPage?.cleanup();
  }

  function enforceRenderBudget() {
    if (printing) return;
    const rendered = pages.filter(p => p.renderedScale > 0);
    if (rendered.length <= MAX_RENDERED_PAGES) return;
    const activePage = activeSentence?.pageNum || currentPageNum || 1;
    const candidates = rendered
      .filter(p => !visiblePages.has(p.pageNum) && Math.abs(p.pageNum - activePage) > 2)
      .sort((a, b) => a.lastUsed - b.lastUsed);
    let excess = rendered.length - MAX_RENDERED_PAGES;
    for (const meta of candidates) {
      if (excess <= 0) break;
      evictPage(meta);
      excess--;
    }
  }

  async function renderPage(pageNum, { forceScale } = {}) {
    const token = sessionToken;
    const meta = pages[pageNum - 1];
    if (!meta || !doc) return;
    if (!forceScale) applyPageSize(meta);
    const scale = forceScale || meta.targetScale;
    const totalRotation = (meta.nativeRotation + extraRotation) % 360;

    if (
      meta.renderedScale &&
      Math.abs(meta.renderedScale - scale) < 0.01 &&
      meta.renderedRotation === totalRotation &&
      meta.canvasEl
    ) {
      meta.lastUsed = ++useCounter;
      return;
    }
    if (
      meta.renderPromise &&
      Math.abs((meta.pendingScale || 0) - scale) < 0.01 &&
      meta.pendingRotation === totalRotation
    ) {
      return meta.renderPromise;
    }

    cancelPageTasks(meta);
    meta.pendingScale = scale;
    meta.pendingRotation = totalRotation;

    const task = (async () => {
      const pdf = await getPdfLib();
      if (token !== sessionToken || !doc) return;

      const page = meta.pdfPage || (await doc.getPage(pageNum));
      if (token !== sessionToken || !doc) return;
      meta.pdfPage = page;

      const viewport = page.getViewport({ scale, rotation: totalRotation });
      const basePixels = Math.max(1, viewport.width * viewport.height);
      const maxDpr = Math.sqrt(MAX_CANVAS_PIXELS / basePixels);
      const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2.5, maxDpr));

      const canvas = document.createElement("canvas");
      canvas.className = "pdf-canvas";
      canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
      canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;

      const renderTask = page.render({
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
      });
      meta.renderTask = renderTask;

      const textContent = meta.textContent || (await page.getTextContent());
      if (token !== sessionToken || !doc) return;

      const textLayerDiv = document.createElement("div");
      textLayerDiv.className = "textLayer";
      const textTask = new pdf.TextLayer({
        textContentSource: textContent,
        container: textLayerDiv,
        viewport
      });
      meta.textTask = textTask;

      try {
        await Promise.all([renderTask.promise, textTask.render()]);
      } catch (err) {
        if (err?.name === "RenderingCancelledException" || err?.name === "AbortException") return;
        throw err;
      }

      if (token !== sessionToken || !doc || meta.renderTask !== renderTask) return;

      textTask.textDivs.forEach((div, idx) => {
        div.dataset.itemIndex = String(idx);
      });

      if (meta.canvasEl) {
        meta.canvasEl.width = 0;
        meta.canvasEl.height = 0;
        meta.canvasEl.remove();
      }
      meta.el.prepend(canvas);
      meta.canvasEl = canvas;

      meta.textLayerEl.replaceWith(textLayerDiv);
      meta.textLayerEl = textLayerDiv;
      meta.textDivs = textTask.textDivs;
      meta.renderedScale = scale;
      meta.renderedRotation = totalRotation;
      meta.renderTask = null;
      meta.textTask = null;
      meta.lastUsed = ++useCounter;
      meta.el.dataset.rendered = "true";

      editor.renderPageAnnotations(meta);
      if (activeSentence?.pageNum === pageNum) {
        redrawActiveMarks();
      }
      enforceRenderBudget();
    })();

    meta.renderPromise = task.finally(() => {
      if (meta.renderPromise === task) meta.renderPromise = null;
    });
    return meta.renderPromise;
  }

  async function renderThumbnail(pageNum, thumbBtn) {
    const token = sessionToken;
    if (!doc || !thumbBtn || thumbBtn.dataset.thumbRendered === "true") return;
    thumbBtn.dataset.thumbRendered = "loading";
    try {
      const meta = pages[pageNum - 1];
      if (!meta) return;
      const page = meta.pdfPage || (await doc.getPage(pageNum));
      if (token !== sessionToken || !doc) return;
      const totalRot = (meta.nativeRotation + extraRotation) % 360;
      const baseVp = page.getViewport({ scale: 1, rotation: totalRot });
      const thumbScale = Math.min(0.4, 148 / Math.max(1, baseVp.width));
      const vp = page.getViewport({ scale: thumbScale, rotation: totalRot });
      const canvas = thumbBtn.querySelector("canvas");
      if (!canvas) return;
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      if (token === sessionToken) thumbBtn.dataset.thumbRendered = "true";
    } catch {
      if (thumbBtn.dataset.thumbRendered === "loading") thumbBtn.dataset.thumbRendered = "false";
    }
  }

  function buildThumbnails() {
    thumbObserver?.disconnect();
    thumbsPanel.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const meta of pages) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pdf-thumb" + (meta.pageNum === currentPageNum ? " active" : "");
      btn.dataset.page = String(meta.pageNum);
      btn.dataset.thumbRendered = "false";
      const thumbCanvas = document.createElement("canvas");
      thumbCanvas.width = 120;
      thumbCanvas.height = 156;
      const thumbLabel = document.createElement("span");
      thumbLabel.textContent = String(meta.pageNum);
      btn.replaceChildren(thumbCanvas, thumbLabel);
      btn.onclick = () => jumpToPage(meta.pageNum);
      frag.append(btn);
    }
    thumbsPanel.append(frag);

    thumbObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const btn = entry.target;
            renderThumbnail(Number(btn.dataset.page), btn);
          }
        }
      },
      { root: thumbsPanel, rootMargin: "200px 0px" }
    );
    thumbsPanel.querySelectorAll(".pdf-thumb").forEach(btn => thumbObserver.observe(btn));
  }

  async function resolveDestPage(dest) {
    if (!doc || !dest) return null;
    try {
      const resolved = typeof dest === "string" ? await doc.getDestination(dest) : dest;
      if (!Array.isArray(resolved) || !resolved[0]) return null;
      const ref = resolved[0];
      if (typeof ref === "number") return ref + 1;
      const idx = await doc.getPageIndex(ref);
      return idx + 1;
    } catch {
      return null;
    }
  }

  async function loadOutline() {
    const token = sessionToken;
    outlineLoaded = true;
    outlinePanel.replaceChildren();
    if (!doc) return;
    try {
      const outline = await doc.getOutline();
      if (token !== sessionToken || !doc) return;
      if (!outline || !outline.length) {
        outlinePanel.innerHTML = '<p class="pdf-empty">No table of contents</p>';
        return;
      }

      const buildList = async items => {
        const ul = document.createElement("ul");
        ul.className = "pdf-outline-list";
        for (const item of items) {
          const li = document.createElement("li");
          const pageNum = await resolveDestPage(item.dest);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "pdf-outline-item";
          btn.textContent = item.title || "Untitled";
          if (pageNum) {
            const badge = document.createElement("small");
            badge.textContent = String(pageNum);
            btn.append(badge);
            btn.onclick = () => jumpToPage(pageNum);
          } else {
            btn.disabled = true;
          }
          li.append(btn);
          if (item.items?.length) {
            li.append(await buildList(item.items));
          }
          ul.append(li);
        }
        return ul;
      };

      const tree = await buildList(outline);
      if (token === sessionToken) outlinePanel.replaceChildren(tree);
    } catch {
      if (token === sessionToken) {
        outlinePanel.innerHTML = '<p class="pdf-empty">No table of contents</p>';
      }
    }
  }

  function getPageRotationsMap() {
    const map = {};
    if (extraRotation) {
      for (const meta of pages) map[meta.pageNum] = extraRotation;
    }
    return map;
  }

  async function exportAnnotatedPdf() {
    if (!originalBytes) throw new Error("No PDF loaded");
    return await exportAnnotatedPdfBytes(originalBytes, editor.getState(getPageRotationsMap()));
  }

  async function saveAnnotatedPdf() {
    if (!originalBytes) return;
    saveBtn.disabled = true;
    try {
      const snapshotAtStart = snapshot();
      const token = sessionToken;
      const outBytes = await exportAnnotatedPdf();
      if (sessionToken !== token) return;
      const blob = new Blob([outBytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = sanitizeFilename(docTitle);
      document.body.append(a);
      a.click();
      savedSnapshot = snapshotAtStart;
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function printDocument() {
    if (!doc || !pages.length) return;
    printing = true;
    printBtn.disabled = true;
    try {
      // Ensure every page is rendered before opening print dialog
      for (const meta of pages) {
        await renderPage(meta.pageNum);
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const cleanup = () => {
        printing = false;
        printBtn.disabled = false;
        enforceRenderBudget();
      };
      window.addEventListener("afterprint", cleanup, { once: true });
      window.print();
      setTimeout(cleanup, 1500);
    } catch {
      printing = false;
      printBtn.disabled = false;
    }
  }

  function clearPageMarks(meta) {
    meta?.highlightsEl.replaceChildren();
  }

  function paintMarks(meta, ranges, className) {
    if (!meta || !ranges.length) return [];
    const pageRect = meta.el.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return [];
    const rawRects = [];
    for (const range of ranges) {
      for (const r of range.getClientRects()) rawRects.push(r);
    }
    const boxes = mergeLineRects(rawRects, pageRect);
    const frag = document.createDocumentFragment();
    for (const b of boxes) {
      const mark = document.createElement("div");
      mark.className = "pdf-mark " + className;
      mark.style.left = Math.max(0, b.left - 1) + "px";
      mark.style.top = Math.max(0, b.top - 1) + "px";
      mark.style.width = b.right - b.left + 2 + "px";
      mark.style.height = b.bottom - b.top + 2 + "px";
      frag.append(mark);
    }
    meta.highlightsEl.append(frag);
    return boxes.map(b => ({
      top: pageRect.top + b.top,
      bottom: pageRect.top + b.bottom,
      left: pageRect.left + b.left,
      right: pageRect.left + b.right
    }));
  }

  function redrawActiveMarks({ scroll = false } = {}) {
    for (const p of pages) clearPageMarks(p);
    CSS.highlights.delete("lilt-sentence");
    CSS.highlights.delete("lilt-word");
    if (!activeSentence) return null;

    const meta = pages[activeSentence.pageNum - 1];
    if (!meta || !meta.textDivs.length) return null;

    const sentenceRanges = mapTextRangeToDomRanges(
      activeSentence,
      0,
      activeSentence.text.length,
      meta.textDivs
    );
    if (sentenceRanges.length) {
      const sh = new Highlight(...sentenceRanges);
      sh.priority = 1;
      CSS.highlights.set("lilt-sentence", sh);
    }
    const sentenceRects = paintMarks(meta, sentenceRanges, "pdf-mark-sentence");

    let wordRects = [];
    if (activeWord) {
      const wordRanges = mapTextRangeToDomRanges(
        activeSentence,
        activeWord.start,
        activeWord.stop,
        meta.textDivs
      );
      if (wordRanges.length) {
        const wh = new Highlight(...wordRanges);
        wh.priority = 2;
        CSS.highlights.set("lilt-word", wh);
      }
      wordRects = paintMarks(meta, wordRanges, "pdf-mark-word");
    }

    if (scroll && sentenceRects.length) {
      scrollRectIntoComfortZone(sentenceRects[0], true);
    }
    return wordRects[0] || sentenceRects[0] || null;
  }

  function scrollRectIntoComfortZone(rect, center = false) {
    if (!rect) return;
    const headerH = (document.querySelector("header")?.offsetHeight || 56) + 12;
    const footerEl = document.querySelector("footer");
    const footerH = footerEl ? footerEl.offsetHeight + 48 : 130;
    const outside = rect.top < headerH || rect.bottom > window.innerHeight - footerH;
    if (outside) {
      const targetY = center ? window.innerHeight * 0.36 : window.innerHeight * 0.38;
      window.scrollBy(0, rect.top - targetY);
    }
  }

  function findMostVisiblePage() {
    if (!visiblePages.size) return;
    const mid = window.innerHeight * 0.35;
    let best = null;
    let bestDist = Infinity;
    for (const num of visiblePages) {
      const meta = pages[num - 1];
      if (!meta) continue;
      const r = meta.el.getBoundingClientRect();
      const center = (r.top + r.bottom) / 2;
      const dist = Math.abs(center - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = num;
      }
    }
    if (best) updatePageBadge(best);
  }

  function setupObservers() {
    intersectionObserver?.disconnect();
    resizeObserver?.disconnect();
    visiblePages.clear();

    intersectionObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const num = Number(entry.target.dataset.page);
          if (entry.isIntersecting) {
            visiblePages.add(num);
            renderPage(num).catch(() => {});
          } else {
            visiblePages.delete(num);
          }
        }
        findMostVisiblePage();
      },
      { rootMargin: "600px 0px" }
    );

    for (const meta of pages) intersectionObserver.observe(meta.el);

    resizeObserver = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => rescaleAllPages(), 120);
    });
    resizeObserver.observe(container);
  }

  function findSentenceAt(parts, pageNum, itemIndex, domOffset) {
    let bestFallback = null;
    let bestDist = Infinity;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.pageNum !== pageNum || !part.runs) continue;
      for (const run of part.runs) {
        if (run.itemIndex !== itemIndex) continue;
        if (domOffset >= run.start && domOffset < run.end) {
          return { sentenceIndex: i, textOffset: run.textStart + (domOffset - run.start) };
        }
        const dist = domOffset < run.start ? run.start - domOffset : domOffset - run.end + 0.5;
        if (dist < bestDist) {
          bestDist = dist;
          bestFallback = {
            sentenceIndex: i,
            textOffset: domOffset < run.start ? run.textStart : run.textEnd
          };
        }
      }
    }
    if (bestFallback) return bestFallback;

    let nearest = null;
    let nearestItemDist = Infinity;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.pageNum !== pageNum || !part.runs?.length) continue;
      for (const run of part.runs) {
        const d = Math.abs(run.itemIndex - itemIndex);
        if (d < nearestItemDist) {
          nearestItemDist = d;
          nearest = { sentenceIndex: i, textOffset: 0 };
        }
      }
    }
    return nearest;
  }

  function resolveDomPosition(parts, node, offset) {
    if (!node) return null;
    let span = null;
    let domOffset = offset;

    if (node.nodeType === Node.TEXT_NODE) {
      span = node.parentElement?.closest?.(".textLayer span[data-item-index]");
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      span = node.closest?.(".textLayer span[data-item-index]");
      if (!span && node.closest?.(".textLayer")) {
        const child = node.childNodes[offset] || node.childNodes[Math.max(0, offset - 1)];
        span =
          child?.nodeType === Node.ELEMENT_NODE
            ? child.closest?.("span[data-item-index]") || child.querySelector?.("span[data-item-index]")
            : child?.parentElement?.closest?.("span[data-item-index]");
        domOffset = 0;
      }
    }

    if (!span) return null;
    const pageEl = span.closest(".pdf-page");
    if (!pageEl) return null;
    const pageNum = Number(pageEl.dataset.page);
    const itemIndex = Number(span.dataset.itemIndex);
    if (!Number.isFinite(pageNum) || !Number.isFinite(itemIndex)) return null;
    return findSentenceAt(parts, pageNum, itemIndex, domOffset);
  }

  function destroy() {
    sessionToken++;
    clearTimeout(resizeTimer);
    intersectionObserver?.disconnect();
    intersectionObserver = null;
    thumbObserver?.disconnect();
    thumbObserver = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    visiblePages.clear();
    activeSentence = null;
    activeWord = null;
    extraRotation = 0;
    spreadMode = false;
    printing = false;
    outlineLoaded = false;
    originalBytes = null;
    savedSnapshot = undefined;
    spreadBtn.setAttribute("aria-pressed", "false");
    pagesEl.dataset.layout = "single";
    sidebarEl.hidden = true;
    sidebarToggleBtn.setAttribute("aria-expanded", "false");
    thumbsPanel.replaceChildren();
    outlinePanel.replaceChildren();
    closeAllPopovers();
    editor.clear();
    CSS.highlights.delete("lilt-sentence");
    CSS.highlights.delete("lilt-word");
    for (const meta of pages) evictPage(meta);
    pages = [];
    pagesEl.replaceChildren();
    const oldDoc = doc;
    doc = null;
    oldDoc?.destroy().catch(() => {});
  }

  const api = {
    get isLoaded() {
      return Boolean(doc && pages.length);
    },

    getActiveTool() {
      return editor.tool;
    },

    hasUnsavedEdits: () => Boolean(originalBytes && savedSnapshot && snapshot() !== savedSnapshot),
    exportAnnotatedPdf,

    getEditorState() {
      return editor.getState(getPageRotationsMap());
    },

    async load(bytes, title, { onProgress, segmenter }) {
      destroy();
      const token = ++sessionToken;
      zoomMode = "fit-width";
      customScale = 1;
      extraRotation = 0;
      currentPageNum = 1;
      docTitle = title || "PDF";

      const pdf = await getPdfLib();
      if (token !== sessionToken) return null;

      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      // Clone BEFORE PDF.js transfers/detaches `data` into its worker
      originalBytes = data.slice();

      const loadedDoc = await pdf.getDocument({
        data,
        isEvalSupported: false,
        useSystemFonts: true
      }).promise;

      if (token !== sessionToken) {
        loadedDoc.destroy().catch(() => {});
        return null;
      }

      doc = loadedDoc;
      pageInputEl.max = String(loadedDoc.numPages);
      const allSentences = [];
      const allBlocks = [];
      const pageMetas = [];
      let blankPages = 0;
      const keepTextContent = loadedDoc.numPages <= 30;

      for (let i = 1; i <= loadedDoc.numPages; i++) {
        if (token !== sessionToken) {
          destroy();
          return null;
        }
        onProgress?.(i, loadedDoc.numPages);
        const page = await loadedDoc.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        const textContent = await page.getTextContent();
        const { sentences, blocks } = extractPageSentences(i, textContent, segmenter);
        if (!keepTextContent) page.cleanup();

        if (sentences.length) {
          const blockOffset = allBlocks.length;
          for (const s of sentences) {
            s.blockIndex += blockOffset;
            allSentences.push(s);
          }
          allBlocks.push(...blocks);
        } else {
          blankPages++;
        }

        const pageEl = document.createElement("div");
        pageEl.className = "pdf-page";
        pageEl.dataset.page = String(i);
        pageEl.dataset.rendered = "false";

        const highlightsEl = document.createElement("div");
        highlightsEl.className = "pdf-highlights";
        highlightsEl.setAttribute("aria-hidden", "true");

        const textLayerEl = document.createElement("div");
        textLayerEl.className = "textLayer";

        pageEl.append(highlightsEl, textLayerEl);

        const meta = {
          pageNum: i,
          origWidth: vp.width,
          origHeight: vp.height,
          baseWidth: vp.width,
          baseHeight: vp.height,
          nativeRotation: vp.rotation || 0,
          el: pageEl,
          highlightsEl,
          textLayerEl,
          annotationsEl: null,
          inkSvgEl: null,
          widgetsEl: null,
          canvasEl: null,
          textDivs: [],
          textContent: keepTextContent ? textContent : null,
          pdfPage: null,
          renderedScale: 0,
          renderedRotation: vp.rotation || 0,
          targetScale: 0,
          renderTask: null,
          textTask: null,
          renderPromise: null,
          lastUsed: 0
        };
        editor.attachPage(meta);
        pageMetas.push(meta);
      }

      if (token !== sessionToken) return null;

      if (!allSentences.length) {
        destroy();
        return { sentences: [], blocks: [], numPages: loadedDoc.numPages, blankPages };
      }

      pages = pageMetas;
      const frag = document.createDocumentFragment();
      for (const meta of pages) {
        applyPageSize(meta);
        frag.append(meta.el);
      }
      pagesEl.replaceChildren(frag);
      updateZoomUI(pages[0]?.targetScale || 1);
      updatePageBadge(1);
      buildThumbnails();
      savedSnapshot = snapshot();
      setupObservers();

      return { sentences: allSentences, blocks: allBlocks, numPages: loadedDoc.numPages, blankPages };
    },

    async setActiveSentence(sentence, { scroll = true } = {}) {
      activeSentence = sentence;
      activeWord = null;
      if (!sentence || !pages.length) {
        redrawActiveMarks();
        return;
      }
      const meta = pages[sentence.pageNum - 1];
      if (!meta) return;
      updatePageBadge(sentence.pageNum);

      if (!meta.renderedScale && scroll) {
        const r = meta.el.getBoundingClientRect();
        if (r.top > window.innerHeight || r.bottom < 0) {
          meta.el.scrollIntoView({ block: "start" });
        }
      }

      await renderPage(sentence.pageNum);
      if (activeSentence === sentence) {
        redrawActiveMarks({ scroll });
      }
      if (sentence.pageNum < pages.length) {
        renderPage(sentence.pageNum + 1).catch(() => {});
      }
    },

    setActiveWord(sentence, start, stop) {
      if (!sentence || activeSentence !== sentence) return null;
      activeWord = { start, stop };
      const meta = pages[sentence.pageNum - 1];
      if (!meta || !meta.textDivs.length) return null;

      meta.highlightsEl.querySelectorAll(".pdf-mark-word").forEach(el => el.remove());
      CSS.highlights.delete("lilt-word");

      const wordRanges = mapTextRangeToDomRanges(sentence, start, stop, meta.textDivs);
      if (wordRanges.length) {
        const wh = new Highlight(...wordRanges);
        wh.priority = 2;
        CSS.highlights.set("lilt-word", wh);
      }
      const rects = paintMarks(meta, wordRanges, "pdf-mark-word");
      return rects[0] || null;
    },

    clearWordHighlight() {
      activeWord = null;
      CSS.highlights.delete("lilt-word");
      for (const p of pages) {
        p.highlightsEl.querySelectorAll(".pdf-mark-word").forEach(el => el.remove());
      }
    },

    clearHighlights() {
      activeSentence = null;
      activeWord = null;
      CSS.highlights.delete("lilt-sentence");
      CSS.highlights.delete("lilt-word");
      for (const p of pages) clearPageMarks(p);
    },

    resolveClick(event, parts) {
      if (editor.tool !== "select") return null;
      if (!event.target.closest("#pdf-pages .textLayer")) return null;
      if (document.caretPositionFromPoint && (event.clientX || event.clientY)) {
        const pos = document.caretPositionFromPoint(event.clientX, event.clientY);
        if (pos?.offsetNode) {
          const hit = resolveDomPosition(parts, pos.offsetNode, pos.offset);
          if (hit) return hit;
        }
      }
      const span = event.target.closest(".textLayer span[data-item-index]");
      if (span) return resolveDomPosition(parts, span, 0);
      return null;
    },

    resolveSelection(selection, parts) {
      if (editor.tool !== "select") return null;
      if (!selection?.rangeCount || selection.isCollapsed) return null;
      const range = selection.getRangeAt(0);
      const hit = resolveDomPosition(parts, range.startContainer, range.startOffset);
      if (hit) return hit;

      const root =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
      const containerEl = root?.closest?.("#pdf-pages") || (root?.querySelector?.("#pdf-pages") ? pagesEl : null);
      if (!containerEl) return null;
      const spans = containerEl.querySelectorAll(".textLayer span[data-item-index]");
      for (const span of spans) {
        if (range.intersectsNode(span)) {
          return resolveDomPosition(parts, span, 0);
        }
      }
      return null;
    },

    refreshLayout() {
      if (!pages.length) return;
      rescaleAllPages();
      if (activeSentence) {
        renderPage(activeSentence.pageNum)
          .then(() => redrawActiveMarks({ scroll: true }))
          .catch(() => {});
      }
    },

    destroy
  };

  return api;
}
