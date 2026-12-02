// KDP Puzzle Machine — deterministic freeform crossword generator.
// Same code runs in the browser (Vercel) and in the one-shot Deno proof script.
// No AI touches the grid: every placement is checked by code.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeAnswer(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z]/g, "");
}

// "Hail Mary" -> "(4,4)", "Horse-Collar" -> "(5-6)", single words -> ""
export function enumeration(displayTerm) {
  const t = String(displayTerm || "").trim();
  if (!/[\s-]/.test(t)) return "";
  const parts = t.split(/(\s+|-)/).filter((p) => p.trim() !== "");
  let out = "";
  for (const p of parts) {
    if (p === "-") out += "-";
    else {
      if (out && !out.endsWith("-")) out += ",";
      out += normalizeAnswer(p).length;
    }
  }
  return "(" + out + ")";
}

const key = (r, c) => r + "," + c;

function tryPlace(state, word, r, c, dir, size, first) {
  const dr = dir === "down" ? 1 : 0;
  const dc = dir === "across" ? 1 : 0;
  const len = word.length;
  const { cells } = state;
  // ends must be open
  if (cells.has(key(r - dr, c - dc))) return null;
  if (cells.has(key(r + len * dr, c + len * dc))) return null;
  let crossings = 0;
  for (let k = 0; k < len; k++) {
    const rr = r + k * dr, cc = c + k * dc;
    const cell = cells.get(key(rr, cc));
    if (cell) {
      if (cell.ch !== word[k]) return null;
      if (cell.dirs.has(dir)) return null;
      crossings++;
    } else {
      // no side-by-side neighbours (prevents fake 2-letter fragments)
      if (cells.has(key(rr - dc, cc - dr))) return null;
      if (cells.has(key(rr + dc, cc + dr))) return null;
    }
  }
  if (!first && crossings === 0) return null;
  const minR = Math.min(state.minR, r), minC = Math.min(state.minC, c);
  const maxR = Math.max(state.maxR, r + (len - 1) * dr);
  const maxC = Math.max(state.maxC, c + (len - 1) * dc);
  const h = maxR - minR + 1, w = maxC - minC + 1;
  if (h > size || w > size) return null;
  return { r, c, dir, crossings, area: h * w, h, w };
}

function commit(state, entry, p) {
  const dr = p.dir === "down" ? 1 : 0;
  const dc = p.dir === "across" ? 1 : 0;
  const w = entry.word;
  for (let k = 0; k < w.length; k++) {
    const rr = p.r + k * dr, cc = p.c + k * dc;
    const kk = key(rr, cc);
    let cell = state.cells.get(kk);
    if (!cell) {
      cell = { ch: w[k], dirs: new Set(), r: rr, c: cc };
      state.cells.set(kk, cell);
      (state.byLetter[w[k]] ||= []).push(cell);
    }
    cell.dirs.add(p.dir);
  }
  state.minR = Math.min(state.minR, p.r);
  state.minC = Math.min(state.minC, p.c);
  state.maxR = Math.max(state.maxR, p.r + (w.length - 1) * dr);
  state.maxC = Math.max(state.maxC, p.c + (w.length - 1) * dc);
  state.crossings += p.crossings;
  state.placed.push({ entry, r: p.r, c: p.c, dir: p.dir });
}

function bestPlacement(state, entry, size, rng) {
  const w = entry.word;
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < w.length; i++) {
    const hits = state.byLetter[w[i]];
    if (!hits) continue;
    for (const cell of hits) {
      for (const dir of ["across", "down"]) {
        if (cell.dirs.has(dir)) continue;
        const r = dir === "down" ? cell.r - i : cell.r;
        const c = dir === "across" ? cell.c - i : cell.c;
        const p = tryPlace(state, w, r, c, dir, size, false);
        if (!p) continue;
        const squareness = -Math.abs(p.h - p.w);
        const score = p.crossings * 14 - w.length * 0.4 - p.area * 0.05 + squareness * 0.5 + rng() * 4 + (entry.prio || 0) * 0.8;
        if (score > bestScore) { bestScore = score; best = p; best.score = score; }
      }
    }
  }
  return best;
}

