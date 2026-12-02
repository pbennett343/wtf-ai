import { generateCrossword, enumeration } from "./crosswordSolver.js";
import { lintPuzzle, lintLayout } from "./linter.js";
import { exportBookPDF, exportFrontMatterPDF, DEFAULT_FRONT_MATTER, mergeFrontMatter } from "./pdfExporter.js";

const $ = (id) => document.getElementById(id);

const state = {
  book: null,
  layouts: {},
  lints: {},
  approved: new Set(),
  currentIdx: 0,
  qrBytes: null,
  fontBytes: null,
};

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function formatClueHtml(clue, displayTerm) {
  const en = enumeration(displayTerm);
  const full = esc(clue + (en ? " " + en : ""));
  return full.replace(/_{2,}/g, '<span class="clue-blank"></span>');
}

function storageKey() {
  return "kdp_pm_approved_" + (state.book?.bookTitle || "default");
}

function saveApproved() {
  try {
    localStorage.setItem(storageKey(), JSON.stringify([...state.approved]));
  } catch (_) {}
}

function loadApproved() {
  state.approved = new Set();
  try {
    const raw = localStorage.getItem(storageKey());
    if (raw) JSON.parse(raw).forEach((id) => state.approved.add(id));
  } catch (_) {}
}

function frontMatterKey() {
  return "kdp_pm_front_" + (state.book?.bookTitle || "default");
}

function saveFrontMatter() {
  try {
    localStorage.setItem(frontMatterKey(), JSON.stringify(state.book?.frontMatter || {}));
  } catch (_) {}
}

function loadFrontMatter() {
  try {
    const raw = localStorage.getItem(frontMatterKey());
    if (raw) state.book.frontMatter = { ...(state.book.frontMatter || {}), ...JSON.parse(raw) };
  } catch (_) {}
}

function loadBook(book, cachedLayouts = null) {
  state.book = book;
  state.layouts = {};
  state.lints = {};
  state.currentIdx = 0;
  loadApproved();
  loadFrontMatter();

  for (const p of book.puzzles) {
    const pre = lintPuzzle(p);
    const layout = cachedLayouts?.[p.id] || generateCrossword(p.entries, {
      seed: p.seed || 1,
      targetWords: p.targetWords || 18,
      attempts: 180,
    });
    const post = lintLayout(p, layout, 14);
    state.layouts[p.id] = layout;
    state.lints[p.id] = {
      errors: [...pre.errors, ...post.errors],
      warnings: [...pre.warnings, ...post.warnings],
    };
  }
  renderAll();
}

function getUniqueGlossary() {
  const map = new Map();
  for (const p of state.book?.puzzles || []) {
    const l = state.layouts[p.id];
    if (!l) continue;
    for (const w of [...l.across, ...l.down]) {
      if (!map.has(w.answer)) map.set(w.answer, w);
    }
  }
  return [...map.values()].sort((a, b) => a.displayTerm.localeCompare(b.displayTerm));
}

function renderStatus() {
  const puzzles = state.book?.puzzles || [];
  let errCount = 0, warnCount = 0;
  for (const p of puzzles) {
    errCount += state.lints[p.id]?.errors.length || 0;
    warnCount += state.lints[p.id]?.warnings.length || 0;
  }
  const fm = mergeFrontMatter(state.book);
  $("bookTitleBadge").textContent = `${fm.p1Title} (${puzzles.length} puzzles)`;

  const lb = $("lintBadge");
  if (errCount > 0) {
    lb.className = "pill pill-fail";
    lb.textContent = `Pre-Flight: FAIL (${errCount} errors)`;
  } else if (warnCount > 0) {
    lb.className = "pill pill-warn";
    lb.textContent = `Pre-Flight: PASS (${warnCount} notes)`;
  } else {
    lb.className = "pill pill-pass";
    lb.textContent = "Pre-Flight: PASS (0 issues)";
  }

  const gloss = getUniqueGlossary();
  $("glossaryBadge").textContent = `Glossary: ${gloss.length} words`;
  const estAk = Math.ceil(puzzles.length / 4);
  const estGloss = Math.ceil(gloss.length / 13);
  $("pageEstBadge").textContent = `Est. Pages: ~${5 + puzzles.length * 2 + 1 + estAk + 1 + estGloss + 1}`;
  $("approvedBadge").textContent = `Approved: ${state.approved.size} / ${puzzles.length}`;
}

