// KDP Puzzle Machine — vector PDF exporter (pdf-lib + embedded TTF fonts).
// Pass in PDFLib + fontkit (browser: window globals; Deno proof script: loaded from /vendor).
import { enumeration } from "./crosswordSolver.js";

export const PAGE_W = 612, PAGE_H = 792;           // 8.5" x 11", no bleed
export const M = { inside: 63, outside: 45, top: 54, bottom: 54 }; // 0.875" / 0.625" / 0.75"

export const STYLE = {
  headerSize: 22,
  headingSize: 18,
  clueSize: 18,          // large print "gold standard" (KDP minimum is 16; never go below)
  clueLeading: 23,
  clueGap: 6,
  colGap: 22,
  numCol: 30,
  gridNumSize: 10,
  gridLine: 0.75,
  folioSize: 13,
};

// Odd pages are right-hand pages: gutter on the left. Even pages: gutter on the right.
export function frame(pageNum) {
  const odd = pageNum % 2 === 1;
  const left = odd ? M.inside : M.outside;
  const right = odd ? M.outside : M.inside;
  return { x: left, w: PAGE_W - left - right, top: PAGE_H - M.top, bottom: M.bottom, odd };
}

export async function createDoc({ PDFLib, fontkit, fontBytes, title }) {
  const doc = await PDFLib.PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fontBytes.regular, { subset: false });
  const bold = await doc.embedFont(fontBytes.bold, { subset: false });
  if (title) doc.setTitle(title);
  doc.setCreator("KDP Puzzle Machine");
  return { doc, PDFLib, fonts: { regular, bold }, black: PDFLib.rgb(0, 0, 0), white: PDFLib.rgb(1, 1, 1) };
}

function sanitize(s) {
  return String(s || "")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-").replace(/[^\x20-\x7E]/g, "");
}

// A run of 2+ underscores in a clue is a fill-in blank. It is drawn as ONE clean
// fixed-length line, so it never looks like it is counting letters.
const BLANK_RE = /_{2,}/;
const blankW = (size) => size * 2.2;

export function textWidth(font, size, str) {
  const parts = String(str).split(BLANK_RE);
  return parts.reduce((w, p) => w + font.widthOfTextAtSize(p, size), 0) + (parts.length - 1) * blankW(size);
}

function drawRich(page, str, { x, y, size, font, color }) {
  const parts = String(str).split(BLANK_RE);
  let cx = x;
  parts.forEach((p, i) => {
    if (p) { page.drawText(p, { x: cx, y, size, font, color }); cx += font.widthOfTextAtSize(p, size); }
    if (i < parts.length - 1) {
      const w = blankW(size);
      page.drawLine({ start: { x: cx + 1, y: y - 2 }, end: { x: cx + w - 1, y: y - 2 }, thickness: 1.2, color });
      cx += w;
    }
  });
}

