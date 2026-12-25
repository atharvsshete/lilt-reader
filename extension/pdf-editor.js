// PDF annotation, editing, undo/redo, and offline pdf-lib export engine.

export const HIGHLIGHT_COLORS = [
  { name: "Yellow", value: "#ffeb3b" },
  { name: "Green", value: "#81c784" },
  { name: "Cyan", value: "#4dd0e1" },
  { name: "Pink", value: "#f48fb1" },
  { name: "Orange", value: "#ffb74d" }
];

export const INK_COLORS = [
  { name: "Black", value: "#111827" },
  { name: "Blue", value: "#1d4ed8" },
  { name: "Red", value: "#dc2626" },
  { name: "Green", value: "#15803d" },
  { name: "Purple", value: "#7c3aed" }
];

export const INK_WIDTHS = [2, 4, 7, 11];
export const TEXT_SIZES = [12, 16, 20, 28];

let pdfLibModulePromise = null;
async function getPdfLibModule() {
  if (!pdfLibModulePromise) {
    pdfLibModulePromise = import("./vendor/pdf-lib.esm.min.js");
  }
  return pdfLibModulePromise;
}

export function normToVisual(u, v, extraRotation = 0) {
  const rot = ((extraRotation % 360) + 360) % 360;
  if (rot === 90) return { x: 1 - v, y: u };
  if (rot === 180) return { x: 1 - u, y: 1 - v };
  if (rot === 270) return { x: v, y: 1 - u };
  return { x: u, y: v };
}

export function visualToNorm(x, y, extraRotation = 0) {
  const rot = ((extraRotation % 360) + 360) % 360;
  if (rot === 90) return { u: y, v: 1 - x };
  if (rot === 180) return { u: 1 - x, v: 1 - y };
  if (rot === 270) return { u: 1 - y, v: x };
  return { u: x, v: y };
}

export function normRectToVisual(rect, extraRotation = 0) {
  const p1 = normToVisual(rect.u1, rect.v1, extraRotation);
  const p2 = normToVisual(rect.u2, rect.v2, extraRotation);
  return {
    x1: Math.min(p1.x, p2.x),
    y1: Math.min(p1.y, p2.y),
    x2: Math.max(p1.x, p2.x),
    y2: Math.max(p1.y, p2.y)
  };
}

