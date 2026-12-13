// MP4 export that runs in the browser: redraws the Willy T video onto a canvas in real time
// (same timing + same motion math as the preview) and records it with the Willy T audio.
// No servers, no extra cost. The tab must stay open/visible while it records.
import { interpolate, spring } from "remotion";
import type { WtfVideoProps } from "./WtfVideo";
import { MOUTH_SPRITES } from "./rig";

const W = 1080;
const H = 1920;
const FPS = 30;
const YELLOW = "#FFD60A";
const FONT = "Montserrat";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const clean = (w: string) => w.toLowerCase().replace(/[^\w'-]/g, "");

const loadImg = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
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
        await new Promise((r) => { link.onload = r; link.onerror = r; setTimeout(r, 3000); });
    }
    try { await document.fonts.load(`900 84px ${FONT}`); } catch { /* falls back to Arial Black */ }
}

// Draw an image/video "object-fit: cover" into the full frame, then scale + shift around the center.
function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, scale = 1, dx = 0, dy = 0, originY = 0.5) {
    const s = Math.max(W / sw, H / sh);
    const w = sw * s * scale;
    const h = sh * s * scale;
    const x = (W - w) / 2 + dx;
    const y = H * originY - h * originY + dy;
    ctx.drawImage(src, x, y, w, h);
}

