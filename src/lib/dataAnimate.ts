"use client";
// "Data animate" (GM, Dec 17; v2 Dec 19): take an uploaded stat graphic on a plain background apart into its real pieces
// so the video can build it piece by piece and end on the exact graphic. No AI.
// v2 knows GRAPHS (L-shaped axes) from TABLES (many ruled lines) and splits everything into 3 groups, built in this order:
//   1. lines: axes / table rules (+ the little tick marks on them)
//   2. text: everything outside the plot / table body (logo, title, subtitle, axis labels, tick numbers, headers)
//   3. data: graph = the curve (thin left-to-right strips, drawn like a pen) + labels inside the plot; table = the cells
// All rects are fractions (0-1) of the image width/height. Python twin for testing: brain/.../scratch/scan2.py

export type Rect = { x: number; y: number; w: number; h: number };
// Dec 20: every piece carries its own pre-cut image (full resolution), so the video never relies on clipping a
// full-size image (a ~0px-wide clip window made the exporter draw the WHOLE graphic for one frame).
export type Piece = Rect & { src: string };
export type DataLayout = {
    kind: "graph" | "table" | "plain";
    bg: string;
    aspect: number;
    lines: (Piece & { dir: "h" | "v" })[];
    ticks: Piece[];
    text: Piece[];
    data: Piece[];
    series: Piece[]; // graph curve strips, left to right
    bars: Piece[]; // bar chart bars (solid blocks standing on the x-axis), left to right: they grow up from the axis
};

const MAX = 700; // analyze on a downscaled copy (fast, plenty for finding pieces)

