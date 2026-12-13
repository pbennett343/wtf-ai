"""Willy T lip-sync rig v3 (no AI credits): expression + body-motion poses & mouth sprites from the GM's Flow clips.
Run: python3 make_rig_v2.py
"""
import os, json
from PIL import Image, ImageDraw, ImageFilter, ImageChops

BR = "/Users/pey10/.gemini/antigravity/brain/c6abdfcb-60d7-41ae-8e1a-b8651db6f65c/"
SCR = BR + "scratch/"
OUT = "/Users/pey10/.gemini/antigravity/scratch/wtf-ai/public/mascot/rig/"
os.makedirs(OUT, exist_ok=True)

SOURCES = {
    "w": SCR + "willy_frames/f_%03d.jpg",
    "a": SCR + "flow1_frames/a_%03d.jpg",
    "b": SCR + "flow2_frames/b_%03d.jpg",
}

def frame(src, i): return Image.open(SOURCES[src] % i).convert("RGB")
def lum(p): return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]

# mood -> [(src, frame, approx mouth x, y, face scale vs w:7)]
POSES = {
    "neutral":   [("w", 7, 363, 574, 1.0), ("b", 39, 363, 574, 1.0)],
    "shocked":   [("a", 3, 360, 586, 1.0), ("a", 5, 358, 566, 1.0)],
    "skeptical": [("a", 8, 358, 575, 1.0), ("a", 10, 351, 568, 1.0)],
    "smug":      [("b", 9, 362, 574, 1.0), ("b", 37, 366, 574, 1.0)],
    "sideeye":   [("w", 55, 360, 570, 1.04), ("w", 67, 350, 588, 0.97)],
    "explain":   [("b", 5, 356, 575, 1.0), ("b", 27, 367, 570, 1.0), ("b", 33, 337, 571, 1.0)],
    "count":     [("b", 11, 370, 565, 1.0), ("b", 13, 368, 575, 1.0), ("b", 15, 368, 575, 1.0)],
    "notes":     [("b", 21, 367, 610, 1.0), ("b", 25, 365, 572, 1.0)],
    "leanin":    [("a", 15, 365, 608, 1.05), ("a", 16, 361, 638, 1.1)],
    "point":     [("a", 21, 373, 557, 1.0), ("a", 23, 369, 546, 1.0)],
    "laugh":     [("a", 27, 357, 550, 1.0), ("a", 29, 363, 555, 1.0)],
    "mindblown": [("a", 33, 350, 607, 1.0), ("a", 35, 352, 626, 1.0)],
}
SPRITES = {
    "closed": ("w", 166, 358, 577),
    "small":  ("w", 157, 353, 582),
    "mid":    ("w", 153, 353, 582),
    "wide":   ("w", 152, 354, 582),
    "o":      ("w", 127, 365, 575),
}

def find_mouth(im, ax, ay, r=24):
    px = im.load(); xs, ys = [], []
    for y in range(ay - r, ay + r):
        for x in range(ax - 44, ax + 44):
            if lum(px[x, y]) < 92: xs.append(x); ys.append(y)
    if len(xs) < 5: return ax, ay, (ax - 20, ay - 4, ax + 20, ay + 4)
    return sum(xs) / len(xs), sum(ys) / len(ys), (min(xs), min(ys), max(xs), max(ys))

def inpaint(im, cx, cy, sc, box):
    """Erase the mouth: fill an ellipse sized to the mouth with smooth skin diffused in from its edge."""
    bw, bh = box[2] - box[0], box[3] - box[1]
    rx = max(42 * sc, bw * 0.65)
    ry = max(22 * sc, bh * 0.85)
    x0, y0, x1, y1 = int(cx - rx), int(cy - ry), int(cx + rx), int(cy + ry)
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).ellipse((x0, y0, x1, y1), fill=255)
    work = im.copy()
    ring = ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(9)), mask)
    stat = [0, 0, 0]; n = 0
    rp, wp = ring.load(), work.load()
    for y in range(max(0, y0 - 6), min(im.height, y1 + 6)):
        for x in range(max(0, x0 - 6), min(im.width, x1 + 6)):
            if rp[x, y]:
                c = wp[x, y]; stat = [stat[k] + c[k] for k in range(3)]; n += 1
    avg = tuple(int(v / max(1, n)) for v in stat)
    work.paste(Image.new("RGB", im.size, avg), (0, 0), mask)
    for _ in range(44):
        blurred = work.filter(ImageFilter.GaussianBlur(4))
        work = Image.composite(blurred, im, mask)
    soft = mask.filter(ImageFilter.GaussianBlur(2))
    return Image.composite(work, im, soft)

