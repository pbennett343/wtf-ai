// MP4 export that runs in the browser: redraws the Willy T video onto a canvas in real time
// (same timing + same motion math as the preview) and records it with the Willy T audio.
// No servers, no extra cost. The tab must stay open/visible while it records.
import { interpolate, spring } from "remotion";
import type { PhotoFraming, WtfVideoProps } from "./WtfVideo";
import { SPLIT, WILLY_CROP, defaultTransition } from "./WtfVideo";
import { MOUTH_SPRITES } from "./rig";

const W = 1080;
const H = 1920;
const FPS = 30;
const YELLOW = "#FFD60A";
const FONT = "Montserrat";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const DEFAULT_FRAME: PhotoFraming = { x: 50, y: 0, zoom: 1 };
const clean = (w: string) => w.toLowerCase().replace(/[^\w'-]/g, "");

const loadImg = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = async () => {
            try { if (img.decode) await img.decode(); } catch { /* already loaded */ }
            resolve(img);
        };
        img.onerror = () => resolve(null);
        img.src = src;
    });

const pickMime = () => {
    const opts = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
    for (const m of opts) if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
    return "";
};

async function ensureFont() {
    if (!document.querySelector("link[data-wtf-font]")) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "https://fonts.googleapis.com/css2?family=Montserrat:wght@800;900&display=swap";
        link.setAttribute("data-wtf-font", "1");
        document.head.appendChild(link);
        await new Promise((r) => { link.onload = r; link.onerror = r; setTimeout(r, 2500); });
    }
    try { await document.fonts.load(`900 84px ${FONT}`); } catch { /* falls back to Arial Black */ }
}

// Draw an image "object-fit: cover" with user crop framing (default top-center: x=50, y=0, zoom=1),
// then apply beat animation zoom & shift around the frame center. Matches WtfVideo CSS math 1:1.
function drawCoverFramed(
    ctx: CanvasRenderingContext2D,
    src: CanvasImageSource,
    sw: number,
    sh: number,
    framing: PhotoFraming = DEFAULT_FRAME,
    animScale = 1,
    dx = 0,
    dy = 0,
) {
    if (!sw || !sh) return;
    const s = Math.max(W / sw, H / sh);
    const zw = sw * s * framing.zoom;
    const zh = sh * s * framing.zoom;
    const zx = (W - zw) * (framing.x / 100);
    const zy = (H - zh) * (framing.y / 100);
    const x = W / 2 + (zx - W / 2) * animScale + dx;
    const y = H / 2 + (zy - H / 2) * animScale + dy;
    ctx.drawImage(src, x, y, zw * animScale, zh * animScale);
}

// Pre-render a true Gaussian-like blurred dark backdrop using downscale-upscale (works on iOS Safari where ctx.filter fails).
function makeBlurredBackdrop(img: HTMLImageElement): HTMLCanvasElement {
    const c1 = document.createElement("canvas");
    c1.width = 54;
    c1.height = 96;
    const x1 = c1.getContext("2d")!;
    x1.imageSmoothingEnabled = true;
    x1.imageSmoothingQuality = "high";
    const sw = img.naturalWidth || W;
    const sh = img.naturalHeight || H;
    const s = Math.max(c1.width / sw, c1.height / sh) * 1.2;
    const w = sw * s, h = sh * s;
    x1.drawImage(img, (c1.width - w) / 2, (c1.height - h) / 2, w, h);

    const c2 = document.createElement("canvas");
    c2.width = 24;
    c2.height = 42;
    const x2 = c2.getContext("2d")!;
    x2.imageSmoothingEnabled = true;
    x2.drawImage(c1, 0, 0, c2.width, c2.height);

    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const xo = out.getContext("2d")!;
    xo.imageSmoothingEnabled = true;
    xo.imageSmoothingQuality = "high";
    xo.drawImage(c2, 0, 0, W, H);
    xo.fillStyle = "rgba(0,0,0,0.58)";
    xo.fillRect(0, 0, W, H);
    return out;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    const rr = (ctx as any).roundRect;
    if (typeof rr === "function") rr.call(ctx, x, y, w, h, r);
    else ctx.rect(x, y, w, h);
}