export function wrap(text, font, size, maxW) {
  const words = sanitize(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (textWidth(font, size, t) <= maxW) line = t;
    else { if (line) lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}

function folio(ctx, page, pageNum) {
  const { regular } = ctx.fonts;
  const s = String(pageNum);
  const w = regular.widthOfTextAtSize(s, STYLE.folioSize);
  page.drawText(s, { x: (PAGE_W - w) / 2, y: 28, size: STYLE.folioSize, font: regular, color: ctx.black });
}

function headerBar(ctx, page, f, left, right, { center = false } = {}) {
  const { bold } = ctx.fonts;
  const h = 38;
  page.drawRectangle({ x: f.x, y: f.top - h, width: f.w, height: h, color: ctx.black });
  if (center && !right) {
    drawCenteredInFrame(page, f, sanitize(left), f.top - h + 11, STYLE.headerSize, bold, ctx.white);
  } else {
    page.drawText(sanitize(left), { x: f.x + 12, y: f.top - h + 11, size: STYLE.headerSize, font: bold, color: ctx.white });
  }
  if (right) {
    const t = sanitize(right).toUpperCase();
    const w = bold.widthOfTextAtSize(t, STYLE.headerSize);
    page.drawText(t, { x: f.x + f.w - 12 - w, y: f.top - h + 11, size: STYLE.headerSize, font: bold, color: ctx.white });
  }
  return f.top - h;
}

// Build the clue blocks for one direction.
function clueBlocks(ctx, list, colW) {
  const { regular } = ctx.fonts;
  const textW = colW - STYLE.numCol;
  return list.map((p) => {
    const en = enumeration(p.displayTerm);
    const lines = wrap(p.clue + (en ? " " + en : ""), regular, STYLE.clueSize, textW);
    return { num: p.num, lines, h: lines.length * STYLE.clueLeading + STYLE.clueGap };
  });
}

/** Left (even) page: header + ACROSS / DOWN clues in two columns. Throws if anything overflows. */
export function drawCluePage(ctx, pageNum, puzzle, layout) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold, regular } = ctx.fonts;
  let y0 = headerBar(ctx, page, f, `PUZZLE ${puzzle.id}`, puzzle.themeTitle) - 30;
  const colW = (f.w - STYLE.colGap) / 2;
  const cols = [f.x, f.x + colW + STYLE.colGap];
  const bottom = f.bottom + 6;
  const headH = STYLE.headingSize + 14;

  const across = clueBlocks(ctx, layout.across, colW);
  const down = clueBlocks(ctx, layout.down, colW);
  const sum = (arr) => arr.reduce((a, b) => a + b.h, 0);
  const avail = y0 - bottom;

  // Preferred: ACROSS in column 1, DOWN in column 2. Otherwise flow.
  const items = [{ head: "ACROSS" }, ...across, { head: "DOWN" }, ...down];
  let colIdx = 0, y = y0;
  const splitClean = headH + sum(across) <= avail && headH + sum(down) <= avail;
  const overflow = [];
  for (const it of items) {
    if (it.head === "DOWN" && splitClean) { colIdx = 1; y = y0; }
    const need = it.head ? headH + STYLE.clueLeading : it.h; // keep heading with first clue
    if (y - need < bottom) {
      if (colIdx === 0) { colIdx = 1; y = y0; }
      else { overflow.push(it.num || it.head); continue; }
    }
    const x = cols[colIdx];
    if (it.head) {
      page.drawText(it.head, { x, y: y - STYLE.headingSize, size: STYLE.headingSize, font: bold, color: ctx.black });
      page.drawLine({ start: { x, y: y - STYLE.headingSize - 6 }, end: { x: x + colW, y: y - STYLE.headingSize - 6 }, thickness: 1.2, color: ctx.black });
      y -= headH;
    } else {
      const ns = String(it.num) + ".";
      const nw = bold.widthOfTextAtSize(ns, STYLE.clueSize);
      page.drawText(ns, { x: x + STYLE.numCol - 6 - nw, y: y - STYLE.clueSize, size: STYLE.clueSize, font: bold, color: ctx.black });
      it.lines.forEach((ln, i) => {
        drawRich(page, ln, { x: x + STYLE.numCol, y: y - STYLE.clueSize - i * STYLE.clueLeading, size: STYLE.clueSize, font: regular, color: ctx.black });
      });
      y -= it.h;
    }
  }
  if (overflow.length) throw new Error(`Puzzle ${puzzle.id}: clues overflow the page (${overflow.join(", ")})`);
  folio(ctx, page, pageNum);
  return page;
}

function drawGrid(ctx, page, layout, x, yTop, cell, { style = "black", solution = false, numbers = true, letterSize } = {}) {
  const { regular, bold } = ctx.fonts;
  const n = layout.size;
  const total = cell * n;
  const yBottom = yTop - total;
  if (style === "black") page.drawRectangle({ x, y: yBottom, width: total, height: total, color: ctx.black });
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const ch = layout.grid[r][c];
    if (!ch) continue;
    const cx = x + c * cell, cy = yTop - (r + 1) * cell;
    page.drawRectangle({ x: cx, y: cy, width: cell, height: cell, color: ctx.white, borderColor: ctx.black, borderWidth: STYLE.gridLine });
    const num = layout.numbers[r][c];
    if (numbers && num) {
      const ns = solution ? Math.max(5, cell * 0.3) : STYLE.gridNumSize;
      page.drawText(String(num), { x: cx + (solution ? 1.2 : 2.5), y: cy + cell - ns - (solution ? 0.6 : 1.5), size: ns, font: regular, color: ctx.black });
    }
    if (solution) {
      const ls = letterSize || cell * 0.62;
      const lw = bold.widthOfTextAtSize(ch, ls);
      page.drawText(ch, { x: cx + (cell - lw) / 2, y: cy + cell * 0.2, size: ls, font: bold, color: ctx.black });
    }
  }
  if (style === "black") page.drawRectangle({ x, y: yBottom, width: total, height: total, borderColor: ctx.black, borderWidth: 1.5 });
  return yBottom;
}