def sprite(src, i, ax, ay):
    im = frame(src, i)
    cx, cy, _ = find_mouth(im, ax, ay)
    W, H = 130, 90
    c = im.crop((int(cx - W / 2), int(cy - H / 2), int(cx - W / 2) + W, int(cy - H / 2) + H))
    g = c.convert("L"); gp = g.load()
    border = [gp[x, y] for x in range(W) for y in (0, 1, H - 2, H - 1)] + [gp[x, y] for y in range(H) for x in (0, 1, W - 2, W - 1)]
    skin = sorted(border)[len(border) // 2]
    soft = g.point(lambda v: max(0, min(255, int((skin - v - 12) * 255 / 45))))
    hard = g.point(lambda v: 255 if v < skin - 35 else 0).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))
    filled = hard.copy()
    ImageDraw.floodfill(filled, (0, 0), 128)
    holes = filled.point(lambda v: 255 if v == 0 else 0)
    alpha = ImageChops.lighter(ImageChops.lighter(soft, hard), holes).filter(ImageFilter.GaussianBlur(1))
    rgba = c.copy(); rgba.putalpha(alpha)
    return rgba

meta = {"frameW": 720, "frameH": 1280, "poses": {}, "sprites": {}}
for name, (src, i, ax, ay) in SPRITES.items():
    sp = sprite(src, i, ax, ay)
    sp.save(OUT + f"m_{name}.png", optimize=True)
    meta["sprites"][name] = {"file": f"/mascot/rig/m_{name}.png", "w": sp.width, "h": sp.height}

sheet_cells = []
for mood, lst in POSES.items():
    meta["poses"][mood] = []
    for k, (src, i, ax, ay, sc) in enumerate(lst):
        im = frame(src, i)
        cx, cy, box = find_mouth(im, ax, ay)
        base = inpaint(im, cx, cy, sc, box)
        fn = f"p_{mood}_{k}.jpg"
        base.save(OUT + fn, quality=90)
        meta["poses"][mood].append({"file": f"/mascot/rig/{fn}", "cx": round(cx, 1), "cy": round(cy, 1), "scale": sc})
        for spn in ("none", "closed", "mid", "o"):
            comp = base.copy()
            if spn != "none":
                sp = Image.open(OUT + f"m_{spn}.png")
                sp = sp.resize((round(sp.width * sc), round(sp.height * sc)), Image.LANCZOS)
                comp.paste(sp, (round(cx - sp.width / 2), round(cy - sp.height / 2)), sp)
            sheet_cells.append(comp.crop((round(cx) - 90, round(cy) - 120, round(cx) + 90, round(cy) + 50)))

json.dump(meta, open(OUT + "rig.json", "w"), indent=1)

# Update src/components/video/rig.ts directly
moods_ts = ", ".join(f'"{m}"' for m in meta["poses"].keys())
rig_ts = (
    "// AUTO-GENERATED from public/mascot/rig/rig.json by make_rig_v2.py — Willy T expression & motion poses + mouth sprites.\n"
    "export type RigPose = { file: string; cx: number; cy: number; scale: number };\n"
    "export type Rig = { frameW: number; frameH: number; poses: Record<string, RigPose[]>; sprites: Record<string, { file: string; w: number; h: number }> };\n"
    f"export const MOODS = [{moods_ts}] as const;\n"
    '// mouth level -> sprite: 0 closed, 1 small, 2 mid, 3 wide, 4 o\n'
    'export const MOUTH_SPRITES = ["closed", "small", "mid", "wide", "o"];\n'
    f"export const RIG: Rig = {json.dumps(meta, indent=4)};\n"
)
open("/Users/pey10/.gemini/antigravity/scratch/wtf-ai/src/components/video/rig.ts", "w").write(rig_ts)

cols = 8
rows = (len(sheet_cells) + cols - 1) // cols
sheet = Image.new("RGB", (cols * 180, rows * 170), (30, 30, 30))
for n, c in enumerate(sheet_cells):
    sheet.paste(c, ((n % cols) * 180, (n // cols) * 170))
sheet = sheet.resize((sheet.width * 2 // 3, sheet.height * 2 // 3))
sheet.save(SCR + "rig3_check.png")
print("Moods generated:", list(meta["poses"].keys()), "Total poses:", sum(len(v) for v in meta["poses"].values()))
