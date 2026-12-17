import type { Caption, PhotoFraming, VideoBeat, WtfVideoProps } from "./WtfVideo";
import { MOODS, RIG } from "./rig";

// words that read as a round "O" mouth
const O_RE = /(oo|ou|ow|oh|\b(no|so|go|who|whoa|two|do|you|to)\b)/i;
const AUTO_MOODS = ["shocked", "leanin", "skeptical", "point", "explain", "mindblown", "smug", "laugh", "notes", "count", "sideeye"];

const TAIL = 0.6; // seconds of breathing room after the last word

// Turn a script + Willy T narration into timed beats for the video.
// Beat start times come from the caption timings: each beat's first word is matched
// proportionally into the caption word timeline.
export function buildVideoProps(
    script: any,
    narration: { captions: Caption[]; duration: number; audioUrl?: string | null; beatTimes?: { start: number; end: number }[]; mouth?: number[] },
    photos: string[],
    photoFraming?: PhotoFraming[],
    willyClip = "/mascot/clips/willy_talking.mp4",
    willyTrack?: WtfVideoProps["willyTrack"],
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
    let willyCount = 0;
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
        mood: (MOODS as readonly string[]).includes(b.willyMood) ? b.willyMood : (b.willyAfter ? AUTO_MOODS[willyCount++ % AUTO_MOODS.length] : "neutral"),
        start: starts[i],
        end: i < beats.length - 1 ? starts[i + 1] : Math.max(end, starts[i] + 0.5),
        layout: b.layout ? String(b.layout) : undefined,
        transition: b.transition ? String(b.transition) : undefined,
        noCaptions: b.captions === false,
    }));

    return {
        props: {
            beats: vBeats,
            photos,
            photoFraming,
            audioUrl: narration.audioUrl || null,
            captions: (narration.captions || []).filter((c) => {
                // per-box CC toggle (GM, Dec 17): hide captions that start inside a box with captions off
                const box = vBeats.find((x) => c.start >= x.start - 0.01 && c.start < x.end);
                return !box || !box.noCaptions;
            }),
            hookText: String(script?.hookText || ""),
            willyClip,
            mouth: (narration.mouth || []).map((lv, f) => {
                if (lv !== 2) return lv;
                const t = f / 30;
                const c = (narration.captions || []).find((x) => t >= x.start && t < x.end);
                return c && O_RE.test(c.text) ? 4 : lv;
            }),
            rig: RIG,
            willyTrack,
        },
        durationInFrames: Math.ceil(Math.max(end, vBeats.length ? vBeats[vBeats.length - 1].end : end) * 30),
    };
}