/** Right (odd) page: giant grid that fills the printable width. */
export function drawGridPage(ctx, pageNum, puzzle, layout, { style = "black", answersPage, label } = {}) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold, regular } = ctx.fonts;
  const title = `PUZZLE ${puzzle.id}`;
  const tw = bold.widthOfTextAtSize(title, STYLE.headerSize);
  page.drawText(title, { x: f.odd ? f.x + f.w - tw : f.x, y: f.top - STYLE.headerSize, size: STYLE.headerSize, font: bold, color: ctx.black });
  const cell = f.w / layout.size;
  const total = cell * layout.size;
  const areaTop = f.top - STYLE.headerSize - 18;
  const areaH = areaTop - (f.bottom + 24);
  const yTop = areaTop - Math.max(0, (areaH - total) / 2);
  drawGrid(ctx, page, layout, f.x, yTop, cell, { style });
  if (answersPage) {
    const t = `Answers on page ${answersPage}`;
    const w = regular.widthOfTextAtSize(t, STYLE.folioSize);
    page.drawText(t, { x: f.x + f.w - w, y: 28, size: STYLE.folioSize, font: regular, color: ctx.black });
  }
  if (label) page.drawText(sanitize(label), { x: f.x, y: 28, size: 10, font: regular, color: ctx.black });
  folio(ctx, page, pageNum);
  return page;
}

/** Answer key page: up to 4 solved grids (2 x 2). */
export function drawAnswerPage(ctx, pageNum, items, { style = "black" } = {}) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold } = ctx.fonts;
  const gap = 26;
  const labelH = 26;
  const slotW = (f.w - gap) / 2;
  const slotH = (f.top - f.bottom - gap) / 2;
  items.slice(0, 4).forEach(({ puzzle, layout }, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x0 = f.x + col * (slotW + gap);
    const yTop = f.top - row * (slotH + gap);
    const cell = Math.min(slotW, slotH - labelH) / layout.size;
    page.drawText(`PUZZLE ${puzzle.id}`, { x: x0, y: yTop - 16, size: 16, font: bold, color: ctx.black });
    drawGrid(ctx, page, layout, x0, yTop - labelH, cell, { style, solution: true, numbers: false });
  });
  folio(ctx, page, pageNum);
  return page;
}

function drawCentered(page, text, y, size, font, color) {
  const s = sanitize(text);
  const w = font.widthOfTextAtSize(s, size);
  page.drawText(s, { x: (PAGE_W - w) / 2, y, size, font, color });
}

function drawCenteredInFrame(page, f, text, y, size, font, color) {
  const s = sanitize(text);
  const w = font.widthOfTextAtSize(s, size);
  page.drawText(s, { x: f.x + (f.w - w) / 2, y, size, font, color });
}