function renderPills() {
  const wrap = $("puzzlePills");
  wrap.innerHTML = "";
  state.book.puzzles.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.textContent = p.id;
    const hasErr = (state.lints[p.id]?.errors.length || 0) > 0;
    btn.className = "p-pill"
      + (idx === state.currentIdx ? " active" : "")
      + (state.approved.has(p.id) ? " approved" : "")
      + (hasErr ? " has-err" : "");
    btn.title = `Puzzle ${p.id}: ${p.themeTitle}`;
    btn.onclick = () => { state.currentIdx = idx; renderAll(); };
    wrap.appendChild(btn);
  });
}

function renderGridHtml(layout, { solved = false, mini = false } = {}) {
  const cells = [];
  for (let r = 0; r < layout.size; r++) {
    for (let c = 0; c < layout.size; c++) {
      const ch = layout.grid[r][c];
      const num = layout.numbers[r][c];
      if (!ch) {
        cells.push('<div class="cw-cell"></div>');
      } else {
        cells.push(
          `<div class="cw-cell white">`
          + (num && !solved ? `<span class="num">${num}</span>` : "")
          + (solved ? `<span class="let">${ch}</span>` : "")
          + `</div>`
        );
      }
    }
  }
  return `<div class="cw-grid${mini ? " mini" : ""}">${cells.join("")}</div>`;
}

function renderCurrent() {
  const puzzles = state.book.puzzles;
  const p = puzzles[state.currentIdx];
  const l = state.layouts[p.id];
  const cluePageNum = 6 + state.currentIdx * 2;
  const gridPageNum = cluePageNum + 1;
  const akStart = 6 + puzzles.length * 2 + 1;
  const myAkPage = akStart + Math.floor(state.currentIdx / 4);

  $("spreadTitle").textContent = `Puzzle ${p.id}: ${p.themeTitle}`;
  $("spreadStats").textContent = `${l.placedCount} words · ${l.crossings} crossings · seed ${p.seed || 1}`;
  $("chkApprove").checked = state.approved.has(p.id);

  // Left page (Clues)
  const acrossHtml = l.across.map((w) =>
    `<div class="clue-item"><span class="clue-num">${w.num}.</span><span>${formatClueHtml(w.clue, w.displayTerm)}</span></div>`
  ).join("");
  const downHtml = l.down.map((w) =>
    `<div class="clue-item"><span class="clue-num">${w.num}.</span><span>${formatClueHtml(w.clue, w.displayTerm)}</span></div>`
  ).join("");

  $("leftPagePreview").innerHTML = `
    <div class="clue-header-bar"><span>PUZZLE ${p.id}</span><span>${esc(p.themeTitle.toUpperCase())}</span></div>
    <div class="clue-cols">
      <div class="clue-col"><h4>ACROSS</h4>${acrossHtml}</div>
      <div class="clue-col"><h4>DOWN</h4>${downHtml}</div>
    </div>
    <div class="page-folio">${cluePageNum}</div>
  `;

  // Right page (Grid)
  $("rightPagePreview").innerHTML = `
    <div class="grid-page-title">PUZZLE ${p.id}</div>
    ${renderGridHtml(l, { solved: false })}
    <div class="page-folio">${gridPageNum}</div>
    <div class="answers-note">Answers on page ${myAkPage}</div>
  `;

  // Solved overlay tab
  $("tabSolved").innerHTML = renderGridHtml(l, { solved: true, mini: true });

  // Clues & answers checklist tab
  const rows = [...l.across.map((w) => ({ ...w, dir: "ACROSS" })), ...l.down.map((w) => ({ ...w, dir: "DOWN" }))];
  $("tabClues").innerHTML = rows.map((w) => `
    <div class="chk-row">
      <div><span class="chk-ans">${w.num} ${w.dir}: ${esc(w.displayTerm.toUpperCase())}</span></div>
      <div class="chk-clue">${formatClueHtml(w.clue, w.displayTerm)}</div>
    </div>
  `).join("") + (l.unplaced.length ? `<div class="chk-row"><span class="chk-clue">Unused reserve candidates (${l.unplaced.length}): ${l.unplaced.join(", ")}</span></div>` : "");

  // Glossary tab (placed words in this puzzle)
  const seen = new Set();
  const glossRows = [];
  for (const w of rows) {
    if (seen.has(w.answer)) continue;
    seen.add(w.answer);
    glossRows.push(w);
  }
  glossRows.sort((a, b) => a.displayTerm.localeCompare(b.displayTerm));
  $("tabGlossary").innerHTML = glossRows.map((w) => `
    <div class="chk-row">
      <span class="chk-ans">${esc(w.displayTerm)}</span> — ${esc(w.definition)}
    </div>
  `).join("");
}

