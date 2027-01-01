import { createPdfViewer, splitSentenceRuns } from "./pdf-view.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const $ = id => document.getElementById(id);
const backgrounds = document.querySelectorAll('input[name="theme"]');
function applyBackground(value) {
  const selected = Array.from(backgrounds).find(input => input.value === value) || backgrounds[0];
  selected.checked = true;
  document.documentElement.dataset.theme = selected.value;
}
applyBackground(localStorage.background);
$("themes").onchange = event => {
  applyBackground(event.target.value);
  localStorage.background = event.target.value;
};
window.addEventListener("storage", event => {
  if (event.key === "background" || event.key === null) applyBackground(event.newValue);
});

const form = document.querySelector("form");
const article = document.querySelector("article");
const pdfContainer = $("pdf-viewer");
const audio = new Audio();
document.body.append(audio);

const status = message => ($("status").textContent = message);
const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
const clean = text => text.replace(/\s+/g, " ").trim();

let parts = [], index = 0, playing = false, generation = 0, port, serial = 0;
let currentURL, pdfJob = 0, note = "", pdfNumPages = 0;
let viewMode = "article", hasPdf = false, pdfTitle = "", pdfFocusedBuilt = false;
let frame, words = [], wordIndex = -1;
let navSource = null;

const pending = new Map(), cache = new Map();
const names = "Avery Ellis June Rowan Max Hazel Iris Felix Nina Leo Ada Oliver Bea Clara Kit Hugo".split(" ");
const speakers = [0, 7, 18, 39, 108, 240, 510, 872, 0, 3, 9, 16, 34, 51, 72, 101];
names.forEach((name, n) => $("voice").add(new Option(name + " · " + (n + 1), n)));

const rates = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5];
for (const rate of rates) $("speed").add(new Option(rate + "×", rate));
const savedSpeed = Number(localStorage.speed);
const savedVoice = Number(localStorage.voice2);
$("speed").value = rates.includes(savedSpeed) ? String(savedSpeed) : "1";
$("voice").value = Number.isInteger(savedVoice) && savedVoice >= 0 && savedVoice < names.length ? String(savedVoice) : "0";
$("speed").onchange = () => {
  localStorage.speed = $("speed").value;
  audio.playbackRate = Number($("speed").value);
};
$("voice").onchange = () => {
  document.querySelector("#browse b").textContent = names[$("voice").value];
  localStorage.voice2 = $("voice").value;
  cache.clear();
  seek(index);
};

function icon(key) {
  const paths = {
    wave: "M3 10v4m5-9v14m4-17v20m4-16v12m5-8v4",
    folder: "M2 6q0-2 2-2h6l3 3h7q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM3 10h18",
    paper: "M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6",
    play: "M6 4L20 12 6 20Z",
    pause: "M6 5h3v14H6zM15 5h3v14h-3z",
    prev: "M5 5v14M19 5 8 12l11 7Z",
    next: "M19 5v14M5 5l11 7-11 7Z",
    down: "M6 9l6 6 6-6",
    close: "M6 6l12 12M6 18 18 6",
    star: "M12 2l3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z",
    stop: "M5 5h14v14H5Z",
    check: "M4 12l5 5L20 6",
    back: "M15 18l-6-6 6-6M9 12h10",
    article: "M4 6h16M4 12h16M4 18h10",
    pages: "M7 3h10l4 4v14H7ZM17 3v4h4M3 7v14h12",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14"
  };
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", ["play", "pause", "stop"].includes(key) ? "currentColor" : "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("stroke-linecap", "round");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", paths[key] || "");
  svg.append(path);
  return svg;
}

function labelSpan(text) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

const pdfViewer = createPdfViewer(pdfContainer, {
  icons: { plus: icon("plus"), minus: icon("minus") }
});

function filenameFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const seg = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "");
    return seg || u.hostname || "PDF";
  } catch {
    return "PDF";
  }
}