export async function exportMp4(props: WtfVideoProps, durationInFrames: number, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: string }> {
    if (!props.audioUrl) throw new Error("No voice-over yet. Click Make Video first.");
    const mime = pickMime();
    if (!mime) throw new Error("This browser can't record video. Try Chrome or Safari.");

    await ensureFont();
    const photoImgs = await Promise.all(props.photos.map((p) => loadImg(p)));
    const logo = await loadImg("/wtf-logo-transparent.png");
    const useRig = !!(props.rig && props.mouth && props.mouth.length);
    const poseImgs = new Map<string, HTMLImageElement | null>();
    if (useRig) {
        const files = Object.values(props.rig!.poses).flat().map((p) => p.file);
        const loaded = await Promise.all(files.map((f) => loadImg(f)));
        files.forEach((f, i) => poseImgs.set(f, loaded[i]));
    }
    const spriteImgs = useRig ? await Promise.all(MOUTH_SPRITES.map((n) => (props.rig!.sprites[n] ? loadImg(props.rig!.sprites[n].file) : Promise.resolve(null)))) : [];

    const willy = document.createElement("video");
    willy.src = props.willyClip;
    willy.muted = true;
    willy.loop = true;
    willy.playsInline = true;
    willy.preload = "auto";
    await new Promise((r) => { willy.oncanplaythrough = r; willy.onerror = r; setTimeout(r, 5000); willy.load(); });

    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
    const actx = new AC();
    const audioBuf = await actx.decodeAudioData(await (await fetch(props.audioUrl)).arrayBuffer());
    const dest = actx.createMediaStreamDestination();
    const source = actx.createBufferSource();
    source.buffer = audioBuf;
    source.connect(dest);

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    const filterOK = "filter" in ctx;

    const stream = canvas.captureStream(FPS);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });

    const emphasis = new Set<string>();
    props.beats.forEach((b) => (b.emphasis || []).forEach((e) => String(e).split(/\s+/).forEach((w) => { const c = clean(w); if (c) emphasis.add(c); })));

    const total = durationInFrames / FPS;
    let willyPlaying = false;

    const photoFor = (i: number) => {
        const b = props.beats[i];
        const own = b.photo !== null && b.photo !== undefined ? photoImgs[b.photo] : null;
        return { own: own || null, bg: own || photoImgs[i % Math.max(1, photoImgs.length)] || null };
    };

    const drawBackdropBlur = (img: HTMLImageElement | null) => {
        if (!img) { ctx.fillStyle = "#1b1b36"; ctx.fillRect(0, 0, W, H); return; }
        ctx.save();
        if (filterOK) ctx.filter = "blur(28px) brightness(0.4)";
        drawCover(ctx, img, img.naturalWidth, img.naturalHeight, 1.2);
        ctx.restore();
        if (!filterOK) { ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 0, W, H); }
    };

    const drawBeat = (i: number, f: number, dur: number) => {
        const b = props.beats[i];
        const { own, bg } = photoFor(i);
        const still = !b.willy && b.visual === "none";
        const punch = still ? 1 : interpolate(f, [0, 5], [1.08, 1], clamp);
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(punch, punch);
        ctx.translate(-W / 2, -H / 2);

        if (b.willy && useRig) {
            const rig = props.rig!;
            const poses = rig.poses[b.mood] || rig.poses.neutral;
            const second = f > dur / 2 && poses.length > 1;
            const pose = poses[second ? 1 : 0];
            const img = poseImgs.get(pose.file);
            const s = spring({ frame: f, fps: FPS, config: { damping: 14 } });
            const g = Math.round(b.start * FPS) + f; // global frame
            const scale = interpolate(s, [0, 1], [1.3, f > dur / 2 ? 1.18 : 1.04]) + Math.sin((g / FPS) * Math.PI * 0.8) * 0.006;
            const bob = Math.sin((g / FPS) * Math.PI * 1.3) * 3;
            const tilt = (i % 2 === 0 ? 1 : -1) * (f > dur / 2 ? -1.2 : 1.2) * s;
            ctx.save();
            ctx.translate(W / 2, H * 0.35 + bob);
            ctx.rotate((tilt * Math.PI) / 180);
            ctx.scale(scale, scale);
            ctx.translate(-W / 2, -H * 0.35);
            if (img) ctx.drawImage(img, 0, 0, W, H);
            const lv = props.mouth![g] ?? 0;
            const sp = spriteImgs[lv];
            const meta = rig.sprites[MOUTH_SPRITES[lv]];
            if (sp && meta) {
                const k = W / rig.frameW;
                const w = meta.w * pose.scale * k;
                const h = meta.h * pose.scale * k;
                ctx.drawImage(sp, pose.cx * k - w / 2, pose.cy * k - h / 2, w, h);
            }
            ctx.restore();
        } else if (b.willy) {
            const s = spring({ frame: f, fps: FPS, config: { damping: 14 } });
            const scale = interpolate(s, [0, 1], [1.3, f > dur / 2 ? 1.18 : 1.04]);
            if (willy.videoWidth) drawCover(ctx, willy, willy.videoWidth, willy.videoHeight, scale, 0, 0, 0.35);
        } else if (still) {
            if (bg) drawCover(ctx, bg, bg.naturalWidth, bg.naturalHeight);
        } else if (b.visual === "clipping" && own) {
            drawBackdropBlur(bg);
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
            ctx.shadowColor = "rgba(0,0,0,0.65)";
            ctx.shadowBlur = 90;
            ctx.shadowOffsetY = 30;
            ctx.fillStyle = "#fff";
            ctx.beginPath();
            const rr = (ctx as any).roundRect;
            if (typeof rr === "function") rr.call(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 18);
            else ctx.rect(-cardW / 2, -cardH / 2, cardW, cardH);
            ctx.fill();
            ctx.shadowColor = "transparent";
            ctx.drawImage(own, -iw / 2, -ih / 2, iw, ih);
            ctx.restore();
        } else if (b.visual === "impact" || b.visual === "big_number" || b.visual === "counter_bars") {
            const s = spring({ frame: f, fps: FPS, config: { damping: 9, mass: 0.5 } });
            const scale = interpolate(s, [0, 1], [1.7, 1.25]) + f * 0.002;
            const shake = f < 12 ? Math.sin(f * 2.4) * (12 - f) * 1.6 : 0;
            if (bg) drawCover(ctx, bg, bg.naturalWidth, bg.naturalHeight, scale, shake, -shake * 0.5);
            const flash = interpolate(f, [0, 4], [0.55, 0], clamp);
            if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, W, H); }
        } else {
            const p = f / Math.max(1, dur);
            const scale = interpolate(p, [0, 1], [1.06, 1.22]);
            const dx = (i % 2 === 0 ? 1 : -1) * interpolate(p, [0, 1], [0, 28]) * scale;
            if (bg) drawCover(ctx, bg, bg.naturalWidth, bg.naturalHeight, scale, dx);
        }
        ctx.restore();
    };

    const drawCaptions = (t: number) => {
        const cur = props.captions.find((c) => t >= c.start && t < c.end);
        if (!cur) return;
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
        ctx.translate(W / 2, 1190 + (lines.length * lineH) / 2);
        ctx.scale(sc, sc);
        ctx.translate(-W / 2, -(1190 + (lines.length * lineH) / 2));
        ctx.textBaseline = "alphabetic";
        lines.forEach((line, li) => {
            const lw = line.reduce((n, o) => n + o.width, 0) + gap * (line.length - 1);
            let x = (W - lw) / 2;
            const baseY = 1190 + li * lineH + 92;
            line.forEach((o) => {
                ctx.font = `900 ${sizeOf(o.hit)}px ${FONT}, "Arial Black", Arial, sans-serif`;
                ctx.fillStyle = o.hit ? YELLOW : "#fff";
                ctx.shadowColor = "rgba(0,0,0,0.75)";
                ctx.shadowBlur = 18;
                ctx.shadowOffsetY = 6;
                ctx.fillText(o.w, x, baseY);
                ctx.shadowColor = "#000";
                ctx.shadowBlur = 6;
                ctx.shadowOffsetY = 0;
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
            const wantWilly = !!b.willy && !useRig;
            if (wantWilly && !willyPlaying) { willy.play().catch(() => undefined); willyPlaying = true; }
            if (!wantWilly && willyPlaying) { willy.pause(); willyPlaying = false; }
            const from = Math.round(b.start * FPS);
            const dur = Math.max(1, Math.round(b.end * FPS) - from);
            drawBeat(i, Math.max(0, Math.round(t * FPS) - from), dur);
        }
        drawCaptions(t);
        if (logo) {
            ctx.globalAlpha = 0.92;
            ctx.drawImage(logo, W - 60 - 150, 70, 150, (logo.naturalHeight / logo.naturalWidth) * 150);
            ctx.globalAlpha = 1;
        }
    };

    drawFrame(0);
    rec.start(250);
    if (actx.state === "suspended") await actx.resume();
    const t0 = actx.currentTime + 0.05;
    source.start(t0);

    await new Promise<void>((resolve) => {
        const tick = () => {
            const t = Math.max(0, actx.currentTime - t0);
            drawFrame(t);
            onProgress?.(Math.min(1, t / total));
            if (t >= total) { resolve(); return; }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });

    rec.stop();
    await stopped;
    willy.pause();
    try { source.stop(); } catch { /* already ended */ }
    actx.close().catch(() => undefined);

    const ext = mime.includes("mp4") ? "mp4" : "webm";
    return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext };
}
