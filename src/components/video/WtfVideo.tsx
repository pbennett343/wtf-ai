import React from "react";
import { AbsoluteFill, Audio, Easing, Img, Sequence, Video, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { MOUTH_SPRITES, type Rig } from "./rig";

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
};

export type PhotoFraming = { x: number; y: number; zoom: number };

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
};

const DEFAULT_FRAME: PhotoFraming = { x: 50, y: 0, zoom: 1 };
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
const SHADOW = "0 0 6px #000, 0 6px 18px rgba(0,0,0,0.75)";
const FPS = 30;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const clean = (w: string) => w.toLowerCase().replace(/[^\w'-]/g, "");

// ───────────────────────── Pieces ─────────────────────────
const Backdrop: React.FC<{ src: string | null; blur?: boolean }> = ({ src, blur }) =>
    src ? (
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

const PhotoZoom: React.FC<{ src: string | null; framing?: PhotoFraming; callout: string | null; seed: number; dur: number }> = ({ src, framing, callout, seed, dur }) => {
    const frame = useCurrentFrame();
    const p = frame / Math.max(1, dur);
    const scale = interpolate(p, [0, 1], [1.06, 1.22]);
    const dx = (seed % 2 === 0 ? 1 : -1) * interpolate(p, [0, 1], [0, 28]);
    return (
        <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
            {src ? (
                <AbsoluteFill style={{ transform: `scale(${scale}) translateX(${dx}px)` }}>
                    <Img src={src} style={frameImgStyle(framing)} />
                </AbsoluteFill>
            ) : (
                <Backdrop src={null} />
            )}
            {callout ? <Callout kind={callout} /> : null}
        </AbsoluteFill>
    );
};

// Impact zoom: hard slam-in + shake + flash, for the big-number moments (the number itself shows in the captions).
const Impact: React.FC<{ src: string | null; framing?: PhotoFraming; callout: string | null }> = ({ src, framing, callout }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame, fps: FPS, config: { damping: 9, mass: 0.5 } });
    const scale = interpolate(s, [0, 1], [1.7, 1.25]) + frame * 0.002;
    const shake = frame < 12 ? Math.sin(frame * 2.4) * (12 - frame) * 1.6 : 0;
    const flash = interpolate(frame, [0, 4], [0.55, 0], clamp);
    return (
        <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
            {src ? (
                <AbsoluteFill style={{ transform: `translate(${shake}px, ${-shake * 0.5}px) scale(${scale})` }}>
                    <Img src={src} style={frameImgStyle(framing)} />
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
const Clipping: React.FC<{ src: string | null; bg: string | null }> = ({ src, bg }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame, fps: FPS, config: { damping: 14 } });
    const y = interpolate(s, [0, 1], [420, 0]);
    if (!src) return <PhotoZoom src={bg} callout={null} seed={1} dur={60} />;
    return (
        <AbsoluteFill>
            <Backdrop src={bg} blur />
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
            <Video src={src} muted loop style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})`, transformOrigin: "50% 35%" }} />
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

const BeatPunch: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const frame = useCurrentFrame();
    const scale = interpolate(frame, [0, 5], [1.08, 1], clamp);
    return <AbsoluteFill style={{ transform: `scale(${scale})` }}>{children}</AbsoluteFill>;
};

// No animation: the photo just sits there.
const Still: React.FC<{ src: string | null; framing?: PhotoFraming }> = ({ src, framing }) => (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
        {src ? <Img src={src} style={frameImgStyle(framing)} /> : <Backdrop src={null} />}
    </AbsoluteFill>
);

// The ONLY text in the video: the exact script captions at their timing.
const Captions: React.FC<{ captions: Caption[]; emphasis: Set<string> }> = ({ captions, emphasis }) => {
    const frame = useCurrentFrame();
    const t = frame / FPS;
    const cur = captions.find((c) => t >= c.start && t < c.end);
    if (!cur) return null;
    const local = frame - Math.round(cur.start * FPS);
    const s = spring({ frame: local, fps: FPS, config: { damping: 12, mass: 0.45 } });
    const words = cur.text.toUpperCase().split(/\s+/).filter(Boolean);
    return (
        <div style={{ position: "absolute", top: 1190, left: 0, right: 0, textAlign: "center", padding: "0 60px", transform: `scale(${interpolate(s, [0, 1], [0.8, 1])})` }}>
            {words.map((w, i) => {
                const hit = emphasis.has(clean(w));
                return (
                    <span key={i} style={{ display: "inline-block", margin: "0 12px", fontFamily: FONT, fontWeight: 900, lineHeight: 1.1, fontSize: hit ? 98 : 84, color: hit ? YELLOW : "#fff", textShadow: SHADOW }}>
                        {w}
                    </span>
                );
            })}
        </div>
    );
};

// ───────────────────────── Composition ─────────────────────────
export const WtfVideo: React.FC<WtfVideoProps> = ({ beats, photos, photoFraming, audioUrl, captions, willyClip, mouth, rig }) => {
    const { fps } = useVideoConfig();
    const emphasis = React.useMemo(() => {
        const set = new Set<string>();
        beats.forEach((b) => (b.emphasis || []).forEach((e) => String(e).split(/\s+/).forEach((w) => { const c = clean(w); if (c) set.add(c); })));
        return set;
    }, [beats]);

    return (
        <AbsoluteFill style={{ background: "#000" }}>
            <style>{`@import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@800;900&display=swap');`}</style>

            {beats.map((b, i) => {
                const from = Math.round(b.start * fps);
                const dur = Math.max(1, Math.round(b.end * fps) - from);
                const pIdx = b.photo !== null && b.photo !== undefined && photos[b.photo] ? b.photo : photos.length ? i % photos.length : -1;
                const photo = b.photo !== null && b.photo !== undefined ? photos[b.photo] || null : null;
                const bg = photo || (pIdx >= 0 ? photos[pIdx] : null);
                const framing = pIdx >= 0 ? photoFraming?.[pIdx] || DEFAULT_FRAME : DEFAULT_FRAME;
                let content: React.ReactNode;
                const still = !b.willy && b.visual === "none";
                if (b.willy) content = rig ? <WillyRig rig={rig} mood={b.mood} mouth={mouth || []} from={from} dur={dur} seed={i} /> : <Willy src={willyClip} dur={dur} />;
                else if (still) content = <Still src={bg} framing={framing} />;
                else if (b.visual === "clipping") content = <Clipping src={photo} bg={bg} />;
                else if (b.visual === "impact" || b.visual === "big_number" || b.visual === "counter_bars") content = <Impact src={bg} framing={framing} callout={b.callout} />;
                else content = <PhotoZoom src={bg} framing={framing} callout={b.callout} seed={i} dur={dur} />;
                return (
                    <Sequence key={`${b.id}-${i}`} from={from} durationInFrames={dur}>
                        {still ? content : <BeatPunch>{content}</BeatPunch>}
                    </Sequence>
                );
            })}

            <Captions captions={captions} emphasis={emphasis} />
            {audioUrl ? <Audio src={audioUrl} /> : null}
        </AbsoluteFill>
    );
};
