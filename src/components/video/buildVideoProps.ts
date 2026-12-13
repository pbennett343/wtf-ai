import type { Caption, VideoBeat, WtfVideoProps } from "./WtfVideo";

const TAIL = 0.6; // seconds of breathing room after the last word

// Turn a script + Willy T narration into timed beats for the video.
// Beat start times come from the caption timings: each beat's first word is matched
// proportionally into the caption word timeline.
export function buildVideoProps(
    script: any,
    narration: { captions: Caption[]; duration: number; audioUrl?: string | null; beatTimes?: { start: number; end: number }[]; mouth?: number[] },
    photos: string[],
    willyClip = "/mascot/clips/willy_talking.mp4",
): { props: WtfVideoProps; durationInFrames: number } {
    const beats: any[] = (script?.beats || []).filter((b: any) => String(b?.line || "").trim());
    const duration = Math.max(1, Number(narration.duration) || 1);

    const wordTimes: number[] = [];
    (narration.captions || []).forEach((c) => {
        const ws = String(c.text || "").split(/\s+/).filter(Boolean);
        const step = (c.end - c.start) / Math.max(1, ws.length);
        ws.forEach((_, i) => wordTimes.push(c.start + i * step));
    });

    const counts = beats.map((b) => String(b.line).split(/\s+/).filter(Boolean).length);
    const total = counts.reduce((a, b) => a + b, 0) || 1;
    let cum = 0;
    const starts = counts.map((n) => {
        const frac = cum / total;
        cum += n;
        if (wordTimes.length === 0) return frac * duration;
        const idx = Math.min(wordTimes.length - 1, Math.max(0, Math.round(frac * wordTimes.length)));
        return wordTimes[idx];
    });
    if (starts.length) starts[0] = 0;
    // Precise path: per-beat narration gives exact measured beat times.
    const exact = narration.beatTimes && narration.beatTimes.length === beats.length ? narration.beatTimes : null;
    if (exact) exact.forEach((bt, i) => { starts[i] = bt.start; });
    if (!exact) for (let i = 1; i < starts.length; i++) starts[i] = Math.max(starts[i], starts[i - 1] + 0.4);

    const end = duration + (exact ? 0.3 : TAIL);
    const vBeats: VideoBeat[] = beats.map((b, i) => ({
        id: Number(b.id) || i + 1,
        line: String(b.line || ""),
        visual: String(b.visual || "photo_callout"),
        photo: b.photo === null || b.photo === undefined || b.photo === "" ? null : Number(b.photo),
        callout: null, // GM: no shapes unless we can point at a real detail
        onScreen: String(b.onScreen || ""),
        keyNumber: String(b.keyNumber || ""),
        emphasis: Array.isArray(b.emphasis) ? b.emphasis.map(String) : [],
        willy: !!b.willyAfter,
        start: starts[i],
        end: i < beats.length - 1 ? starts[i + 1] : Math.max(end, starts[i] + 0.5),
    }));

    return {
        props: {
            beats: vBeats,
            photos,
            audioUrl: narration.audioUrl || null,
            captions: narration.captions || [],
            hookText: String(script?.hookText || ""),
            willyClip,
            mouth: narration.mouth || [],
            rig: { base: "/mascot/rig/base.jpg", mouths: ["", "/mascot/rig/mouth_1_small.png", "/mascot/rig/mouth_2_mid.png", "/mascot/rig/mouth_3_wide.png"] },
        },
        durationInFrames: Math.ceil(Math.max(end, vBeats.length ? vBeats[vBeats.length - 1].end : end) * 30),
    };
}