function setupBackNavigation(source) {
  const key = "lilt-nav:" + (location.hash || "default");
  if (source?.url || source?.pdf) {
    navSource = { url: source.url || "", title: source.title || "", pdf: Boolean(source.pdf) };
    try { sessionStorage.setItem(key, JSON.stringify(navSource)); } catch {}
  } else {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) navSource = JSON.parse(saved);
    } catch {}
  }
  const canReturn = history.length > 1 || (Boolean(navSource?.pdf) && /^https?:/.test(navSource?.url || ""));
  const backBtn = $("back");
  backBtn.hidden = !canReturn;
  if (canReturn) {
    const label = navSource?.pdf ? "Back to PDF" : "Back";
    backBtn.querySelector("span").textContent = label;
    backBtn.title = navSource?.pdf ? "Return to original PDF" : "Return to previous page";
    backBtn.setAttribute("aria-label", backBtn.title);
  }
}

function discardAllowed() {
  return !pdfViewer.hasUnsavedEdits() || confirm("Discard unsaved PDF changes? Cancel to save a copy first.");
}

$("back").onclick = () => {
  if (!discardAllowed()) return;
  reset();
  pdfViewer.destroy();
  if (history.length > 1) {
    history.back();
  } else if (/^https?:/.test(navSource?.url || "")) {
    location.href = navSource.url;
  }
};

function showForm(mode = "default", info = {}) {
  hasPdf = false;
  pdfFocusedBuilt = false;
  pdfViewer.destroy();
  $("view-mode").hidden = true;
  pdfContainer.hidden = true;
  article.hidden = true;
  delete document.documentElement.dataset.view;
  form.hidden = false;
  $("from").hidden = true;

  const titleEl = $("form-title");
  const descEl = $("form-desc");
  const pickEl = $("pick-local");
  const pickLabel = pickEl.querySelector("span");
  const orEl = $("form-or");
  const loadBtn = $("load-link");

  if (mode === "online" && info.url) {
    let host = "";
    try { host = new URL(info.url).hostname; } catch {}
    form.dataset.online = "true";
    titleEl.textContent = info.title && !/^https?:/.test(info.title) ? info.title : "Open PDF in Lilt";
    descEl.textContent =
      "Allow one-time access to " +
      (host || "this site") +
      " to view and listen to the original PDF pages here. Lilt requests removal after loading. Redirects can contact other hosts.";
    $("url").value = info.url;
    loadBtn.textContent = "Allow & open PDF";
    loadBtn.classList.add("primary");
    pickEl.classList.remove("primary");
    pickLabel.textContent = "Choose local PDF";
    orEl.textContent = "or choose a copy saved on this device";
  } else if (mode === "local") {
    const name = info.title || (info.url ? filenameFromUrl(info.url) : "");
    form.dataset.online = "false";
    titleEl.textContent = "Choose your local PDF";
    descEl.textContent =
      "Firefox restricts extensions from reading local file URLs directly. Select " +
      (name || "the PDF") +
      " from your computer to view and listen to its original pages.";
    pickEl.classList.add("primary");
    pickLabel.textContent = "Choose a PDF";
    loadBtn.classList.remove("primary");
    loadBtn.textContent = "Load link";
    orEl.textContent = "or paste a direct HTTP(S) link";
  } else {
    form.dataset.online = "false";
    titleEl.textContent = "Listen to a PDF";
    descEl.innerHTML = "Choose a text PDF to hear it read aloud in English.<br>Speech stays on this device.";
    pickEl.classList.add("primary");
    pickLabel.textContent = "Choose a PDF";
    loadBtn.classList.remove("primary");
    loadBtn.textContent = "Load link";
    orEl.textContent = "or paste a direct link";
  }
}

function scrollWordIntoView(rect) {
  if (!rect) return;
  const footerHeight = $("status").parentNode.offsetHeight;
  const headerHeight = document.querySelector("header").offsetHeight;
  if (rect.bottom > innerHeight - footerHeight - 50 || rect.top < headerHeight + 8) {
    window.scrollBy(0, rect.top - innerHeight * 0.4);
  }
}

function applyWordHighlight(next) {
  const part = parts[index];
  const word = words[next];
  if (!part || !word) return;
  if (viewMode === "pdf") {
    const rect = pdfViewer.setActiveWord(part, word.start, word.stop);
    scrollWordIntoView(rect);
  } else {
    const node = part.el?.firstChild;
    if (!node) return;
    const range = new Range();
    range.setStart(node, word.start);
    range.setEnd(node, word.stop);
    CSS.highlights.set("lilt-word", new Highlight(range));
    scrollWordIntoView(range.getBoundingClientRect());
  }
}