export const DEFAULT_FRONT_MATTER = {
  p1Title: "Football Crossword\nPuzzle Dictionary",
  p1Subtitle: "50 Large Print Crossword Puzzles for Adults & Seniors\n+ A-Z Glossary of 400 Football Terms",
  p1ByLine: "By",
  p1Author: "Peyton Bennett",
  p1CopyrightLine: "Copyright (c) 2026 Peyton Bennett",
  p1RightsLine: "All rights reserved.",
  p1IsbnLine: "ISBN: 9798148276081",

  p2CopyrightLine: "Copyright (c) 2026 Peyton Bennett. All rights reserved.",
  p2RightsText: "No part of this book may be reproduced or transmitted in any form without written permission from the publisher, except for brief quotations.",
  p2EditionText: "Large Print Edition",
  p2DisclaimerText: "Disclaimer: This book is an independent guide to American football terminology and is not affiliated with, sponsored by, or endorsed by any professional or collegiate football league or team.",
  p2PrintedInText: "Printed in the United States of America.",

  p3Title: "INTRO",
  p3Subhead: "HOW TO PLAY",
  p3MultiHead: "Multi-Word Answers:",
  p3MultiBody: "Grids have no spaces. Numbers at the end of a clue show the letters in each word:",
  p3MultiBullets: "Late hit, for one (8,4) = PERSONAL FOUL (8 letters, 4 letters)\nTackle by the back of the pads (5-6) = HORSE-COLLAR (5 letters, 6 letters)",
  p3AnsHead: "Answers & Glossary:",
  p3AnsBody: "Each grid page shows its Answer Key page at the bottom right. All 400 terms are defined A-Z in the back.",

  p4OwnerHeading: "THIS BOOK BELONGS TO:",
  p4NotesHeading: "NOTES",

  p5PartLabel: "Part I",
  p5Title: "50 Football Crosswords",
  p5Subtitle: "Clues on the left. Grid on the right.",

  backHeader: "THANKS FOR PLAYING",
  backMessage: "If you enjoyed these puzzles and 400 football terms, please leave an honest review on Amazon! Your feedback helps fellow football fans find the book.",
  backQr1Label: "Scan to leave a review",
  backQr2Label: "Scan for more puzzle books",
};

export const DEFAULT_FRONT_PAGES = [
  { kind: "title" },
  { kind: "blank", showFolio: true },
  { kind: "howto" },
];

export function getFrontPages(book) {
  if (Array.isArray(book?.frontPages)) return book.frontPages;
  return DEFAULT_FRONT_PAGES.map((p) => ({ ...p }));
}

export function mergeFrontMatter(book) {
  const fm = book?.frontMatter || {};
  return {
    ...DEFAULT_FRONT_MATTER,
    ...(book?.bookTitle && !fm.p1Title && book.bookTitle !== "Football Crossword Puzzle Dictionary" ? { p1Title: book.bookTitle } : {}),
    ...(book?.author ? { p1Author: book.author } : {}),
    ...fm,
  };
}

function wrapLinesWithBreaks(text, font, size, maxW) {
  const out = [];
  for (const seg of String(text || "").split("\n")) {
    const lines = wrap(seg, font, size, maxW);
    lines.forEach((l) => out.push(l));
  }
  return out;
}

/** Page 1 (Odd): Title + Author + Copyright/ISBN */
export function drawTitlePage(ctx, pageNum, book) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold, regular } = ctx.fonts;
  const fm = mergeFrontMatter(book);

  // Main title (centered upper-middle)
  const titleLines = wrapLinesWithBreaks(String(fm.p1Title || "").toUpperCase(), bold, 32, f.w - 20);
  let y = f.top - 140;
  for (const ln of titleLines) {
    drawCenteredInFrame(page, f, ln, y, 32, bold, ctx.black);
    y -= 44;
  }

  // Subtitle
  y -= 24;
  const subLines = wrapLinesWithBreaks(fm.p1Subtitle, regular, 18, f.w - 20);
  for (const ln of subLines) {
    drawCenteredInFrame(page, f, ln, y, 18, regular, ctx.black);
    y -= 28;
  }

  // Author block (lower-middle)
  let ay = f.bottom + 185;
  if (fm.p1ByLine) {
    drawCenteredInFrame(page, f, fm.p1ByLine, ay, 16, regular, ctx.black);
    ay -= 26;
  }
  if (fm.p1Author) {
    drawCenteredInFrame(page, f, fm.p1Author, ay, 19, regular, ctx.black);
  }

  // Bottom copyright + ISBN
  const meta = [fm.p1CopyrightLine, fm.p1RightsLine, fm.p1IsbnLine].filter(Boolean);
  let my = f.bottom + 72;
  for (const m of meta) {
    drawCenteredInFrame(page, f, m, my, 12, regular, ctx.black);
    my -= 20;
  }
  return page;
}

