// KDP Puzzle Machine — pre-flight linter. Returns {pass, errors[], warnings[]}.
import { normalizeAnswer } from "./crosswordSolver.js";

const MAX_CLUE_CHARS = 52;   // keeps clues to 1–2 lines at 17pt in a half-page column
const MAX_THEME_CHARS = 24;

export function lintPuzzle(puzzle) {
  const errors = [], warnings = [];
  const tag = `Puzzle ${puzzle.id}`;
  if (!puzzle.themeTitle) errors.push(`${tag}: missing theme title`);
  else if (puzzle.themeTitle.length > MAX_THEME_CHARS) warnings.push(`${tag}: theme title over ${MAX_THEME_CHARS} chars`);
  const seen = new Set();
  for (const e of puzzle.entries || []) {
    const raw = String(e.answer || "");
    const ans = normalizeAnswer(raw);
    const label = `${tag} "${raw}"`;
    if (raw !== ans) errors.push(`${label}: answer must be letters only (A–Z, no spaces/punctuation/numbers)`);
    if (ans.length < 3 || ans.length > 15) errors.push(`${label}: length ${ans.length} (must be 3–15)`);
    if (seen.has(ans)) errors.push(`${label}: duplicate answer in this puzzle`);
    seen.add(ans);
    if (normalizeAnswer(e.displayTerm) !== ans) errors.push(`${label}: displayTerm "${e.displayTerm}" doesn't match answer`);
    const clue = String(e.clue || "");
    if (!clue) errors.push(`${label}: missing clue`);
    const clueWords = clue.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
    const words = String(e.displayTerm || raw).split(/[\s-]+/).map(normalizeAnswer).filter((w) => w.length >= 3);
    // whole answer, or any word of the term (or its plural/stem), appearing as a clue word
    const leaks = (w) => clueWords.some((cw) => cw === w || cw === w + "S" || cw === w + "ES" || (w.length >= 5 && cw.startsWith(w.slice(0, -1))));
    if (clueWords.includes(ans) || words.some(leaks))
      errors.push(`${label}: clue gives away the answer ("${clue}")`);
    if (clue.length > MAX_CLUE_CHARS) warnings.push(`${label}: clue is ${clue.length} chars (aim ≤ ${MAX_CLUE_CHARS})`);
    if (!e.definition) warnings.push(`${label}: missing glossary definition`);
    if (/[^\x20-\x7E\u2018\u2019\u201C\u201D\u2013\u2014]/.test(clue + (e.definition || ""))) warnings.push(`${label}: unusual characters in clue/definition`);
  }
  return { pass: errors.length === 0, errors, warnings };
}

// After the grid is built: placed words must have clues; unplaced ones get reported.
export function lintLayout(puzzle, layout, minWords = 14) {
  const errors = [...(layout.problems || []).map((p) => `Puzzle ${puzzle.id}: ${p}`)];
  const warnings = [];
  if (layout.placedCount < minWords) errors.push(`Puzzle ${puzzle.id}: only ${layout.placedCount} words placed (min ${minWords})`);
  if (layout.unplaced.length) warnings.push(`Puzzle ${puzzle.id}: not placed → ${layout.unplaced.join(", ")}`);
  return { pass: errors.length === 0, errors, warnings };
}
