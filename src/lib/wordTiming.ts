"use client";
// Exact caption timing (GM, Dec 17, option A): Google Cloud Speech-to-Text listens to the generated voice-over and
// returns start/end times for every word (the way caption apps do it). Captions still show the EXACT script words:
// speech-to-text is only used to find WHEN each script word is spoken (word alignment).
// If anything fails (service not enabled, network), we return null and the app keeps its estimated timing.
const API = "https://speech.googleapis.com/v1/speech:recognize";
const WINDOW_SEC = 55; // sync recognize accepts up to ~60s of audio per request

export type Cap = { text: string; start: number; end: number };
type W = { word: string; start: number; end: number };

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");
const secs = (v: any) => (typeof v === "string" ? parseFloat(v) : Number(v?.seconds || 0) + Number(v?.nanos || 0) / 1e9) || 0;

function toB64(bytes: Uint8Array) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
    return btoa(s);
}

async function recognize(pcm: Uint8Array, sr: number, phrases: string[], key: string): Promise<W[]> {
    const res = await fetch(`${API}?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            config: {
                encoding: "LINEAR16", sampleRateHertz: sr, languageCode: "en-US", enableWordTimeOffsets: true,
                model: "video", useEnhanced: true,
                speechContexts: phrases.length ? [{ phrases: phrases.slice(0, 400), boost: 12 }] : undefined,
            },
            audio: { content: toB64(pcm) },
        }),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Speech-to-Text error ${res.status}`);
    const out: W[] = [];
    (data.results || []).forEach((r: any) => (r.alternatives?.[0]?.words || []).forEach((w: any) => out.push({ word: String(w.word || ""), start: secs(w.startTime), end: secs(w.endTime) })));
    return out;
}

// Match script words to heard words (edit-distance alignment), so each script word gets a time.
// Unmatched script words are placed evenly between their matched neighbours.
function align(script: string[], heard: W[], from: number, to: number): { start: number; end: number }[] {
    const a = script.map(norm), b = heard.map((h) => norm(h.word));
    const n = a.length, m = b.length;
    const dp: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
        const same = a[i - 1] && a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j - 1] + same, dp[i - 1][j] + 1, dp[i][j - 1] + 1);
    }
    const match: (number | null)[] = new Array(n).fill(null);
    let i = n, j = m;
    while (i > 0 && j > 0) {
        const same = a[i - 1] && a[i - 1] === b[j - 1] ? 0 : 1;
        if (dp[i][j] === dp[i - 1][j - 1] + same) { if (!same) match[i - 1] = j - 1; i--; j--; }
        else if (dp[i][j] === dp[i - 1][j] + 1) i--;
        else j--;
    }
    const t: ({ start: number; end: number } | null)[] = match.map((k) => (k === null ? null : { start: heard[k].start, end: heard[k].end }));
    // fill gaps between known words
    let k = 0;
    while (k < n) {
        if (t[k]) { k++; continue; }
        let e = k;
        while (e < n && !t[e]) e++;
        const left = k > 0 ? t[k - 1]!.end : from;
        const right = e < n ? t[e]!.start : to;
        const step = Math.max(0.05, (right - left) / (e - k));
        for (let q = k; q < e; q++) t[q] = { start: left + step * (q - k), end: left + step * (q - k + 1) };
        k = e;
    }
    return t as { start: number; end: number }[];
}

// Same grouping as the estimated captions: 1-3 words, break after punctuation.
function groups(line: string) {
    const words = line.split(/\s+/).filter(Boolean);
    const out: string[][] = [];
    let cur: string[] = [];
    words.forEach((w) => { cur.push(w); if (cur.length === 3 || /[.,!?;:—]$/.test(w)) { out.push(cur); cur = []; } });
    if (cur.length) out.push(cur);
    return out;
}

/**
 * pcm: the full stitched voice-over (16-bit mono), sr: sample rate,
 * beatTimes: each line's start/end in seconds, lines: the exact script lines (same order).
 */
export async function exactCaptions(pcm: Uint8Array, sr: number, beatTimes: { start: number; end: number }[], lines: string[], key: string): Promise<Cap[] | null> {
    if (!key || !lines.length || beatTimes.length !== lines.length) return null;
    const phrases = Array.from(new Set(lines.join(" ").split(/\s+/).map((w) => w.replace(/[^\w'-]/g, "")).filter((w) => w.length > 3 || /\d/.test(w))));
    // windows of whole lines, each under ~55s
    const windows: number[][] = [];
    let cur: number[] = [];
    lines.forEach((_, i) => {
        if (cur.length && beatTimes[i].end - beatTimes[cur[0]].start > WINDOW_SEC) { windows.push(cur); cur = []; }
        cur.push(i);
    });
    if (cur.length) windows.push(cur);

    const caps: Cap[][] = await Promise.all(windows.map(async (win) => {
        const from = beatTimes[win[0]].start, to = beatTimes[win[win.length - 1]].end;
        const a = Math.max(0, Math.floor(from * sr) * 2), b = Math.min(pcm.length, Math.ceil(to * sr) * 2);
        const heard = (await recognize(pcm.subarray(a, b - ((b - a) % 2)), sr, phrases, key)).map((w) => ({ ...w, start: w.start + from, end: w.end + from }));
        const out: Cap[] = [];
        win.forEach((li) => {
            const bt = beatTimes[li];
            const words = lines[li].split(/\s+/).filter(Boolean);
            // only heard words inside this line's time slot
            const inLine = heard.filter((h) => h.start >= bt.start - 0.15 && h.start < bt.end + 0.05);
            const times = align(words, inLine, bt.start, bt.end);
            let w = 0;
            const gs = groups(lines[li]);
            gs.forEach((g, gi) => {
                const start = times[w].start;
                const lastWord = times[w + g.length - 1];
                const next = gi < gs.length - 1 ? times[w + g.length].start : Math.min(bt.end, lastWord.end + 0.25);
                out.push({ text: g.join(" "), start: +start.toFixed(3), end: +Math.max(start + 0.2, next).toFixed(3) });
                w += g.length;
            });
        });
        return out;
    }));
    return caps.flat();
}