/** Optional standalone Copyright Page */
export function drawCopyrightPage(ctx, pageNum, book) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold, regular } = ctx.fonts;
  const fm = mergeFrontMatter(book);
  const lines = [
    { text: String(fm.p1Title || "").replace(/\n/g, " "), font: bold, size: 17 },
    { text: String(fm.p1Subtitle || "").replace(/\n/g, " "), font: regular, size: 16 },
    { text: "", font: regular, size: 16 },
    { text: fm.p2CopyrightLine, font: bold, size: 16 },
    { text: fm.p2RightsText, font: regular, size: 16 },
    { text: "", font: regular, size: 16 },
    { text: fm.p2EditionText, font: regular, size: 16 },
    { text: "", font: regular, size: 16 },
    { text: fm.p2DisclaimerText, font: regular, size: 16 },
    { text: "", font: regular, size: 16 },
    { text: fm.p2PrintedInText, font: regular, size: 16 },
  ];
  let y = f.top - 180;
  for (const item of lines) {
    if (!item.text) { y -= 14; continue; }
    for (const ln of wrap(item.text, item.font, item.size, f.w)) {
      page.drawText(ln, { x: f.x, y, size: item.size, font: item.font, color: ctx.black });
      y -= 23;
    }
  }
  return page;
}

function drawBoldLeadParagraph(ctx, page, f, lead, body, yTop, size = 16, lineH = 22) {
  const { bold, regular } = ctx.fonts;
  const prefix = lead ? sanitize(lead).trim() + " " : "";
  const prefixW = prefix ? bold.widthOfTextAtSize(prefix, size) : 0;
  const words = sanitize(body).split(/\s+/).filter(Boolean);
  const firstMax = Math.max(80, f.w - prefixW);
  let line1 = "", idx = 0;
  while (idx < words.length) {
    const t = line1 ? line1 + " " + words[idx] : words[idx];
    if (regular.widthOfTextAtSize(t, size) <= firstMax) { line1 = t; idx++; }
    else break;
  }
  const restText = words.slice(idx).join(" ");
  const restLines = restText ? wrap(restText, regular, size, f.w) : [];
  if (prefix) page.drawText(prefix, { x: f.x, y: yTop - size, size, font: bold, color: ctx.black });
  if (line1) page.drawText(line1, { x: f.x + prefixW, y: yTop - size, size, font: regular, color: ctx.black });
  restLines.forEach((ln, i) => {
    page.drawText(ln, { x: f.x, y: yTop - size - (i + 1) * lineH, size, font: regular, color: ctx.black });
  });
  return yTop - (1 + restLines.length) * lineH;
}

/** Page 3 (Odd): INTRO / HOW TO PLAY */
export function drawHowToPlayPage(ctx, pageNum, book) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold, regular } = ctx.fonts;
  const fm = mergeFrontMatter(book);
  let y = f.top - 16;

  if (fm.p3Title) {
    drawCenteredInFrame(page, f, String(fm.p3Title).toUpperCase(), y - 24, 24, bold, ctx.black);
    y -= 54;
  }
  if (fm.p3Subhead) {
    page.drawText(sanitize(fm.p3Subhead), { x: f.x, y: y - 16, size: 16, font: bold, color: ctx.black });
    y -= 34;
  }

  if (fm.p3MultiHead || fm.p3MultiBody) {
    y = drawBoldLeadParagraph(ctx, page, f, fm.p3MultiHead, fm.p3MultiBody, y, 16, 22);
    y -= 10;
  }

  const bullets = String(fm.p3MultiBullets || "").split("\n").map((s) => s.trim()).filter(Boolean);
  for (const b of bullets) {
    const bLines = wrap(b, regular, 16, f.w - 32);
    bLines.forEach((ln, i) => {
      if (i === 0) page.drawCircle({ x: f.x + 16, y: y - 11, size: 2.2, color: ctx.black });
      drawRich(page, ln, { x: f.x + 30, y: y - 16, size: 16, font: regular, color: ctx.black });
      y -= 22;
    });
  }

  y -= 18;
  if (fm.p3AnsHead || fm.p3AnsBody) {
    y = drawBoldLeadParagraph(ctx, page, f, fm.p3AnsHead, fm.p3AnsBody, y, 16, 22);
  }

  folio(ctx, page, pageNum);
  return page;
}

