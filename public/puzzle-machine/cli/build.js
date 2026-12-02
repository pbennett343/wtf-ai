// One-shot proof & book builder (Deno). NOT npm, NOT a server: runs for a few seconds and exits.
// Usage (from public/puzzle-machine):
//   deno run --allow-read --allow-write cli/build.js proof <outDir>
//   deno run --allow-read --allow-write cli/build.js book <outDir>
// Uses the exact same modules the web app uses.
import { generateCrossword } from "../crosswordSolver.js";
import { lintPuzzle, lintLayout } from "../linter.js";
import { createDoc, drawCluePage, drawGridPage, drawAnswerPage, exportBookPDF } from "../pdfExporter.js";

const root = new URL("../", import.meta.url);
const read = (p) => Deno.readFileSync(new URL(p, root));

function loadUmd(path) {
  const code = new TextDecoder().decode(read(path));
  const module = { exports: {} };
  new Function("module", "exports", "self", "window", code)(module, module.exports, globalThis, globalThis);
  return module.exports.default || module.exports;
}

const PDFLib = loadUmd("vendor/pdf-lib.min.js");
const fontkit = loadUmd("vendor/fontkit.umd.min.js");
const fontBytes = {
  regular: read("fonts/Arimo-Regular.ttf"),
  bold: read("fonts/Arimo-Bold.ttf"),
};

const [mode = "proof", outDir = "."] = Deno.args;
const book = JSON.parse(new TextDecoder().decode(read("data/book1-football.json")));
const verbose = mode === "proof";

let ok = true;
const built = [];
const layoutCache = {};
const placedSet = new Set();
const allSet = new Set();

for (const puzzle of book.puzzles) {
  for (const e of puzzle.entries) allSet.add(e.answer);
  const pre = lintPuzzle(puzzle);
  const attempts = Number(Deno.env.get("ATTEMPTS")) || (mode === "book" ? 180 : 600);
  const layout = generateCrossword(puzzle.entries, { seed: puzzle.seed || 1, targetWords: puzzle.targetWords || 18, attempts });
  const post = lintLayout(puzzle, layout, 14);
  const errors = [...pre.errors, ...post.errors];
  const warnings = [...pre.warnings, ...post.warnings];
  ok &&= errors.length === 0;
  for (const w of [...layout.across, ...layout.down]) placedSet.add(w.answer);
  layoutCache[puzzle.id] = layout;
  if (verbose || errors.length) {
    console.log(`\nPuzzle ${puzzle.id} "${puzzle.themeTitle}": placed ${layout.placedCount}/${puzzle.entries.length}, crossings ${layout.crossings}, footprint ${layout.bounds.w}x${layout.bounds.h}`);
    errors.forEach((e) => console.log("  ERROR  " + e));
    warnings.forEach((w) => console.log("  warn   " + w));
    if (verbose) console.log("  " + layout.grid.map((row) => row.map((c) => c || ".").join(" ")).join("\n  "));
  }
  built.push({ puzzle, layout });
  if (mode === "proof") break;
}

if (mode === "proof") {
  const ctx = await createDoc({ PDFLib, fontkit, fontBytes, title: book.bookTitle + " - Puzzle 1 Proof" });
  const { puzzle, layout } = built[0];
  drawCluePage(ctx, 6, puzzle, layout);
  drawGridPage(ctx, 7, puzzle, layout, { style: "black", answersPage: 112 });
  drawAnswerPage(ctx, 112, [built[0], built[0], built[0], built[0]]);
  const bytes = await ctx.doc.save();
  const out = `${outDir}/puzzle1_proof.pdf`;
  Deno.writeFileSync(out, bytes);
  const src = await PDFLib.PDFDocument.load(bytes);
  for (let i = 0; i < src.getPageCount(); i++) {
    const one = await PDFLib.PDFDocument.create();
    const [p] = await one.copyPages(src, [i]);
    one.addPage(p);
    Deno.writeFileSync(`${outDir}/check_p${i + 1}.pdf`, await one.save());
  }
  console.log(`\nWrote ${out} (${src.getPageCount()} pages)`);
} else if (mode === "book") {
  // Write cached layouts for instant web UI loading
  Deno.writeTextFileSync(new URL("data/book1-layouts.json", root), JSON.stringify(layoutCache));
  const res = await exportBookPDF({ PDFLib, fontkit, fontBytes, book, items: built });
  const out = `${outDir}/football_crosswords_book1.pdf`;
  Deno.writeFileSync(out, res.bytes);
  console.log(`\nWrote ${out} (${res.pageCount} pages, glossary: ${res.glossaryCount}/${allSet.size}, AK starts p.${res.answerKeyStart}, Glossary starts p.${res.glossaryStart})`);

  // Verify embedded fonts & page dimensions across every page
  const doc = await PDFLib.PDFDocument.load(res.bytes);
  let badSize = 0;
  for (let i = 0; i < doc.getPageCount(); i++) {
    const p = doc.getPage(i);
    if (p.getWidth() !== 612 || p.getHeight() !== 792) badSize++;
  }
  const fonts = [];
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (o instanceof PDFLib.PDFDict) {
      const t = o.get(PDFLib.PDFName.of("Type"));
      if (t && t.toString() === "/FontDescriptor") {
        fonts.push({ name: o.get(PDFLib.PDFName.of("FontName")).toString(), embedded: !!o.get(PDFLib.PDFName.of("FontFile2")) });
      }
    }
  }
  console.log("Page dimension errors:", badSize, "Fonts:", fonts);

  // Extract key sample pages for visual check
  const samplePages = [1, 2, 3, 4, 5, 6, 7, 105, res.answerKeyStart, res.glossaryStart, res.pageCount];
  for (const pn of samplePages) {
    if (pn < 1 || pn > doc.getPageCount()) continue;
    const one = await PDFLib.PDFDocument.create();
    const [pg] = await one.copyPages(doc, [pn - 1]);
    one.addPage(pg);
    Deno.writeFileSync(`${outDir}/book_p${pn}.pdf`, await one.save());
  }
}
console.log(ok ? "\nPRE-FLIGHT: PASS" : "\nPRE-FLIGHT: FAIL");
