import os, subprocess, json
from PIL import Image, ImageDraw, ImageFilter

BR = "/Users/pey10/.gemini/antigravity/brain/c6abdfcb-60d7-41ae-8e1a-b8651db6f65c/"
CLIP = BR + ".user_uploaded/media_1797114072728_9bf80794.mp4"
FR = BR + "scratch/willy_frames/"
OUT = "/Users/pey10/.gemini/antigravity/scratch/wtf-ai/public/mascot/rig/"
os.makedirs(FR, exist_ok=True); os.makedirs(OUT, exist_ok=True)
if not os.listdir(FR):
    subprocess.run(["ffmpeg", "-v", "error", "-i", CLIP, "-q:v", "2", FR + "f_%03d.jpg"], check=True)
files = sorted(os.listdir(FR))

# mouth search box (720x1280 frame): around the mouth, below the eyes
BOX = (305, 540, 420, 612)

def lum(p): return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]

def analyze(path):
    im = Image.open(path).convert("RGB")
    px = im.load()
    xs, ys = [], []
    for y in range(BOX[1], BOX[3]):
        for x in range(BOX[0], BOX[2]):
            if lum(px[x, y]) < 85:
                xs.append(x); ys.append(y)
    if len(xs) < 6:
        return None
    return dict(file=path, n=len(xs), cx=sum(xs) / len(xs), cy=sum(ys) / len(ys),
                w=max(xs) - min(xs) + 1, h=max(ys) - min(ys) + 1)

data = [d for d in (analyze(FR + f) for f in files) if d]
# closed mouth = flattest dark line
closed = sorted([d for d in data if d["h"] <= 7], key=lambda d: d["n"])
base = closed[len(closed) // 2] if closed else min(data, key=lambda d: d["h"])
bx, by = base["cx"], base["cy"]
print("frames", len(files), "analyzed", len(data), "base", os.path.basename(base["file"]), base)

def eyes_clear(d):
    im = Image.open(d["file"]).convert("L")
    strip = im.crop((int(d["cx"]) - 60, int(d["cy"]) - 30, int(d["cx"]) + 60, int(d["cy"]) - 18))
    vals = list(strip.getdata())
    return sum(vals) / len(vals) > 150 and min(vals) > 105
def near(d): return abs(d["cx"] - bx) < 10 and abs(d["cy"] - by) < 10 and d["w"] <= 80 and d["h"] <= 32
opens = [d for d in data if near(d) and d["h"] > 7 and eyes_clear(d)]
print("usable open frames", len(opens))
def pick(cands, key):
    return sorted(cands, key=key)[len(cands) // 2] if cands else None
small = pick([d for d in opens if d["h"] <= 12], lambda d: d["n"])
mid = pick([d for d in opens if 12 < d["h"] <= 20 and d["w"] / d["h"] >= 2], lambda d: d["n"])
wide = sorted([d for d in opens if d["h"] > 16 and d["w"] >= 58], key=lambda d: -d["n"])
wide = wide[0] if wide else None
oshape = sorted([d for d in opens if d["h"] >= 12 and d["w"] / d["h"] < 1.6], key=lambda d: -d["h"])
oshape = oshape[0] if oshape else None
chosen = {"1_small": small, "2_mid": mid, "3_wide": wide, "4_o": oshape}
for k, v in chosen.items():
    print(k, v and (os.path.basename(v["file"]), round(v["w"]), round(v["h"]), round(v["cx"]), round(v["cy"])))

base_im = Image.open(base["file"]).convert("RGB")
base_im.save(OUT + "base.jpg", quality=92)

# feathered ellipse patch around each mouth, pasted so its mouth center lands on the base mouth center
PW, PH = 130, 72
mask = Image.new("L", (PW, PH), 0)
ImageDraw.Draw(mask).ellipse((12, 10, PW - 12, PH - 10), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(7))
meta = {"w": base_im.width, "h": base_im.height, "mouth": [round(bx), round(by)], "shapes": {}}
sheet = Image.new("RGB", (5 * 300, 300), (40, 40, 40))
crop0 = base_im.crop((int(bx) - 150, int(by) - 150, int(bx) + 150, int(by) + 150))
sheet.paste(crop0, (0, 0))
for i, (k, d) in enumerate(chosen.items()):
    if not d:
        continue
    src = Image.open(d["file"]).convert("RGB")
    patch = src.crop((int(d["cx"] - PW / 2), int(d["cy"] - PH / 2), int(d["cx"] - PW / 2) + PW, int(d["cy"] - PH / 2) + PH))
    layer = Image.new("RGBA", base_im.size, (0, 0, 0, 0))
    pos = (int(bx - PW / 2), int(by - PH / 2))
    layer.paste(patch, pos, mask)
    layer.save(OUT + f"mouth_{k}.png", optimize=True)
    meta["shapes"][k] = os.path.basename(d["file"])
    comp = base_im.copy(); comp.paste(patch, pos, mask)
    sheet.paste(comp.crop((int(bx) - 150, int(by) - 150, int(bx) + 150, int(by) + 150)), ((i + 1) * 300, 0))
json.dump(meta, open(OUT + "rig.json", "w"))
sheet.save(BR + "scratch/rig_check.png")
