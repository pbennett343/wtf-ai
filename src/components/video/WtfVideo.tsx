import React from "react";
import { AbsoluteFill, Audio as Html5Audio, Easing, Img, Sequence, Video as Html5Video, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio as MediaAudio, Video as MediaVideo } from "@remotion/media";

// Media tags (GM, Dec 17): the frame-by-frame MP4 export needs @remotion/media, but those crashed the iPhone preview.
// So: preview = HTML5 tags (work everywhere), export = @remotion/media. Chosen via context.
const ForExport = React.createContext(false);
const Video: React.FC<any> = (p) => { const exp = React.useContext(ForExport); const C: any = exp ? MediaVideo : Html5Video; return <C {...p} />; };
const Audio: React.FC<any> = (p) => { const exp = React.useContext(ForExport); const C: any = exp ? MediaAudio : Html5Audio; return <C {...p} />; };
import { MOUTH_SPRITES, type Rig } from "./rig";
import type { DataLayout, Piece } from "@/lib/dataAnimate";

// RULE (GM, Dec 12 2026): NO text on screen except the exact script captions, at their timing.
// Visuals are photos, shapes (circle / arrow / x), screenshots the GM uploads, and Willy T.

// ───────────────────────── Types ─────────────────────────
export type VideoBeat = {
    id: number;
    line: string;
    visual: string; // photo_callout | impact | clipping (old: big_number / counter_bars → impact)
    photo: number | null;
    callout: string | null; // circle | arrow | x | question
    onScreen: string; // kept for data only — never rendered
    keyNumber: string; // kept for data only — never rendered
    emphasis: string[];
    willy: boolean;
    mood: string; // Willy T expression: neutral | shocked | skeptical | smug | sideeye
    start: number; // seconds
    end: number; // seconds
    layout?: string; // Willy Narrates: photo | split | willy
    transition?: string; // cut | zoom | whip
    noCaptions?: boolean; // per-box CC toggle off
};

export type PhotoFraming = { x: number; y: number; zoom: number; tall?: boolean }; // tall = "Tallify" (whole photo moved up + blurred copy behind)

export type Caption = { text: string; start: number; end: number };

export type WtfVideoProps = {
    beats: VideoBeat[];
    photos: string[];
    photoFraming?: PhotoFraming[]; // per-photo crop/focus (defaults to top-center { x: 50, y: 0, zoom: 1 })
    audioUrl: string | null;
    captions: Caption[];
    hookText: string; // kept for data only — never rendered
    willyClip: string;
    mouth?: number[]; // lip-sync: mouth shape per video frame (0 closed, 1 small, 2 mid, 3 wide, 4 o)
    rig?: Rig; // Willy T expression poses (mouth erased) + mouth sprites
    willyTrack?: { segments: { src: string; from: number; to: number; start: number }[]; duration: number }; // Willy Narrates (Omni video + voice)
    photosBlur?: string[]; // pre-blurred dark copy of each photo (frame-by-frame export can't do CSS blur)
    forExport?: boolean; // true only for the frame-by-frame MP4 export
    dataLayouts?: (DataLayout | null)[]; // per photo: pieces found by analyzeDataImage (Data animate)
};

const DEFAULT_FRAME: PhotoFraming = { x: 50, y: 0, zoom: 1 };
// "Tallify" (GM, Dec 17): show the WHOLE photo, moved up into the safe area (below the platform's top UI, above the
// captions and bottom buttons), with a blurred dark copy of the same photo filling the 9:16 frame behind it.
export const TALL_BOX = { top: 200, h: 960 };
// Zooms push in toward the TOP of the frame where faces are (GM, Dec 17), following the GM's crop:
// crop at top -> zoom toward 20% from the top, center crop -> 35%, bottom crop -> 50%. Scale is always >= 1, so no blank edges.
// Horizontal stays centered so the side-to-side pan / impact shake can never expose a blank edge.
const zoomOrigin = (f: PhotoFraming = DEFAULT_FRAME) => `50% ${20 + f.y * 0.3}%`;
const frameImgStyle = (f: PhotoFraming = DEFAULT_FRAME): React.CSSProperties => ({
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: `${f.x}% ${f.y}%`,
    transform: f.zoom !== 1 ? `scale(${f.zoom})` : undefined,
    transformOrigin: `${f.x}% ${f.y}%`,
    display: "block",
});