/** Page 4 (Even): Ownership & Notes Page */
export function drawNotesPage(ctx, pageNum, book) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold } = ctx.fonts;
  const fm = mergeFrontMatter(book);
  let y = f.top - 36;
  page.drawText(sanitize(fm.p4OwnerHeading), { x: f.x, y, size: 18, font: bold, color: ctx.black });
  y -= 36;
  page.drawLine({ start: { x: f.x, y }, end: { x: f.x + f.w, y }, thickness: 1.2, color: ctx.black });
  y -= 56;
  page.drawText(sanitize(fm.p4NotesHeading), { x: f.x, y, size: 18, font: bold, color: ctx.black });
  y -= 34;
  while (y > f.bottom + 20) {
    page.drawLine({ start: { x: f.x, y }, end: { x: f.x + f.w, y }, thickness: 0.6, color: ctx.black });
    y -= 36;
  }
  folio(ctx, page, pageNum);
  return page;
}

/** Section Divider Page */
export function drawSectionDivider(ctx, pageNum, partLabel, title, subtitle) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold, regular } = ctx.fonts;
  const midY = f.bottom + (f.top - f.bottom) * 0.56;
  if (partLabel) {
    drawCenteredInFrame(page, f, partLabel.toUpperCase(), midY + 56, 18, bold, ctx.black);
  }
  page.drawRectangle({ x: f.x, y: midY - 6, width: f.w, height: 50, color: ctx.black });
  drawCenteredInFrame(page, f, title.toUpperCase(), midY + 10, 24, bold, ctx.white);
  if (subtitle) {
    let sy = midY - 46;
    for (const ln of wrap(subtitle, regular, 17, f.w - 40)) {
      drawCenteredInFrame(page, f, ln, sy, 17, regular, ctx.black);
      sy -= 25;
    }
  }
  folio(ctx, page, pageNum);
  return page;
}

/**
 * A-Z Glossary Pages (16pt body, bold headwords, letter headers).
 * Returns ending pageNum.
 */
export function drawGlossaryPages(ctx, startPageNum, glossaryEntries) {
  const { bold, regular } = ctx.fonts;
  const bodySize = 16;
  const lineH = 21;
  const entryGap = 9;
  const indent = 16;

  let pageNum = startPageNum;
  let page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  let f = frame(pageNum);
  let y = headerBar(ctx, page, f, "A-Z GLOSSARY", `${glossaryEntries.length} TERMS`) - 24;

  const newPage = () => {
    folio(ctx, page, pageNum);
    pageNum++;
    page = ctx.doc.addPage([PAGE_W, PAGE_H]);
    f = frame(pageNum);
    y = headerBar(ctx, page, f, "A-Z GLOSSARY", "FOOTBALL TERMS") - 24;
  };

  let curLetter = "";
  for (const item of glossaryEntries) {
    const term = sanitize(item.displayTerm);
    const defn = sanitize(item.definition || "");
    const letter = term[0].toUpperCase();
    const prefix = term + " - ";
    const prefixW = bold.widthOfTextAtSize(prefix, bodySize);

    // Split definition: line 1 shares with bold headword, lines 2+ wrap with indent
    const firstMax = Math.max(80, f.w - prefixW);
    const words = defn.split(/\s+/).filter(Boolean);
    let line1 = "", idx = 0;
    while (idx < words.length) {
      const t = line1 ? line1 + " " + words[idx] : words[idx];
      if (regular.widthOfTextAtSize(t, bodySize) <= firstMax) { line1 = t; idx++; }
      else break;
    }
    const restText = words.slice(idx).join(" ");
    const restLines = restText ? wrap(restText, regular, bodySize, f.w - indent) : [];
    const totalLines = 1 + restLines.length;
    const entryH = totalLines * lineH + entryGap;
    const needLetter = letter !== curLetter ? 34 : 0;

    if (y - needLetter - entryH < f.bottom + 8) {
      newPage();
    }

    if (letter !== curLetter) {
      curLetter = letter;
      page.drawText(letter, { x: f.x, y: y - 20, size: 20, font: bold, color: ctx.black });
      page.drawLine({ start: { x: f.x + 24, y: y - 14 }, end: { x: f.x + f.w, y: y - 14 }, thickness: 1.0, color: ctx.black });
      y -= 32;
    }

    page.drawText(prefix, { x: f.x, y: y - bodySize, size: bodySize, font: bold, color: ctx.black });
    if (line1) {
      page.drawText(line1, { x: f.x + prefixW, y: y - bodySize, size: bodySize, font: regular, color: ctx.black });
    }
    restLines.forEach((ln, i) => {
      page.drawText(ln, { x: f.x + indent, y: y - bodySize - (i + 1) * lineH, size: bodySize, font: regular, color: ctx.black });
    });
    y -= entryH;
  }

  folio(ctx, page, pageNum);
  return pageNum;
}