function trackWord() {
  cancelAnimationFrame(frame);
  const part = parts[index];
  if (!part || !audio.duration || !words.length) return;
  const position = (audio.currentTime / audio.duration) * words.at(-1).end;
  const next = words.findIndex(w => w.end > position);
  if (next !== wordIndex && next >= 0) {
    wordIndex = next;
    applyWordHighlight(next);
  }
  if (!audio.paused) frame = requestAnimationFrame(trackWord);
}

audio.onplaying = () => {
  const part = parts[index];
  if (!part) return;
  let end = 0;
  words = Array.from(part.text.matchAll(/\S+/gu), match => {
    const token = match[0];
    end += 2 + Math.sqrt(token.length) * 2 + (/[,:;.!?]$/.test(token) ? 2 : 0);
    return { start: match.index, stop: match.index + token.length, end };
  });
  trackWord();
};

function synth(i, speaker = Number($("voice").value), download = false) {
  if (cache.has(i)) return cache.get(i);
  const pack = Number(speaker >= 8);
  if (!port) {
    port = new Worker("speech.js");
    port.onmessage = ({ data: { id, audio: wavData, error, missing } }) => {
      const task = pending.get(id);
      if (!task) return;
      pending.delete(id);
      if (missing) task.reject(Error("Download the " + (task.pack ? "UK" : "US") + " pack once. Speech then works offline."));
      else if (error) task.reject(Error(error));
      else task.resolve(new Blob([wavData], { type: "audio/wav" }));
    };
    port.onerror = e => {
      for (const task of pending.values()) task.reject(Error(e.message));
      pending.clear();
      port.terminate();
      port = null;
      cache.clear();
    };
  }
  const job = new Promise((resolve, reject) => {
    const id = ++serial;
    pending.set(id, { resolve, reject, pack });
    port.postMessage({
      id,
      text:
        i === null
          ? "The morning sun warmed the garden, and a breeze moved through the trees."
          : parts[i].text.trim(),
      speaker: speakers[speaker],
      pack,
      download
    });
  });
  if (i !== null) cache.set(i, job);
  job.catch(() => {
    if (cache.get(i) === job) cache.delete(i);
  });
  return job;
}

function offerDownload(button, error, retry) {
  if (!error.message.startsWith("Download the ")) return;
  button.textContent = "Download " + (error.message.includes("UK") ? "UK · 77" : "US · 78") + " MB from Hugging Face";
  button.hidden = false;
  button.onclick = () => {
    button.hidden = true;
    retry();
  };
}

function controls(message) {
  $("play").replaceChildren(icon(playing ? "pause" : "play"));
  $("play").setAttribute("aria-label", playing ? "Pause" : "Play");
  const pageTag =
    viewMode === "pdf" && parts[index]?.pageNum && pdfNumPages > 1
      ? "Page " + parts[index].pageNum + "/" + pdfNumPages
      : "";
  status(
    message ||
      [note, pageTag, (index + 1) + " / " + parts.length, playing ? "Reading" : "Paused"]
        .filter(Boolean)
        .join(" · ")
  );
}

function reset() {
  $("download").hidden = true;
  cancelAnimationFrame(frame);
  CSS.highlights.delete("lilt-word");
  if (viewMode === "pdf") pdfViewer.clearWordHighlight();
  wordIndex = -1;
  words = [];
  generation++;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  if (currentURL) URL.revokeObjectURL(currentURL);
  currentURL = null;
}

async function speak(download = false) {
  $("download").hidden = true;
  const token = ++generation;
  playing = true;
  controls(download ? "Downloading and verifying voice…" : currentURL ? "" : "Preparing speech…");
  try {
    if (!currentURL) {
      const blob = await synth(index, undefined, download);
      if (token !== generation) return;
      currentURL = URL.createObjectURL(blob);
      audio.src = currentURL;
    }
    audio.playbackRate = Number($("speed").value);
    await audio.play();
    if (token !== generation) return;
    controls();
    if (index + 1 < parts.length) synth(index + 1).catch(() => {});
  } catch (e) {
    if (token !== generation) return;
    playing = false;
    cache.delete(index);
    reset();
    offerDownload($("download"), e, () => speak(true));
    controls(e.name === "NotAllowedError" ? "Press Play to allow audio." : e.message);
  }
}