function renderAll() {
  if (!state.book) return;
  renderStatus();
  renderPills();
  renderCurrent();
}

function openModal(title, html) {
  $("modalTitle").textContent = title;
  $("modalBody").innerHTML = html;
  $("modal").classList.add("open");
}

function closeModal() {
  $("modal").classList.remove("open");
}

async function ensureFonts() {
  if (state.fontBytes) return state.fontBytes;
  const [regBuf, boldBuf] = await Promise.all([
    fetch("./fonts/Arimo-Regular.ttf").then((r) => r.arrayBuffer()),
    fetch("./fonts/Arimo-Bold.ttf").then((r) => r.arrayBuffer()),
  ]);
  state.fontBytes = { regular: new Uint8Array(regBuf), bold: new Uint8Array(boldBuf) };
  return state.fontBytes;
}

async function loadDefaultBook1() {
  const [book, layouts] = await Promise.all([
    fetch("./data/book1-football.json").then((r) => r.json()),
    fetch("./data/book1-layouts.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  loadBook(book, layouts);
}

// Wire controls
$("btnLoadBook1").onclick = () => loadDefaultBook1();
$("btnPrev").onclick = () => {
  if (!state.book) return;
  state.currentIdx = (state.currentIdx - 1 + state.book.puzzles.length) % state.book.puzzles.length;
  renderAll();
};
$("btnNext").onclick = () => {
  if (!state.book) return;
  state.currentIdx = (state.currentIdx + 1) % state.book.puzzles.length;
  renderAll();
};
$("chkApprove").onchange = (e) => {
  const p = state.book.puzzles[state.currentIdx];
  if (e.target.checked) state.approved.add(p.id);
  else state.approved.delete(p.id);
  saveApproved();
  renderStatus();
  renderPills();
};
$("btnApproveAll").onclick = () => {
  state.book.puzzles.forEach((p) => state.approved.add(p.id));
  saveApproved();
  renderAll();
};
$("btnRegen").onclick = () => {
  const p = state.book.puzzles[state.currentIdx];
  p.seed = (p.seed || 1) + 1;
  const layout = generateCrossword(p.entries, { seed: p.seed, targetWords: p.targetWords || 18, attempts: 220 });
  const pre = lintPuzzle(p);
  const post = lintLayout(p, layout, 14);
  state.layouts[p.id] = layout;
  state.lints[p.id] = { errors: [...pre.errors, ...post.errors], warnings: [...pre.warnings, ...post.warnings] };
  state.approved.delete(p.id);
  saveApproved();
  renderAll();
};

$("lintBadge").onclick = () => {
  const lines = [];
  for (const p of state.book.puzzles) {
    const l = state.lints[p.id];
    l.errors.forEach((e) => lines.push(`<div style="color:#b91c1c;margin-bottom:4px;">ERROR: ${esc(e)}</div>`));
    l.warnings.forEach((w) => lines.push(`<div style="color:#b45309;margin-bottom:4px;">Note: ${esc(w)}</div>`));
  }
  openModal("Pre-Flight Linter Report", lines.length ? lines.join("") : "<p>All checks passed with zero errors or warnings.</p>");
};

$("fileJson").onchange = async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  try {
    const book = JSON.parse(await f.text());
    loadBook(book, null);
  } catch (err) {
    alert("Invalid JSON file: " + err.message);
  }
};

$("btnPasteJson").onclick = () => {
  openModal("Paste Puzzle Book JSON", `
    <p>Paste JSON matching the KDP Puzzle Machine schema and click Load.</p>
    <textarea id="txtPasteJson" placeholder='{"bookTitle":"...","puzzles":[...]}'></textarea>
    <div style="margin-top:10px;display:flex;justify-content:flex-end;">
      <button id="btnConfirmPaste" class="btn btn-primary">Load JSON</button>
    </div>
  `);
  $("btnConfirmPaste").onclick = () => {
    try {
      const book = JSON.parse($("txtPasteJson").value);
      closeModal();
      loadBook(book, null);
    } catch (err) {
      alert("Invalid JSON: " + err.message);
    }
  };
};

$("btnFrontMatter").onclick = () => {
  if (!state.book) return;
  const fm = mergeFrontMatter(state.book);
  const f = (id, label, val, multi = false) => `
    <div class="fm-field">
      <label for="fm_${id}">${label}</label>
      ${multi
        ? `<textarea id="fm_${id}">${esc(val)}</textarea>`
        : `<input id="fm_${id}" type="text" value="${esc(val)}" />`}
    </div>`;

  openModal("Edit Front Matter (Pages 1–5)", `
    <p style="margin-top:0;color:#5a6075;">Edits save automatically in your browser and apply to Pages 1–5 without touching any of the 50 puzzles. Use <code>___</code> for a clean fill-in blank line.</p>
    <div class="fm-group">
      <h3>Page 1 — Title Page</h3>
      ${f("p1Badge", "Top Badge", fm.p1Badge)}
      ${f("p1Title", "Main Book Title", fm.p1Title)}
      ${f("p1Subtitle", "Subtitle", fm.p1Subtitle)}
      ${f("p1BoxLine1", "Feature Box Line 1", fm.p1BoxLine1)}
      ${f("p1BoxLine2", "Feature Box Line 2", fm.p1BoxLine2)}
      ${f("p1Author", "Author", fm.p1Author)}
    </div>
    <div class="fm-group">
      <h3>Page 2 — Copyright Page</h3>
      ${f("p2CopyrightLine", "Copyright Line", fm.p2CopyrightLine)}
      ${f("p2RightsText", "Rights Notice", fm.p2RightsText, true)}
      ${f("p2EditionText", "Large Print Edition Note", fm.p2EditionText, true)}
      ${f("p2DisclaimerText", "Disclaimer", fm.p2DisclaimerText, true)}
      ${f("p2PrintedInText", "Printed In Line", fm.p2PrintedInText)}
    </div>
    <div class="fm-group">
      <h3>Page 3 — How to Play & Clue Key</h3>
      ${f("p3HeaderLeft", "Header Bar Left", fm.p3HeaderLeft)}
      ${f("p3HeaderRight", "Header Bar Right", fm.p3HeaderRight)}
      ${f("p3Sec1Head", "Section 1 Heading", fm.p3Sec1Head)}
      ${f("p3Sec1Body", "Section 1 Body", fm.p3Sec1Body, true)}
      ${f("p3Sec2Head", "Section 2 Heading", fm.p3Sec2Head)}
      ${f("p3Sec2Body", "Section 2 Body", fm.p3Sec2Body, true)}
      ${f("p3Sec2Bullets", "Section 2 Examples (one per line)", fm.p3Sec2Bullets, true)}
      ${f("p3Sec3Head", "Section 3 Heading", fm.p3Sec3Head)}
      ${f("p3Sec3Body", "Section 3 Body", fm.p3Sec3Body, true)}
      ${f("p3Sec4Head", "Section 4 Heading", fm.p3Sec4Head)}
      ${f("p3Sec4Body", "Section 4 Body", fm.p3Sec4Body, true)}
    </div>
    <div class="fm-group">
      <h3>Page 4 — Ownership & Notes Page</h3>
      ${f("p4OwnerHeading", "Ownership Heading", fm.p4OwnerHeading)}
      ${f("p4NotesHeading", "Notes Heading", fm.p4NotesHeading)}
    </div>
    <div class="fm-group">
      <h3>Page 5 — Part I Section Divider</h3>
      ${f("p5PartLabel", "Part Label", fm.p5PartLabel)}
      ${f("p5Title", "Section Title", fm.p5Title)}
      ${f("p5Subtitle", "Section Subtitle", fm.p5Subtitle)}
    </div>
    <div class="fm-actions">
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="btnFmReset" class="btn btn-secondary">Reset Defaults</button>
        <button id="btnFmPreviewPdf" class="btn btn-secondary">Download Pages 1–5 Only</button>
      </div>
      <button id="btnFmSave" class="btn btn-primary">Save Pages 1–5</button>
    </div>
  `);

  const readForm = () => {
    const out = {};
    for (const k of Object.keys(DEFAULT_FRONT_MATTER)) {
      out[k] = $("fm_" + k)?.value ?? DEFAULT_FRONT_MATTER[k];
    }
    return out;
  };

  $("btnFmSave").onclick = () => {
    state.book.frontMatter = readForm();
    saveFrontMatter();
    renderStatus();
    closeModal();
  };

  $("btnFmReset").onclick = () => {
    state.book.frontMatter = { ...DEFAULT_FRONT_MATTER };
    saveFrontMatter();
    renderStatus();
    $("btnFrontMatter").click();
  };

  $("btnFmPreviewPdf").onclick = async () => {
    const btn = $("btnFmPreviewPdf");
    btn.disabled = true;
    btn.textContent = "Building 5 pages...";
    try {
      state.book.frontMatter = readForm();
      saveFrontMatter();
      renderStatus();
      const fontBytes = await ensureFonts();
      const bytes = await exportFrontMatterPDF({ PDFLib: window.PDFLib, fontkit: window.fontkit, fontBytes, book: state.book });
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "front_matter_pages_1_to_5.pdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert("Export failed: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Download Pages 1–5 Only";
    }
  };
};

$("fileQr").onchange = async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  state.qrBytes = new Uint8Array(await f.arrayBuffer());
  $("qrLabel").textContent = "QR Loaded (" + f.name.slice(0, 12) + ")";
};

$("btnExportPdf").onclick = async () => {
  if (!state.book) return;
  const btn = $("btnExportPdf");
  btn.disabled = true;
  btn.textContent = "Generating PDF...";
  try {
    const fontBytes = await ensureFonts();
    const items = state.book.puzzles.map((p) => ({ puzzle: p, layout: state.layouts[p.id] }));
    const res = await exportBookPDF({
      PDFLib: window.PDFLib,
      fontkit: window.fontkit,
      fontBytes,
      book: state.book,
      items,
      qrBytes: state.qrBytes,
    });
    const blob = new Blob([res.bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const titleSlug = (mergeFrontMatter(state.book).p1Title || "kdp_puzzle_book").toLowerCase().replace(/[^a-z0-9]+/g, "_");
    a.download = titleSlug + ".pdf";
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert("Export failed: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Export Print PDF";
  }
};

$("btnCloseModal").onclick = closeModal;
$("modal").onclick = (e) => { if (e.target === $("modal")) closeModal(); };

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const t = btn.dataset.tab;
    $("tabSolved").hidden = t !== "solved";
    $("tabClues").hidden = t !== "clues";
    $("tabGlossary").hidden = t !== "glossary";
  };
});

loadDefaultBook1();