// Global greedy: each step, place the word/position with the best score among ALL remaining words.
function attempt(entries, size, target, rng) {
  const pool = entries
    .map((e) => ({ e, k: (e.prio || 0) * 1.0 + e.word.length * 0.5 + rng() * 6 }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.e);
  const state = {
    cells: new Map(), byLetter: {}, placed: [], crossings: 0,
    minR: Infinity, minC: Infinity, maxR: -Infinity, maxC: -Infinity,
  };
  const firstDir = rng() < 0.5 ? "across" : "down";
  commit(state, pool[0], { r: 0, c: 0, dir: firstDir, crossings: 0 });
  let remaining = pool.slice(1);
  while (remaining.length && state.placed.length < target) {
    let pick = null, pickIdx = -1;
    for (let j = 0; j < remaining.length; j++) {
      const p = bestPlacement(state, remaining[j], size, rng);
      if (p && (!pick || p.score > pick.score)) { pick = p; pickIdx = j; }
    }
    if (!pick) break;
    commit(state, remaining[pickIdx], pick);
    remaining.splice(pickIdx, 1);
  }
  return state;
}

// Every run of 2+ letters in the final grid must be exactly one placed word.
function validate(grid, placed, size) {
  const starts = new Map();
  for (const p of placed) starts.set(p.dir + ":" + p.row + "," + p.col, p);
  const runs = [];
  for (const dir of ["across", "down"]) {
    for (let a = 0; a < size; a++) {
      let b = 0;
      while (b < size) {
        const r = dir === "across" ? a : b, c = dir === "across" ? b : a;
        if (!grid[r][c]) { b++; continue; }
        let s = b, str = "";
        while (b < size) {
          const rr = dir === "across" ? a : b, cc = dir === "across" ? b : a;
          if (!grid[rr][cc]) break;
          str += grid[rr][cc]; b++;
        }
        if (str.length >= 2) {
          const r0 = dir === "across" ? a : s, c0 = dir === "across" ? s : a;
          runs.push({ dir, r0, c0, str });
        }
      }
    }
  }
  const problems = [];
  for (const run of runs) {
    const p = starts.get(run.dir + ":" + run.r0 + "," + run.c0);
    if (!p || p.answer !== run.str) problems.push(`Unexpected ${run.dir} run "${run.str}" at row ${run.r0 + 1}, col ${run.c0 + 1}`);
  }
  if (runs.length !== placed.length) problems.push(`Run count ${runs.length} != placed words ${placed.length}`);
  // connectivity
  const letters = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (grid[r][c]) letters.push([r, c]);
  if (letters.length) {
    const seen = new Set([key(...letters[0])]);
    const stack = [letters[0]];
    while (stack.length) {
      const [r, c] = stack.pop();
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size || !grid[rr][cc]) continue;
        const k = key(rr, cc);
        if (!seen.has(k)) { seen.add(k); stack.push([rr, cc]); }
      }
    }
    if (seen.size !== letters.length) problems.push("Grid is not fully connected");
  }
  return problems;
}

/**
 * entries: [{answer, displayTerm, clue, definition}]
 * returns layout: {size, grid, numbers, across, down, placedCount, unplaced, crossings, seed, problems}
 */
export function generateCrossword(rawEntries, opts = {}) {
  const size = opts.size || 15;
  const seed = opts.seed || 1;
  const attempts = opts.attempts || 600;
  const target = opts.targetWords || 18;
  // List order = priority: earlier entries are the "must-have" words for the theme.
  const filtered = rawEntries
    .map((e) => ({ ...e, word: normalizeAnswer(e.answer) }))
    .filter((e) => e.word.length >= 3 && e.word.length <= size);
  const entries = filtered.map((e, i) => ({ ...e, prio: filtered.length - i }));

  let best = null, bestScore = -Infinity;
  for (let a = 0; a < attempts; a++) {
    const rng = mulberry32(seed * 100003 + a * 7919);
    const st = attempt(entries, size, target, rng);
    const area = (st.maxR - st.minR + 1) * (st.maxC - st.minC + 1);
    const prioSum = st.placed.reduce((s, p) => s + 1000 + p.entry.prio * 40, 0);
    const score = prioSum + st.crossings * 25 - area * 0.5;
    if (score > bestScore) { bestScore = score; best = st; }
  }

  const h = best.maxR - best.minR + 1, w = best.maxC - best.minC + 1;
  const offR = Math.floor((size - h) / 2) - best.minR;
  const offC = Math.floor((size - w) / 2) - best.minC;
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  for (const cell of best.cells.values()) grid[cell.r + offR][cell.c + offC] = cell.ch;

  const placed = best.placed.map((p) => ({
    ...p.entry, answer: p.entry.word, row: p.r + offR, col: p.c + offC, dir: p.dir, len: p.entry.word.length,
  }));

  // standard numbering: left-to-right, top-to-bottom
  const numbers = Array.from({ length: size }, () => Array(size).fill(0));
  const startMap = new Map();
  for (const p of placed) startMap.set(key(p.row, p.col), (startMap.get(key(p.row, p.col)) || []).concat(p));
  let n = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    const list = startMap.get(key(r, c));
    if (list) { n++; numbers[r][c] = n; for (const p of list) p.num = n; }
  }
  const across = placed.filter((p) => p.dir === "across").sort((a, b) => a.num - b.num);
  const down = placed.filter((p) => p.dir === "down").sort((a, b) => a.num - b.num);
  const placedWords = new Set(placed.map((p) => p.answer));
  const unplaced = entries.filter((e) => !placedWords.has(e.word)).map((e) => e.word);
  const problems = validate(grid, placed, size);

  return {
    size, grid, numbers, across, down,
    placedCount: placed.length, unplaced, crossings: best.crossings, seed,
    bounds: { h, w }, problems,
  };
}