function seek(i, run = playing) {
  if (!parts.length) return;
  reset();
  parts[index]?.el?.classList.remove("active");
  index = Math.max(0, Math.min(parts.length - 1, i));
  for (const key of cache.keys()) if (key !== index && key !== index + 1) cache.delete(key);
  const part = parts[index];
  if (viewMode === "pdf") {
    pdfViewer.setActiveSentence(part, { scroll: true }).catch(() => {});
  } else if (part.el) {
    part.el.classList.add("active");
    part.el.scrollIntoView({ block: "center" });
  }
  document.querySelector("progress").value = (index + 1) / parts.length;
  playing = run;
  controls();
  if (run) speak();
}

audio.onended = () => {
  if (!playing || !audio.ended) return;
  if (index + 1 < parts.length) seek(index + 1);
  else {
    playing = false;
    reset();
    if (viewMode === "pdf") pdfViewer.clearHighlights();
    controls("Finished · Press Play to restart");
    index = parts.length;
    parts.at(-1)?.el?.classList.remove("active");
  }
};

$("play").onclick = () => {
  if (!parts.length) return;
  if (index === parts.length) {
    parts.at(-1)?.el?.classList.remove("active");
    seek(0, true);
    return;
  }
  if (!playing) return speak();
  playing = false;
  generation++;
  audio.pause();
  controls();
};
$("prev").onclick = () => seek(index - 1);
$("next").onclick = () => seek(index + 1);

document.onkeydown = e => {
  if (
    document.querySelector("dialog").open ||
    e.target.matches("input,select,button,textarea") ||
    e.target.isContentEditable ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey
  ) {
    return;
  }
  const action = { " ": "play", ArrowLeft: "prev", ArrowRight: "next" }[e.key];
  if (action) {
    e.preventDefault();
    $(action).click();
  }
};

$("body").onclick = e => {
  if (viewMode !== "article") return;
  if (e.target.matches("span") && getSelection().isCollapsed) {
    const i = parts.findIndex(p => p.el === e.target);
    if (i >= 0) seek(i, true);
  }
};

pdfContainer.onclick = e => {
  if (viewMode !== "pdf" || !getSelection().isCollapsed) return;
  const hit = pdfViewer.resolveClick(e, parts);
  if (hit) seek(hit.sentenceIndex, true);
};

function buildPdfFocusedArticle() {
  $("body").replaceChildren();
  $("title").textContent = pdfTitle;
  let currentBlock = -1;
  let p = null;
  for (const part of parts) {
    if (part.blockIndex !== currentBlock || !p) {
      currentBlock = part.blockIndex;
      p = document.createElement("p");
      $("body").append(p);
    } else {
      p.append(" ");
    }
    const span = document.createElement("span");
    span.textContent = part.text;
    part.el = span;
    p.append(span);
  }
  pdfFocusedBuilt = true;
}

function setViewMode(mode) {
  if (mode === "pdf" && !hasPdf) return;
  viewMode = mode;
  document.documentElement.dataset.view = mode;
  const toggleBtn = $("view-mode");
  toggleBtn.hidden = !hasPdf;

  if (mode === "pdf") {
    parts[index]?.el?.classList.remove("active");
    CSS.highlights.delete("lilt-word");
    article.hidden = true;
    pdfContainer.hidden = false;
    toggleBtn.replaceChildren(icon("article"), labelSpan("Focused text"));
    toggleBtn.setAttribute("aria-pressed", "false");
    toggleBtn.title = "Switch to focused text reader with themes";
    pdfViewer.refreshLayout();
    const active = parts[index];
    if (active) {
      pdfViewer
        .setActiveSentence(active, { scroll: true })
        .then(() => {
          if (wordIndex >= 0 && words[wordIndex]) applyWordHighlight(wordIndex);
        })
        .catch(() => {});
    }
  } else {
    pdfViewer.clearHighlights();
    if (hasPdf && !pdfFocusedBuilt) buildPdfFocusedArticle();
    pdfContainer.hidden = true;
    article.hidden = false;
    if (hasPdf) {
      toggleBtn.replaceChildren(icon("pages"), labelSpan("Original pages"));
      toggleBtn.setAttribute("aria-pressed", "true");
      toggleBtn.title = "Switch back to original PDF pages";
    }
    const active = parts[index];
    if (active?.el) {
      active.el.classList.add("active");
      active.el.scrollIntoView({ block: "center" });
      if (wordIndex >= 0 && words[wordIndex]) applyWordHighlight(wordIndex);
    }
  }
  $("from").hidden = true;
  if (parts.length) controls();
}

