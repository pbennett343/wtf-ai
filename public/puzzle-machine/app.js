import { generateCrossword, enumeration } from "./crosswordSolver.js";
import { lintPuzzle, lintLayout } from "./linter.js";
import { exportBookPDF, exportFrontMatterPDF, DEFAULT_FRONT_MATTER, DEFAULT_FRONT_PAGES, getFrontPages, mergeFrontMatter } from "./pdfExporter.js";

const $ = (id) => document.getElementById(id);

const state = {
  book: null,
  layouts: {},
  lints: {},
  approved: new Set(),
  viewKind: "puzzle",   // "front" | "puzzle"
  frontSpreadIdx: 0,
  currentIdx: 0,
  qrBytes: null,
  qr2Bytes: null,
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
  return "kdp_pm_front_v3_" + (state.book?.bookTitle || "default");
}

function saveFrontMatter() {
  try {
    localStorage.setItem(frontMatterKey(), JSON.stringify({
      frontMatter: state.book?.frontMatter || {},
      frontPages: state.book?.frontPages || null,
    }));
  } catch (_) {}
}

function loadFrontMatter() {
  try {
    const raw = localStorage.getItem(frontMatterKey());
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && ("frontMatter" in parsed || "frontPages" in parsed)) {
      state.book.frontMatter = { ...(state.book.frontMatter || {}), ...(parsed.frontMatter || {}) };
      if (Array.isArray(parsed.frontPages)) state.book.frontPages = parsed.frontPages;
    } else if (parsed) {
      state.book.frontMatter = { ...(state.book.frontMatter || {}), ...parsed };
    }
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
  $("bookTitleBadge").textContent = `${String(fm.p1Title).replace(/\n/g, " ")} (${puzzles.length} puzzles)`;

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
  const frontCount = getFrontPages(state.book).length;
  $("btnFrontMatter").textContent = `Front Pages (${frontCount})`;
  const estAk = Math.ceil(puzzles.length / 4);
  const estGloss = Math.ceil(gloss.length / 13);
  $("pageEstBadge").textContent = `Est. Pages: ~${frontCount + puzzles.length * 2 + 1 + estAk + 1 + estGloss + 1}`;
  $("approvedBadge").textContent = `Approved: ${state.approved.size} / ${puzzles.length}`;
}

function getFrontSpreads() {
  const pages = getFrontPages(state.book);
  if (!pages.length) return [];
  const spreads = [{ label: "P1", left: null, right: { def: pages[0], num: 1 } }];
  for (let i = 1; i < pages.length; i += 2) {
    const left = { def: pages[i], num: i + 1 };
    const right = pages[i + 1] ? { def: pages[i + 1], num: i + 2 } : null;
    spreads.push({ label: right ? `P${i + 1}-${i + 2}` : `P${i + 1}`, left, right });
  }
  return spreads;
}

