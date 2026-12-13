"""Willy T lip-sync rig v4 (no AI credits): expression + body-motion poses & mouth sprites from the GM's Flow clips.

How it works:
  1. Mouth sprites = ONLY the dark mouth shape (no skin, no shading, no background), solid dark color, soft 1px edge.
  2. Poses = Flow frames with the original mouth found as a connected dark blob, then erased (blob + its lip shading)
     by diffusing the surrounding skin inward. The sprite is placed where the old mouth was.
Run: python3 make_rig_v2.py   -> writes public/mascot/rig/* and src/components/video/rig.ts, plus a check sheet.
"""
import os, json
from collections import deque
from PIL import Image, ImageDraw, ImageFilter

BR = "/Users/pey10/.gemini/antigravity/brain/c6abdfcb-60d7-41ae-8e1a-b8651db6f65c/"
SCR = BR + "scratch/"
ROOT = "/Users/pey10/.gemini/antigravity/scratch/wtf-ai/"
OUT = ROOT + "public/mascot/rig/"
os.makedirs(OUT, exist_ok=True)

SOURCES = {
    "w": SCR + "willy_frames/f_%03d.jpg",   # original 8s talking clip
    "a": SCR + "flow1_frames/a_%03d.jpg",   # Flow clip 1: big reactions (4 fps)
    "b": SCR + "flow2_frames/b_%03d.jpg",   # Flow clip 2: storytelling gestures (4 fps)
}
MOUTH_RGB = (24, 22, 26)

def frame(src, i): return Image.open(SOURCES[src] % i).convert("RGB")

# mood -> [(src, frame, approx mouth x, approx mouth y, face scale)]
POSES = {
    "neutral":   [("w", 7, 363, 574, 1.0), ("b", 39, 362, 574, 1.0)],
    "shocked":   [("a", 3, 360, 586, 1.0)],
    "skeptical": [("a", 8, 358, 575, 1.0), ("a", 10, 351, 568, 1.0)],
    "smug":      [("b", 9, 362, 574, 1.0), ("b", 37, 366, 574, 1.0)],
    "sideeye":   [("w", 55, 360, 570, 1.04)],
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

def gray(im): return im.convert("L")

def local_skin(g, ax, ay, rx=60, ry=40):
    """Median brightness of a ring around the mouth area = the face's skin tone there."""
    px = g.load(); vals = []
    for x in range(ax - rx, ax + rx):
        for y in (ay - ry, ay + ry):
            vals.append(px[x, y])
    for y in range(ay - ry, ay + ry):
        for x in (ax - rx, ax + rx):
            vals.append(px[x, y])
    vals.sort()
    return vals[len(vals) // 2]

def mouth_blob(g, ax, ay, rx=46, ry=30, drop=55):
    """Connected dark blob nearest (ax, ay): the actual mouth. Returns set of (x, y)."""
    skin = local_skin(g, ax, ay)
    thr = skin - drop
    px = g.load()
    dark = set((x, y) for x in range(ax - rx, ax + rx) for y in range(ay - ry, ay + ry) if px[x, y] < thr)
    seen, blobs = set(), []
    for p in dark:
        if p in seen: continue
        comp, q = [], deque([p]); seen.add(p)
        while q:
            x, y = q.popleft(); comp.append((x, y))
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if (nx, ny) in dark and (nx, ny) not in seen:
                    seen.add((nx, ny)); q.append((nx, ny))
        if len(comp) >= 12: blobs.append(comp)
    if not blobs: return set(), skin
    def score(c):
        cx = sum(p[0] for p in c) / len(c); cy = sum(p[1] for p in c) / len(c)
        return ((cx - ax) ** 2 + (cy - ay) ** 2) ** 0.5 - len(c) * 0.05
    return set(min(blobs, key=score)), skin

def blob_mask(size, blob, grow):
    m = Image.new("L", size, 0); mp = m.load()
    for x, y in blob: mp[x, y] = 255
    if grow: m = m.filter(ImageFilter.MaxFilter(grow * 2 + 1))
    return m

def make_sprite(src, i, ax, ay):
    im = frame(src, i); g = gray(im)
    blob, skin = mouth_blob(g, ax, ay)
    xs = [p[0] for p in blob]; ys = [p[1] for p in blob]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    W, H = 130, 90
    x0, y0 = int(round(cx - W / 2)), int(round(cy - H / 2))
    # anti-aliased alpha from darkness, but ONLY within 2px of the mouth blob (kills shading / background)
    near = blob_mask(im.size, blob, 2).crop((x0, y0, x0 + W, y0 + H))
    gc = g.crop((x0, y0, x0 + W, y0 + H))
    lo, hi = skin - 70, skin - 25
    dark = gc.point(lambda v: 255 if v <= lo else 0 if v >= hi else int((hi - v) * 255 / (hi - lo)))
    alpha = Image.composite(dark, Image.new("L", (W, H), 0), near)
    # solid, smooth shape: fill interior holes (teeth/tongue highlights), then round off jagged edges
    solid = alpha.point(lambda v: 255 if v > 90 else 0)
    ff = solid.copy(); ImageDraw.floodfill(ff, (0, 0), 128)
    solid = Image.composite(Image.new("L", (W, H), 255), solid, ff.point(lambda v: 255 if v == 0 else 0))
    smooth = solid.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.6))
    alpha = smooth.point(lambda v: 0 if v < 70 else 255 if v > 185 else int((v - 70) * 255 / 115))
    sp = Image.new("RGBA", (W, H), MOUTH_RGB + (0,)); sp.putalpha(alpha)
    return sp