$("view-mode").onclick = () => {
  if (!hasPdf) return;
  setViewMode(viewMode === "pdf" ? "article" : "pdf");
};

function render(title, blocks, selected = "", notice = "") {
  reset();
  cache.clear();
  playing = false;
  index = 0;
  parts = [];
  note = notice;
  pdfNumPages = 0;
  hasPdf = false;
  pdfFocusedBuilt = false;
  pdfViewer.destroy();
  $("view-mode").hidden = true;
  pdfContainer.hidden = true;
  article.hidden = false;
  viewMode = "article";
  document.documentElement.dataset.view = "article";
  $("body").replaceChildren();
  $("title").textContent = title;
  document.title = title + " · Lilt";
  form.hidden = true;

  const text = blocks.map(clean).filter(Boolean).join("\n");
  const start = selected ? text.replace(/\n/g, " ").indexOf(clean(selected)) : 0;
  const content = start < 0 ? clean(selected) : text;
  let first = 0, offset = 0;
  for (const line of content.split("\n")) {
    const p = document.createElement("p");
    const cut = start - offset;
    const sections = cut > 0 && cut < line.length ? [line.slice(0, cut), line.slice(cut)] : [line];
    for (const section of sections) {
      for (const { segment } of segmenter.segment(section)) {
        let rest = segment;
        while (rest) {
          let n = Math.min(320, rest.length);
          if (rest.length > n && rest.lastIndexOf(" ", n) > 100) n = rest.lastIndexOf(" ", n) + 1;
          const value = rest.slice(0, n);
          if (value.trim()) {
            const span = document.createElement("span");
            span.textContent = value;
            if (offset <= start) first = parts.length;
            parts.push({ text: value, el: span });
            p.append(span);
          } else {
            p.append(value);
          }
          rest = rest.slice(n);
          offset += n;
        }
      }
    }
    offset++;
    $("body").append(p);
  }
  if (parts.length) seek(first, true);
  else {
    showForm("default");
    controls("No readable text found. Scanned pages need OCR first.");
  }
}

async function loadPDF(getData, name) {
  const job = ++pdfJob;
  reset();
  cache.clear();
  playing = false;
  index = 0;
  parts = [];
  note = "";
  pdfNumPages = 0;
  hasPdf = false;
  pdfFocusedBuilt = false;
  pdfTitle = name || "PDF";
  $("body").replaceChildren();
  $("title").textContent = "";
  $("view-mode").hidden = true;
  pdfViewer.destroy();
  controls("Opening PDF…");

  try {
    const bytes = await getData();
    if (job !== pdfJob) return;

    // Make PDF viewer container visible before measuring page widths
    form.hidden = true;
    article.hidden = true;
    pdfContainer.hidden = false;
    viewMode = "pdf";
    document.documentElement.dataset.view = "pdf";

    const result = await pdfViewer.load(bytes, pdfTitle, {
      segmenter,
      onProgress(i, total) {
        if (job === pdfJob) status("Reading page " + i + " of " + total);
      }
    });
    if (job !== pdfJob || !result) return;

    if (!result.sentences.length) {
      showForm("default");
      controls("No readable text found. Scanned pages need OCR first.");
      return;
    }

    parts = result.sentences.map(s => ({ ...s, el: null }));
    hasPdf = true;
    pdfNumPages = result.numPages;
    note = result.blankPages
      ? result.blankPages + (result.blankPages === 1 ? " page" : " pages") + " without text skipped"
      : "";
    document.title = pdfTitle + " · Lilt";
    setViewMode("pdf");
    seek(0, true);
  } catch (e) {
    if (job !== pdfJob) return;
    showForm("default");
    status(
      e.name === "PasswordException"
        ? "Choose an unlocked PDF."
        : "Could not open PDF. Save it locally and choose Open PDF."
    );
  }
}

