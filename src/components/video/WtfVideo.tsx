import React from "react";
import { AbsoluteFill, Audio, Easing, Img, Sequence, Video, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

// ───────────────────────── Types ─────────────────────────
export type VideoBeat = {
    id: number;
    line: string;
    visual: string; // photo_callout | big_number | clipping | counter_bars
    photo: number | null;
    callout: string | null; // circle | arrow | x | question
    onScreen: string;
    keyNumber: string;
    emphasis: string[];
    willy: boolean;
    start: number; // seconds
    end: number; // seconds
};

export type Caption = { text: string; start: number; end: number };

export type WtfVideoProps = {
    beats: VideoBeat[];
    photos: string[];
    audioUrl: string | null;
    captions: Caption[];
    hookText: string;
    willyClip: string;
};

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

const Callout: React.FC<{ kind: string }> = ({ kind }) => {
    const frame = useCurrentFrame();
    const draw = interpolate(frame, [4, 16], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    const pop = spring({ frame: frame - 4, fps: FPS, config: { damping: 11, mass: 0.6 } });
    const cx = 540, cy = 760, r = 230;
    const C = 2 * Math.PI * r;
    const svg = { position: "absolute" as const, inset: 0 };
    if (kind === "circle") {
        return (
            <svg width={1080} height={1920} style={svg}>
                <circle cx={cx} cy={cy} r={r} fill="none" stroke={RED} strokeWidth={16} strokeLinecap="round"
                    strokeDasharray={`${C * draw} ${C}`} transform={`rotate(-90 ${cx} ${cy})`} />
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
    if (kind === "question") {
        const s = interpolate(pop, [0, 1], [0.4, 1]);
        return (
            <svg width={1080} height={1920} style={svg}>
                <g transform={`translate(${cx} ${cy}) scale(${s})`}>
                    <circle r={170} fill="rgba(180,36,52,0.35)" stroke={RED} strokeWidth={12} strokeDasharray="34 22" />
                    <text y={70} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={210} fill="#fff">?</text>
                </g>
            </svg>
        );
    }
    return null;
};

const PhotoZoom: React.FC<{ src: string | null; callout: string | null; seed: number; dur: number }> = ({ src, callout, seed, dur }) => {
    const frame = useCurrentFrame();
    const p = frame / Math.max(1, dur);
    const scale = interpolate(p, [0, 1], [1.06, 1.22]);
    const dx = (seed % 2 === 0 ? 1 : -1) * interpolate(p, [0, 1], [0, 28]);
    return (
        <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
            {src ? (
                <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale}) translateX(${dx}px)` }} />
            ) : (
                <Backdrop src={null} />
            )}
            {callout ? <Callout kind={callout} /> : null}
        </AbsoluteFill>
    );
};

const BigNumber: React.FC<{ text: string; sub: string; bg: string | null }> = ({ text, sub, bg }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame, fps: FPS, config: { damping: 9, mass: 0.6 } });
    const scale = interpolate(s, [0, 1], [1.9, 1]);
    const shake = frame < 10 ? Math.sin(frame * 2.2) * (10 - frame) * 1.2 : 0;
    const size = text.length <= 4 ? 360 : text.length <= 8 ? 230 : 140;
    return (
        <AbsoluteFill>
            <Backdrop src={bg} blur />
            <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column", padding: "0 60px" }}>
                <div style={{
                    fontFamily: FONT, fontWeight: 900, fontSize: size, lineHeight: 1, color: YELLOW, letterSpacing: -6,
                    textShadow: "0 12px 40px rgba(0,0,0,0.7)", textAlign: "center",
                    transform: `translateX(${shake}px) rotate(-3deg) scale(${scale})`,
                }}>
                    {text.toUpperCase()}
                </div>
                {sub ? (
                    <div style={{ marginTop: 50, fontFamily: FONT, fontWeight: 800, fontSize: 60, color: "#fff", textAlign: "center", textTransform: "uppercase", textShadow: SHADOW, opacity: interpolate(frame, [8, 16], [0, 1], clamp) }}>
                        {sub}
                    </div>
                ) : null}
            </AbsoluteFill>
        </AbsoluteFill>
    );
};

const Clipping: React.FC<{ src: string | null; text: string; bg: string | null }> = ({ src, text, bg }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame, fps: FPS, config: { damping: 14 } });
    const y = interpolate(s, [0, 1], [420, 0]);
    const sweep = interpolate(frame, [12, 26], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
    return (
        <AbsoluteFill>
            <Backdrop src={bg} blur />
            <div style={{
                position: "absolute", left: 80, right: 80, top: 380, background: "#fff", borderRadius: 18, padding: 26,
                boxShadow: "0 30px 90px rgba(0,0,0,0.65)", transform: `translateY(${y}px) rotate(-2.5deg)`,
            }}>
                {src ? (
                    <Img src={src} style={{ width: "100%", maxHeight: 820, objectFit: "contain", display: "block" }} />
                ) : (
                    <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 86, fontWeight: 700, color: "#111", lineHeight: 1.05 }}>{text}</div>
                )}
                {src && text ? (
                    <div style={{ position: "relative", marginTop: 22, display: "inline-block" }}>
                        <div style={{ position: "absolute", left: -8, top: "12%", height: "80%", width: `calc(${sweep * 100}% + 16px)`, background: YELLOW, opacity: 0.9 }} />
                        <span style={{ position: "relative", fontFamily: FONT, fontWeight: 900, fontSize: 54, color: "#111", textTransform: "uppercase" }}>{text}</span>
                    </div>
                ) : null}
            </div>
        </AbsoluteFill>
    );
};

export const parseNum = (raw: string) => {
    const m = (raw || "").match(/-?[\d,]*\.?\d+/);
    if (!m || m.index === undefined) return null;
    const value = parseFloat(m[0].replace(/,/g, ""));
    if (isNaN(value)) return null;
    return { value, prefix: raw.slice(0, m.index), suffix: raw.slice(m.index + m[0].length), decimals: (m[0].split(".")[1] || "").length };
};

const Counter: React.FC<{ raw: string; label: string; bg: string | null; dur: number }> = ({ raw, label, bg, dur }) => {
    const frame = useCurrentFrame();
    const n = parseNum(raw);
    if (!n) return null;
    const isYear = n.decimals === 0 && n.value >= 1850 && n.value <= 2100 && !n.suffix.trim();
    const from = isYear ? 2026 : 0; // years roll BACK from today, everything else counts up
    const t = interpolate(frame, [0, Math.max(8, dur * 0.6)], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    const v = from + (n.value - from) * t;
    const shown = n.decimals > 0 ? v.toFixed(n.decimals) : Math.round(v).toString();
    const pretty = !isYear && Math.abs(n.value) >= 10000 ? Number(shown).toLocaleString("en-US") : shown;
    const done = t >= 1;
    const pop = done ? spring({ frame: frame - Math.round(dur * 0.6), fps: FPS, config: { damping: 8 } }) : 0;
    return (
        <AbsoluteFill>
            <Backdrop src={bg} blur />
            <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column" }}>
                <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 260, color: done ? YELLOW : "#fff", letterSpacing: -6, textShadow: "0 12px 40px rgba(0,0,0,0.7)", transform: `scale(${1 + pop * 0.08})` }}>
                    {n.prefix}{pretty}{n.suffix}
                </div>
                {label ? (
                    <div style={{ marginTop: 30, fontFamily: FONT, fontWeight: 800, fontSize: 60, color: "#fff", textTransform: "uppercase", textAlign: "center", padding: "0 70px", textShadow: SHADOW }}>{label}</div>
                ) : null}
            </AbsoluteFill>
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

const BeatPunch: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const frame = useCurrentFrame();
    const scale = interpolate(frame, [0, 5], [1.08, 1], clamp);
    return <AbsoluteFill style={{ transform: `scale(${scale})` }}>{children}</AbsoluteFill>;
};

const TopText: React.FC<{ text: string; big?: boolean }> = ({ text, big }) => {
    const frame = useCurrentFrame();
    const s = spring({ frame: frame - 2, fps: FPS, config: { damping: 12, mass: 0.5 } });
    const words = text.toUpperCase().split(/\s+/).filter(Boolean);
    return (
        <div style={{ position: "absolute", top: big ? 250 : 270, left: 0, right: 0, textAlign: "center", padding: "0 70px", transform: `scale(${interpolate(s, [0, 1], [0.6, 1])})`, opacity: Math.min(1, s * 1.4) }}>
            {big ? (
                words.map((w, i) => (
                    <span key={i} style={{ display: "inline-block", margin: "0 14px", fontFamily: FONT, fontWeight: 900, fontSize: 118, lineHeight: 1.05, color: i === words.length - 1 ? YELLOW : "#fff", textShadow: SHADOW }}>{w}</span>
                ))
            ) : (
                <span style={{ display: "inline-block", background: RED, color: "#fff", fontFamily: FONT, fontWeight: 900, fontSize: 54, padding: "10px 28px", borderRadius: 14, boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>{text.toUpperCase()}</span>
            )}
        </div>
    );
};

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
export const WtfVideo: React.FC<WtfVideoProps> = ({ beats, photos, audioUrl, captions, hookText, willyClip }) => {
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
                const photo = b.photo !== null && b.photo !== undefined ? photos[b.photo] || null : null;
                const bg = photo || photos[0] || null;
                const bigText = b.keyNumber || b.onScreen;
                let content: React.ReactNode;
                if (b.willy) content = <Willy src={willyClip} dur={dur} />;
                else if (b.visual === "big_number" && bigText) content = <BigNumber text={bigText} sub={b.keyNumber ? b.onScreen : ""} bg={bg} />;
                else if (b.visual === "clipping") content = <Clipping src={photo} text={b.onScreen} bg={bg} />;
                else if (b.visual === "counter_bars" && parseNum(b.keyNumber)) content = <Counter raw={b.keyNumber} label={b.onScreen} bg={bg} dur={dur} />;
                else content = <PhotoZoom src={photo || bg} callout={b.callout} seed={i} dur={dur} />;

                const showHook = i === 0 && !!hookText;
                const showLabel = !showHook && !b.willy && b.visual === "photo_callout" && !!b.onScreen;
                return (
                    <Sequence key={`${b.id}-${i}`} from={from} durationInFrames={dur}>
                        <BeatPunch>{content}</BeatPunch>
                        {showHook ? <TopText text={hookText} big /> : null}
                        {showLabel ? <TopText text={b.onScreen} /> : null}
                    </Sequence>
                );
            })}

            <Captions captions={captions} emphasis={emphasis} />
            <Img src="/wtf-logo-transparent.png" style={{ position: "absolute", top: 70, right: 60, width: 150, opacity: 0.92 }} />
            {audioUrl ? <Audio src={audioUrl} /> : null}
        </AbsoluteFill>
    );
};