// ───────────────────────── Brand ─────────────────────────
const RED = "#b42434";
const NAVY = "#3b3b6d";
const YELLOW = "#FFD60A";
const FONT = "'Montserrat', 'Arial Black', Arial, sans-serif";
// Captions (GM, Dec 17): thick ROUNDED black outline (many soft offsets instead of a sharp stroke) + soft drop shadow.
const OUTLINE = [
    [5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, 4], [4, -4], [-4, -4], [5, 2], [-5, 2], [5, -2], [-5, -2], [2, 5], [-2, 5], [2, -5], [-2, -5],
].map(([x, y]) => `${x}px ${y}px 1px #000`).join(", ");
const CAPTION_SHADOW = `${OUTLINE}, 0 10px 22px rgba(0,0,0,0.55), 0 3px 6px rgba(0,0,0,0.6)`;
const FPS = 30;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const clean = (w: string) => w.toLowerCase().replace(/[^\w'-]/g, "");

// ───────────────────────── Pieces ─────────────────────────
// Blurred backdrop: uses the pre-blurred copy when we have one (works in the frame-by-frame export),
// falls back to CSS blur (preview only).
const Backdrop: React.FC<{ src: string | null; blur?: boolean; blurSrc?: string | null }> = ({ src, blur, blurSrc }) =>
    blur && blurSrc ? (
        <Img src={blurSrc} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
    ) : src ? (
        <Img
            src={src}
            style={{
                position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
                filter: blur ? "blur(28px) brightness(0.4)" : undefined,
                transform: blur ? "scale(1.2)" : undefined,
            }}
        />
    ) : (
        <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 40%, ${NAVY} 0%, #14142b 75%)` }} />
    );

// One photo filling the 9:16 frame: normal = cropped cover (GM's crop), Tallify = whole photo up top on a blurred copy.
const FramedImg: React.FC<{ src: string; framing?: PhotoFraming; blurSrc?: string | null }> = ({ src, framing, blurSrc }) => {
    if (!framing?.tall) return <Img src={src} style={frameImgStyle(framing)} />;
    return (
        <>
            <Backdrop src={src} blur blurSrc={blurSrc} />
            <div style={{ position: "absolute", left: 0, right: 0, top: TALL_BOX.top, height: TALL_BOX.h }}>
                <Img src={src} style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "50% 0%", display: "block" }} />
            </div>
        </>
    );
};