/** Final Back Matter CTA Page (clean text + open space for optional 1-2 QR codes) */
export async function drawBackMatterPage(ctx, pageNum, book, qrBytes = null, qr2Bytes = null) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { regular } = ctx.fonts;
  const fm = mergeFrontMatter(book);
  let y = headerBar(ctx, page, f, fm.backHeader || "THANKS FOR PLAYING", "", { center: true }) - 44;

  const msg = fm.backMessage || "";
  if (msg) {
    for (const ln of wrap(msg, regular, 17, f.w - 20)) {
      drawCenteredInFrame(page, f, ln, y, 17, regular, ctx.black);
      y -= 26;
    }
  }

  const qrs = [];
  if (qrBytes && qrBytes.length > 8) qrs.push({ bytes: qrBytes, label: fm.backQr1Label || "" });
  if (qr2Bytes && qr2Bytes.length > 8) qrs.push({ bytes: qr2Bytes, label: fm.backQr2Label || "" });

  if (qrs.length > 0) {
    const sz = 140;
    const imgY = y - 48 - sz;
    const embedImg = async (bytes) => (bytes[0] === 0x89 && bytes[1] === 0x50)
      ? await ctx.doc.embedPng(bytes)
      : await ctx.doc.embedJpg(bytes);

    if (qrs.length === 1) {
      const img = await embedImg(qrs[0].bytes);
      page.drawImage(img, { x: f.x + (f.w - sz) / 2, y: imgY, width: sz, height: sz });
      if (qrs[0].label) {
        drawCenteredInFrame(page, f, qrs[0].label, imgY - 26, 16, regular, ctx.black);
      }
    } else {
      const colW = f.w / 2;
      for (let i = 0; i < 2; i++) {
        const img = await embedImg(qrs[i].bytes);
        const cx = f.x + i * colW + (colW - sz) / 2;
        page.drawImage(img, { x: cx, y: imgY, width: sz, height: sz });
        if (qrs[i].label) {
          const lw = regular.widthOfTextAtSize(sanitize(qrs[i].label), 16);
          page.drawText(sanitize(qrs[i].label), { x: f.x + i * colW + (colW - lw) / 2, y: imgY - 26, size: 16, font: regular, color: ctx.black });
        }
      }
    }
  }

  folio(ctx, page, pageNum);
  return page;
}

/** Custom 16pt+ Front Matter Page */
export function drawCustomFrontPage(ctx, pageNum, pageDef) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  const f = frame(pageNum);
  const { bold, regular } = ctx.fonts;
  let y = f.top - 24;
  if (pageDef.heading) {
    y = headerBar(ctx, page, f, pageDef.heading, "") - 30;
  }
  const paragraphs = String(pageDef.body || "").split("\n");
  for (const para of paragraphs) {
    if (!para.trim()) { y -= 14; continue; }
    for (const ln of wrap(para, regular, 16, f.w)) {
      drawRich(page, ln, { x: f.x, y: y - 16, size: 16, font: regular, color: ctx.black });
      y -= 23;
    }
    y -= 6;
  }
  folio(ctx, page, pageNum);
  return page;
}