async function loadOnlinePDF(url, { requestPermission = true } = {}) {
  if (!/^https?:$/.test(url.protocol)) {
    status("Use an HTTP or HTTPS link.");
    return;
  }
  const origins = [url.protocol + "//" + url.hostname + "/*"];
  if (requestPermission) {
    const granted = await browser.permissions.request({ origins }).catch(() => false);
    if (!granted) {
      status("Access declined. Choose a local copy instead.");
      return;
    }
  }
  await loadPDF(async () => {
    try {
      const res = await fetch(url, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "follow"
      });
      if (!res.ok) throw Error();
      return await res.arrayBuffer();
    } finally {
      await browser.permissions.remove({ origins }).catch(() => {});
    }
  }, filenameFromUrl(url.href));
}

$("file").onchange = e => {
  const file = e.target.files[0];
  if (file && discardAllowed()) loadPDF(() => file.arrayBuffer(), file.name);
  e.target.value = "";
};

form.onsubmit = async e => {
  e.preventDefault();
  let url;
  try {
    url = new URL($("url").value.trim());
  } catch {
    return status("Enter a valid HTTP or HTTPS link.");
  }
  await loadOnlinePDF(url, { requestPermission: true });
};

// Preserve the actual selection position, including repeated phrases in PDFs.
let target;
document.addEventListener("selectionchange", () => {
  const selection = getSelection();
  if (!selection || !selection.rangeCount || selection.isCollapsed) {
    target = null;
    $("from").hidden = true;
    return;
  }
  if (viewMode === "pdf") {
    const hit = pdfViewer.resolveSelection(selection, parts);
    target = hit ? { i: hit.sentenceIndex, offset: hit.textOffset } : null;
  } else {
    const range = selection.getRangeAt(0);
    const node = range?.startContainer;
    const i = parts.findIndex(p => p.el === node?.parentElement);
    target = i >= 0 ? { i, offset: range.startOffset } : null;
  }
  $("from").hidden = !target;
});

$("from").onmousedown = e => e.preventDefault();
$("from").onclick = () => {
  if (!target) return;
  let { i, offset } = target;
  target = null;
  $("from").hidden = true;
  getSelection().removeAllRanges();

  const part = parts[i];
  if (!part) return;
  const value = part.text;
  if (!value.slice(offset).trim()) {
    i++;
  } else if (value.slice(0, offset).trim()) {
    if (hasPdf && part.runs) {
      const { before, after } = splitSentenceRuns(part, offset);
      if (part.el) {
        const afterSpan = document.createElement("span");
        afterSpan.textContent = after.text;
        part.el.textContent = before.text;
        part.el.after(afterSpan);
        before.el = part.el;
        after.el = afterSpan;
      } else {
        pdfFocusedBuilt = false;
      }
      parts[index]?.el?.classList.remove("active");
      parts[i] = before;
      parts.splice(++i, 0, after);
    } else if (part.el) {
      const afterSpan = document.createElement("span");
      afterSpan.textContent = value.slice(offset);
      part.el.textContent = value.slice(0, offset);
      part.el.after(afterSpan);
      parts[index]?.el?.classList.remove("active");
      part.text = part.el.textContent;
      parts.splice(++i, 0, { text: afterSpan.textContent, el: afterSpan });
    }
    cache.clear();
  }
  seek(i, true);
};

window.addEventListener("pagehide", () => {
  reset();
  pdfViewer.destroy();
});