// Shapes only — no letters or numbers.
const Callout: React.FC<{ kind: string }> = ({ kind }) => {
    const frame = useCurrentFrame();
    const draw = interpolate(frame, [4, 16], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    const pop = spring({ frame: frame - 4, fps: FPS, config: { damping: 11, mass: 0.6 } });
    const cx = 540, cy = 760, r = 230;
    const C = 2 * Math.PI * r;
    const svg = { position: "absolute" as const, inset: 0 };
    if (kind === "circle" || kind === "question") {
        return (
            <svg width={1080} height={1920} style={svg}>
                <circle cx={cx} cy={cy} r={r} fill="none" stroke={RED} strokeWidth={16} strokeLinecap="round"
                    strokeDasharray={kind === "question" ? "40 26" : `${C * draw} ${C}`} opacity={kind === "question" ? Math.min(1, pop * 1.4) : 1}
                    transform={`rotate(-90 ${cx} ${cy})`} />
            </svg>
        );
    }
    if (kind === "arrow") {
        const x = interpolate(draw, [0, 1], [1200, 800]);
        return (
            <svg width={1080} height={1920} style={svg}>
                <g transform={`translate(${x} 980) rotate(-35)`}>
                    <line x1={40} y1={0} x2={300} y2={0} stroke={RED} strokeWidth={24} strokeLinecap="round" />
                    <polygon points="-10,0 70,-50 70,50" fill={RED} />
                </g>
            </svg>
        );
    }
    if (kind === "x") {
        const s = interpolate(pop, [0, 1], [2.2, 1]);
        return (
            <svg width={1080} height={1920} style={svg}>
                <g transform={`translate(${cx} ${cy}) scale(${s})`} opacity={Math.min(1, pop * 1.5)}>
                    <line x1={-150} y1={-150} x2={150} y2={150} stroke={RED} strokeWidth={34} strokeLinecap="round" />
                    <line x1={150} y1={-150} x2={-150} y2={150} stroke={RED} strokeWidth={34} strokeLinecap="round" />
                </g>
            </svg>
        );
    }
    return null;
};

const PhotoZoom: React.FC<{ src: string | null; framing?: PhotoFraming; blurSrc?: string | null; callout: string | null; seed: number; dur: number; zoomOut?: boolean }> = ({ src, framing, blurSrc, callout, seed, dur, zoomOut }) => {
    const frame = useCurrentFrame();
    const p = frame / Math.max(1, dur);
    // zoom in: 1.06 -> 1.22 with a slight drift. zoom out (GM, Dec 17): starts tight on the face, pulls back to the full frame
    // (never below 1, so no blank edges).
    const scale = zoomOut ? interpolate(p, [0, 1], [1.28, 1.0], { ...clamp, easing: Easing.out(Easing.quad) }) : interpolate(p, [0, 1], [1.06, 1.22]);
    const dx = zoomOut ? 0 : (seed % 2 === 0 ? 1 : -1) * interpolate(p, [0, 1], [0, 28]);
    return (
        <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
            {src ? (
                <AbsoluteFill style={{ transform: `scale(${scale}) translateX(${dx}px)`, transformOrigin: zoomOrigin(framing) }}>
                    <FramedImg src={src} framing={framing} blurSrc={blurSrc} />
                </AbsoluteFill>
            ) : (
                <Backdrop src={null} />
            )}
            {callout ? <Callout kind={callout} /> : null}
        </AbsoluteFill>
    );
};

// Impact zoom: hard slam-in + shake + flash, for the big-number moments (the number itself shows in the captions).
const Impact: React.FC<{ src: string | null; framing?: PhotoFraming; blurSrc?: string | null; callout: string | null }> = ({ src, framing, blurSrc, callout }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame, fps: FPS, config: { damping: 9, mass: 0.5 } });
    const scale = interpolate(s, [0, 1], [1.7, 1.25]) + frame * 0.002;
    const shake = frame < 12 ? Math.sin(frame * 2.4) * (12 - frame) * 1.6 : 0;
    const flash = interpolate(frame, [0, 4], [0.55, 0], clamp);
    return (
        <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
            {src ? (
                <AbsoluteFill style={{ transform: `translate(${shake}px, ${-shake * 0.5}px) scale(${scale})`, transformOrigin: zoomOrigin(framing) }}>
                    <FramedImg src={src} framing={framing} blurSrc={blurSrc} />
                </AbsoluteFill>
            ) : (
                <Backdrop src={null} />
            )}
            <AbsoluteFill style={{ background: "#fff", opacity: flash }} />
            {callout ? <Callout kind={callout} /> : null}
        </AbsoluteFill>
    );
};

// Screenshot card: the GM's uploaded stat screenshot on a tilted card. No added text.
const Clipping: React.FC<{ src: string | null; bg: string | null; bgBlur?: string | null }> = ({ src, bg, bgBlur }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame, fps: FPS, config: { damping: 14 } });
    const y = interpolate(s, [0, 1], [420, 0]);
    if (!src) return <PhotoZoom src={bg} callout={null} seed={1} dur={60} />;
    return (
        <AbsoluteFill>
            <Backdrop src={bg} blur blurSrc={bgBlur} />
            <div style={{
                position: "absolute", left: 80, right: 80, top: 380, background: "#fff", borderRadius: 18, padding: 26,
                boxShadow: "0 30px 90px rgba(0,0,0,0.65)", transform: `translateY(${y}px) rotate(-2.5deg)`,
            }}>
                <Img src={src} style={{ width: "100%", maxHeight: 820, objectFit: "contain", display: "block" }} />
            </div>
        </AbsoluteFill>
    );
};