def erase_mouth(im, ax, ay):
    g = gray(im)
    blob, skin = mouth_blob(g, ax, ay)
    if not blob: return im, ax, ay, 0
    xs = [p[0] for p in blob]; ys = [p[1] for p in blob]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    # cover the mouth plus its lip / corner shading
    lip = mouth_blob(g, ax, ay, drop=18)[0] | blob
    mask = blob_mask(im.size, lip, 7).filter(ImageFilter.GaussianBlur(3)).point(lambda v: 255 if v > 30 else 0)
    work = im.copy()
    # diffusion fill: repeatedly blur and put back the untouched pixels outside the hole
    for r in (12, 8, 6, 4, 3, 2, 2, 1):
        for _ in range(10):
            work = Image.composite(work.filter(ImageFilter.GaussianBlur(r)), im, mask)
    soft = mask.filter(ImageFilter.GaussianBlur(2.5))
    return Image.composite(work, im, soft), cx, cy, len(blob)

meta = {"frameW": 720, "frameH": 1280, "poses": {}, "sprites": {}}
for name, (src, i, ax, ay) in SPRITES.items():
    sp = make_sprite(src, i, ax, ay)
    sp.save(OUT + f"m_{name}.png", optimize=True)
    meta["sprites"][name] = {"file": f"/mascot/rig/m_{name}.png", "w": sp.width, "h": sp.height}

# remove pose files from older builds so nothing stale ships
for f in os.listdir(OUT):
    if f.startswith("p_") and f.endswith(".jpg"): os.remove(OUT + f)

cells, report = [], []
for mood, lst in POSES.items():
    meta["poses"][mood] = []
    for k, (src, i, ax, ay, sc) in enumerate(lst):
        base, cx, cy, n = erase_mouth(frame(src, i), ax, ay)
        report.append(f"{mood}_{k}: blob={n}px at ({cx:.0f},{cy:.0f})")
        fn = f"p_{mood}_{k}.jpg"
        base.save(OUT + fn, quality=92)
        meta["poses"][mood].append({"file": f"/mascot/rig/{fn}", "cx": round(cx, 1), "cy": round(cy, 1), "scale": sc})
        for spn in ("none", "closed", "wide"):
            comp = base.copy()
            if spn != "none":
                sp = Image.open(OUT + f"m_{spn}.png")
                sp = sp.resize((round(sp.width * sc), round(sp.height * sc)), Image.LANCZOS)
                comp.paste(sp, (round(cx - sp.width / 2), round(cy - sp.height / 2)), sp)
            c = comp.crop((round(cx) - 120, round(cy) - 190, round(cx) + 120, round(cy) + 70)).resize((180, 195))
            ImageDraw.Draw(c).text((4, 2), f"{mood}_{k} {spn}", fill=(255, 220, 0))
            cells.append(c)

json.dump(meta, open(OUT + "rig.json", "w"), indent=1)
moods_ts = ", ".join(f'"{m}"' for m in meta["poses"])
open(ROOT + "src/components/video/rig.ts", "w").write(
    "// AUTO-GENERATED by public/mascot/rig/make_rig_v2.py — Willy T poses (mouth erased) + mouth sprites.\n"
    "export type RigPose = { file: string; cx: number; cy: number; scale: number };\n"
    "export type Rig = { frameW: number; frameH: number; poses: Record<string, RigPose[]>; sprites: Record<string, { file: string; w: number; h: number }> };\n"
    f"export const MOODS = [{moods_ts}] as const;\n"
    "// mouth level -> sprite: 0 closed, 1 small, 2 mid, 3 wide, 4 o\n"
    'export const MOUTH_SPRITES = ["closed", "small", "mid", "wide", "o"];\n'
    f"export const RIG: Rig = {json.dumps(meta, indent=4)};\n"
)

cols = 6
sheet = Image.new("RGB", (cols * 180, ((len(cells) + cols - 1) // cols) * 195), (20, 20, 20))
for n, c in enumerate(cells): sheet.paste(c, ((n % cols) * 180, (n // cols) * 195))
sheet.save(SCR + "rig4_check.jpg", quality=85)
spr = Image.new("RGB", (5 * 130, 90), (212, 212, 212))
for k, n in enumerate(SPRITES):
    s = Image.open(OUT + f"m_{n}.png"); spr.paste(s, (k * 130, 0), s)
spr.save(SCR + "rig4_sprites.png")
print("\n".join(report))