export async function analyzeDataImage(src: string): Promise<DataLayout | null> {
    const img = await new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    if (!img || !img.width || !img.height) return null;
    const s = Math.min(1, MAX / Math.max(img.width, img.height));
    const W = Math.max(8, Math.round(img.width * s)), H = Math.max(8, Math.round(img.height * s));
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, W, H);
    const px = ctx.getImageData(0, 0, W, H).data;

    // background = median of the border pixels
    const border: number[][] = [];
    for (let x = 0; x < W; x++) { border.push(at(px, W, x, 0), at(px, W, x, H - 1)); }
    for (let y = 0; y < H; y++) { border.push(at(px, W, 0, y), at(px, W, W - 1, y)); }
    const med = (k: number) => border.map((p) => p[k]).sort((a, b) => a - b)[border.length >> 1];
    const bg = [med(0), med(1), med(2)];

    // content mask: pixels clearly different from the background
    const mask = new Uint8Array(W * H);
    const light = new Uint8Array(W * H); // faint pixels too: light-grey table rules
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
        const d = Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]);
        if (d > 48) mask[j] = 1;
        if (d > 20) light[j] = 1;
    }

    // 1. long thin lines (axes / table rules), then removed from the mask
    type L = { dir: "h" | "v"; x: number; y: number; w: number; h: number }; // px
    const lines: L[] = [];
    // longest run that may skip short breaks (a logo or letter touching the rule, faint anti-aliasing), but must be >=80% filled
    const run = (n: number, at: (i: number) => number) => {
        const G = Math.max(2, Math.round(n * 0.015));
        let best = 0, end = 0, st = -1, last = -9, fill = 0;
        for (let i = 0; i < n; i++) {
            if (!at(i)) continue;
            if (st < 0 || i - last - 1 > G) { st = i; fill = 0; }
            last = i; fill++;
            const len = last - st + 1;
            if (len > best && fill >= len * 0.8) { best = len; end = last; }
        }
        return { len: best, end };
    };
    const rowRun = (y: number) => run(W, (x) => light[y * W + x]);
    const colRun = (x: number) => run(H, (y) => light[y * W + x]);
    // Dec 20 (bar chart fix): a thick block of qualifying rows/columns (a bar, a bold title) is skipped WHOLE (it used to
    // be cut into 5px slices, the last of which became a "line"), and a real line must have empty space on at least one
    // side (a slice through a word or a bar has content on both sides).
    const fillRow = (y: number, a: number, b: number) => { if (y < 0 || y >= H) return 0; let n = 0; for (let x = a; x <= b; x++) n += light[y * W + x]; return n / (b - a + 1); };
    const fillCol = (x: number, a: number, b: number) => { if (x < 0 || x >= W) return 0; let n = 0; for (let y = a; y <= b; y++) n += light[y * W + x]; return n / (b - a + 1); };
    for (let y = 0; y < H; y++) {
        let r = rowRun(y);
        if (r.len < W * 0.3) continue;
        let y2 = y;
        let best = r;
        while (y2 + 1 < H && rowRun(y2 + 1).len >= W * 0.3) { y2++; const rr = rowRun(y2); if (rr.len > best.len) best = rr; }
        r = best; // the longest row of the block = the line's real span (e.g. the x-axis under some zero-height bars)
        const x0 = r.end - r.len + 1;
        if (y2 - y <= 4 && Math.min(fillRow(y - 2, x0, r.end), fillRow(y2 + 2, x0, r.end)) < 0.5) lines.push({ dir: "h", x: x0, y, w: r.len, h: y2 - y + 1 });
        y = y2;
    }
    for (let x = 0; x < W; x++) {
        const r = colRun(x);
        if (r.len < H * 0.22) continue;
        let x2 = x;
        while (x2 + 1 < W && colRun(x2 + 1).len >= H * 0.22) x2++;
        const y0 = r.end - r.len + 1;
        if (x2 - x <= 4 && Math.min(fillCol(x - 2, y0, r.end), fillCol(x2 + 2, y0, r.end)) < 0.5) lines.push({ dir: "v", x, y: y0, w: x2 - x + 1, h: r.len });
        x = x2;
    }
    // erase the line's whole strip (+1px each side for its soft edge). Whatever touched it (bar bottoms, a logo) keeps the
    // rest of its pixels, and its padded piece brings the erased bit back; the line's own piece keeps only line-colored pixels.
    lines.forEach((l) => {
        const m = l.dir === "h" ? [0, 1] : [1, 0];
        for (let y = Math.max(0, l.y - m[1]); y < Math.min(H, l.y + l.h + m[1]); y++)
            for (let x = Math.max(0, l.x - m[0]); x < Math.min(W, l.x + l.w + m[0]); x++) mask[y * W + x] = 0;
    });
    const hs = lines.filter((l) => l.dir === "h"), vs = lines.filter((l) => l.dir === "v");

    // 2. graph or table? graph = a vertical axis whose bottom meets a horizontal axis near its left end (an L)
    let kind: DataLayout["kind"] = "plain";
    let plot: { x0: number; y0: number; x1: number; y1: number } | null = null;
    if (hs.length >= 3 && vs.length >= 2) kind = "table"; // a grid of rules (its outer corner is also an L, so check first)
    else for (const v of vs) {
        const h = hs.find((h) => Math.abs(v.y + v.h - h.y) <= 0.04 * H && v.x >= h.x - 0.04 * W && v.x <= h.x + 0.25 * h.w);
        if (h) { kind = "graph"; plot = { x0: v.x + v.w, y0: v.y, x1: h.x + h.w, y1: h.y }; break; }
    }
    if (!plot && hs.length >= 3) kind = "table"; // row-ruled table (no column lines)

    // 3. connected blobs: tick marks (tiny, touching a line) and the graph curve (wide blob inside the plot)
    const lab = new Int32Array(W * H);
    const queue = new Int32Array(W * H);
    const ticks: Rect[] = [];
    const bars: Rect[] = [];
    const seriesMask = new Uint8Array(W * H);
    const textMask = mask.slice();
    let hasSeries = false, sx0 = W, sx1 = 0;
    let cid = 0;
    for (let i = 0; i < W * H; i++) {
        if (!mask[i] || lab[i]) continue;
        cid++;
        let qh = 0, qt = 0;
        queue[qt++] = i; lab[i] = cid;
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        while (qh < qt) {
            const j = queue[qh++], jx = j % W, jy = (j - jx) / W;
            if (jx < x0) x0 = jx; if (jx > x1) x1 = jx; if (jy < y0) y0 = jy; if (jy > y1) y1 = jy;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const nx = jx + dx, ny = jy + dy;
                if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                const k = ny * W + nx;
                if (mask[k] && !lab[k]) { lab[k] = cid; queue[qt++] = k; }
            }
        }
        const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
        const touches = (l: L) => x1 >= l.x - 3 && x0 <= l.x + l.w + 3 && y1 >= l.y - 3 && y0 <= l.y + l.h + 3;
        let target: "tick" | "series" | "bar" | null = null;
        const fill = qt / (cw * ch);
        if (plot && y1 >= plot.y1 - 4 && y1 <= plot.y1 + 3 && y0 >= plot.y0 - 0.05 * H && (x0 + x1) / 2 >= plot.x0 && (x0 + x1) / 2 <= plot.x1 && cw >= 3 && fill >= 0.6) target = "bar"; // solid block standing on the x-axis
        else if (((Math.max(cw, ch) <= Math.max(6, 0.03 * W) && Math.min(cw, ch) <= 4) || Math.min(cw, ch) <= 3) && lines.some(touches)) target = "tick"; // tick marks + leftover scraps of a rule
        else if (plot) {
            const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
            if (cx >= plot.x0 - 4 && cx <= plot.x1 + 4 && cy >= plot.y0 - 0.05 * H && cy <= plot.y1 + 4 && cw >= 0.25 * (plot.x1 - plot.x0)) target = "series";
        }
        if (!target) continue;
        if (target === "tick") ticks.push({ x: x0 / W, y: y0 / H, w: cw / W, h: ch / H });
        else if (target === "bar") bars.push({ x: x0 / W, y: y0 / H, w: cw / W, h: ch / H });
        else { hasSeries = true; sx0 = Math.min(sx0, x0); sx1 = Math.max(sx1, x1); }
        for (let q = 0; q < qt; q++) { textMask[queue[q]] = 0; if (target === "series") seriesMask[queue[q]] = 1; }
    }

    // 4. words / blocks from what's left: rows of content (bands), then pieces split by horizontal gaps
    const rowHas = (y: number) => { for (let x = 0; x < W; x++) if (textMask[y * W + x]) return true; return false; };
    const bands: [number, number][] = [];
    for (let y = 0; y < H; y++) {
        if (!rowHas(y)) continue;
        let y2 = y, miss = 0;
        while (y2 + 1 < H && (rowHas(y2 + 1) || miss < 2)) { y2++; if (rowHas(y2)) miss = 0; else miss++; }
        while (y2 > y && !rowHas(y2)) y2--;
        bands.push([y, y2]);
        y = y2;
    }
    const piecesFor = (gapPx: number) => {
        const out: { x: number; y: number; w: number; h: number }[] = [];
        bands.forEach(([y0, y1]) => {
            const colHas = (x: number) => { for (let y = y0; y <= y1; y++) if (textMask[y * W + x]) return true; return false; };
            let x = 0;
            while (x < W) {
                if (!colHas(x)) { x++; continue; }
                let x2 = x, gap = 0;
                while (x2 + 1 < W && gap < gapPx) { x2++; if (colHas(x2)) gap = 0; else gap++; }
                while (x2 > x && !colHas(x2)) x2--;
                let t = y1, b = y0;
                for (let yy = y0; yy <= y1; yy++) for (let xx = x; xx <= x2; xx++) if (textMask[yy * W + xx]) { if (yy < t) t = yy; if (yy > b) b = yy; }
                if ((x2 - x + 1) * (b - t + 1) >= 6) out.push({ x, y: t, w: x2 - x + 1, h: b - t + 1 });
                x = x2 + 1;
            }
        });
        return out;
    };
    // word-sized pieces (GM: slower, more pieces); merge only if there are way too many
    let gap = Math.max(5, Math.round(W * 0.012));
    let pieces = piecesFor(gap);
    while (pieces.length > 160 && gap < W * 0.2) { gap = Math.round(gap * 1.5); pieces = piecesFor(gap); }

    const text: Rect[] = [], data: Rect[] = [];
    // table: text = above the first rule (logo, title, headers); data = every row below it, INCLUDING the last row that has
    // no rule under it; only something far below the table (a source note) counts as text again
    const ys = hs.map((l) => l.y).sort((a, b) => a - b);
    const gaps = ys.slice(1).map((y, i) => y - ys[i]).filter((g) => g > 3).sort((a, b) => a - b);
    const rowH = gaps.length ? gaps[gaps.length >> 1] : 0.06 * H;
    const tY0 = ys.length ? ys[0] : 0, tY1 = ys.length ? ys[ys.length - 1] + rowH * 1.5 : H;
    pieces.forEach((p) => {
        const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
        const r = { x: p.x / W, y: p.y / H, w: p.w / W, h: p.h / H };
        let isData = false;
        if (kind === "graph" && plot) isData = p.x >= plot.x0 - 2 && cx <= plot.x1 && cy >= plot.y0 - 0.05 * H && cy <= plot.y1;
        else if (kind === "table") isData = cy > tY0 && cy < tY1;
        (isData ? data : text).push(r);
    });

    // 5. the curve as thin vertical strips (each cut to the curve's own height there), drawn left to right like a pen
    const series: Rect[] = [];
    if (hasSeries) {
        const sw = Math.max(3, Math.round((sx1 - sx0 + 1) / 90));
        for (let x = sx0; x <= sx1; x += sw) {
            const xe = Math.min(sx1, x + sw - 1);
            let r0 = -1, r1 = -1;
            for (let y = 0; y <= H; y++) {
                let hit = false;
                if (y < H) for (let xx = x; xx <= xe; xx++) if (seriesMask[y * W + xx]) { hit = true; break; }
                if (hit) { if (r0 < 0) r0 = y; r1 = y; }
                else if (r0 >= 0 && (y - r1 > 6 || y === H)) { series.push({ x: x / W, y: r0 / H, w: (xe - x + 1) / W, h: (r1 - r0 + 1) / H }); r0 = -1; }
            }
        }
    }

    // small padding so anti-aliased edges aren't clipped
    const pad = (r: Rect, p = 2): Rect => {
        const px2 = p / W, py2 = p / H;
        const x = Math.max(0, r.x - px2), y = Math.max(0, r.y - py2);
        return { x, y, w: Math.min(1 - x, r.w + px2 * 2), h: Math.min(1 - y, r.h + py2 * 2) };
    };
    const frac = (l: L) => ({ x: l.x / W, y: l.y / H, w: l.w / W, h: l.h / H });
    // cut each piece out of the FULL-resolution upload on whole pixels (so pieces land exactly where the final image is)
    const IW = img.naturalWidth || img.width, IH = img.naturalHeight || img.height;
    const cc = document.createElement("canvas");
    const cx2 = cc.getContext("2d")!;
    const cut = (r: Rect, lineOnly = false): Piece => {
        const sx = Math.max(0, Math.floor(r.x * IW)), sy = Math.max(0, Math.floor(r.y * IH));
        const ex = Math.min(IW, Math.ceil((r.x + r.w) * IW)), ey = Math.min(IH, Math.ceil((r.y + r.h) * IH));
        const w = Math.max(1, ex - sx), h = Math.max(1, ey - sy);
        cc.width = w; cc.height = h;
        cx2.clearRect(0, 0, w, h);
        cx2.drawImage(img, sx, sy, w, h, 0, 0, w, h);
        if (lineOnly) {
            // a rule's strip also crosses whatever touches it (bar bottoms on the x-axis, a logo on a table rule):
            // keep only the line's own color, so those don't show up early as slivers; their own pieces bring them later
            const d = cx2.getImageData(0, 0, w, h), q = d.data;
            const dist = (i: number, c: number[]) => Math.abs(q[i] - c[0]) + Math.abs(q[i + 1] - c[1]) + Math.abs(q[i + 2] - c[2]);
            const ink: number[][] = [];
            for (let i = 0; i < q.length; i += 4) if (dist(i, bg) > 20) ink.push([q[i], q[i + 1], q[i + 2]]);
            if (ink.length) {
                const lc = lineColor(ink, bg);
                for (let i = 0; i < q.length; i += 4) if (nearLine([q[i], q[i + 1], q[i + 2]], lc, bg) > 60) q[i + 3] = 0;
                cx2.putImageData(d, 0, 0);
            }
        }
        return { x: sx / IW, y: sy / IH, w: w / IW, h: h / IH, src: cc.toDataURL("image/png") };
    };
    return {
        kind,
        bg: `rgb(${bg[0]},${bg[1]},${bg[2]})`,
        aspect: img.width / img.height,
        lines: lines.sort((a, b) => (a.dir === b.dir ? (a.dir === "h" ? a.y - b.y : a.x - b.x) : a.dir === "h" ? -1 : 1)).map((l) => ({ ...cut(pad(frac(l)), true), dir: l.dir })),
        ticks: ticks.sort((a, b) => a.x - b.x || b.y - a.y).map((r) => cut(pad(r))),
        text: text.map((r) => cut(pad(r))),
        data: data.map((r) => cut(pad(r))),
        series: series.map((r) => cut(pad(r, 1))),
        bars: bars.sort((a, b) => a.x - b.x).map((r) => cut(pad(r, 4))), // 4px: also covers the bar's bottom where it meets the axis
    };
}

// a line's true color = its solid core (90th percentile of distance from the background), not its anti-aliased edge
function lineColor(cs: number[][], bg: number[]) {
    const dist = (c: number[]) => Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]);
    const sorted = cs.slice().sort((a, b) => dist(a) - dist(b));
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
}
// RGB distance from c to the color segment background -> line color (covers the line's anti-aliased edges too)
function nearLine(c: number[], lc: number[], bg: number[]) {
    const d = [lc[0] - bg[0], lc[1] - bg[1], lc[2] - bg[2]], v = [c[0] - bg[0], c[1] - bg[1], c[2] - bg[2]];
    const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
    const t = Math.max(0, Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / dd));
    return Math.hypot(v[0] - t * d[0], v[1] - t * d[1], v[2] - t * d[2]);
}
function at(px: Uint8ClampedArray, W: number, x: number, y: number) { const i = (y * W + x) * 4; return [px[i], px[i + 1], px[i + 2]]; }