const Willy: React.FC<{ src: string; dur: number }> = ({ src, dur }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame, fps: FPS, config: { damping: 14 } });
    const target = frame > dur / 2 ? 1.18 : 1.04; // jump-cut punch-in halfway, creator style
    const scale = interpolate(s, [0, 1], [1.3, target]);
    return (
        <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
            <Video src={src} muted style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})`, transformOrigin: "50% 35%" }} />
        </AbsoluteFill>
    );
};

// Lip-synced, expressive Willy: an expression pose (mouth erased) + the mouth sprite for this exact frame.
// Two poses per beat (jump-cut at the halfway punch-in) so his face changes mid-line.
const K = 1080 / 720;
const WillyRig: React.FC<{ rig: Rig; mood: string; mouth: number[]; from: number; dur: number; seed: number }> = ({ rig, mood, mouth, from, dur, seed }) => {
    const frame = useCurrentFrame();
    const poses = rig.poses[mood] || rig.poses.neutral;
    const poseIdx = Math.min(poses.length - 1, Math.floor((frame / Math.max(1, dur)) * poses.length));
    const pose = poses[poseIdx];
    const s = spring({ frame, fps: FPS, config: { damping: 14 } });
    const g = from + frame;
    const scale = interpolate(s, [0, 1], [1.26, frame > dur / 2 ? 1.15 : 1.03]) + Math.sin((g / FPS) * Math.PI * 0.8) * 0.006;
    const bob = Math.sin((g / FPS) * Math.PI * 1.3) * 3;
    const tilt = (seed % 2 === 0 ? 1 : -1) * (frame > dur / 2 ? -1.0 : 1.0) * s;
    const level = mouth[g] ?? 0;
    const full = { position: "absolute" as const, inset: 0, width: "100%", height: "100%", objectFit: "cover" as const };
    return (
        <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
            <AbsoluteFill style={{ transform: `translateY(${bob}px) rotate(${tilt}deg) scale(${scale})`, transformOrigin: "50% 35%" }}>
                {poses.map((p, i) => <Img key={p.file} src={p.file} style={{ ...full, opacity: poseIdx === i ? 1 : 0 }} />)}
                {MOUTH_SPRITES.map((name, i) => {
                    const sp = rig.sprites[name];
                    if (!sp) return null;
                    const w = sp.w * pose.scale * K;
                    const h = sp.h * pose.scale * K;
                    return <Img key={name} src={sp.file} style={{ position: "absolute", left: pose.cx * K - w / 2, top: pose.cy * K - h / 2, width: w, height: h, opacity: level === i ? 1 : 0 }} />;
                })}
            </AbsoluteFill>
        </AbsoluteFill>
    );
};

// No animation: the photo just sits there.
const Still: React.FC<{ src: string | null; framing?: PhotoFraming; blurSrc?: string | null }> = ({ src, framing, blurSrc }) => (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
        {src ? <FramedImg src={src} framing={framing} blurSrc={blurSrc} /> : <Backdrop src={null} />}
    </AbsoluteFill>
);

// ───────────────────────── Willy Narrates layouts ─────────────────────────
// GM (Dec 13): switch between full-screen photo, full-screen Willy at the desk, and a 53/47 split
// (photo top, 6px white line, Willy bottom, zoomed out so his whole head shows). Willy's voice never stops.
export const SPLIT = { topH: 1018, line: 6, botY: 1024, botH: 896 };
// Willy video (720x1280) crop for the bottom panel: rows 170..990 scaled to the panel height, centered.
export const WILLY_CROP = { y: 170, h: 820 };
const STUDIO_BG = "/mascot/frames/studio_blur.jpg"; // pre-blurred + darkened F_studio_desk_v5
type Track = NonNullable<WtfVideoProps["willyTrack"]>;
const segAt = (track: Track, t: number) =>
    track.segments.find((s) => t >= s.start - 0.001 && t < s.start + (s.to - s.from) - 0.001) || track.segments[track.segments.length - 1];

// Willy video for one beat, synced to the global timeline (muted: his audio plays from the track).
const WillyVideo: React.FC<{ track: Track; beatStart: number; style: React.CSSProperties }> = ({ track, beatStart, style }) => {
    const { fps } = useVideoConfig();
    const seg = segAt(track, beatStart);
    if (!seg) return null;
    return <Video src={seg.src} muted trimBefore={Math.max(0, Math.round((seg.from + (beatStart - seg.start)) * fps))} style={style} />;
};

// Full-screen Willy with a slow push-in; every other Willy beat starts punched in (creator-style jump cut).
const WillyFullLive: React.FC<{ track: Track; beatStart: number; dur: number; seed: number }> = ({ track, beatStart, dur, seed }) => {
    const frame = useCurrentFrame();
    const base = seed % 2 ? 1.1 : 1.0;
    const scale = base + interpolate(frame, [0, Math.max(1, dur)], [0, 0.06], clamp);
    return (
        <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
            <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: "50% 35%" }}>
                <WillyVideo track={track} beatStart={beatStart} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </AbsoluteFill>
        </AbsoluteFill>
    );
};

// Top panel of the split: the photo/screenshot shown whole on a blurred copy of itself.
const TopPanel: React.FC<{ src: string | null; blurSrc?: string | null; visual: string; dur: number }> = ({ src, blurSrc, visual, dur }) => {
    const frame = useCurrentFrame();
    const impact = visual === "impact" || visual === "big_number" || visual === "counter_bars";
    const s = spring({ frame, fps: FPS, config: { damping: 9, mass: 0.5 } });
    const scale = impact ? interpolate(s, [0, 1], [1.25, 1]) : visual === "zoom_out" ? interpolate(frame, [0, Math.max(1, dur)], [1.1, 1], clamp) : interpolate(frame, [0, Math.max(1, dur)], [1, 1.05], clamp);
    const flash = impact ? interpolate(frame, [0, 4], [0.5, 0], clamp) : 0;
    return (
        <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: SPLIT.topH, overflow: "hidden", background: "#000" }}>
            {src ? (
                <>
                    {blurSrc
                        ? <Img src={blurSrc} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                        : <Img src={src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "blur(28px) brightness(0.45)", transform: "scale(1.2)" }} />}
                    <Img src={src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", transform: `scale(${scale})`, transformOrigin: "50% 30%" }} />
                </>
            ) : <Backdrop src={null} />}
            {flash > 0 ? <AbsoluteFill style={{ background: "#fff", opacity: flash }} /> : null}
        </div>
    );
};

const SplitLive: React.FC<{ track: Track; beatStart: number; src: string | null; blurSrc?: string | null; visual: string; dur: number }> = ({ track, beatStart, src, blurSrc, visual, dur }) => {
    const k = SPLIT.botH / WILLY_CROP.h; // px per Willy source px
    const w = 720 * k, h = 1280 * k;
    return (
        <AbsoluteFill style={{ background: "#000" }}>
            <TopPanel src={src} blurSrc={blurSrc} visual={visual} dur={dur} />
            <div style={{ position: "absolute", left: 0, top: SPLIT.topH, width: 1080, height: SPLIT.line, background: "#fff" }} />
            <div style={{ position: "absolute", left: 0, top: SPLIT.botY, width: 1080, height: SPLIT.botH, overflow: "hidden" }}>
                <Img src={STUDIO_BG} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                <WillyVideo track={track} beatStart={beatStart} style={{ position: "absolute", left: (1080 - w) / 2, top: -WILLY_CROP.y * k, width: w, height: h }} />
            </div>
        </AbsoluteFill>
    );
};

// Beat transitions: cut (none), zoom (quick punch), whip (fast slide in from the right).
const TransitionIn: React.FC<{ kind: string; children: React.ReactNode }> = ({ kind, children }) => {
    const frame = useCurrentFrame();
    if (kind === "zoom") return <AbsoluteFill style={{ transform: `scale(${interpolate(frame, [0, 5], [1.08, 1], clamp)})` }}>{children}</AbsoluteFill>;
    if (kind === "whip") {
        const x = interpolate(frame, [0, 6], [1080, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
        return <AbsoluteFill style={{ transform: `translateX(${x}px)` }}>{children}</AbsoluteFill>;
    }
    return <AbsoluteFill>{children}</AbsoluteFill>;
};
export const defaultTransition = (layout: string | undefined) => (layout === "photo" || !layout ? "zoom" : "cut");

// ───── Data animate (GM, Dec 17) ─────
// The uploaded graphic on its own background color, built from its real pixels (see dataAnimate.ts for the 3 groups).
// (title, labels, numbers, logos: real pixels from the upload) slides + fades in, top to bottom, left to right.
// It ends on the exact uploaded graphic. "data_still" = the same placement without animation (default next box).
const DATA_BOX = { y: 170, w: 1000, h: 1000 };
const dataPlacement = (aspect: number) => {
    let w = DATA_BOX.w, h = w / (aspect || 1);
    if (h > DATA_BOX.h) { h = DATA_BOX.h; w = h * (aspect || 1); }
    return { left: (1080 - w) / 2, top: DATA_BOX.y + (DATA_BOX.h - h) / 2, w, h };
};
type Place = ReturnType<typeof dataPlacement>;
// one pre-cut piece of the graphic at its exact spot (no clipping: see Piece in dataAnimate.ts)
const Crop: React.FC<{ p: Piece; P: Place; style?: React.CSSProperties }> = ({ p, P, style }) => (
    <Img src={p.src} style={{ position: "absolute", left: P.left + p.x * P.w, top: P.top + p.y * P.h, width: p.w * P.w, height: p.h * P.h, maxWidth: "none", ...style }} />
);
// GM (Dec 19): build order is always lines -> text outside the graph/table -> the data, slow and piece by piece.
// Nothing is mounted before its moment (no hidden full image that could flash), and the exact graphic is only
// swapped in once every piece is already on screen, so the swap is invisible.
const PIECE_IN = 10; // frames for one piece to fly in
const DataGraphic: React.FC<{ src: string | null; layout?: DataLayout | null; dur: number; animate: boolean }> = ({ src, layout, dur, animate }) => {
    const frame = useCurrentFrame();
    if (!src) return <Backdrop src={null} />;
    if (!layout || !layout.text || !layout.text.every((p) => p.src)) {
        return (
            <AbsoluteFill style={{ background: layout?.bg || "#000" }}>
                <div style={{ position: "absolute", left: 40, right: 40, top: DATA_BOX.y, height: DATA_BOX.h }}>
                    <Img src={src} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                </div>
            </AbsoluteFill>
        );
    }
    const P = dataPlacement(layout.aspect);
    const full = <Img src={src} style={{ position: "absolute", left: P.left, top: P.top, width: P.w, height: P.h, maxWidth: "none" }} />;
    if (!animate) return <AbsoluteFill style={{ background: layout.bg }}>{full}</AbsoluteFill>;

    // timeline: the build uses ~90% of the box (a still follows, so it can take its time)
    const start = 3;
    const end = Math.max(start + 24, Math.min(dur - 4, Math.round(dur * 0.9)));
    const hasLines = layout.lines.length + layout.ticks.length > 0, hasText = layout.text.length > 0, hasData = layout.data.length + layout.series.length + (layout.bars?.length || 0) > 0;
    const wL = hasLines ? 0.2 : 0, wT = hasText ? 0.38 : 0, wD = hasData ? 0.42 : 0;
    const span = (end - start) / Math.max(0.01, wL + wT + wD);
    const L0 = start, L1 = L0 + wL * span, T0 = L1, T1 = T0 + wT * span, D0 = T1, D1 = end;

    const nodes: React.ReactNode[] = [];
    let done = start;
    const fly = (r: Piece, st: number, key: string) => {
        st = Math.round(st);
        done = Math.max(done, st + PIECE_IN + 2);
        const local = frame - st;
        if (local < 0) return;
        const s = spring({ frame: local, fps: FPS, config: { damping: 15, mass: 0.6 }, durationInFrames: PIECE_IN });
        const op = interpolate(local, [0, 6], [0, 1], clamp);
        nodes.push(<Crop key={key} p={r} P={P} style={{ opacity: op, transform: `translateY(${(1 - s) * 26}px) scale(${0.9 + 0.1 * s})` }} />);
    };
    const stagger = (list: Piece[], a: number, b: number, key: string) => {
        const slot = list.length ? Math.max(0, b - a - PIECE_IN) / list.length : 0;
        list.forEach((r, i) => fly(r, a + i * slot, `${key}${i}`));
    };

    // 1. lines: graph axes grow out of the corner (y-axis upward, x-axis rightward); table rules all draw left-to-right
    //    together with a quick top-to-bottom ripple (~0.5s). A rule is a plain line, so growing it = stretching its piece.
    const lineLen = Math.min(15, Math.max(8, (L1 - L0) * 0.6));
    const ripple = Math.min(8, Math.max(0, L1 - L0 - lineLen));
    layout.lines.forEach((l, i) => {
        const st = layout.kind === "graph" ? L0 : L0 + (i / Math.max(1, layout.lines.length - 1)) * ripple;
        done = Math.max(done, st + lineLen);
        const p = interpolate(frame, [st, st + lineLen], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
        if (p <= 0.02) return;
        const grow = l.dir === "h"
            ? { transform: `scaleX(${p})`, transformOrigin: "left center" }
            : { transform: `scaleY(${p})`, transformOrigin: layout.kind === "graph" ? "center bottom" : "center top" };
        nodes.push(<Crop key={`l${i}`} p={l} P={P} style={grow} />);
    });
    layout.ticks.forEach((r, i) => {
        const st = Math.round(L0 + lineLen * 0.5 + (i / Math.max(1, layout.ticks.length)) * Math.max(0, L1 - L0 - lineLen * 0.5));
        done = Math.max(done, st + 4);
        if (frame >= st) nodes.push(<Crop key={`k${i}`} p={r} P={P} style={{ opacity: interpolate(frame - st, [0, 4], [0, 1], clamp) }} />);
    });

    // 2. text outside the plot / table body: top to bottom, left to right
    stagger(layout.text, T0, T1, "t");

    // 3. data
    const bars = layout.bars || [];
    if (bars.length) {
        // bar chart: bars grow up from the x-axis one after another, left to right; each value label pops right after its bar
        const grow = Math.min(18, Math.max(8, (D1 - D0) * 0.35));
        const slot = Math.max(0, D1 - D0 - grow - PIECE_IN) / bars.length;
        bars.forEach((r, i) => {
            const st = D0 + i * slot;
            done = Math.max(done, st + grow);
            const p = interpolate(frame, [st, st + grow], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
            if (p > 0.02) nodes.push(<Crop key={`b${i}`} p={r} P={P} style={{ transform: `scaleY(${p})`, transformOrigin: "center bottom" }} />);
        });
        layout.data.forEach((r, i) => {
            const cx = r.x + r.w / 2;
            const k = bars.findIndex((b) => cx >= b.x - 0.01 && cx <= b.x + b.w + 0.01);
            fly(r, k >= 0 ? D0 + k * slot + grow * 0.8 : D0 + cx * Math.max(0, D1 - D0 - PIECE_IN), `d${i}`);
        });
    } else if (layout.series.length) {
        // the curve draws itself left to right like a pen; labels inside the plot pop in as the pen reaches them
        const sx0 = Math.min(...layout.series.map((r) => r.x)), sx1 = Math.max(...layout.series.map((r) => r.x + r.w));
        const penEnd = Math.max(D0 + 8, D1 - PIECE_IN);
        const pen = interpolate(frame, [D0, penEnd], [sx0, sx1], { ...clamp, easing: Easing.inOut(Easing.quad) });
        done = Math.max(done, penEnd + 1);
        const penAt = (x: number) => D0 + (penEnd - D0) * pen01Inv((Math.min(sx1, Math.max(sx0, x)) - sx0) / Math.max(1e-6, sx1 - sx0));
        layout.series.forEach((r, i) => {
            const p = Math.min(1, Math.max(0, (pen - r.x) / r.w)); // strips are thin, so a quick fade reads as a pen stroke
            if (p > 0) nodes.push(<Crop key={`s${i}`} p={r} P={P} style={{ opacity: p }} />);
        });
        layout.data.forEach((r, i) => fly(r, penAt(r.x + r.w / 2), `d${i}`));
    } else {
        stagger(layout.data, D0, D1, "d"); // table cells row by row / chart blocks in reading order
    }

    return (
        <AbsoluteFill style={{ background: layout.bg }}>
            {nodes}
            {frame >= done ? full : null}
        </AbsoluteFill>
    );
};
// inverse of Easing.inOut(Easing.quad): eased progress -> time progress (so labels pop exactly when the pen passes)
const pen01Inv = (y: number) => (y < 0.5 ? Math.sqrt(y / 2) : 1 - Math.sqrt((1 - y) / 2));

// The ONLY text in the video: the exact script captions at their timing.
// In split beats the captions sit on the white line; otherwise lower third.
const Captions: React.FC<{ captions: Caption[]; emphasis: Set<string>; splitAt?: (t: number) => boolean }> = ({ captions, emphasis, splitAt }) => {
    const frame = useCurrentFrame();
    const t = frame / FPS;
    const cur = captions.find((c) => t >= c.start && t < c.end);
    if (!cur) return null;
    const local = frame - Math.round(cur.start * FPS);
    // bouncy pop-in: overshoots a little, then settles
    const s = spring({ frame: local, fps: FPS, config: { damping: 8, mass: 0.5, stiffness: 190 } });
    const words = cur.text.toUpperCase().split(/\s+/).filter(Boolean);
    const top = splitAt && splitAt(t) ? SPLIT.topH - 60 : 1190;
    return (
        <div style={{ position: "absolute", top, left: 0, right: 0, textAlign: "center", padding: "0 60px", transform: `scale(${interpolate(s, [0, 1], [0.55, 1])})` }}>
            {words.map((w, i) => {
                const hit = emphasis.has(clean(w));
                // GM (Dec 17): captions stay perfectly level: no tilt / extra scale on yellow words (they're already bigger)
                return (
                    <span key={i} style={{ display: "inline-block", margin: "0 12px", verticalAlign: "baseline", fontFamily: FONT, fontWeight: 900, lineHeight: 1.15, fontSize: hit ? 98 : 84, color: hit ? YELLOW : "#fff", textShadow: CAPTION_SHADOW }}>
                        {w}
                    </span>
                );
            })}
        </div>
    );
};

// ───────────────────────── Composition ─────────────────────────
export const WtfVideo: React.FC<WtfVideoProps> = ({ beats, photos, photoFraming, audioUrl, captions, willyClip, mouth, rig, willyTrack, photosBlur, forExport, dataLayouts }) => {
    const { fps } = useVideoConfig();
    const emphasis = React.useMemo(() => {
        const set = new Set<string>();
        beats.forEach((b) => (b.emphasis || []).forEach((e) => String(e).split(/\s+/).forEach((w) => { const c = clean(w); if (c) set.add(c); })));
        return set;
    }, [beats]);
    const splitAt = React.useCallback((t: number) => {
        if (!willyTrack) return false;
        const b = beats.find((x) => t >= x.start && t < x.end);
        return !!b && b.layout === "split";
    }, [beats, willyTrack]);

    return (
        <ForExport.Provider value={!!forExport}>
        <AbsoluteFill style={{ background: "#000" }}>
            <style>{`@import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@800;900&display=swap');`}</style>

            {beats.map((b, i) => {
                const from = Math.round(b.start * fps);
                const dur = Math.max(1, Math.round(b.end * fps) - from);
                const pIdx = b.photo !== null && b.photo !== undefined && photos[b.photo] ? b.photo : photos.length ? i % photos.length : -1;
                const photo = b.photo !== null && b.photo !== undefined ? photos[b.photo] || null : null;
                const bg = photo || (pIdx >= 0 ? photos[pIdx] : null);
                const framing = pIdx >= 0 ? photoFraming?.[pIdx] || DEFAULT_FRAME : DEFAULT_FRAME;
                const blurSrc = pIdx >= 0 ? photosBlur?.[pIdx] || null : null;
                let content: React.ReactNode;
                const still = !b.willy && b.visual === "none";
                const isData = b.visual === "data_animate" || b.visual === "data_still";
                if (willyTrack && b.layout === "willy") content = <WillyFullLive track={willyTrack} beatStart={b.start} dur={dur} seed={i} />;
                else if (willyTrack && b.layout === "split") content = <SplitLive track={willyTrack} beatStart={b.start} src={bg} blurSrc={blurSrc} visual={b.visual} dur={dur} />;
                else if (!willyTrack && b.willy) content = rig ? <WillyRig rig={rig} mood={b.mood} mouth={mouth || []} from={from} dur={dur} seed={i} /> : <Willy src={willyClip} dur={dur} />;
                else if (still) content = <Still src={bg} framing={framing} blurSrc={blurSrc} />;
                else if (isData) content = <DataGraphic src={bg} layout={pIdx >= 0 ? dataLayouts?.[pIdx] : null} dur={dur} animate={b.visual === "data_animate"} />;
                else if (b.visual === "clipping") content = <Clipping src={photo} bg={bg} bgBlur={blurSrc} />;
                else if (b.visual === "impact" || b.visual === "big_number" || b.visual === "counter_bars") content = <Impact src={bg} framing={framing} blurSrc={blurSrc} callout={b.callout} />;
                else content = <PhotoZoom src={bg} framing={framing} blurSrc={blurSrc} callout={b.callout} seed={i} dur={dur} zoomOut={b.visual === "zoom_out"} />;
                const tr = willyTrack ? (b.transition || defaultTransition(b.layout)) : still || isData ? "cut" : "zoom";
                return (
                    <Sequence key={`${b.id}-${i}`} from={from} durationInFrames={dur}>
                        <TransitionIn kind={tr}>{content}</TransitionIn>
                    </Sequence>
                );
            })}

            <Captions captions={captions} emphasis={emphasis} splitAt={splitAt} />
            {willyTrack
                ? willyTrack.segments.map((s, i) => (
                    <Sequence key={`wa-${i}`} from={Math.round(s.start * fps)} durationInFrames={Math.max(1, Math.round((s.to - s.from) * fps))}>
                        <Audio src={s.src} trimBefore={Math.round(s.from * fps)} />
                    </Sequence>
                ))
                : audioUrl ? <Audio src={audioUrl} /> : null}
        </AbsoluteFill>
        </ForExport.Provider>
    );
};
