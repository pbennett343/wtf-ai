"use client";
// "Data animate" (GM, Dec 17): take an uploaded stat graphic on a plain background apart into its real pieces
// (table lines + content blocks) so the video can build it piece by piece and end on the exact graphic. No AI.
// All rects are fractions (0-1) of the image width/height.

export type Rect = { x: number; y: number; w: number; h: number };
export type DataLayout = { bg: string; aspect: number; lines: (Rect & { dir: "h" | "v" })[]; pieces: Rect[] };

const MAX = 700; // analyze on a downscaled copy (fast, plenty for finding blocks)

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
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
        const d = Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]);
        if (d > 60) mask[j] = 1;
    }

    // long thin lines (table rules / dividers): drawn first, then removed from the mask
    const lines: (Rect & { dir: "h" | "v" })[] = [];
    const rowRun = (y: number) => { let best = 0, cur = 0, end = 0; for (let x = 0; x < W; x++) { if (mask[y * W + x]) { cur++; if (cur > best) { best = cur; end = x; } } else cur = 0; } return { len: best, x1: end }; };
    const colRun = (x: number) => { let best = 0, cur = 0, end = 0; for (let y = 0; y < H; y++) { if (mask[y * W + x]) { cur++; if (cur > best) { best = cur; end = y; } } else cur = 0; } return { len: best, y1: end }; };
    for (let y = 0; y < H; y++) {
        const r = rowRun(y);
        if (r.len < W * 0.45) continue;
        let y2 = y;
        while (y2 + 1 < H && rowRun(y2 + 1).len >= W * 0.45 && y2 - y < 5) y2++;
        if (y2 - y > 5) { y = y2; continue; } // too thick: a filled block, not a line
        const x0 = r.x1 - r.len + 1;
        lines.push({ dir: "h", x: x0 / W, y: y / H, w: r.len / W, h: (y2 - y + 1) / H });
        for (let yy = y; yy <= y2; yy++) for (let x = x0; x <= r.x1; x++) mask[yy * W + x] = 0;
        y = y2;
    }
    for (let x = 0; x < W; x++) {
        const r = colRun(x);
        if (r.len < H * 0.35) continue;
        let x2 = x;
        while (x2 + 1 < W && colRun(x2 + 1).len >= H * 0.35 && x2 - x < 5) x2++;
        if (x2 - x > 5) { x = x2; continue; }
        const y0 = r.y1 - r.len + 1;
        lines.push({ dir: "v", x: x / W, y: y0 / H, w: (x2 - x + 1) / W, h: r.len / H });
        for (let xx = x; xx <= x2; xx++) for (let y = y0; y <= r.y1; y++) mask[y * W + xx] = 0;
        x = x2;
    }

    // content blocks: rows of content (bands), then pieces separated by horizontal gaps inside each band
    const rowHas = (y: number) => { for (let x = 0; x < W; x++) if (mask[y * W + x]) return true; return false; };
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
        const out: Rect[] = [];
        bands.forEach(([y0, y1]) => {
            const colHas = (x: number) => { for (let y = y0; y <= y1; y++) if (mask[y * W + x]) return true; return false; };
            let x = 0;
            while (x < W) {
                if (!colHas(x)) { x++; continue; }
                let x2 = x, gap = 0;
                while (x2 + 1 < W && gap < gapPx) { x2++; if (colHas(x2)) gap = 0; else gap++; }
                while (x2 > x && !colHas(x2)) x2--;
                // tighten vertically to this piece's own content
                let t = y1, b = y0;
                for (let yy = y0; yy <= y1; yy++) for (let xx = x; xx <= x2; xx++) if (mask[yy * W + xx]) { if (yy < t) t = yy; if (yy > b) b = yy; }
                if ((x2 - x + 1) * (b - t + 1) >= 6) out.push({ x: x / W, y: t / H, w: (x2 - x + 1) / W, h: (b - t + 1) / H });
                x = x2 + 1;
            }
        });
        return out;
    };
    // word-sized pieces; merge more aggressively if there are too many for a 2-3s build
    let gap = Math.max(6, Math.round(W * 0.018));
    let pieces = piecesFor(gap);
    while (pieces.length > 90 && gap < W * 0.2) { gap = Math.round(gap * 1.6); pieces = piecesFor(gap); }
    // small padding so anti-aliased edges aren't clipped
    const pad = (r: Rect): Rect => {
        const px2 = 2 / W, py2 = 2 / H;
        const x = Math.max(0, r.x - px2), y = Math.max(0, r.y - py2);
        return { x, y, w: Math.min(1 - x, r.w + px2 * 2), h: Math.min(1 - y, r.h + py2 * 2) };
    };
    return {
        bg: `rgb(${bg[0]},${bg[1]},${bg[2]})`,
        aspect: img.width / img.height,
        lines: lines.sort((a, b) => (a.dir === b.dir ? (a.dir === "h" ? a.y - b.y : a.x - b.x) : a.dir === "h" ? -1 : 1)).map((l) => ({ ...pad(l), dir: l.dir })),
        pieces: pieces.map(pad),
    };
}

function at(px: Uint8ClampedArray, W: number, x: number, y: number) { const i = (y * W + x) * 4; return [px[i], px[i + 1], px[i + 2]]; }