export async function exportMp4(
    props: WtfVideoProps,
    durationInFrames: number,
    onProgress?: (p: number) => void,
    existingActx?: AudioContext,
): Promise<{ blob: Blob; ext: string }> {
    const track = props.willyTrack && props.willyTrack.segments.length ? props.willyTrack : null;
    if (!props.audioUrl && !track) throw new Error("No voice-over yet. Click Make Video first.");
    const mime = pickMime();
    if (!mime) throw new Error("This browser can't record video. Try Chrome or Safari.");

    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
    const actx = existingActx || new AC();
    if (actx.state === "suspended") await actx.resume().catch(() => undefined);

    const useRig = !!props.rig;

    const [, photoImgs, audioArrayBuf] = await Promise.all([
        ensureFont(),
        Promise.all(props.photos.map((p) => loadImg(p))),
        track ? Promise.resolve(null) : fetch(props.audioUrl!).then((r) => r.arrayBuffer()),
    ]);

    const poseImgs = new Map<string, HTMLImageElement | null>();
    let spriteImgs: (HTMLImageElement | null)[] = [];
    if (useRig) {
        const files = Array.from(new Set(Object.values(props.rig!.poses).flat().map((p) => p.file)));
        const [loadedPoses, loadedSprites] = await Promise.all([
            Promise.all(files.map((f) => loadImg(f))),
            Promise.all(MOUTH_SPRITES.map((n) => (props.rig!.sprites[n] ? loadImg(props.rig!.sprites[n].file) : Promise.resolve(null)))),
        ]);
        files.forEach((f, i) => poseImgs.set(f, loadedPoses[i]));
        spriteImgs = loadedSprites;
    }

    // Only load fallback video if rig is absent (avoids 5s off-DOM video stall on iPhone).
    let willy: HTMLVideoElement | null = null;
    if (!useRig) {
        willy = document.createElement("video");
        willy.src = props.willyClip;
        willy.muted = true;
        willy.loop = true;
        willy.playsInline = true;
        willy.preload = "auto";
        await new Promise((r) => { willy!.oncanplaythrough = r; willy!.onerror = r; setTimeout(r, 4000); willy!.load(); });
    }

    // Willy Narrates: one hidden <video> per generated chunk file (drawn onto the canvas) + its decoded audio.
    const wVids = new Map<string, HTMLVideoElement>();
    const wBufs = new Map<string, AudioBuffer>();
    let studioBlur: HTMLCanvasElement | null = null;
    if (track) {
        const srcs = Array.from(new Set(track.segments.map((s) => s.src)));
        await Promise.all(srcs.map(async (src) => {
            const v = document.createElement("video");
            v.src = src; v.muted = true; v.playsInline = true; v.preload = "auto";
            await new Promise((r) => { v.oncanplaythrough = r; v.onerror = r; setTimeout(r, 6000); v.load(); });
            wVids.set(src, v);
            try { wBufs.set(src, await actx.decodeAudioData(await (await fetch(src)).arrayBuffer())); } catch { /* silent chunk */ }
        }));
        const studio = await loadImg("/mascot/frames/F_studio_desk_v5.jpg");
        if (studio) studioBlur = makeBlurredBackdrop(studio);
    }
    const segAt = (t: number) => track!.segments.find((s) => t >= s.start - 0.001 && t < s.start + (s.to - s.from) - 0.001) || track!.segments[track!.segments.length - 1];
    // keep the right chunk video playing at the right spot (corrects drift > 0.25s)
    const syncWilly = (t: number) => {
        const seg = segAt(t);
        const want = seg.from + (t - seg.start);
        wVids.forEach((v, src) => {
            if (src !== seg.src) { if (!v.paused) v.pause(); return; }
            if (v.paused) { v.currentTime = want; v.play().catch(() => undefined); }
            else if (Math.abs(v.currentTime - want) > 0.25) v.currentTime = want;
        });
        return wVids.get(seg.src) || null;
    };

    // Pre-blur every photo once before recording starts.
    const blurredPhotos = photoImgs.map((im) => (im ? makeBlurredBackdrop(im) : null));

    const dest = actx.createMediaStreamDestination();
    const source = actx.createBufferSource();
    if (audioArrayBuf) {
        source.buffer = await actx.decodeAudioData(audioArrayBuf);
        source.connect(dest);
    }

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;

    const stream = canvas.captureStream(FPS);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 160_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });

    const emphasis = new Set<string>();
    props.beats.forEach((b) => (b.emphasis || []).forEach((e) => String(e).split(/\s+/).forEach((w) => { const c = clean(w); if (c) emphasis.add(c); })));

    const total = durationInFrames / FPS;
    let willyPlaying = false;

    const photoFor = (i: number) => {
        const b = props.beats[i];
        const fallbackIdx = photoImgs.length ? i % photoImgs.length : -1;
        const pIdx = b.photo !== null && b.photo !== undefined && photoImgs[b.photo] ? b.photo : fallbackIdx;
        const own = b.photo !== null && b.photo !== undefined ? photoImgs[b.photo] || null : null;
        const bg = own || (pIdx >= 0 ? photoImgs[pIdx] : null);
        const bgBlur = b.photo !== null && b.photo !== undefined && blurredPhotos[b.photo]
            ? blurredPhotos[b.photo]
            : pIdx >= 0 ? blurredPhotos[pIdx] : null;
        const framing = pIdx >= 0 ? props.photoFraming?.[pIdx] || DEFAULT_FRAME : DEFAULT_FRAME;
        return { own, bg, bgBlur, framing };
    };

    const drawBeat = (i: number, f: number, dur: number) => {
        const b = props.beats[i];
        const { own, bg, bgBlur, framing } = photoFor(i);
        const still = !b.willy && b.visual === "none";
        const tr = track ? (b.transition || defaultTransition(b.layout)) : still ? "cut" : "zoom";
        const punch = tr === "zoom" ? interpolate(f, [0, 5], [1.08, 1], clamp) : 1;
        const whip = tr === "whip" ? interpolate(f, [0, 6], [W, 0], clamp) : 0;
        ctx.save();
        ctx.translate(W / 2 + whip, H / 2);
        ctx.scale(punch, punch);
        ctx.translate(-W / 2, -H / 2);

        if (track && (b.layout === "willy" || b.layout === "split")) {
            const v = syncWilly(b.start + f / FPS);
            if (b.layout === "willy") {
                const scale = (i % 2 ? 1.1 : 1.0) + interpolate(f, [0, Math.max(1, dur)], [0, 0.06], clamp);
                ctx.save();
                ctx.translate(W / 2, H * 0.35); ctx.scale(scale, scale); ctx.translate(-W / 2, -H * 0.35);
                if (v && v.videoWidth) drawCoverFramed(ctx, v, v.videoWidth, v.videoHeight, { x: 50, y: 50, zoom: 1 });
                ctx.restore();
            } else {
                // top panel: blurred copy + whole photo (contain), slow zoom or slam
                ctx.save();
                ctx.beginPath(); ctx.rect(0, 0, W, SPLIT.topH); ctx.clip();
                if (bgBlur) ctx.drawImage(bgBlur, 0, (H - SPLIT.topH) / 2, W, SPLIT.topH, 0, 0, W, SPLIT.topH);
                if (bg) {
                    const impact = b.visual === "impact" || b.visual === "big_number" || b.visual === "counter_bars";
                    const s = spring({ frame: f, fps: FPS, config: { damping: 9, mass: 0.5 } });
                    const z = impact ? interpolate(s, [0, 1], [1.25, 1]) : interpolate(f, [0, Math.max(1, dur)], [1, 1.05], clamp);
                    const fit = Math.min(W / bg.naturalWidth, SPLIT.topH / bg.naturalHeight) * z;
                    const iw = bg.naturalWidth * fit, ih = bg.naturalHeight * fit;
                    ctx.drawImage(bg, (W - iw) / 2, (SPLIT.topH - ih) / 2, iw, ih);
                    const flash = impact ? interpolate(f, [0, 4], [0.5, 0], clamp) : 0;
                    if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, W, SPLIT.topH); }
                }
                ctx.restore();
                ctx.fillStyle = "#fff";
                ctx.fillRect(0, SPLIT.topH, W, SPLIT.line);
                // bottom panel: blurred studio + Willy zoomed out so his whole head shows
                ctx.save();
                ctx.beginPath(); ctx.rect(0, SPLIT.botY, W, SPLIT.botH); ctx.clip();
                if (studioBlur) ctx.drawImage(studioBlur, 0, (H - SPLIT.botH) / 2, W, SPLIT.botH, 0, SPLIT.botY, W, SPLIT.botH);
                if (v && v.videoWidth) {
                    const k = SPLIT.botH / WILLY_CROP.h * (720 / v.videoWidth);
                    const vw = v.videoWidth * k, vh = v.videoHeight * k;
                    ctx.drawImage(v, (W - vw) / 2, SPLIT.botY - WILLY_CROP.y * (v.videoWidth / 720) * k, vw, vh);
                }
                ctx.restore();
            }
        } else if (b.willy && useRig) {
            const rig = props.rig!;
            const poses = rig.poses[b.mood] || rig.poses.neutral;
            const poseIdx = Math.min(poses.length - 1, Math.floor((f / Math.max(1, dur)) * poses.length));
            const pose = poses[poseIdx];
            const img = poseImgs.get(pose.file);
            const s = spring({ frame: f, fps: FPS, config: { damping: 14 } });
            const g = Math.round(b.start * FPS) + f;
            const scale = interpolate(s, [0, 1], [1.26, f > dur / 2 ? 1.15 : 1.03]) + Math.sin((g / FPS) * Math.PI * 0.8) * 0.006;
            const bob = Math.sin((g / FPS) * Math.PI * 1.3) * 3;
            const tilt = (i % 2 === 0 ? 1 : -1) * (f > dur / 2 ? -1.0 : 1.0) * s;
            ctx.save();
            ctx.translate(W / 2, H * 0.35 + bob);
            ctx.rotate((tilt * Math.PI) / 180);
            ctx.scale(scale, scale);
            ctx.translate(-W / 2, -H * 0.35);
            if (img && img.naturalWidth) ctx.drawImage(img, 0, 0, W, H);
            const lv = props.mouth?.[g] ?? 0;
            const sp = spriteImgs[lv];
            const meta = rig.sprites[MOUTH_SPRITES[lv]];
            if (sp && sp.naturalWidth && meta) {
                const k = W / rig.frameW;
                const w = meta.w * pose.scale * k;
                const h = meta.h * pose.scale * k;
                ctx.drawImage(sp, pose.cx * k - w / 2, pose.cy * k - h / 2, w, h);
            }
            ctx.restore();
        } else if (b.willy && willy) {
            const s = spring({ frame: f, fps: FPS, config: { damping: 14 } });
            const scale = interpolate(s, [0, 1], [1.3, f > dur / 2 ? 1.18 : 1.04]);
            if (willy.videoWidth) drawCoverFramed(ctx, willy, willy.videoWidth, willy.videoHeight, { x: 50, y: 35, zoom: 1 }, scale);
        } else if (still) {
            if (bg) drawCoverFramed(ctx, bg, bg.naturalWidth, bg.naturalHeight, framing);
        } else if (b.visual === "clipping" && own) {
            if (bgBlur) ctx.drawImage(bgBlur, 0, 0, W, H);
            else { ctx.fillStyle = "#1b1b36"; ctx.fillRect(0, 0, W, H); }
            const s = spring({ frame: f, fps: FPS, config: { damping: 14 } });
            const y = interpolate(s, [0, 1], [420, 0]);
            const cardW = W - 160;
            const innerW = cardW - 52;
            const ih = Math.min(820, (own.naturalHeight / own.naturalWidth) * innerW);
            const iw = (own.naturalWidth / own.naturalHeight) * ih;
            const cardH = ih + 52;
            ctx.save();
            ctx.translate(W / 2, 380 + cardH / 2 + y);
            ctx.rotate((-2.5 * Math.PI) / 180);
            // Lightweight multi-layer shadow (avoids slow shadowBlur=90 per frame on mobile)
            ctx.fillStyle = "rgba(0,0,0,0.16)";
            drawRoundedRect(ctx, -cardW / 2 - 18, -cardH / 2 + 18, cardW + 36, cardH + 36, 28);
            ctx.fill();
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            drawRoundedRect(ctx, -cardW / 2 - 6, -cardH / 2 + 12, cardW + 12, cardH + 12, 22);
            ctx.fill();
            ctx.fillStyle = "#fff";
            drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 18);
            ctx.fill();
            ctx.drawImage(own, -iw / 2, -ih / 2, iw, ih);
            ctx.restore();
        } else if (b.visual === "impact" || b.visual === "big_number" || b.visual === "counter_bars") {
            const s = spring({ frame: f, fps: FPS, config: { damping: 9, mass: 0.5 } });
            const scale = interpolate(s, [0, 1], [1.7, 1.25]) + f * 0.002;
            const shake = f < 12 ? Math.sin(f * 2.4) * (12 - f) * 1.6 : 0;
            if (bg) drawCoverFramed(ctx, bg, bg.naturalWidth, bg.naturalHeight, framing, scale, shake, -shake * 0.5);
            const flash = interpolate(f, [0, 4], [0.55, 0], clamp);
            if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, W, H); }
        } else {
            const p = f / Math.max(1, dur);
            const scale = interpolate(p, [0, 1], [1.06, 1.22]);
            const dx = (i % 2 === 0 ? 1 : -1) * interpolate(p, [0, 1], [0, 28]) * scale;
            if (bg) drawCoverFramed(ctx, bg, bg.naturalWidth, bg.naturalHeight, framing, scale, dx);
        }
        ctx.restore();
    };

    const drawCaptions = (t: number) => {
        const cur = props.captions.find((c) => t >= c.start && t < c.end);
        if (!cur) return;
        const atBeat = props.beats.find((x) => t >= x.start && t < x.end);
        const TOP = track && atBeat && atBeat.layout === "split" ? SPLIT.topH - 60 : 1190;
        const local = Math.round((t - cur.start) * FPS);
        const s = spring({ frame: local, fps: FPS, config: { damping: 12, mass: 0.45 } });
        const sc = interpolate(s, [0, 1], [0.8, 1]);
        const words = cur.text.toUpperCase().split(/\s+/).filter(Boolean).map((w) => ({ w, hit: emphasis.has(clean(w)) }));
        const sizeOf = (hit: boolean) => (hit ? 98 : 84);
        const gap = 24;
        const maxW = W - 120;
        const lines: { w: string; hit: boolean; width: number }[][] = [[]];
        let lineW = 0;
        words.forEach((o) => {
            ctx.font = `900 ${sizeOf(o.hit)}px ${FONT}, "Arial Black", Arial, sans-serif`;
            const width = ctx.measureText(o.w).width;
            if (lines[lines.length - 1].length && lineW + gap + width > maxW) { lines.push([]); lineW = 0; }
            lines[lines.length - 1].push({ ...o, width });
            lineW += (lineW ? gap : 0) + width;
        });
        const lineH = 108;
        ctx.save();
        ctx.translate(W / 2, TOP + (lines.length * lineH) / 2);
        ctx.scale(sc, sc);
        ctx.translate(-W / 2, -(TOP + (lines.length * lineH) / 2));
        ctx.textBaseline = "alphabetic";
        lines.forEach((line, li) => {
            const lw = line.reduce((n, o) => n + o.width, 0) + gap * (line.length - 1);
            let x = (W - lw) / 2;
            const baseY = TOP + li * lineH + 92;
            line.forEach((o) => {
                ctx.font = `900 ${sizeOf(o.hit)}px ${FONT}, "Arial Black", Arial, sans-serif`;
                ctx.lineJoin = "round";
                ctx.lineWidth = 10;
                ctx.strokeStyle = "rgba(0,0,0,0.85)";
                ctx.strokeText(o.w, x, baseY);
                ctx.fillStyle = o.hit ? YELLOW : "#fff";
                ctx.fillText(o.w, x, baseY);
                x += o.width + gap;
            });
        });
        ctx.restore();
    };

    const drawFrame = (t: number) => {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        let i = props.beats.findIndex((b) => t >= b.start && t < b.end);
        if (i === -1) i = props.beats.length - 1;
        const b = props.beats[i];
        if (b) {
            if (track) syncWilly(t); // keep Willy's video running even under photo beats, so switching back is seamless
            const wantWilly = !!b.willy && !useRig && !!willy;
            if (wantWilly && !willyPlaying) { willy!.play().catch(() => undefined); willyPlaying = true; }
            if (!wantWilly && willyPlaying) { willy!.pause(); willyPlaying = false; }
            const from = Math.round(b.start * FPS);
            const dur = Math.max(1, Math.round(b.end * FPS) - from);
            drawBeat(i, Math.max(0, Math.round(t * FPS) - from), dur);
        }
        drawCaptions(t);
    };

    drawFrame(0);
    rec.start(250);
    if (actx.state === "suspended") await actx.resume();
    const t0 = actx.currentTime + 0.05;
    const wSources: AudioBufferSourceNode[] = [];
    if (track) {
        track.segments.forEach((s) => {
            const buf = wBufs.get(s.src);
            if (!buf) return;
            const n = actx.createBufferSource();
            n.buffer = buf;
            n.connect(dest);
            n.start(t0 + s.start, s.from, Math.max(0.01, s.to - s.from));
            wSources.push(n);
        });
    } else {
        source.start(t0);
    }

    await new Promise<void>((resolve, reject) => {
        const tick = () => {
            try {
                const t = Math.max(0, actx.currentTime - t0);
                drawFrame(t);
                onProgress?.(Math.min(1, t / total));
                if (t >= total) { resolve(); return; }
                requestAnimationFrame(tick);
            } catch (err) {
                reject(err);
            }
        };
        requestAnimationFrame(tick);
    });

    rec.stop();
    await stopped;
    willy?.pause();
    wVids.forEach((v) => v.pause());
    wSources.forEach((n) => { try { n.stop(); } catch { /* ended */ } });
    try { source.stop(); } catch { /* already ended */ }
    actx.close().catch(() => undefined);

    const ext = mime.includes("mp4") ? "mp4" : "webm";
    return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext };
}