function initVoices() {
  document.querySelectorAll("[data-icon]").forEach(node => node.replaceChildren(icon(node.dataset.icon)));
  for (const key of ["prev", "next", "play"]) $(key).replaceChildren(icon(key));
  document.querySelector("#browse b").textContent = names[$("voice").value];
  const dialog = document.querySelector("dialog");
  let savedFavs = [];
  try {
    const parsed = JSON.parse(localStorage.favorites2 || "[]");
    if (Array.isArray(parsed)) savedFavs = parsed.filter(n => Number.isInteger(n) && n >= 0 && n < names.length);
  } catch {}
  const favorites = new Set(savedFavs);
  const sample = new Audio();
  sample.id = "sample";
  document.body.append(sample);
  let token = 0, resume = false, active;

  function stop() {
    token++;
    sample.pause();
    if (sample.src) URL.revokeObjectURL(sample.src);
    sample.removeAttribute("src");
    sample.load();
    if (active) active.replaceChildren(icon("play"));
    active = null;
    $("feedback").textContent = "Select a name to use it, or preview with the play button.";
  }
  sample.onended = stop;

  async function preview(n, button, download = false) {
    const cancel = active === button;
    stop();
    if (cancel) return;
    active = button;
    const id = token;
    button.replaceChildren(icon("stop"));
    $("feedback").textContent = download ? "Downloading and verifying voice…" : "Preparing " + names[n] + "…";
    try {
      const blob = await synth(null, n, download);
      if (token !== id) return;
      sample.src = URL.createObjectURL(blob);
      sample.playbackRate = Number($("speed").value);
      await sample.play();
      if (token === id) $("feedback").textContent = "Previewing " + names[n];
    } catch (e) {
      if (token === id) {
        stop();
        $("feedback").textContent = e.message;
        const install = document.createElement("button");
        offerDownload(install, e, () => preview(n, button, true));
        if (install.textContent) $("feedback").replaceChildren(install);
      }
    }
  }

  function draw() {
    stop();
    const q = $("search").value.trim().toLowerCase().replace(/^(voice\s*|#)/, "");
    const list = $("list");
    list.replaceChildren();
    names.forEach((name, n) => {
      if ($("saved").ariaPressed === "true" && !favorites.has(n)) return;
      if (q && !name.toLowerCase().includes(q) && String(n + 1) !== q) return;
      const row = document.createElement("div");
      row.className = "row";
      const current = n === Number($("voice").value);
      if (current) row.classList.add("chosen");
      const listen = document.createElement("button");
      listen.setAttribute("aria-label", "Preview " + name);
      listen.append(icon("play"));
      const pick = document.createElement("button");
      pick.className = "pick";
      const detail = document.createElement("small");
      detail.textContent = (n < 8 ? "US" : "UK") + " #" + (n + 1);
      pick.append(name + " ", detail);
      if (current) pick.append(icon("check"));
      const star = document.createElement("button");
      star.setAttribute("aria-label", "Favorite " + name);
      star.setAttribute("aria-pressed", String(favorites.has(n)));
      star.append(icon("star"));
      row.append(listen, pick, star);
      listen.onclick = () => preview(n, listen);
      pick.onclick = () => {
        if (!current) {
          $("voice").value = n;
          $("voice").onchange();
        }
        dialog.close();
      };
      star.onclick = () => {
        if (favorites.has(n)) favorites.delete(n);
        else favorites.add(n);
        localStorage.favorites2 = JSON.stringify([...favorites]);
        star.ariaPressed = String(favorites.has(n));
        if ($("saved").ariaPressed === "true") draw();
      };
      list.append(row);
    });
    if (!list.children.length) list.textContent = q ? "No matching voices." : "Star a voice to save it here.";
    list.scrollTop = 0;
  }

  $("browse").onclick = () => {
    resume = playing;
    if (playing) $("play").click();
    $("search").value = "";
    $("saved").ariaPressed = "false";
    draw();
    dialog.showModal();
    $("list").querySelector(".chosen")?.scrollIntoView({ block: "nearest" });
  };
  $("search").oninput = draw;
  $("saved").onclick = () => {
    $("saved").ariaPressed = String($("saved").ariaPressed !== "true");
    draw();
  };
  $("close").onclick = () => dialog.close();
  dialog.onclose = () => {
    stop();
    if (resume) $("play").click();
  };
}

initVoices();
const source = await browser.runtime.sendMessage(location.hash.slice(1)).catch(() => null);
setupBackNavigation(source);

if (source?.blocks) {
  render(source.title, source.blocks, source.selected);
} else if (source?.pdf && source.url) {
  if (/^https?:/.test(source.url)) {
    let url;
    try { url = new URL(source.url); } catch {}
    if (!url) {
      showForm("default");
      status("Open a PDF or use Lilt on an article tab.");
    } else {
      const origins = [url.protocol + "//" + url.hostname + "/*"];
      const alreadyGranted = await browser.permissions.contains({ origins }).catch(() => false);
      if (alreadyGranted) {
        await loadOnlinePDF(url, { requestPermission: false });
      } else {
        showForm("online", source);
        status("Allow one-time access to " + url.hostname + " or choose a local copy.");
      }
    }
  } else if (/^file:/i.test(source.url)) {
    showForm("local", source);
    status("Choose this PDF from your computer to view and listen.");
  } else {
    showForm("default");
    status("Open a PDF or use Lilt on an article tab.");
  }
} else {
  showForm("default");
  if (/^https?:/.test(source?.url)) $("url").value = source.url;
  status("Open a PDF or use Lilt on an article tab.");
}