export function visualRectToNorm(x1, y1, x2, y2, extraRotation = 0) {
  const p1 = visualToNorm(x1, y1, extraRotation);
  const p2 = visualToNorm(x2, y2, extraRotation);
  return {
    u1: clamp01(Math.min(p1.u, p2.u)),
    v1: clamp01(Math.min(p1.v, p2.v)),
    u2: clamp01(Math.max(p1.u, p2.u)),
    v2: clamp01(Math.max(p1.v, p2.v))
  };
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function hexToRgbTuple(hex) {
  const clean = String(hex || "#111827").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [0.07, 0.09, 0.15];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function visualNormToPdfPoint(u, v, mediaW, mediaH, nativeRotation = 0) {
  const rot = ((nativeRotation % 360) + 360) % 360;
  if (rot === 90) return { x: v * mediaW, y: u * mediaH };
  if (rot === 180) return { x: (1 - u) * mediaW, y: v * mediaH };
  if (rot === 270) return { x: (1 - v) * mediaW, y: (1 - u) * mediaH };
  return { x: u * mediaW, y: (1 - v) * mediaH };
}

/**
 * Pure offline PDF export function using bundled pdf-lib.
 * Works in both Firefox extension ESM and Node ESM verification scripts.
 */
export async function exportAnnotatedPdfBytes(originalBytes, state = {}) {
  const { PDFDocument, StandardFonts, rgb, degrees, LineCapStyle, PDFName, PDFString, PDFHexString, PDFArray } =
    await getPdfLibModule();

  const srcBytes = originalBytes instanceof Uint8Array ? originalBytes : new Uint8Array(originalBytes);
  const pdfDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const highlights = state.highlights || [];
  const strokes = state.strokes || [];
  const textBoxes = state.textBoxes || [];
  const comments = state.comments || [];
  const pageRotations = state.pageRotations || {};

  const numPages = pdfDoc.getPageCount();
  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const page = pdfDoc.getPage(pageNum - 1);
    const { width: mediaW, height: mediaH } = page.getSize();
    const nativeRot = ((page.getRotation().angle || 0) % 360 + 360) % 360;
    const extraRot =
      typeof pageRotations.get === "function"
        ? (pageRotations.get(pageNum) || 0)
        : (pageRotations[pageNum] || 0);

    if (extraRot) {
      page.setRotation(degrees((nativeRot + extraRot) % 360));
    }

    // 1. User highlights
    for (const hl of highlights) {
      if (hl.pageNum !== pageNum || !hl.rects?.length) continue;
      const [r, g, b] = hexToRgbTuple(hl.color);
      for (const rect of hl.rects) {
        const p1 = visualNormToPdfPoint(rect.u1, rect.v1, mediaW, mediaH, nativeRot);
        const p2 = visualNormToPdfPoint(rect.u2, rect.v2, mediaW, mediaH, nativeRot);
        const x = Math.min(p1.x, p2.x);
        const y = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = Math.abs(p2.y - p1.y);
        if (w < 0.2 || h < 0.2) continue;
        page.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          color: rgb(r, g, b),
          opacity: 0.36
        });
      }
    }

    // 2. Freehand ink strokes
    for (const stroke of strokes) {
      if (stroke.pageNum !== pageNum || !stroke.points?.length) continue;
      const [r, g, b] = hexToRgbTuple(stroke.color);
      const thickness = Math.max(0.75, (stroke.width || 3) * (mediaW / 612) * 0.75);
      const pts = stroke.points.map(pt => visualNormToPdfPoint(pt.u, pt.v, mediaW, mediaH, nativeRot));
      if (pts.length === 1) {
        page.drawCircle({
          x: pts[0].x,
          y: pts[0].y,
          size: thickness * 0.55,
          color: rgb(r, g, b)
        });
      } else {
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({
            start: pts[i - 1],
            end: pts[i],
            thickness,
            color: rgb(r, g, b),
            opacity: 0.94,
            lineCap: LineCapStyle.Round
          });
        }
      }
    }

    // 3. Added text boxes
    for (const box of textBoxes) {
      if (box.pageNum !== pageNum) continue;
      const content = String(box.text || "").replace(/\t/g,"    ").trimEnd();
      if (!content) continue;
      const [r, g, b] = hexToRgbTuple(box.color);
      const size = Math.max(8, Math.min(72, (box.fontSize || 16) * 0.85));
      const lineHeight = size * 1.25;
      const origin = visualNormToPdfPoint(box.u, box.v, mediaW, mediaH, nativeRot);
      const boxRot = ((box.rotation || 0) % 360 + 360) % 360;
      const pdfAngle = ((-nativeRot - boxRot) % 360 + 360) % 360;
      const rad = (pdfAngle * Math.PI) / 180;
      // Downward vector in PDF space for subsequent lines
      const downX = Math.sin(rad);
      const downY = -Math.cos(rad);
      const lines = content.split(/\r?\n/);

      for (const [idx, line] of lines.entries()) {
        if (!line) continue;
        const offset = size * 0.9 + idx * lineHeight;
        // Preserve scripts outside Helvetica's encoding using Firefox font shaping.
        if (!Array.from(line).every(c => helvetica.getCharacterSet().includes(c.codePointAt(0)))) {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          const font = (size * 3) + "px sans-serif";
          ctx.font = font;
          canvas.width = Math.ceil(ctx.measureText(line).width) + 18;
          canvas.height = Math.ceil(size * 6);
          if (canvas.width > 16384) throw Error("Split the long text annotation across lines.");
          ctx.font = font;
          ctx.fillStyle = box.color;
          ctx.fillText(line, 9, size * 4);
          const image = await pdfDoc.embedPng(canvas.toDataURL());
          page.drawImage(image, {
            x: origin.x + downX * (offset + size * 2/3) - 3 * Math.cos(rad),
            y: origin.y + downY * (offset + size * 2/3) - 3 * Math.sin(rad),
            width: canvas.width / 3, height: canvas.height / 3, rotate: degrees(pdfAngle)
          });
          continue;
        }
        page.drawText(line, {
          x: origin.x + downX * offset,
          y: origin.y + downY * offset,
          size,
          font: helvetica,
          color: rgb(r, g, b),
          rotate: degrees(pdfAngle)
        });
      }
    }

    // 4. Sticky note comments (standard PDF /Text annotation + subtle visual marker)
    const pageComments = comments.filter(c => c.pageNum === pageNum);
    if (pageComments.length) {
      let annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
      if (!annots) {
        annots = pdfDoc.context.obj([]);
        page.node.set(PDFName.of("Annots"), annots);
      }

      for (const comment of pageComments) {
        const pt = visualNormToPdfPoint(comment.u, comment.v, mediaW, mediaH, nativeRot);
        const markerSize = 14;
        const rect = [
          Math.max(0, pt.x - markerSize / 2),
          Math.max(0, pt.y - markerSize / 2),
          Math.min(mediaW, pt.x + markerSize / 2),
          Math.min(mediaH, pt.y + markerSize / 2)
        ];

        // Visual note badge so any viewer without /Annot UI still shows it
        page.drawRectangle({
          x: rect[0],
          y: rect[1],
          width: rect[2] - rect[0],
          height: rect[3] - rect[1],
          color: rgb(0.99, 0.85, 0.34),
          borderColor: rgb(0.76, 0.52, 0.06),
          borderWidth: 1,
          opacity: 0.92
        });
        page.drawLine({
          start: { x: rect[0] + 3, y: rect[1] + 9 },
          end: { x: rect[2] - 3, y: rect[1] + 9 },
          thickness: 1,
          color: rgb(0.45, 0.28, 0.04)
        });
        page.drawLine({
          start: { x: rect[0] + 3, y: rect[1] + 5 },
          end: { x: rect[2] - 5, y: rect[1] + 5 },
          thickness: 1,
          color: rgb(0.45, 0.28, 0.04)
        });

        // Standard PDF /Text sticky note annotation
        const annotDict = pdfDoc.context.obj({
          Type: PDFName.of("Annot"),
          Subtype: PDFName.of("Text"),
          Rect: rect,
          Contents: PDFHexString.fromText(comment.text || "Note"),
          T: PDFString.of("Lilt Reader"),
          Name: PDFName.of("Comment"),
          C: [1, 0.85, 0.34],
          F: 4
        });
        const annotRef = pdfDoc.context.register(annotDict);
        annots.push(annotRef);
      }
    }
  }

  return await pdfDoc.save();
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function mergeSelectionRects(rects, pageRect) {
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

export function createPdfEditor({
  getPages,
  getExtraRotation,
  setAllPagesRotation,
  onToolChange,
  onHistoryChange
}) {
  let tool = "select";
  let highlightColor = HIGHLIGHT_COLORS[0].value;
  let inkColor = INK_COLORS[1].value;
  let inkWidth = 4;
  let textColor = INK_COLORS[0].value;
  let textSize = 16;

  let nextId = 1;
  let highlights = [];
  let strokes = [];
  let textBoxes = [];
  let comments = [];
  let undoStack = [];
  let redoStack = [];
  let openCommentId = null;

  function genId(prefix) {
    return prefix + "-" + nextId++;
  }

  function notifyHistory() {
    onHistoryChange?.({
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0
    });
  }

  function pushCommand(cmd) {
    undoStack.push(cmd);
    redoStack = [];
    notifyHistory();
  }

  function executeCommand(cmd) {
    cmd.redo();
    pushCommand(cmd);
  }

  function undo() {
    const cmd = undoStack.pop();
    if (!cmd) return false;
    cmd.undo();
    redoStack.push(cmd);
    notifyHistory();
    return true;
  }

  function redo() {
    const cmd = redoStack.pop();
    if (!cmd) return false;
    cmd.redo();
    undoStack.push(cmd);
    notifyHistory();
    return true;
  }

  function setTool(nextTool) {
    if (tool === nextTool) return;
    tool = nextTool;
    if (tool !== "comment" && tool !== "select") {
      closeCommentPopover();
    }
    onToolChange?.(tool);
  }

  function closeCommentPopover() {
    if (!openCommentId) return;
    openCommentId = null;
    for (const meta of getPages()) {
      meta.widgetsEl?.querySelectorAll(".pdf-comment-popover").forEach(el => el.remove());
    }
  }

  function buildStrokePathD(points, extraRotation) {
    if (!points.length) return "";
    const mapped = points.map(pt => {
      const v = normToVisual(pt.u, pt.v, extraRotation);
      return [Math.round(v.x * 10000) / 10, Math.round(v.y * 10000) / 10];
    });
    if (mapped.length === 1) {
      const [x, y] = mapped[0];
      return `M ${x} ${y} L ${x + 0.1} ${y + 0.1}`;
    }
    let d = `M ${mapped[0][0]} ${mapped[0][1]}`;
    for (let i = 1; i < mapped.length; i++) {
      d += ` L ${mapped[i][0]} ${mapped[i][1]}`;
    }
    return d;
  }

  function renderPageAnnotations(meta) {
    if (!meta || !meta.annotationsEl || !meta.inkSvgEl || !meta.widgetsEl) return;
    const pageNum = meta.pageNum;
    const extraRot = getExtraRotation(pageNum);
    const scale = meta.targetScale || 1;

    // 1. Render user highlights
    const hlFrag = document.createDocumentFragment();
    for (const hl of highlights) {
      if (hl.pageNum !== pageNum) continue;
      for (const rect of hl.rects) {
        const vr = normRectToVisual(rect, extraRot);
        const div = document.createElement("div");
        div.className = "pdf-user-highlight";
        div.dataset.id = hl.id;
        div.style.left = vr.x1 * 100 + "%";
        div.style.top = vr.y1 * 100 + "%";
        div.style.width = Math.max(0.3, (vr.x2 - vr.x1) * 100) + "%";
        div.style.height = Math.max(0.3, (vr.y2 - vr.y1) * 100) + "%";
        div.style.backgroundColor = hl.color;
        hlFrag.append(div);
      }
    }
    meta.annotationsEl.replaceChildren(hlFrag);

    // 2. Render ink strokes in normalized SVG (0..1000)
    const svgNS = "http://www.w3.org/2000/svg";
    const svgFrag = document.createDocumentFragment();
    for (const stroke of strokes) {
      if (stroke.pageNum !== pageNum || !stroke.points.length) continue;
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", buildStrokePathD(stroke.points, extraRot));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", stroke.color);
      path.setAttribute("stroke-width", String(Math.max(1.2, stroke.width * scale)));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      path.dataset.id = stroke.id;
      svgFrag.append(path);
    }
    meta.inkSvgEl.replaceChildren(svgFrag);

    // 3. Render text boxes and comment pins
    const widgetsFrag = document.createDocumentFragment();

    for (const box of textBoxes) {
      if (box.pageNum !== pageNum) continue;
      widgetsFrag.append(createTextBoxElement(box, meta, extraRot, scale));
    }

    for (const comment of comments) {
      if (comment.pageNum !== pageNum) continue;
      widgetsFrag.append(createCommentPinElement(comment, meta, extraRot));
      if (openCommentId === comment.id) {
        widgetsFrag.append(createCommentPopoverElement(comment, meta, extraRot));
      }
    }

    meta.widgetsEl.replaceChildren(widgetsFrag);
  }

  function createTextBoxElement(box, meta, extraRot, scale) {
    const pos = normToVisual(box.u, box.v, extraRot);
    const wrap = document.createElement("div");
    wrap.className = "pdf-textbox";
    wrap.dataset.id = box.id;
    wrap.style.left = pos.x * 100 + "%";
    wrap.style.top = pos.y * 100 + "%";

    const controls = document.createElement("div");
    controls.className = "pdf-textbox-controls";

    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "pdf-textbox-handle";
    handle.title = "Drag to move";
    handle.setAttribute("aria-label", "Move text box");
    handle.textContent = "⋮⋮";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "pdf-textbox-delete";
    delBtn.title = "Delete text box";
    delBtn.setAttribute("aria-label", "Delete text box");
    delBtn.textContent = "×";

    controls.append(handle, delBtn);

    const textarea = document.createElement("textarea");
    textarea.className = "pdf-textbox-input";
    textarea.value = box.text;
    textarea.placeholder = "Type text…";
    textarea.rows = 1;
    textarea.style.color = box.color;
    textarea.style.fontSize = Math.max(10, Math.round(box.fontSize * scale)) + "px";

    const autoSize = () => {
      textarea.style.height = "auto";
      textarea.style.height = textarea.scrollHeight + "px";
      const lines = (textarea.value || textarea.placeholder).split("\n");
      const longest = Math.max(8, ...lines.map(l => l.length));
      textarea.style.width = Math.min(36, longest + 2) + "ch";
    };

    let textBeforeFocus = box.text;
    textarea.addEventListener("focus", () => {
      textBeforeFocus = box.text;
      wrap.classList.add("editing");
    });
    textarea.addEventListener("input", () => {
      box.text = textarea.value;
      autoSize();
    });
    textarea.addEventListener("blur", () => {
      wrap.classList.remove("editing");
      const trimmed = textarea.value.trim();
      if (!trimmed && !textBeforeFocus) {
        // Empty newly-placed box: quietly remove
        const idx = textBoxes.indexOf(box);
        if (idx >= 0) {
          textBoxes.splice(idx, 1);
          renderPageAnnotations(meta);
        }
        return;
      }
      if (box.text !== textBeforeFocus) {
        const prevText = textBeforeFocus;
        const nextText = box.text;
        pushCommand({
          undo() {
            box.text = prevText;
            renderPageAnnotations(meta);
          },
          redo() {
            box.text = nextText;
            renderPageAnnotations(meta);
          }
        });
      }
    });

    delBtn.addEventListener("click", e => {
      e.stopPropagation();
      const snapshot = { ...box };
      executeCommand({
        redo() {
          textBoxes = textBoxes.filter(b => b.id !== snapshot.id);
          renderPageAnnotations(meta);
        },
        undo() {
          if (!textBoxes.some(b => b.id === snapshot.id)) textBoxes.push(snapshot);
          renderPageAnnotations(meta);
        }
      });
    });

    // Drag to reposition
    handle.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      const pageRect = meta.el.getBoundingClientRect();
      if (!pageRect.width || !pageRect.height) return;
      const startU = box.u;
      const startV = box.v;
      const startVis = normToVisual(box.u, box.v, getExtraRotation(meta.pageNum));
      const offsetX = e.clientX - (pageRect.left + startVis.x * pageRect.width);
      const offsetY = e.clientY - (pageRect.top + startVis.y * pageRect.height);

      try { handle.setPointerCapture(e.pointerId); } catch {}
      const onMove = ev => {
        const vx = clamp01((ev.clientX - offsetX - pageRect.left) / pageRect.width);
        const vy = clamp01((ev.clientY - offsetY - pageRect.top) / pageRect.height);
        const norm = visualToNorm(vx, vy, getExtraRotation(meta.pageNum));
        box.u = clamp01(norm.u);
        box.v = clamp01(norm.v);
        wrap.style.left = vx * 100 + "%";
        wrap.style.top = vy * 100 + "%";
      };
      const onUp = () => {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
        if (Math.abs(box.u - startU) > 0.001 || Math.abs(box.v - startV) > 0.001) {
          const endU = box.u;
          const endV = box.v;
          pushCommand({
            undo() {
              box.u = startU;
              box.v = startV;
              renderPageAnnotations(meta);
            },
            redo() {
              box.u = endU;
              box.v = endV;
              renderPageAnnotations(meta);
            }
          });
        }
      };
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    });

    wrap.append(controls, textarea);
    queueMicrotask(autoSize);
    return wrap;
  }

  function createCommentPinElement(comment, meta, extraRot) {
    const pos = normToVisual(comment.u, comment.v, extraRot);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pdf-comment-pin" + (openCommentId === comment.id ? " open" : "");
    btn.dataset.id = comment.id;
    btn.style.left = pos.x * 100 + "%";
    btn.style.top = pos.y * 100 + "%";
    btn.title = comment.text ? comment.text.slice(0, 80) : "Comment";
    btn.setAttribute("aria-label", "Comment note");
    btn.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/></svg>';

    btn.addEventListener("click", e => {
      e.stopPropagation();
      openCommentId = openCommentId === comment.id ? null : comment.id;
      for (const p of getPages()) {
        if (p.pageNum === meta.pageNum || p.widgetsEl?.querySelector(".pdf-comment-popover")) {
          renderPageAnnotations(p);
        }
      }
      if (openCommentId === comment.id) {
        meta.widgetsEl.querySelector(".pdf-comment-popover textarea")?.focus();
      }
    });
    return btn;
  }

  function createCommentPopoverElement(comment, meta, extraRot) {
    const pos = normToVisual(comment.u, comment.v, extraRot);
    const pop = document.createElement("div");
    pop.className = "pdf-comment-popover";
    pop.dataset.id = comment.id;
    // Keep popover inside page horizontally
    const alignRight = pos.x > 0.62;
    pop.style.left = alignRight ? "auto" : Math.min(pos.x * 100 + 2.5, 65) + "%";
    pop.style.right = alignRight ? Math.max(2, (1 - pos.x) * 100 + 2.5) + "%" : "auto";
    pop.style.top = Math.min(pos.y * 100 + 2, 72) + "%";

    const head = document.createElement("div");
    head.className = "pdf-comment-head";
    head.innerHTML = "<span>Comment</span>";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pdf-comment-close";
    closeBtn.setAttribute("aria-label", "Close comment");
    closeBtn.textContent = "×";
    head.append(closeBtn);

    const ta = document.createElement("textarea");
    ta.className = "pdf-comment-text";
    ta.placeholder = "Add a note…";
    ta.value = comment.text;
    ta.rows = 3;

    const actions = document.createElement("div");
    actions.className = "pdf-comment-actions";
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "pdf-comment-delete";
    delBtn.textContent = "Delete";
    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "pdf-comment-save";
    doneBtn.textContent = "Done";
    actions.append(delBtn, doneBtn);

    const prevText = comment.text;
    const commitEdit = () => {
      if (ta.value !== prevText) {
        const nextText = ta.value;
        comment.text = nextText;
        pushCommand({
          undo() {
            comment.text = prevText;
            renderPageAnnotations(meta);
          },
          redo() {
            comment.text = nextText;
            renderPageAnnotations(meta);
          }
        });
      }
      openCommentId = null;
      renderPageAnnotations(meta);
    };

    ta.addEventListener("input", () => {
      comment.text = ta.value;
    });
    ta.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        e.stopPropagation();
        commitEdit();
      }
    });
    closeBtn.addEventListener("click", e => {
      e.stopPropagation();
      commitEdit();
    });
    doneBtn.addEventListener("click", e => {
      e.stopPropagation();
      commitEdit();
    });
    delBtn.addEventListener("click", e => {
      e.stopPropagation();
      const snapshot = { ...comment };
      openCommentId = null;
      executeCommand({
        redo() {
          comments = comments.filter(c => c.id !== snapshot.id);
          renderPageAnnotations(meta);
        },
        undo() {
          if (!comments.some(c => c.id === snapshot.id)) comments.push(snapshot);
          renderPageAnnotations(meta);
        }
      });
    });

    pop.addEventListener("click", e => e.stopPropagation());
    pop.addEventListener("pointerdown", e => e.stopPropagation());

    pop.append(head, ta, actions);
    return pop;
  }

  function renderAllAnnotations() {
    for (const meta of getPages()) renderPageAnnotations(meta);
  }

  function eraseAtPoint(meta, clientX, clientY, batch) {
    const pageRect = meta.el.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return;
    const vx = clamp01((clientX - pageRect.left) / pageRect.width);
    const vy = clamp01((clientY - pageRect.top) / pageRect.height);
    const extraRot = getExtraRotation(meta.pageNum);
    const { u, v } = visualToNorm(vx, vy, extraRot);
    const pageNum = meta.pageNum;
    let changed = false;

    // 1. Check highlights
    for (let i = highlights.length - 1; i >= 0; i--) {
      const hl = highlights[i];
      if (hl.pageNum !== pageNum) continue;
      const hit = hl.rects.some(r => u >= r.u1 - 0.008 && u <= r.u2 + 0.008 && v >= r.v1 - 0.008 && v <= r.v2 + 0.008);
      if (hit) {
        batch.highlights.push(hl);
        highlights.splice(i, 1);
        changed = true;
      }
    }

    // 2. Check ink strokes
    const strokeThresh = 0.022;
    for (let i = strokes.length - 1; i >= 0; i--) {
      const st = strokes[i];
      if (st.pageNum !== pageNum) continue;
      let hit = false;
      if (st.points.length === 1) {
        hit = Math.hypot(u - st.points[0].u, v - st.points[0].v) < strokeThresh;
      } else {
        for (let j = 1; j < st.points.length; j++) {
          if (pointToSegmentDist(u, v, st.points[j - 1].u, st.points[j - 1].v, st.points[j].u, st.points[j].v) < strokeThresh) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        batch.strokes.push(st);
        strokes.splice(i, 1);
        changed = true;
      }
    }

    // 3. Check text boxes via rendered DOM bounding boxes
    for (let i = textBoxes.length - 1; i >= 0; i--) {
      const box = textBoxes[i];
      if (box.pageNum !== pageNum) continue;
      const el = meta.widgetsEl.querySelector(`.pdf-textbox[data-id="${box.id}"]`);
      let hit = false;
      if (el) {
        const r = el.getBoundingClientRect();
        hit = clientX >= r.left - 4 && clientX <= r.right + 4 && clientY >= r.top - 4 && clientY <= r.bottom + 4;
      } else {
        hit = Math.hypot(u - box.u, v - box.v) < 0.05;
      }
      if (hit) {
        batch.textBoxes.push(box);
        textBoxes.splice(i, 1);
        changed = true;
      }
    }

    // 4. Check comment pins
    for (let i = comments.length - 1; i >= 0; i--) {
      const c = comments[i];
      if (c.pageNum !== pageNum) continue;
      const el = meta.widgetsEl.querySelector(`.pdf-comment-pin[data-id="${c.id}"]`);
      let hit = false;
      if (el) {
        const r = el.getBoundingClientRect();
        hit = clientX >= r.left - 6 && clientX <= r.right + 6 && clientY >= r.top - 6 && clientY <= r.bottom + 6;
      } else {
        hit = Math.hypot(u - c.u, v - c.v) < 0.035;
      }
      if (hit) {
        batch.comments.push(c);
        comments.splice(i, 1);
        if (openCommentId === c.id) openCommentId = null;
        changed = true;
      }
    }

    if (changed) renderPageAnnotations(meta);
  }

  function attachPage(meta) {
    const pageEl = meta.el;

    const annotationsEl = document.createElement("div");
    annotationsEl.className = "pdf-annotations";
    meta.annotationsEl = annotationsEl;

    const svgNS = "http://www.w3.org/2000/svg";
    const inkSvgEl = document.createElementNS(svgNS, "svg");
    inkSvgEl.setAttribute("class", "pdf-ink-svg");
    inkSvgEl.setAttribute("viewBox", "0 0 1000 1000");
    inkSvgEl.setAttribute("preserveAspectRatio", "none");
    meta.inkSvgEl = inkSvgEl;

    const widgetsEl = document.createElement("div");
    widgetsEl.className = "pdf-widgets";
    meta.widgetsEl = widgetsEl;

    // Insert annotations below textLayer, and ink/widgets above textLayer
    meta.textLayerEl.before(annotationsEl);
    pageEl.append(inkSvgEl, widgetsEl);

    // Highlight drag-region / text-selection / click-to-delete
    let hlDrag = null;
    // Draw state
    let drawState = null;
    // Erase batch state
    let eraseState = null;

    pageEl.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      if (tool !== "erase" && e.target.closest(".pdf-textbox, .pdf-comment-pin, .pdf-comment-popover")) return;

      const pageRect = pageEl.getBoundingClientRect();
      if (!pageRect.width || !pageRect.height) return;

      if (tool === "highlight") {
        hlDrag = {
          startX: e.clientX,
          startY: e.clientY,
          previewEl: null,
          dragged: false
        };
      } else if (tool === "draw") {
        e.preventDefault();
        const vx = clamp01((e.clientX - pageRect.left) / pageRect.width);
        const vy = clamp01((e.clientY - pageRect.top) / pageRect.height);
        const extraRot = getExtraRotation(meta.pageNum);
        const pt = visualToNorm(vx, vy, extraRot);
        const stroke = {
          id: genId("ink"),
          pageNum: meta.pageNum,
          color: inkColor,
          width: inkWidth,
          points: [pt]
        };
        const pathEl = document.createElementNS(svgNS, "path");
        pathEl.setAttribute("fill", "none");
        pathEl.setAttribute("stroke", stroke.color);
        pathEl.setAttribute("stroke-width", String(Math.max(1.2, stroke.width * (meta.targetScale || 1))));
        pathEl.setAttribute("stroke-linecap", "round");
        pathEl.setAttribute("stroke-linejoin", "round");
        pathEl.setAttribute("vector-effect", "non-scaling-stroke");
        pathEl.setAttribute("d", buildStrokePathD(stroke.points, extraRot));
        inkSvgEl.append(pathEl);

        drawState = { stroke, pathEl, pageRect, extraRot, pointerId: e.pointerId };
        try { pageEl.setPointerCapture(e.pointerId); } catch {}
      } else if (tool === "erase") {
        e.preventDefault();
        const batch = { highlights: [], strokes: [], textBoxes: [], comments: [] };
        eraseState = { batch, pointerId: e.pointerId };
        try { pageEl.setPointerCapture(e.pointerId); } catch {}
        eraseAtPoint(meta, e.clientX, e.clientY, batch);
      } else if (tool === "text") {
        e.preventDefault();
        const vx = clamp01((e.clientX - pageRect.left) / pageRect.width);
        const vy = clamp01((e.clientY - pageRect.top) / pageRect.height);
        const extraRot = getExtraRotation(meta.pageNum);
        const { u, v } = visualToNorm(vx, vy, extraRot);
        const box = {
          id: genId("txt"),
          pageNum: meta.pageNum,
          u: clamp01(u),
          v: clamp01(v),
          text: "",
          color: textColor,
          fontSize: textSize,
          rotation: extraRot
        };
        executeCommand({
          redo() {
            if (!textBoxes.some(b => b.id === box.id)) textBoxes.push(box);
            renderPageAnnotations(meta);
          },
          undo() {
            textBoxes = textBoxes.filter(b => b.id !== box.id);
            renderPageAnnotations(meta);
          }
        });
        const input = meta.widgetsEl.querySelector(`.pdf-textbox[data-id="${box.id}"] textarea`);
        input?.focus();
      } else if (tool === "comment") {
        e.preventDefault();
        e.stopPropagation();
        const vx = clamp01((e.clientX - pageRect.left) / pageRect.width);
        const vy = clamp01((e.clientY - pageRect.top) / pageRect.height);
        const extraRot = getExtraRotation(meta.pageNum);
        const { u, v } = visualToNorm(vx, vy, extraRot);
        const comment = {
          id: genId("cmt"),
          pageNum: meta.pageNum,
          u: clamp01(u),
          v: clamp01(v),
          text: ""
        };
        openCommentId = comment.id;
        executeCommand({
          redo() {
            if (!comments.some(c => c.id === comment.id)) comments.push(comment);
            renderPageAnnotations(meta);
          },
          undo() {
            comments = comments.filter(c => c.id !== comment.id);
            if (openCommentId === comment.id) openCommentId = null;
            renderPageAnnotations(meta);
          }
        });
        meta.widgetsEl.querySelector(`.pdf-comment-popover[data-id="${comment.id}"] textarea`)?.focus();
      }
    });

    pageEl.addEventListener("pointermove", e => {
      if (drawState && e.pointerId === drawState.pointerId) {
        const { stroke, pathEl, pageRect, extraRot } = drawState;
        const vx = clamp01((e.clientX - pageRect.left) / pageRect.width);
        const vy = clamp01((e.clientY - pageRect.top) / pageRect.height);
        const pt = visualToNorm(vx, vy, extraRot);
        const last = stroke.points.at(-1);
        if (!last || Math.hypot(pt.u - last.u, pt.v - last.v) >= 0.0025) {
          stroke.points.push(pt);
          pathEl.setAttribute("d", buildStrokePathD(stroke.points, extraRot));
        }
      } else if (eraseState && e.pointerId === eraseState.pointerId) {
        eraseAtPoint(meta, e.clientX, e.clientY, eraseState.batch);
      } else if (hlDrag && tool === "highlight") {
        const sel = window.getSelection();
        const dist = Math.hypot(e.clientX - hlDrag.startX, e.clientY - hlDrag.startY);
        if (dist > 6 && (!sel || sel.isCollapsed)) {
          hlDrag.dragged = true;
          const pageRect = pageEl.getBoundingClientRect();
          if (!hlDrag.previewEl) {
            const prev = document.createElement("div");
            prev.className = "pdf-highlight-preview";
            prev.style.backgroundColor = highlightColor;
            widgetsEl.append(prev);
            hlDrag.previewEl = prev;
          }
          const left = Math.max(0, Math.min(hlDrag.startX, e.clientX) - pageRect.left);
          const top = Math.max(0, Math.min(hlDrag.startY, e.clientY) - pageRect.top);
          const right = Math.min(pageRect.width, Math.max(hlDrag.startX, e.clientX) - pageRect.left);
          const bottom = Math.min(pageRect.height, Math.max(hlDrag.startY, e.clientY) - pageRect.top);
          hlDrag.previewEl.style.left = left + "px";
          hlDrag.previewEl.style.top = top + "px";
          hlDrag.previewEl.style.width = Math.max(1, right - left) + "px";
          hlDrag.previewEl.style.height = Math.max(1, bottom - top) + "px";
        } else if (hlDrag.previewEl && sel && !sel.isCollapsed) {
          hlDrag.previewEl.remove();
          hlDrag.previewEl = null;
          hlDrag.dragged = false;
        }
      }
    });

    const finishPointer = e => {
      if (drawState && e.pointerId === drawState.pointerId) {
        const { stroke } = drawState;
        drawState = null;
        executeCommand({
          redo() {
            if (!strokes.some(s => s.id === stroke.id)) strokes.push(stroke);
            renderPageAnnotations(meta);
          },
          undo() {
            strokes = strokes.filter(s => s.id !== stroke.id);
            renderPageAnnotations(meta);
          }
        });
      } else if (eraseState && e.pointerId === eraseState.pointerId) {
        const { batch } = eraseState;
        eraseState = null;
        const hasAny =
          batch.highlights.length ||
          batch.strokes.length ||
          batch.textBoxes.length ||
          batch.comments.length;
        if (hasAny) {
          pushCommand({
            undo() {
              highlights.push(...batch.highlights);
              strokes.push(...batch.strokes);
              textBoxes.push(...batch.textBoxes);
              comments.push(...batch.comments);
              renderPageAnnotations(meta);
            },
            redo() {
              const hlIds = new Set(batch.highlights.map(x => x.id));
              const stIds = new Set(batch.strokes.map(x => x.id));
              const tbIds = new Set(batch.textBoxes.map(x => x.id));
              const cmIds = new Set(batch.comments.map(x => x.id));
              highlights = highlights.filter(x => !hlIds.has(x.id));
              strokes = strokes.filter(x => !stIds.has(x.id));
              textBoxes = textBoxes.filter(x => !tbIds.has(x.id));
              comments = comments.filter(x => !cmIds.has(x.id));
              renderPageAnnotations(meta);
            }
          });
        }
      } else if (hlDrag && tool === "highlight") {
        const drag = hlDrag;
        hlDrag = null;
        drag.previewEl?.remove();

        const pageRect = pageEl.getBoundingClientRect();
        if (!pageRect.width || !pageRect.height) return;
        const extraRot = getExtraRotation(meta.pageNum);

        const sel = window.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed) {
          const range = sel.getRangeAt(0);
          const rawRects = Array.from(range.getClientRects()).filter(
            r => r.right > pageRect.left && r.left < pageRect.right && r.bottom > pageRect.top && r.top < pageRect.bottom
          );
          const merged = mergeSelectionRects(rawRects, pageRect);
          if (merged.length) {
            const normRects = merged.map(b =>
              visualRectToNorm(
                clamp01(b.left / pageRect.width),
                clamp01(b.top / pageRect.height),
                clamp01(b.right / pageRect.width),
                clamp01(b.bottom / pageRect.height),
                extraRot
              )
            );
            const hl = {
              id: genId("hl"),
              pageNum: meta.pageNum,
              color: highlightColor,
              rects: normRects
            };
            sel.removeAllRanges();
            executeCommand({
              redo() {
                if (!highlights.some(h => h.id === hl.id)) highlights.push(hl);
                renderPageAnnotations(meta);
              },
              undo() {
                highlights = highlights.filter(h => h.id !== hl.id);
                renderPageAnnotations(meta);
              }
            });
            return;
          }
        }

        if (drag.dragged) {
          const x1 = clamp01((Math.min(drag.startX, e.clientX) - pageRect.left) / pageRect.width);
          const y1 = clamp01((Math.min(drag.startY, e.clientY) - pageRect.top) / pageRect.height);
          const x2 = clamp01((Math.max(drag.startX, e.clientX) - pageRect.left) / pageRect.width);
          const y2 = clamp01((Math.max(drag.startY, e.clientY) - pageRect.top) / pageRect.height);
          if (x2 - x1 > 0.005 && y2 - y1 > 0.005) {
            const hl = {
              id: genId("hl"),
              pageNum: meta.pageNum,
              color: highlightColor,
              rects: [visualRectToNorm(x1, y1, x2, y2, extraRot)]
            };
            executeCommand({
              redo() {
                if (!highlights.some(h => h.id === hl.id)) highlights.push(hl);
                renderPageAnnotations(meta);
              },
              undo() {
                highlights = highlights.filter(h => h.id !== hl.id);
                renderPageAnnotations(meta);
              }
            });
          }
          return;
        }

        // Simple click (no drag, no selection): click an existing highlight to delete it
        const vx = clamp01((e.clientX - pageRect.left) / pageRect.width);
        const vy = clamp01((e.clientY - pageRect.top) / pageRect.height);
        const { u, v } = visualToNorm(vx, vy, extraRot);
        for (let i = highlights.length - 1; i >= 0; i--) {
          const hl = highlights[i];
          if (hl.pageNum !== meta.pageNum) continue;
          if (hl.rects.some(r => u >= r.u1 && u <= r.u2 && v >= r.v1 && v <= r.v2)) {
            const removed = hl;
            executeCommand({
              redo() {
                highlights = highlights.filter(h => h.id !== removed.id);
                renderPageAnnotations(meta);
              },
              undo() {
                if (!highlights.some(h => h.id === removed.id)) highlights.push(removed);
                renderPageAnnotations(meta);
              }
            });
            return;
          }
        }
      }
    };

    pageEl.addEventListener("pointerup", finishPointer);
    pageEl.addEventListener("pointercancel", finishPointer);
  }

  function recordRotation(prevRot, nextRot) {
    executeCommand({
      redo() {
        setAllPagesRotation(nextRot);
      },
      undo() {
        setAllPagesRotation(prevRot);
      }
    });
  }

  function addCommentFromSelection() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const root = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
    const pageEl = root?.closest?.(".pdf-page");
    if (!pageEl) return false;
    const pageNum = Number(pageEl.dataset.page);
    const meta = getPages()[pageNum - 1];
    if (!meta) return false;
    const pageRect = pageEl.getBoundingClientRect();
    const selRect = range.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height || (!selRect.width && !selRect.height)) return false;

    const vx = clamp01((selRect.right - pageRect.left) / pageRect.width);
    const vy = clamp01((selRect.top - pageRect.top) / pageRect.height);
    const extraRot = getExtraRotation(pageNum);
    const { u, v } = visualToNorm(vx, vy, extraRot);
    const quote = sel.toString().trim().slice(0, 80);
    const comment = {
      id: genId("cmt"),
      pageNum,
      u: clamp01(u),
      v: clamp01(v),
      text: quote ? `"${quote}" — ` : ""
    };
    sel.removeAllRanges();
    openCommentId = comment.id;
    executeCommand({
      redo() {
        if (!comments.some(c => c.id === comment.id)) comments.push(comment);
        renderPageAnnotations(meta);
      },
      undo() {
        comments = comments.filter(c => c.id !== comment.id);
        if (openCommentId === comment.id) openCommentId = null;
        renderPageAnnotations(meta);
      }
    });
    const ta = meta.widgetsEl.querySelector(`.pdf-comment-popover[data-id="${comment.id}"] textarea`);
    if (ta) {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = ta.value.length;
    }
    return true;
  }

  function clear() {
    highlights = [];
    strokes = [];
    textBoxes = [];
    comments = [];
    undoStack = [];
    redoStack = [];
    openCommentId = null;
    tool = "select";
    onToolChange?.(tool);
    notifyHistory();
  }

  function getState(pageRotations) {
    return {
      highlights: highlights.map(h => ({ ...h, rects: h.rects.map(r => ({ ...r })) })),
      strokes: strokes.map(s => ({ ...s, points: s.points.map(p => ({ ...p })) })),
      textBoxes: textBoxes.map(b => ({ ...b })),
      comments: comments.map(c => ({ ...c })),
      pageRotations: pageRotations || {}
    };
  }

  return {
    get tool() { return tool; },
    setTool,
    get highlightColor() { return highlightColor; },
    set highlightColor(c) { highlightColor = c; },
    get inkColor() { return inkColor; },
    set inkColor(c) { inkColor = c; },
    get inkWidth() { return inkWidth; },
    set inkWidth(w) { inkWidth = Number(w) || 4; },
    get textColor() { return textColor; },
    set textColor(c) { textColor = c; },
    get textSize() { return textSize; },
    set textSize(s) { textSize = Number(s) || 16; },
    attachPage,
    renderPageAnnotations,
    renderAllAnnotations,
    recordRotation,
    addCommentFromSelection,
    undo,
    redo,
    closeCommentPopover,
    clear,
    getState
  };
}