function renderFrontPages(ctx, book) {
  const fm = mergeFrontMatter(book);
  const pages = getFrontPages(book);
  pages.forEach((def, idx) => {
    const pageNum = idx + 1;
    switch (def.kind) {
      case "title":     drawTitlePage(ctx, pageNum, book); break;
      case "copyright": drawCopyrightPage(ctx, pageNum, book); break;
      case "howto":     drawHowToPlayPage(ctx, pageNum, book); break;
      case "notes":     drawNotesPage(ctx, pageNum, book); break;
      case "divider":   drawSectionDivider(ctx, pageNum, fm.p5PartLabel, fm.p5Title, fm.p5Subtitle); break;
      case "custom":    drawCustomFrontPage(ctx, pageNum, def); break;
      case "blank":
      default: {
        const bp = ctx.doc.addPage([PAGE_W, PAGE_H]);
        if (def.showFolio) folio(ctx, bp, pageNum);
        break;
      }
    }
  });
  return pages.length;
}

export async function exportFrontMatterPDF({ PDFLib, fontkit, fontBytes, book }) {
  const fm = mergeFrontMatter(book);
  const ctx = await createDoc({ PDFLib, fontkit, fontBytes, title: fm.p1Title + " - Front Matter" });
  renderFrontPages(ctx, book);
  return await ctx.doc.save();
}

/**
 * Exports the entire KDP-ready print book PDF.
 * items: [{ puzzle, layout }] (all puzzles in order)
 * Returns { bytes, pageCount, glossaryCount, answerKeyStart, glossaryStart }
 */
export async function exportBookPDF({ PDFLib, fontkit, fontBytes, book, items, qrBytes = null, qr2Bytes = null }) {
  const fm = mergeFrontMatter(book);
  const ctx = await createDoc({ PDFLib, fontkit, fontBytes, title: fm.p1Title || book.bookTitle });

  // Render configured front pages (odd count puts Puzzle 1 Clues on an Even Left page)
  const frontCount = renderFrontPages(ctx, book);

  const firstPuzzlePage = frontCount + 1;
  const answerDividerPage = firstPuzzlePage + items.length * 2;
  const answerKeyStart = answerDividerPage + 1;

  // Puzzles (Pages 6..105)
  items.forEach(({ puzzle, layout }, idx) => {
    const cluePage = firstPuzzlePage + idx * 2;
    const gridPage = cluePage + 1;
    const myAnswerPage = answerKeyStart + Math.floor(idx / 4);
    drawCluePage(ctx, cluePage, puzzle, layout);
    drawGridPage(ctx, gridPage, puzzle, layout, { style: "black", answersPage: myAnswerPage });
  });

  // Answer Key (Divider + 4 grids/page)
  drawSectionDivider(ctx, answerDividerPage, "", "Answer Key", `Complete solutions for all ${items.length} puzzles.`);
  let pNum = answerKeyStart;
  for (let i = 0; i < items.length; i += 4) {
    drawAnswerPage(ctx, pNum, items.slice(i, i + 4), { style: "black" });
    pNum++;
  }

  // Deduplicated A-Z Glossary of placed terms
  const glossMap = new Map();
  for (const { layout } of items) {
    for (const w of [...layout.across, ...layout.down]) {
      if (!glossMap.has(w.answer)) {
        glossMap.set(w.answer, { displayTerm: w.displayTerm, definition: w.definition });
      }
    }
  }
  const glossaryEntries = [...glossMap.values()].sort((a, b) =>
    a.displayTerm.localeCompare(b.displayTerm, "en", { sensitivity: "base" })
  );

  const glossaryDividerPage = pNum;
  drawSectionDivider(ctx, glossaryDividerPage, "", "A-Z Football Glossary", `${glossaryEntries.length} football terms defined in plain English.`);
  const glossaryStart = glossaryDividerPage + 1;
  const glossaryEnd = drawGlossaryPages(ctx, glossaryStart, glossaryEntries);

  const backPage = glossaryEnd + 1;
  await drawBackMatterPage(ctx, backPage, book, qrBytes, qr2Bytes);

  const bytes = await ctx.doc.save();
  return {
    bytes,
    pageCount: ctx.doc.getPageCount(),
    glossaryCount: glossaryEntries.length,
    answerKeyStart,
    glossaryStart,
  };
}
