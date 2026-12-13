"""Willy T lip-sync rig v2 (no AI credits): expression poses + mouth sprites, all cut from the GM's talking clip.
Run: python3 make_rig_v2.py   (needs ffmpeg frames in scratch/willy_frames)"""
import os, json
from PIL import Image, ImageDraw, ImageFilter, ImageChops

BR = "/Users/pey10/.gemini/antigravity/brain/c6abdfcb-60d7-41ae-8e1a-b8651db6f65c/"
FR = BR + "scratch/willy_frames/"
OUT = "/Users/pey10/.gemini/antigravity/scratch/wtf-ai/public/mascot/rig/"
os.makedirs(OUT, exist_ok=True)

def frame(i): return Image.open(FR + "f_%03d.jpg" % i).convert("RGB")
def lum(p): return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]

# mood -> [(frame, approx mouth x, y, face scale vs frame 7)]  (scale from pupil distance)
POSES = {
    "neutral":   [(7, 360, 573, 1.0), (181, 360, 573, 1.0)],
    "shocked":   [(97, 360, 575, 1.0), (127, 365, 575, 1.0)],
    "skeptical": [(79, 360, 600, 1.25), (85, 360, 605, 1.18)],
    "smug":      [(145, 360, 600, 1.1), (151, 360, 583, 0.97)],
    "sideeye":   [(55, 360, 570, 1.04), (67, 350, 588, 0.97)],
}
SPRITES = {"closed": (166, 358, 577), "small": (157, 353, 582), "mid": (153, 353, 582), "wide": (152, 354, 582), "o": (127, 365, 575)}

def find_mouth(im, ax, ay, r=28):
    px = im.load(); xs, ys = [], []
    for y in range(ay - r, ay + r):
        for x in range(ax - 45, ax + 45):
            if lum(px[x, y]) < 85: xs.append(x); ys.append(y)
    if len(xs) < 5: return ax, ay, (ax - 20, ay - 4, ax + 20, ay + 4)
    return sum(xs) / len(xs), sum(ys) / len(ys), (min(xs), min(ys), max(xs), max(ys))

def inpaint(im, cx, cy, sc):
    """Erase the mouth: fill a fixed-size ellipse (mouth area only) with smooth skin diffused in from its edge."""
    rx, ry = 44 * sc, 24 * sc
    x0, y0, x1, y1 = int(cx - rx), int(cy - ry), int(cx + rx), int(cy + ry)
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).ellipse((x0, y0, x1, y1), fill=255)
    work = im.copy()
    ring = ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(9)), mask)
    stat = [0, 0, 0]; n = 0
    rp, wp = ring.load(), work.load()
    for y in range(y0 - 6, y1 + 6):
        for x in range(x0 - 6, x1 + 6):
            if rp[x, y]:
                c = wp[x, y]; stat = [stat[k] + c[k] for k in range(3)]; n += 1
    avg = tuple(int(v / max(1, n)) for v in stat)
    work.paste(Image.new("RGB", im.size, avg), (0, 0), mask)
    for _ in range(40):  # diffusion: blur, then restore everything outside the hole
        blurred = work.filter(ImageFilter.GaussianBlur(4))
        work = Image.composite(blurred, im, mask)
    soft = mask.filter(ImageFilter.GaussianBlur(2))
    return Image.composite(work, im, soft)

def sprite(i, ax, ay):
    im = frame(i)
    cx, cy, box = find_mouth(im, ax, ay)
    W, H = 130, 90
    c = im.crop((int(cx - W / 2), int(cy - H / 2), int(cx - W / 2) + W, int(cy - H / 2) + H))
    g = c.convert("L"); gp = g.load()
    border = [gp[x, y] for x in range(W) for y in (0, 1, H - 2, H - 1)] + [gp[x, y] for y in range(H) for x in (0, 1, W - 2, W - 1)]
    skin = sorted(border)[len(border) // 2]
    soft = g.point(lambda v: max(0, min(255, int((skin - v - 12) * 255 / 45))))
    hard = g.point(lambda v: 255 if v < skin - 35 else 0).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))
    filled = hard.copy()
    ImageDraw.floodfill(filled, (0, 0), 128)  # outside -> 128, holes stay 0
    holes = filled.point(lambda v: 255 if v == 0 else 0)
    alpha = ImageChops.lighter(ImageChops.lighter(soft, hard), holes).filter(ImageFilter.GaussianBlur(1))
    rgba = c.copy(); rgba.putalpha(alpha)
    return rgba

meta = {"frameW": 720, "frameH": 1280, "poses": {}, "sprites": {}}
for name, (i, ax, ay) in SPRITES.items():
    sp = sprite(i, ax, ay)
    sp.save(OUT + f"m_{name}.png", optimize=True)
    meta["sprites"][name] = {"file": f"/mascot/rig/m_{name}.png", "w": sp.width, "h": sp.height}

sheet_cells = []
for mood, lst in POSES.items():
    meta["poses"][mood] = []
    for k, (i, ax, ay, sc) in enumerate(lst):
        im = frame(i)
        cx, cy, box = find_mouth(im, ax, ay)
        base = inpaint(im, cx, cy, sc)
        fn = f"p_{mood}_{k}.jpg"
        base.save(OUT + fn, quality=90)
        meta["poses"][mood].append({"file": f"/mascot/rig/{fn}", "cx": round(cx, 1), "cy": round(cy, 1), "scale": sc})
        # check cells: erased / closed / mid / o
        for spn in ("none", "closed", "mid", "o"):
            comp = base.copy()
            if spn != "none":
                sp = Image.open(OUT + f"m_{spn}.png")
                sp = sp.resize((round(sp.width * sc), round(sp.height * sc)), Image.LANCZOS)
                comp.paste(sp, (round(cx - sp.width / 2), round(cy - sp.height / 2)), sp)
            sheet_cells.append(comp.crop((round(cx) - 90, round(cy) - 120, round(cx) + 90, round(cy) + 50)))
json.dump(meta, open(OUT + "rig.json", "w"), indent=1)

cols = 8
rows = (len(sheet_cells) + cols - 1) // cols
sheet = Image.new("RGB", (cols * 180, rows * 170), (30, 30, 30))
for n, c in enumerate(sheet_cells):
    sheet.paste(c, ((n % cols) * 180, (n // cols) * 170))
sheet = sheet.resize((sheet.width * 2 // 3, sheet.height * 2 // 3))
sheet.save(BR + "scratch/rig2_check.png")
print(json.dumps(meta["poses"], indent=0)[:900])