function renderPills() {
  const wrap = $("puzzlePills");
  wrap.innerHTML = "";
  const frontSpreads = getFrontSpreads();
  frontSpreads.forEach((sp, sIdx) => {
    const btn = document.createElement("button");
    btn.textContent = sp.label;
    btn.className = "p-pill front-pill" + (state.viewKind === "front" && state.frontSpreadIdx === sIdx ? " active" : "");
    btn.title = `Preview Front ${sp.label}`;
    btn.onclick = () => { state.viewKind = "front"; state.frontSpreadIdx = sIdx; renderAll(); };
    wrap.appendChild(btn);
  });

  state.book.puzzles.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.textContent = p.id;
    const hasErr = (state.lints[p.id]?.errors.length || 0) > 0;
    btn.className = "p-pill"
      + (state.viewKind === "puzzle" && idx === state.currentIdx ? " active" : "")
      + (state.approved.has(p.id) ? " approved" : "")
      + (hasErr ? " has-err" : "");
    btn.title = `Puzzle ${p.id}: ${p.themeTitle}`;
    btn.onclick = () => { state.viewKind = "puzzle"; state.currentIdx = idx; renderAll(); };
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

function richHtml(s) {
  return esc(s).replace(/_{2,}/g, '<span class="clue-blank"></span>');
}

function renderFrontPageHtml(slot, fm) {
  if (!slot) {
    return { cls: "book-page fp-cover-stub", html: "<span>Inside Front Cover<br/>(Not part of manuscript)</span>" };
  }
  const { def, num } = slot;
  if (def.kind === "title") {
    return {
      cls: "book-page",
      html: `<div class="fp-box fp-center" style="justify-content:space-between;padding:24px 10px 8px;">
        <div>
          <div class="fp-title">${esc(fm.p1Title).replace(/\n/g, "<br/>")}</div>
          <div class="fp-sub" style="margin:12px auto 0;max-width:100%;">${esc(fm.p1Subtitle).replace(/\n/g, "<br/>")}</div>
        </div>
        <div>
          ${fm.p1ByLine ? `<div style="font-size:8.5px;">${esc(fm.p1ByLine)}</div>` : ""}
          ${fm.p1Author ? `<div style="font-size:10px;font-weight:700;margin-bottom:10px;">${esc(fm.p1Author)}</div>` : ""}
          <div style="font-size:6.5px;line-height:1.4;color:#222;">
            ${[fm.p1CopyrightLine, fm.p1RightsLine, fm.p1IsbnLine].filter(Boolean).map(esc).join("<br/>")}
          </div>
        </div>
      </div>`,
    };
  }
  if (def.kind === "copyright") {
    return {
      cls: "book-page",
      html: `<div class="fp-box" style="justify-content:center;gap:6px;font-size:8px;">
        <div><strong>${esc(fm.p1Title).replace(/\n/g, " ")}</strong><br/>${esc(fm.p1Subtitle).replace(/\n/g, " ")}</div>
        <div><strong>${esc(fm.p2CopyrightLine)}</strong><br/>${esc(fm.p2RightsText)}</div>
        <div>${esc(fm.p2EditionText)}</div>
        <div>${esc(fm.p2DisclaimerText)}</div>
        <div>${esc(fm.p2PrintedInText)}</div>
      </div>`,
    };
  }
  if (def.kind === "howto") {
    const bullets = String(fm.p3MultiBullets || "").split("\n").map((s) => s.trim()).filter(Boolean);
    return {
      cls: "book-page",
      html: `<div class="fp-box" style="font-size:8px;gap:8px;padding-top:6px;">
        ${fm.p3Title ? `<div style="text-align:center;font-weight:900;font-size:12px;margin-bottom:2px;">${esc(fm.p3Title.toUpperCase())}</div>` : ""}
        ${fm.p3Subhead ? `<div style="font-weight:800;font-size:8.5px;">${esc(fm.p3Subhead)}</div>` : ""}
        <div><strong>${esc(fm.p3MultiHead)}</strong> ${richHtml(fm.p3MultiBody)}
          ${bullets.map((b) => `<div style="padding-left:10px;margin-top:2px;">• ${richHtml(b)}</div>`).join("")}
        </div>
        <div><strong>${esc(fm.p3AnsHead)}</strong> ${richHtml(fm.p3AnsBody)}</div>
      </div><div class="page-folio">${num}</div>`,
    };
  }
  if (def.kind === "notes") {
    return {
      cls: "book-page",
      html: `<div class="fp-box" style="gap:8px;padding-top:8px;">
        <div><strong>${esc(fm.p4OwnerHeading)}</strong><div style="border-bottom:1px solid #000;height:14px;"></div></div>
        <div style="margin-top:6px;"><strong>${esc(fm.p4NotesHeading)}</strong>
          ${Array.from({ length: 11 }, () => '<div style="border-bottom:0.5px solid #999;height:14px;"></div>').join("")}
        </div>
      </div><div class="page-folio">${num}</div>`,
    };
  }
  if (def.kind === "divider") {
    return {
      cls: "book-page",
      html: `<div class="fp-box fp-center">
        ${fm.p5PartLabel ? `<div style="font-weight:800;font-size:9px;margin-bottom:6px;">${esc(fm.p5PartLabel.toUpperCase())}</div>` : ""}
        <div style="background:#000;color:#fff;width:100%;padding:8px;font-weight:900;font-size:12px;">${esc(fm.p5Title.toUpperCase())}</div>
        ${fm.p5Subtitle ? `<div style="margin-top:10px;font-size:8.5px;">${esc(fm.p5Subtitle)}</div>` : ""}
      </div><div class="page-folio">${num}</div>`,
    };
  }
  if (def.kind === "custom") {
    return {
      cls: "book-page",
      html: `<div class="fp-box" style="font-size:8px;gap:6px;">
        ${def.heading ? `<div class="clue-header-bar"><span>${esc(def.heading)}</span><span></span></div>` : ""}
        <div>${richHtml(def.body || "").replace(/\n/g, "<br/>")}</div>
      </div><div class="page-folio">${num}</div>`,
    };
  }
  return { cls: "book-page", html: def.showFolio ? `<div class="page-folio">${num}</div>` : "" };
}

function renderCurrent() {
  const puzzles = state.book.puzzles;
  const fm = mergeFrontMatter(state.book);
  const qaControls = document.querySelector(".qa-controls");
  const tabsEl = document.querySelector(".tabs");

  if (state.viewKind === "front") {
    const spreads = getFrontSpreads();
    if (state.frontSpreadIdx >= spreads.length) state.frontSpreadIdx = Math.max(0, spreads.length - 1);
    const sp = spreads[state.frontSpreadIdx];
    $("spreadTitle").textContent = sp ? `Front Pages (${sp.label})` : "Front Pages (None)";
    $("spreadStats").textContent = `${getFrontPages(state.book).length} front pages total`;
    if (qaControls) qaControls.style.visibility = "hidden";
    if (tabsEl) tabsEl.style.display = "none";

    const lp = renderFrontPageHtml(sp?.left || null, fm);
    const rp = renderFrontPageHtml(sp?.right || null, fm);
    $("leftPagePreview").className = lp.cls;
    $("leftPagePreview").innerHTML = lp.html;
    $("rightPagePreview").className = rp.cls;
    $("rightPagePreview").innerHTML = rp.html;

    $("tabSolved").hidden = false;
    $("tabClues").hidden = true;
    $("tabGlossary").hidden = true;
    $("tabSolved").innerHTML = `
      <div style="padding:12px;background:#fafbfe;border:1px solid #d7dbe6;border-radius:10px;font-size:13px;line-height:1.5;">
        <p style="margin-top:0;"><strong>Viewing Front Matter (${sp?.label || "Empty"})</strong></p>
        <p>Use the <strong>Front Pages</strong> button to edit text, delete/reorder pages, or insert blank pages while keeping Puzzle 1 aligned on a Left/Even page.</p>
        <button id="btnInlineEditFm" class="btn btn-primary">Edit Front Pages</button>
      </div>`;
    $("btnInlineEditFm").onclick = renderFrontMatterModal;
    return;
  }

  if (qaControls) qaControls.style.visibility = "visible";
  if (tabsEl) tabsEl.style.display = "flex";
  $("leftPagePreview").className = "book-page";
  $("rightPagePreview").className = "book-page";
  document.querySelectorAll(".tab-btn").forEach((b) => {
    const t = b.dataset.tab;
    if (b.classList.contains("active")) {
      $("tabSolved").hidden = t !== "solved";
      $("tabClues").hidden = t !== "clues";
      $("tabGlossary").hidden = t !== "glossary";
    }
  });

  const p = puzzles[state.currentIdx];
  const l = state.layouts[p.id];
  const frontCount = getFrontPages(state.book).length;
  const cluePageNum = frontCount + 1 + state.currentIdx * 2;
  const gridPageNum = cluePageNum + 1;
  const akStart = frontCount + 1 + puzzles.length * 2 + 1;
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
  const spreads = getFrontSpreads();
  if (state.viewKind === "puzzle") {
    if (state.currentIdx > 0) state.currentIdx--;
    else if (spreads.length) { state.viewKind = "front"; state.frontSpreadIdx = spreads.length - 1; }
    else state.currentIdx = state.book.puzzles.length - 1;
  } else {
    if (state.frontSpreadIdx > 0) state.frontSpreadIdx--;
    else { state.viewKind = "puzzle"; state.currentIdx = state.book.puzzles.length - 1; }
  }
  renderAll();
};
$("btnNext").onclick = () => {
  if (!state.book) return;
  const spreads = getFrontSpreads();
  if (state.viewKind === "front") {
    if (state.frontSpreadIdx < spreads.length - 1) state.frontSpreadIdx++;
    else { state.viewKind = "puzzle"; state.currentIdx = 0; }
  } else {
    if (state.currentIdx < state.book.puzzles.length - 1) state.currentIdx++;
    else if (spreads.length) { state.viewKind = "front"; state.frontSpreadIdx = 0; }
    else state.currentIdx = 0;
  }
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

const PAGE_KIND_LABELS = {
  title: "Title Page",
  copyright: "Copyright Page",
  howto: "How to Play & Clue Key",
  notes: "Ownership & Notes Page",
  divider: "Part I Section Divider",
  blank: "Blank Page",
  custom: "Custom Text Page",
};

function renderFrontMatterModal() {
  if (!state.book) return;
  const fm = mergeFrontMatter(state.book);
  const pages = getFrontPages(state.book).map((p) => ({ ...p }));
  state.book.frontPages = pages;

  const f = (id, label, val, multi = false) => `
    <div class="fm-field">
      <label for="fm_${id}">${label}</label>
      ${multi
        ? `<textarea id="fm_${id}">${esc(val)}</textarea>`
        : `<input id="fm_${id}" type="text" value="${esc(val)}" />`}
    </div>`;

  const syncFromDom = () => {
    for (const k of Object.keys(DEFAULT_FRONT_MATTER)) {
      const el = $("fm_" + k);
      if (el) fm[k] = el.value;
    }
    state.book.frontMatter = fm;
    pages.forEach((p, idx) => {
      if (p.kind === "custom") {
        const h = $(`fmp_h_${idx}`);
        const b = $(`fmp_b_${idx}`);
        if (h) p.heading = h.value;
        if (b) p.body = b.value;
      }
    });
    state.book.frontPages = pages;
  };

  const firstPuzzle = pages.length + 1;
  const parityOk = pages.length % 2 === 1;
  const parityBanner = parityOk
    ? `<div class="parity-banner parity-ok">
        <span>✅ Facing Spread Aligned — ${pages.length} front page${pages.length === 1 ? "" : "s"} → Puzzle 1 Clues on Page ${firstPuzzle} (Left) &amp; Grid on Page ${firstPuzzle + 1} (Right)</span>
       </div>`
    : `<div class="parity-banner parity-warn">
        <span>⚠️ Odd/Even Mismatch — ${pages.length} front page${pages.length === 1 ? "" : "s"} puts Puzzle 1 Clues on Odd Page ${firstPuzzle} (Right) instead of Left!</span>
        <button id="btnParityFix" class="btn btn-secondary btn-sm">+ Add Blank Page to Fix</button>
       </div>`;

  const cardsHtml = pages.length === 0
    ? `<div class="fm-group"><p style="margin:0;color:#5a6075;">No front pages. Puzzle 1 will start on Page 1 (Odd/Right). Add 1 blank or title page above to start Puzzle 1 on Page 2 (Even/Left).</p></div>`
    : pages.map((p, idx) => {
        const pn = idx + 1;
        const side = pn % 2 === 1 ? "Right / Odd" : "Left / Even";
        let fields = "";
        if (p.kind === "title") {
          fields = f("p1Title", "Main Book Title (line break allowed)", fm.p1Title, true)
            + f("p1Subtitle", "Subtitle (line break allowed)", fm.p1Subtitle, true)
            + f("p1ByLine", "By Line", fm.p1ByLine)
            + f("p1Author", "Author", fm.p1Author)
            + f("p1CopyrightLine", "Copyright Line", fm.p1CopyrightLine)
            + f("p1RightsLine", "Rights Line", fm.p1RightsLine)
            + f("p1IsbnLine", "ISBN Line", fm.p1IsbnLine);
        } else if (p.kind === "copyright") {
          fields = f("p2CopyrightLine", "Copyright Line", fm.p2CopyrightLine)
            + f("p2RightsText", "Rights Notice", fm.p2RightsText, true)
            + f("p2EditionText", "Large Print Edition Note", fm.p2EditionText, true)
            + f("p2DisclaimerText", "Disclaimer", fm.p2DisclaimerText, true)
            + f("p2PrintedInText", "Printed In Line", fm.p2PrintedInText);
        } else if (p.kind === "howto") {
          fields = f("p3Title", "Top Centered Title", fm.p3Title)
            + f("p3Subhead", "Subheading", fm.p3Subhead)
            + f("p3MultiHead", "Bold Lead 1", fm.p3MultiHead)
            + f("p3MultiBody", "Body 1", fm.p3MultiBody, true)
            + f("p3MultiBullets", "Bullet Examples (one per line)", fm.p3MultiBullets, true)
            + f("p3AnsHead", "Bold Lead 2", fm.p3AnsHead)
            + f("p3AnsBody", "Body 2", fm.p3AnsBody, true);
        } else if (p.kind === "notes") {
          fields = f("p4OwnerHeading", "Ownership Heading", fm.p4OwnerHeading)
            + f("p4NotesHeading", "Notes Heading", fm.p4NotesHeading);
        } else if (p.kind === "divider") {
          fields = f("p5PartLabel", "Part Label", fm.p5PartLabel)
            + f("p5Title", "Section Title", fm.p5Title)
            + f("p5Subtitle", "Section Subtitle", fm.p5Subtitle);
        } else if (p.kind === "custom") {
          fields = `
            <div class="fm-field"><label>Heading (optional)</label><input id="fmp_h_${idx}" type="text" value="${esc(p.heading || "")}" /></div>
            <div class="fm-field"><label>Body Text (16pt)</label><textarea id="fmp_b_${idx}">${esc(p.body || "")}</textarea></div>`;
        } else {
          fields = `<p style="margin:0;color:#5a6075;font-size:12px;">Intentionally blank page (great for aligning facing spreads).</p>`;
        }
        return `
          <div class="fm-group">
            <div class="fm-card-head">
              <h3>Page ${pn} (${side}) — ${PAGE_KIND_LABELS[p.kind] || p.kind}</h3>
              <div class="fm-card-btns">
                <button class="btn btn-secondary btn-sm" data-move-up="${idx}" ${idx === 0 ? "disabled" : ""}>▲</button>
                <button class="btn btn-secondary btn-sm" data-move-dn="${idx}" ${idx === pages.length - 1 ? "disabled" : ""}>▼</button>
                <button class="btn btn-danger btn-sm" data-remove="${idx}">Remove</button>
              </div>
            </div>
            ${fields}
          </div>`;
      }).join("");

  const backCardHtml = `
    <div class="fm-group" style="border-color:#b42434;">
      <div class="fm-card-head">
        <h3>Last Page — Back CTA &amp; QR Codes</h3>
      </div>
      ${f("backHeader", "Header Bar", fm.backHeader)}
      ${f("backMessage", "Message", fm.backMessage, true)}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
        <div>
          ${f("backQr1Label", "QR 1 Caption (if uploaded)", fm.backQr1Label)}
          <div style="display:flex;gap:6px;align-items:center;">
            <label class="btn btn-secondary btn-sm" style="margin:0;">
              ${state.qrBytes ? "Replace QR 1" : "+ Upload QR 1"}
              <input id="fileQr1Modal" type="file" accept="image/png,image/jpeg" hidden />
            </label>
            ${state.qrBytes ? `<button id="btnClearQr1" class="btn btn-danger btn-sm">Clear</button>` : ""}
          </div>
        </div>
        <div>
          ${f("backQr2Label", "QR 2 Caption (if uploaded)", fm.backQr2Label)}
          <div style="display:flex;gap:6px;align-items:center;">
            <label class="btn btn-secondary btn-sm" style="margin:0;">
              ${state.qr2Bytes ? "Replace QR 2" : "+ Upload QR 2"}
              <input id="fileQr2Modal" type="file" accept="image/png,image/jpeg" hidden />
            </label>
            ${state.qr2Bytes ? `<button id="btnClearQr2" class="btn btn-danger btn-sm">Clear</button>` : ""}
          </div>
        </div>
      </div>
    </div>`;

  openModal(`Front & Back Pages Manager (${pages.length} Front Pages)`, `
    ${parityBanner}
    <div class="fm-toolbar">
      <button id="btnAddBlank" class="btn btn-secondary btn-sm">+ Add Blank Page</button>
      <button id="btnAddCustom" class="btn btn-secondary btn-sm">+ Add Custom Text Page</button>
      <button id="btnFmReset" class="btn btn-secondary btn-sm">Restore Default 3 Pages</button>
    </div>
    ${cardsHtml}
    ${backCardHtml}
    <div class="fm-actions">
      <button id="btnFmPreviewPdf" class="btn btn-secondary" ${pages.length === 0 ? "disabled" : ""}>Download Front Pages Only</button>
      <button id="btnFmSave" class="btn btn-primary">Save Pages</button>
    </div>
  `);

  const commitAndRerender = () => {
    saveFrontMatter();
    renderAll();
    renderFrontMatterModal();
  };

  if ($("btnParityFix")) {
    $("btnParityFix").onclick = () => {
      syncFromDom();
      pages.push({ kind: "blank" });
      commitAndRerender();
    };
  }
  $("btnAddBlank").onclick = () => {
    syncFromDom();
    pages.push({ kind: "blank" });
    commitAndRerender();
  };
  $("btnAddCustom").onclick = () => {
    syncFromDom();
    pages.push({ kind: "custom", heading: "DEDICATION", body: "For every football fan who never misses a Sunday." });
    commitAndRerender();
  };
  $("btnFmReset").onclick = () => {
    state.book.frontMatter = { ...DEFAULT_FRONT_MATTER };
    state.book.frontPages = DEFAULT_FRONT_PAGES.map((p) => ({ ...p }));
    saveFrontMatter();
    renderAll();
    renderFrontMatterModal();
  };

  document.querySelectorAll("[data-move-up]").forEach((b) => {
    b.onclick = () => {
      syncFromDom();
      const i = Number(b.dataset.moveUp);
      [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
      commitAndRerender();
    };
  });
  document.querySelectorAll("[data-move-dn]").forEach((b) => {
    b.onclick = () => {
      syncFromDom();
      const i = Number(b.dataset.moveDn);
      [pages[i], pages[i + 1]] = [pages[i + 1], pages[i]];
      commitAndRerender();
    };
  });
  document.querySelectorAll("[data-remove]").forEach((b) => {
    b.onclick = () => {
      syncFromDom();
      pages.splice(Number(b.dataset.remove), 1);
      commitAndRerender();
    };
  });

  if ($("fileQr1Modal")) {
    $("fileQr1Modal").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      state.qrBytes = new Uint8Array(await file.arrayBuffer());
      $("qrLabel").textContent = "QR 1 Loaded";
      syncFromDom();
      commitAndRerender();
    };
  }
  if ($("btnClearQr1")) {
    $("btnClearQr1").onclick = () => {
      state.qrBytes = null;
      $("qrLabel").textContent = "QR Image (Optional)";
      syncFromDom();
      commitAndRerender();
    };
  }
  if ($("fileQr2Modal")) {
    $("fileQr2Modal").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      state.qr2Bytes = new Uint8Array(await file.arrayBuffer());
      syncFromDom();
      commitAndRerender();
    };
  }
  if ($("btnClearQr2")) {
    $("btnClearQr2").onclick = () => {
      state.qr2Bytes = null;
      syncFromDom();
      commitAndRerender();
    };
  }

  $("btnFmSave").onclick = () => {
    syncFromDom();
    saveFrontMatter();
    renderAll();
    closeModal();
  };

  $("btnFmPreviewPdf").onclick = async () => {
    const btn = $("btnFmPreviewPdf");
    btn.disabled = true;
    btn.textContent = "Building PDF...";
    try {
      syncFromDom();
      saveFrontMatter();
      renderAll();
      const fontBytes = await ensureFonts();
      const bytes = await exportFrontMatterPDF({ PDFLib: window.PDFLib, fontkit: window.fontkit, fontBytes, book: state.book });
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `front_pages_1_to_${pages.length}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert("Export failed: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Download Front Pages Only";
    }
  };
}

$("btnFrontMatter").onclick = renderFrontMatterModal;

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
      qr2Bytes: state.qr2Bytes,
    });
    const blob = new Blob([res.bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const titleSlug = (String(mergeFrontMatter(state.book).p1Title).replace(/\n/g, " ") || "kdp_puzzle_book").toLowerCase().replace(/[^a-z0-9]+/g, "_");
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
