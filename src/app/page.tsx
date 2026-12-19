"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import html2canvas from "html2canvas";
import dynamic from "next/dynamic";
import { buildVideoProps } from "@/components/video/buildVideoProps";
import type { PhotoFraming } from "@/components/video/WtfVideo";
import { makeWillyTrack, chunkBeats, type WillyResult } from "@/components/video/willy";
import { writeScript } from "@/lib/scriptWriter";
import { saveProject, loadProject, clearProject, type SavedProject } from "@/lib/autosave";
import { exactCaptions } from "@/lib/wordTiming";
import { analyzeDataImage, type DataLayout } from "@/lib/dataAnimate";
import ChartRenderer from "@/components/ChartRenderer";
import {
    Type,
    Settings2,
    Image as ImageIcon,
    Maximize,
    Download,
    CheckCircle2,
    Sparkles,
    Scan,
    Loader2,
    Upload,
    Zap,
    Home as HomeIcon,
    Search,
    FileText,
} from "lucide-react";

const VideoPreview = dynamic(() => import("@/components/video/VideoPreview"), { ssr: false });

const proxyUrl = (url: string) => `/api/proxy-image?url=${encodeURIComponent(url)}`;

const TODAY = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const PROMPT_WTF_BETS = `### ROLE: ODDSSHARK TREND RESEARCHER FOR "WTF BETS" ###
Today's date is ${TODAY}. You MUST navigate to oddsshark.com/mlb/trends and find the most lopsided betting trends for MLB games scheduled TODAY (${TODAY}) or tomorrow ONLY.

### MANDATORY COMPLIANCE RULES ###
1. ONLY MLB: We are in MLB season. Do NOT include NBA (season is over), NFL (off-season), or any other sport.
2. ACTIVE GAMES ONLY: Every single trend MUST be for a team that has a game scheduled TODAY or TOMORROW. Verify the team is playing.
3. EXACT DATES: Use the exact game date (e.g. "May 10, 2026"). NEVER say "Tonight" or "Today".
4. HIGHEST RATIOS: Find the most extreme/lopsided trends. Prefer 15+ game samples (e.g. 18-4, 21-3).
5. NO BRACKETS: Do NOT prefix stats with [MLB] or any sport tag.
6. CATEGORY MIX (8 slots):
   - 2x OVER trends (highest ratios)
   - 2x UNDER trends (highest ratios)  
   - 2x ATS/Runline trends (highest ratios)
   - 2x ANY remaining extreme trends (NO "SU" unless 15-0+)
7. VERIFY ON ODDSSHARK: Every trend must come from oddsshark.com/mlb/trends. Cross-check that the team is playing.

### OUTPUT ###
Return exactly 8 stats as a pure JSON array. No markdown, no extra text. Each object:
- "section": "WTF Bets"
- "date": Exact game date (e.g. "${TODAY}")
- "source": "OddsShark"
- "text": The full trend string. No source or sport tags in the text.`;

const INITIAL_STAT = ``;

// Brand colors
const BRAND = {
    navy: "#3b3b6d",
    crimson: "#b42434",
    navyLight: "#4e4e8a",
    navyDark: "#2d2d54",
    crimsonLight: "#d42e40",
    crimsonDark: "#8a1a25",
};

const VISUAL_LABELS: Record<string, string> = {
    photo_callout: '📷 Photo zoom',
    zoom_out: '🔎 Zoom out',
    data_animate: '📊 Data animate',
    data_still: '📊 Data still',
    impact: '💥 Impact zoom',
    clipping: '🖼️ Screenshot card',
    none: '⏸ None (still)',
};

// Every video gets at least one Willy T on-screen beat (~60% through) if the script didn't pick one.
const ensureWilly = (s: any) => {
    const beats = Array.isArray(s?.beats) ? s.beats : [];
    if (beats.length < 3 || beats.some((b: any) => b.willyAfter)) return s;
    const k = Math.min(beats.length - 1, Math.max(1, Math.round(beats.length * 0.6)));
    return { ...s, beats: beats.map((b: any, i: number) => (i === k ? { ...b, willyAfter: true } : b)) };
};

// ───── Photo helpers (Video Maker) ─────
const loadImage = (src: string) => new Promise<HTMLImageElement | null>((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
});
const drawTo = (img: CanvasImageSource, w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const x = c.getContext('2d')!;
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, c.width, c.height);
    return c;
};
// small copy for the script-writing AI (it only reads the photo, the video keeps full quality)
const shrinkForAI = async (src: string) => {
    const img = await loadImage(src);
    if (!img) return src;
    const s = Math.min(1, 800 / Math.max(img.width, img.height));
    return drawTo(img, img.width * s, img.height * s).toDataURL('image/jpeg', 0.7);
};
// dark blurred background copy: shrink to a tiny image, then scale back up (smooth = blur), then darken
const makeBlurred = async (src: string) => {
    const img = await loadImage(src);
    if (!img) return src;
    const tiny = drawTo(img, 48, (48 * img.height) / img.width);
    const big = drawTo(tiny, 540, (540 * img.height) / img.width);
    const x = big.getContext('2d')!;
    x.fillStyle = 'rgba(0,0,0,0.55)';
    x.fillRect(0, 0, big.width, big.height);
    return big.toDataURL('image/jpeg', 0.8);
};

const slug = (s: any) => String(s || Date.now()).replace(/\s+/g, '_').replace(/[^\w-]/g, '').toLowerCase().slice(0, 40);

const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
};

const scriptToText = (s: any) => {
    const beats = (s?.beats || []).map((b: any) =>
        `${b.id}. [${b.section || ''}] ${VISUAL_LABELS[b.visual] || b.visual || ''}${b.photo !== null && b.photo !== undefined ? ` · photo ${b.photo}` : ''}${b.callout ? ` · ${b.callout}` : ''}\n${b.line || ''}` +
        `${b.onScreen ? `\nON SCREEN: ${b.onScreen}` : ''}${b.emphasis?.length ? `\nYELLOW: ${b.emphasis.join(', ')}` : ''}${b.willyAfter ? `\n[WILLY T CAMEO]` : ''}`
    ).join('\n\n');
    return `${s?.title || ''}\n${s?.topic || ''}\nLength: ~${s?.estimatedSeconds || '?'}s\nHOOK TEXT: ${s?.hookText || ''} (${s?.hookStyle || ''})\n\n${'='.repeat(50)}\n\n${beats}\n\n${'='.repeat(50)}\nFULL READ-ALOUD SCRIPT\n${'='.repeat(50)}\n\n${s?.fullScript || ''}`;
};

// GM (Dec 19): Gemini prebuilt voices, grouped by the 3 styles that work for sports-stats shorts (delivery set in /api/ai/narrate)
const VOICE_OPTIONS = [
    { id: 'Charon', label: 'Willy T · deep, laid-back (Charon)' },
    { id: 'Orus', label: 'ESPN anchor · firm (Orus)' },
    { id: 'Alnilam', label: 'ESPN anchor · firm 2 (Alnilam)' },
    { id: 'Puck', label: 'Stat geek · upbeat (Puck)' },
    { id: 'Achird', label: 'Stat geek · friendly (Achird)' },
    { id: 'Zubenelgenubi', label: 'Stat geek · casual (Zubenelgenubi)' },
    { id: 'Gacrux', label: 'Documentary · mature (Gacrux)' },
    { id: 'Algenib', label: 'Documentary · gravelly (Algenib)' },
];

// ───── Audio helpers (Willy T narration) ─────
const SR = 24000; // Gemini TTS: 24kHz 16-bit mono PCM
const TRIM_PAD = 0.04; // seconds kept before/after speech when trimming

// If Google says slow down (429) or is busy (5xx), wait the time it asks for and retry instead of failing the video.
const fetchPcm = async (text: string, voice: string, onWait?: (secs: number) => void): Promise<Uint8Array> => {
    const MAX = 6;
    for (let attempt = 0; attempt < MAX; attempt++) {
        let res: Response | null = null;
        let data: any = {};
        try {
            res = await fetch('/api/ai/narrate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text, voice, withTimings: false }),
            });
            data = await res.json().catch(() => ({}));
        } catch {
            res = null; // network blip
        }
        if (res && res.ok && data.pcmBase64) {
            const bin = atob(data.pcmBase64);
            const bytes = new Uint8Array(bin.length - (bin.length % 2));
            for (let i = 0; i < bytes.length; i++) bytes[i] = bin.charCodeAt(i);
            return bytes;
        }
        const status = res?.status ?? 0;
        const retryable = !res || status === 429 || status === 500 || status === 503 || status === 504;
        if (!retryable || attempt === MAX - 1) {
            if (status === 429) throw new Error("Google's voice speed limit is still maxed after several retries (a per-minute limit, not your credits). Wait a minute and press it again: finished lines are saved and won't be re-voiced.");
            throw new Error(data.error || 'Narration failed');
        }
        const wait = status === 429 ? Math.max(10, Number(data.retryAfter) || 20) : Math.min(20, 2 * (attempt + 1));
        onWait?.(wait);
        await new Promise((r) => setTimeout(r, wait * 1000));
    }
    throw new Error('Narration failed');
};

// Cut leading/trailing silence so each beat starts exactly when Willy starts talking.
const trimPcm = (bytes: Uint8Array) => {
    const s = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const thr = 700;
    let a = 0;
    let b = s.length - 1;
    while (a < s.length && Math.abs(s[a]) < thr) a++;
    while (b > a && Math.abs(s[b]) < thr) b--;
    if (a >= b) return bytes;
    const pad = Math.round(SR * TRIM_PAD);
    a = Math.max(0, a - pad);
    b = Math.min(s.length - 1, b + pad);
    return bytes.slice(a * 2, (b + 1) * 2);
};

const makeWav = (parts: Uint8Array[]) => {
    const total = parts.reduce((n, p) => n + p.length, 0);
    const buf = new ArrayBuffer(44 + total);
    const v = new DataView(buf);
    const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + total, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, total, true);
    const out = new Uint8Array(buf);
    let pos = 44;
    parts.forEach((p) => { out.set(p, pos); pos += p.length; });
    return new Blob([buf], { type: 'audio/wav' });
};

// Rough spoken length of a word: vowel groups; digits read long ("1919" = nineteen nineteen).
const syllables = (w: string) => {
    const d = w.replace(/[^0-9]/g, '');
    if (d.length) return Math.max(1, Math.round(d.length * 1.6));
    const s = w.toLowerCase().replace(/[^a-z]/g, '');
    if (!s) return 1;
    const m = s.replace(/e$/, '').match(/[aeiouy]+/g);
    return Math.max(1, m ? m.length : 1);
};

// Split one beat line into 1-3 word caption chunks and spread them across that beat's speech.
const timeCaptions = (line: string, start: number, speech: number) => {
    const words = line.split(/\s+/).filter(Boolean);
    const chunks: string[][] = [];
    let cur: string[] = [];
    words.forEach((w) => {
        cur.push(w);
        if (cur.length === 3 || /[.,!?;:—]$/.test(w)) { chunks.push(cur); cur = []; }
    });
    if (cur.length) chunks.push(cur);
    const weights = chunks.map((c) => c.reduce((n, w) => n + syllables(w), 0) + (/[.,!?;:—]$/.test(c[c.length - 1]) ? 0.8 : 0));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let t = start;
    return chunks.map((c, i) => {
        const d = (weights[i] / total) * speech;
        const cap = { text: c.join(' '), start: +t.toFixed(3), end: +(t + d).toFixed(3) };
        t += d;
        return cap;
    });
};

// Lip-sync: loudness of the voice per video frame (30fps) -> mouth shape 0 closed, 1 small, 2 mid, 3 wide.
const mouthLevels = (parts: Uint8Array[]) => {
    const total = parts.reduce((n, p) => n + p.length, 0);
    const all = new Uint8Array(total);
    let pos = 0;
    parts.forEach((p) => { all.set(p, pos); pos += p.length; });
    const s = new Int16Array(all.buffer, 0, Math.floor(total / 2));
    const per = SR / 30;
    const n = Math.ceil(s.length / per);
    const rms: number[] = [];
    for (let f = 0; f < n; f++) {
        let sum = 0;
        const a = Math.floor(f * per);
        const b = Math.min(s.length, Math.floor((f + 1) * per));
        for (let i = a; i < b; i++) sum += (s[i] / 32768) * (s[i] / 32768);
        rms.push(Math.sqrt(sum / Math.max(1, b - a)));
    }
    const loud = rms.filter((r) => r > 0.01).sort((x, y) => x - y);
    const ref = loud.length ? loud[Math.floor(loud.length * 0.95)] : 1;
    const raw = rms.map((r) => {
        const v = r / (ref || 1);
        return v < 0.12 ? 0 : v < 0.35 ? 1 : v < 0.6 ? 2 : 3;
    });
    // mouth leads the sound by 1 frame (classic animation trick) and holds each shape >= 2 frames
    const out: number[] = [];
    for (let f = 0; f < raw.length; f++) {
        const want = raw[Math.min(raw.length - 1, f + 1)];
        const prev = out[f - 1] ?? 0;
        const prev2 = out[f - 2] ?? 0;
        out.push(prev !== prev2 ? prev : want);
    }
    return out;
};

const MLB_TEAMS = [
    { abbr: "ari", name: "D-backs" },
    { abbr: "atl", name: "Braves" },
    { abbr: "bal", name: "Orioles" },
    { abbr: "bos", name: "Red Sox" },
    { abbr: "chw", name: "White Sox" },
    { abbr: "chc", name: "Cubs" },
    { abbr: "cin", name: "Reds" },
    { abbr: "cle", name: "Guardians" },
    { abbr: "col", name: "Rockies" },
    { abbr: "det", name: "Tigers" },
    { abbr: "hou", name: "Astros" },
    { abbr: "kc", name: "Royals" },
    { abbr: "laa", name: "Angels" },
    { abbr: "lad", name: "Dodgers" },
    { abbr: "mia", name: "Marlins" },
    { abbr: "mil", name: "Brewers" },
    { abbr: "min", name: "Twins" },
    { abbr: "nyy", name: "Yankees" },
    { abbr: "nym", name: "Mets" },
    { abbr: "oak", name: "Athletics" },
    { abbr: "phi", name: "Phillies" },
    { abbr: "pit", name: "Pirates" },
    { abbr: "sd", name: "Padres" },
    { abbr: "sf", name: "Giants" },
    { abbr: "sea", name: "Mariners" },
    { abbr: "stl", name: "Cardinals" },
    { abbr: "tb", name: "Rays" },
    { abbr: "tex", name: "Rangers" },
    { abbr: "tor", name: "Blue Jays" },
    { abbr: "wsh", name: "Nationals" }
];

type Step = 0 | 1 | 2 | 3 | 5 | 6 | 7;

export default function Home() {
    const [currentStep, setCurrentStep] = useState<Step>(0);
    const [isExporting, setIsExporting] = useState<string | false>(false);

    // WTF Video Maker state
    const [scriptStatsList, setScriptStatsList] = useState('');
    const [scriptNotes, setScriptNotes] = useState('');
    const [scriptImages, setScriptImages] = useState<string[]>([]);
    // pre-blurred dark copies for backgrounds (the frame-by-frame export can't do CSS blur)
    const [photosBlur, setPhotosBlur] = useState<string[]>([]);
    // Data animate: each data graphic is scanned once (lines + pieces), cached by the image itself
    const dataCache = useRef(new Map<string, DataLayout | null>());
    const [, setDataTick] = useState(0);
    useEffect(() => {
        let alive = true;
        Promise.all(scriptImages.map(makeBlurred)).then((r) => { if (alive) setPhotosBlur(r); });
        return () => { alive = false; };
    }, [scriptImages]);
    const [photoFraming, setPhotoFraming] = useState<PhotoFraming[]>([]);
    const [cropIndex, setCropIndex] = useState<number | null>(null);
    const defaultFraming = (): PhotoFraming => ({ x: 50, y: 0, zoom: 1 });
    const getFraming = (i: number): PhotoFraming => photoFraming[i] || { x: 50, y: 0, zoom: 1 };
    const setFramingAt = (i: number, patch: Partial<PhotoFraming>) =>
        setPhotoFraming((prev) => {
            const next = [...prev];
            while (next.length <= i) next.push(defaultFraming());
            next[i] = { ...next[i], ...patch };
            return next;
        });
    const removeScriptImage = (i: number) => {
        setScriptImages((prev) => prev.filter((_, idx) => idx !== i));
        setPhotoFraming((prev) => prev.filter((_, idx) => idx !== i));
        setCropIndex((cur) => (cur === i ? null : cur !== null && cur > i ? cur - 1 : cur));
        // keep each beat pointing at the same photo after the numbers shift down
        setScriptResult((prev: any) => (prev?.beats ? {
            ...prev,
            beats: prev.beats.map((b: any) => {
                const p = b.photo === null || b.photo === undefined || b.photo === '' ? null : Number(b.photo);
                if (p === null) return b;
                return { ...b, photo: p === i ? null : p > i ? p - 1 : p };
            }),
        } : prev));
    };
    const [isGeneratingScript, setIsGeneratingScript] = useState(false);
    const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
    const [scriptResult, setScriptResult] = useState<any>(null);
    const [scriptError, setScriptError] = useState('');
    const [showFullScript, setShowFullScript] = useState(false);
    const [scriptLength, setScriptLength] = useState<string>('sec60');
    const [includeWilly, setIncludeWilly] = useState(false); // Willy T on-screen cameos: off until real lip-sync
    // Willy Narrates (default): Omni video of Willy reads the whole script; layouts switch photo / split / willy per beat.
    const [videoMode, setVideoMode] = useState<'willy' | 'classic'>('classic'); // GM: Willy clips off by default
    const [ownVoice, setOwnVoice] = useState<{ url: string; duration: number; name: string; blob?: Blob } | null>(null); // uploaded voice-over (no captions)
    const [willyResult, setWillyResult] = useState<WillyResult | null>(null);
    const [willyBusy, setWillyBusy] = useState('');
    const [willyVoice, setWillyVoiceRaw] = useState('Charon');
    const setWillyVoice = (v: string) => { setWillyVoiceRaw(v); try { localStorage.setItem('wtf_voice', v); } catch { } };
    useEffect(() => { try { const v = localStorage.getItem('wtf_voice'); if (v && VOICE_OPTIONS.some((o) => o.id === v)) setWillyVoiceRaw(v); } catch { } }, []);
    const voiceSamples = useRef(new Map<string, string>());
    const [isTestingVoice, setIsTestingVoice] = useState(false);
    const [audioProgress, setAudioProgress] = useState('');
    const [narration, setNarration] = useState<{ captions: { text: string; start: number; end: number }[]; duration: number; timingSource: string; audioUrl?: string | null; beatTimes?: { start: number; end: number }[]; mouth?: number[] } | null>(null);

    // ───── Autosave (GM, Dec 17): the whole Video Maker project is saved in this browser as you work ─────
    // While the "Restore?" offer is open we don't save, so an empty new session can't overwrite the saved one.
    const [restoreOffer, setRestoreOffer] = useState<SavedProject | null>(null);
    const [autosaveReady, setAutosaveReady] = useState(false);
    useEffect(() => {
        loadProject().then((p) => {
            if (p && (p.script || (p.images && p.images.length))) setRestoreOffer(p);
            else setAutosaveReady(true);
        });
    }, []);
    useEffect(() => {
        if (!autosaveReady) return;
        if (!scriptResult && !scriptImages.length && !scriptStatsList) return;
        const id = setTimeout(() => {
            saveProject({
                savedAt: Date.now(), statsList: scriptStatsList, notes: scriptNotes, images: scriptImages, framing: photoFraming,
                script: scriptResult, length: scriptLength, videoMode,
                ownVoice: ownVoice?.blob ? { blob: ownVoice.blob, duration: ownVoice.duration, name: ownVoice.name } : null,
            });
        }, 800);
        return () => clearTimeout(id);
    }, [autosaveReady, scriptStatsList, scriptNotes, scriptImages, photoFraming, scriptResult, scriptLength, videoMode, ownVoice]);
    // Project files (GM, Dec 17): move a project between devices or Vercel preview addresses (saves are per web address).
    const blobToDataUrl = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });
    const downloadProjectFile = async () => {
        const data = {
            wtfProject: 1, savedAt: Date.now(), statsList: scriptStatsList, notes: scriptNotes, images: scriptImages, framing: photoFraming,
            script: scriptResult, length: scriptLength, videoMode,
            ownVoice: ownVoice?.blob ? { dataUrl: await blobToDataUrl(ownVoice.blob), duration: ownVoice.duration, name: ownVoice.name } : null,
        };
        downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), `wtf_project_${slug(scriptResult?.title || 'video')}.json`);
    };
    const loadProjectFile = async (f: File) => {
        try {
            const d = JSON.parse(await f.text());
            const v = d.ownVoice;
            const blob = v?.dataUrl ? await (await fetch(v.dataUrl)).blob() : v?.blob instanceof Blob ? v.blob : null;
            restoreProject({
                savedAt: Number(d.savedAt) || Date.now(), statsList: d.statsList || '', notes: d.notes || '', images: d.images || [], framing: d.framing || [],
                script: d.script || null, length: d.length || 'sec60', videoMode: d.videoMode === 'willy' ? 'willy' : 'classic',
                ownVoice: blob ? { blob, duration: Number(v.duration) || 0, name: String(v.name || 'my voice') } : null,
            });
        } catch (e: any) {
            alert('Could not load that project file: ' + (e.message || e));
        }
    };
    const restoreProject = (p: SavedProject) => {
        setScriptStatsList(p.statsList || '');
        setScriptNotes(p.notes || '');
        setScriptImages(p.images || []);
        setPhotoFraming(p.framing || []);
        setScriptResult(p.script || null);
        setScriptLength(p.length || 'sec60');
        setVideoMode(p.videoMode || 'classic');
        setOwnVoice(p.ownVoice ? { url: URL.createObjectURL(p.ownVoice.blob), duration: p.ownVoice.duration, name: p.ownVoice.name, blob: p.ownVoice.blob } : null);
        setNarration(null);
        setWillyResult(null);
        setRestoreOffer(null);
        setAutosaveReady(true);
    };
    const [showVideo, setShowVideo] = useState(false);
    const [exportPct, setExportPct] = useState<number | null>(null);
    const updateBeat = (id: number, patch: any) =>
        setScriptResult((prev: any) => (prev ? { ...prev, beats: (prev.beats || []).map((x: any) => (x.id === id ? { ...x, ...patch } : x)) } : prev));
    // Editing a line changes the audio, so the voice-over is redone on the next Make Video / Export.
    const editLine = (id: number, line: string) => {
        setScriptResult((prev: any) => {
            if (!prev) return prev;
            const beats = (prev.beats || []).map((x: any) => (x.id === id ? { ...x, line } : x));
            return { ...prev, beats, fullScript: beats.map((x: any) => String(x.line || '').trim()).filter(Boolean).join(' ') };
        });
        setNarration(null);
        setWillyResult(null); // only the changed chunk is regenerated (the rest comes from the browser cache)
    };
    const willyLines = () => (scriptResult?.beats || []).map((b: any) => String(b?.line || '').trim()).filter(Boolean);
    // Picking "Data animate" on a box also sets the NEXT box to the same graphic as a still (GM's default)
    const setBeatVisual = (id: number, visual: string) => {
        setScriptResult((prev: any) => {
            if (!prev?.beats) return prev;
            const beats = prev.beats.map((x: any) => ({ ...x }));
            const i = beats.findIndex((x: any) => x.id === id);
            if (i < 0) return prev;
            beats[i].visual = visual;
            const next = beats[i + 1];
            if (visual === 'data_animate' && next && next.visual !== 'data_animate') {
                next.visual = 'data_still';
                next.photo = beats[i].photo;
            }
            return { ...prev, beats };
        });
    };
    // scan the graphics used by Data animate / Data still boxes (once per image)
    useEffect(() => {
        const used = new Set<string>();
        (scriptResult?.beats || []).forEach((b: any) => {
            if ((b.visual === 'data_animate' || b.visual === 'data_still') && b.photo !== null && b.photo !== undefined && scriptImages[b.photo]) used.add(scriptImages[b.photo]);
        });
        const todo = Array.from(used).filter((src) => !dataCache.current.has(src));
        if (!todo.length) return;
        Promise.all(todo.map(async (src) => { dataCache.current.set(src, await analyzeDataImage(src)); })).then(() => setDataTick((n) => n + 1));
    }, [scriptResult, scriptImages]);
    // Add / remove boxes (GM, Dec 17). New lines get voiced on the next Make Video (only changed lines cost anything).
    const withFull = (s: any, beats: any[]) => ({ ...s, beats, fullScript: beats.map((x: any) => String(x.line || '').trim()).filter(Boolean).join(' ') });
    const addBeatAfter = (id: number) => {
        setScriptResult((prev: any) => {
            if (!prev?.beats) return prev;
            const beats = [...prev.beats];
            const i = beats.findIndex((x: any) => x.id === id);
            const nid = Math.max(0, ...beats.map((x: any) => Number(x.id) || 0)) + 1;
            beats.splice(i + 1, 0, { id: nid, section: 'Added', line: '', visual: 'photo_callout', photo: null, callout: null, emphasis: [], willyAfter: false, willyMood: null, layout: 'photo', captions: true });
            return withFull(prev, beats);
        });
        setNarration(null);
        setWillyResult(null);
    };
    const removeBeat = (id: number) => {
        setScriptResult((prev: any) => (prev?.beats ? withFull(prev, prev.beats.filter((x: any) => x.id !== id)) : prev));
        setNarration(null);
        setWillyResult(null);
    };
    // Willy clip breaks (2-3 lines per clip): beat id -> clip number that ends after it
    const willyBreaks = (() => {
        const m = new Map<number, number>();
        if (videoMode !== 'willy' || !scriptResult?.beats) return m;
        const nonEmpty = scriptResult.beats.filter((x: any) => String(x?.line || '').trim());
        chunkBeats(nonEmpty.map((x: any) => String(x.line).trim())).slice(0, -1).forEach((c) => {
            const lastBeat = nonEmpty[c.beatIdx[c.beatIdx.length - 1]];
            if (lastBeat) m.set(lastBeat.id, c.idx + 1);
        });
        return m;
    })();
    // default: never show Willy on both sides of a clip break (he'd visibly jump back to his starting pose)
    const fixBreakLayouts = (s: any) => {
        if (!s?.beats) return s;
        const beats = s.beats.map((x: any) => ({ ...x }));
        const nonEmpty = beats.filter((x: any) => String(x?.line || '').trim());
        const showsWilly = (x: any) => x && (x.layout === 'split' || x.layout === 'willy');
        chunkBeats(nonEmpty.map((x: any) => String(x.line).trim())).slice(1).forEach((c) => {
            const first = nonEmpty[c.beatIdx[0]];
            const prev = nonEmpty[c.beatIdx[0] - 1];
            if (showsWilly(first) && showsWilly(prev)) first.layout = 'photo';
        });
        return { ...s, beats };
    };
    const buildProps = () => {
        const r = videoMode === 'willy' && willyResult
            ? buildVideoProps(scriptResult, { captions: willyResult.captions, duration: willyResult.duration, audioUrl: null, beatTimes: willyResult.beatTimes }, scriptImages, photoFraming, undefined, willyResult.track)
            : buildVideoProps(scriptResult, narration!, scriptImages, photoFraming);
        r.props.photosBlur = photosBlur.length === scriptImages.length ? photosBlur : undefined;
        r.props.dataLayouts = scriptImages.map((src) => dataCache.current.get(src) || null);
        return r;
    };
    const redoWilly = async (idx: number) => {
        setWillyBusy(`REDOING PART ${idx + 1}...`);
        try {
            setWillyResult(await makeWillyTrack(willyLines(), { redo: [idx], onProgress: setWillyBusy }));
        } catch (e: any) {
            alert('Redo failed: ' + (e.message || e));
        } finally {
            setWillyBusy('');
        }
    };

    // Voice each chunk with Willy T, stitch the PCM into one WAV in the browser, offset caption times.
    const narrateChunks = async (texts: string[], withTimings: boolean, onProgress?: (i: number, n: number) => void) => {
        void withTimings;
        const parts: Uint8Array[] = [];
        for (let k = 0; k < texts.length; k++) {
            onProgress?.(k + 1, texts.length);
            parts.push(await fetchPcm(texts[k], willyVoice));
        }
        const total = parts.reduce((n, p) => n + p.length, 0);
        return { blob: makeWav(parts), captions: [] as { text: string; start: number; end: number }[], duration: total / (SR * 2), timingSource: 'single' };
    };

    // PRECISE TIMING: voice every beat separately, trim its silence, and stitch.
    // Beat start/end times are then exact (measured from the audio), and captions are
    // timed inside each short beat by syllable weight. Captions = the exact script words.
    // Each voiced line is cached (voice + exact text), so editing one line only re-voices that line.
    const pcmCache = useRef(new Map<string, Uint8Array>());
    const narrateBeats = async (beatsIn: any[], onProgress?: (i: number, n: number) => void, onStatus?: (s: string) => void) => {
        const lines = (beatsIn || []).map((b: any) => String(b?.line || '').trim()).filter(Boolean);
        if (lines.length === 0) throw new Error('No script lines to voice');
        const keyOf = (line: string) => `${willyVoice}|${line}`;
        const pcm: Uint8Array[] = new Array(lines.length);
        const todo: number[] = [];
        lines.forEach((line, k) => {
            const hit = pcmCache.current.get(keyOf(line));
            if (hit) pcm[k] = hit; else todo.push(k);
        });
        let next = 0;
        let done = lines.length - todo.length;
        onProgress?.(done, lines.length);
        const worker = async () => {
            while (next < todo.length) {
                const k = todo[next++];
                const raw = await fetchPcm(lines[k], willyVoice, (s) => onStatus?.(`VOICING ${done}/${lines.length} · GOOGLE BUSY, RETRYING IN ${s}s`));
                pcm[k] = trimPcm(raw);
                pcmCache.current.set(keyOf(lines[k]), pcm[k]);
                done++;
                onProgress?.(done, lines.length);
            }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);

        const GAP = 0.08; // seconds of silence between beats
        const gapBytes = new Uint8Array(Math.round(SR * GAP) * 2);
        const parts: Uint8Array[] = [];
        const captions: { text: string; start: number; end: number }[] = [];
        const beatTimes: { start: number; end: number }[] = [];
        let t = 0;
        lines.forEach((line, k) => {
            const dur = pcm[k].length / (SR * 2);
            beatTimes.push({ start: +t.toFixed(3), end: +(t + dur + GAP).toFixed(3) });
            timeCaptions(line, t + TRIM_PAD, Math.max(0.2, dur - TRIM_PAD * 2)).forEach((c) => captions.push(c));
            parts.push(pcm[k], gapBytes);
            t += dur + GAP;
        });
        // Exact caption timing (option A): Google Speech-to-Text word times, matched to the exact script words.
        // Falls back to the estimated timing above if the service isn't available.
        let finalCaptions = captions;
        let timingSource = 'estimated';
        try {
            onStatus?.('TIMING CAPTIONS (exact)...');
            const total = parts.reduce((n, p) => n + p.length, 0);
            const merged = new Uint8Array(total);
            let pos = 0;
            parts.forEach((p) => { merged.set(p, pos); pos += p.length; });
            const exact = await exactCaptions(merged, SR, beatTimes, lines, process.env.NEXT_PUBLIC_GOOGLE_SPEECH_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '');
            if (exact && exact.length) { finalCaptions = exact; timingSource = 'exact (Google speech-to-text)'; }
        } catch (e: any) {
            console.warn('Exact caption timing failed, using estimate:', e);
            timingSource = `estimated (speech-to-text: ${String(e?.message || e).slice(0, 120)})`;
        }
        return { blob: makeWav(parts), captions: finalCaptions, duration: t, beatTimes, mouth: mouthLevels(parts), timingSource };
    };

    // Matchup Overlay State
    const [showMatchupOverlay, setShowMatchupOverlay] = useState(false);
    const [matchupLeague, setMatchupLeague] = useState("MLB");
    const [matchupTime, setMatchupTime] = useState("Today, 6:10 PM EST");
    const [awayTeamAbbr, setAwayTeamAbbr] = useState("");
    const [awayTeamName, setAwayTeamName] = useState("");
    const [awayTeamRecord, setAwayTeamRecord] = useState("");
    const [awayMl, setAwayMl] = useState("");
    const [awayRl, setAwayRl] = useState("");
    const [homeTeamAbbr, setHomeTeamAbbr] = useState("");
    const [homeTeamName, setHomeTeamName] = useState("");
    const [homeTeamRecord, setHomeTeamRecord] = useState("");
    const [homeMl, setHomeMl] = useState("");
    const [homeRl, setHomeRl] = useState("");
    const [isSearchingMatchup, setIsSearchingMatchup] = useState(false);

    const handleMatchupSearch = async (text: string) => {
        if (!text || brand !== 'bets-x-logo.jpg') return;
        setIsSearchingMatchup(true);
        try {
            const res = await fetch("/api/ai/matchup-search", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ statText: text }),
            });
            const data = await res.json();
            if (data.success && data.matchup) {
                const m = data.matchup;
                setShowMatchupOverlay(true);
                if (m.league) setMatchupLeague(m.league);
                if (m.time) setMatchupTime(m.time);
                if (m.awayTeam) {
                    if (m.awayTeam.abbr) setAwayTeamAbbr(m.awayTeam.abbr);
                    if (m.awayTeam.name) setAwayTeamName(m.awayTeam.name);
                    if (m.awayTeam.record) setAwayTeamRecord(m.awayTeam.record);
                    if (m.awayTeam.ml) setAwayMl(m.awayTeam.ml);
                    if (m.awayTeam.rl) setAwayRl(m.awayTeam.rl);
                }
                if (m.homeTeam) {
                    if (m.homeTeam.abbr) setHomeTeamAbbr(m.homeTeam.abbr);
                    if (m.homeTeam.name) setHomeTeamName(m.homeTeam.name);
                    if (m.homeTeam.record) setHomeTeamRecord(m.homeTeam.record);
                    if (m.homeTeam.ml) setHomeMl(m.homeTeam.ml);
                    if (m.homeTeam.rl) setHomeRl(m.homeTeam.rl);
                }
            }
        } catch (e: any) {
            console.error("Matchup search error:", e);
        } finally {
            setIsSearchingMatchup(false);
        }
    };

    // Chart Builder Overlay State
    const [showChartOverlay, setShowChartOverlay] = useState(false);
    const [chartData, setChartData] = useState<any>(null);
    const [chartType, setChartType] = useState<string>("");
    const [isSearchingChart, setIsSearchingChart] = useState(false);
    const [chartScale, setChartScale] = useState(100);
    const [chartPanY, setChartPanY] = useState(200);
    const [chartPanX, setChartPanX] = useState(0);
    const [isChartLocked, setIsChartLocked] = useState(false);
    const [isEditingChart, setIsEditingChart] = useState(false);
    const [chartJsonStr, setChartJsonStr] = useState("");
    const [chartImageUpload, setChartImageUpload] = useState<string | null>(null);
    const [chartUserPrompt, setChartUserPrompt] = useState("");

    // Chart 2 Overlay State
    const [showChart2Overlay, setShowChart2Overlay] = useState(false);
    const [chart2Data, setChart2Data] = useState<any>(null);
    const [chart2Type, setChart2Type] = useState<string>("");
    const [isSearchingChart2, setIsSearchingChart2] = useState(false);
    const [chart2Scale, setChart2Scale] = useState(100);
    const [chart2PanY, setChart2PanY] = useState(200);
    const [chart2PanX, setChart2PanX] = useState(0);
    const [isChart2Locked, setIsChart2Locked] = useState(false);
    const [isEditingChart2, setIsEditingChart2] = useState(false);
    const [chart2JsonStr, setChart2JsonStr] = useState("");
    const [chart2ImageUpload, setChart2ImageUpload] = useState<string | null>(null);
    const [chart2UserPrompt, setChart2UserPrompt] = useState("");

    // Legacy aliases for stat selection callbacks
    const showStatContextOverlay = showChartOverlay;
    const setShowStatContextOverlay = setShowChartOverlay;

    const handleChartBuild = async (text: string, force = false, mode: 'generate' | 'extract' = 'generate') => {
        if (!text && !chartImageUpload) return;
        if (isChartLocked && !force) return;
        setIsSearchingChart(true);
        try {
            const res = await fetch("/api/ai/chart-builder", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    statText: text,
                    chartImage: mode === 'extract' ? chartImageUpload : undefined,
                    userPrompt: chartUserPrompt || undefined,
                    mode,
                }),
            });
            const data = await res.json();
            if (data.success && data.chart) {
                setChartType(data.chart.chartType);
                setChartData(data.chart.data);
                setShowChartOverlay(true);
            } else if (data.error) {
                alert("Chart Error: " + data.error);
            }
        } catch (e: any) {
            console.error("Chart builder error:", e);
            alert("Chart builder failed: " + (e.message || e));
        } finally {
            setIsSearchingChart(false);
        }
    };

    // Legacy alias for stat selection callback
    const handleStatContextSearch = (text: string, force = false) => handleChartBuild(text, force, 'generate');

    const handleChart2Build = async (text: string, force = false, mode: 'generate' | 'extract' = 'generate') => {
        if (!text && !chart2ImageUpload) return;
        if (isChart2Locked && !force) return;
        setIsSearchingChart2(true);
        try {
            const res = await fetch("/api/ai/chart-builder", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    statText: text,
                    chartImage: mode === 'extract' ? chart2ImageUpload : undefined,
                    userPrompt: chart2UserPrompt || undefined,
                    mode,
                }),
            });
            const data = await res.json();
            if (data.success && data.chart) {
                setChart2Type(data.chart.chartType);
                setChart2Data(data.chart.data);
                setShowChart2Overlay(true);
            } else if (data.error) {
                alert("Chart 2 Error: " + data.error);
            }
        } catch (e: any) {
            console.error("Chart 2 builder error:", e);
            alert("Chart 2 builder failed: " + (e.message || e));
        } finally {
            setIsSearchingChart2(false);
        }
    };

    // App State
    const [statText, setStatText] = useState(INITIAL_STAT);
    const [prevStatText, setPrevStatText] = useState<string | null>(null);
    const [fontSize, setFontSize] = useState(140);
    const [lineHeight, setLineHeight] = useState(1.4);
    const [isGeneratingImage, setIsGeneratingImage] = useState(false);
    const [aiImageResult, setAiImageResult] = useState<{ url: string, prompt: string } | null>(null);

    // AI Find Stats state
    const [foundStats, setFoundStats] = useState<{ section: string, text: string, date?: string, source?: string }[]>([]);
    const [isFindingStats, setIsFindingStats] = useState(false);

    const handleFindStats = async () => {
        setIsFindingStats(true);
        try {
            const res = await fetch("/api/ai/find-stats", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ brand }),
            });
            const data = await res.json();
            if (data.stats) {
                setFoundStats(data.stats);
            } else if (data.error) {
                alert("API Error: " + data.error);
            } else {
                alert("Failed to find stats. Check console.");
            }
        } catch (e: any) {
            console.error(e);
            alert("Error finding stats: " + (e.message || e));
        } finally {
            setIsFindingStats(false);
        }
    };

    const handleClearAll = () => {
        setStatText("");
        setPhotoUrl(null);
        setAiImagePrompt("");
        setAiImageResult(null);
        setAiRefImage(null);
        setAiRefImageName(null);
        setChartData(null);
        setChartType("");
        setShowChartOverlay(false);
        setChartScale(100);
        setChartPanY(200);
        setChartPanX(0);
        setIsChartLocked(false);
        setIsEditingChart(false);
        setChartImageUpload(null);
        setChartUserPrompt("");
        setChart2Data(null);
        setChart2Type("");
        setShowChart2Overlay(false);
        setChart2Scale(100);
        setChart2PanY(200);
        setChart2PanX(0);
        setIsChart2Locked(false);
        setIsEditingChart2(false);
        setChart2ImageUpload(null);
        setChart2UserPrompt("");
        setShowMatchupOverlay(false);
        setPhotoUrls([null, null, null, null]);
        setPhotoCount(1);
        setPhotoLayout('vertical');
        setPhotoZooms([100, 100, 100, 100]);
        setPhotoPanXs([0, 0, 0, 0]);
        setPhotoPanYs([0, 0, 0, 0]);
        setFoundStats([]);
        setFoundImages([]);
        setPrevStatText(null);
        setCircleImageUrl(null);
        setCircleImageSize(700);
        setCircleImagePosX(-1200);
        setCircleImagePosY(-800);
        setCircleBorderWidth(20);
        setCircleImageZoom(100);
        setCircleImgOffsetY(0);
        setCircleImgOffsetX(0);
        setShowCircleImage(false);
    };

    // AI Image state
    const [aiImagePrompt, setAiImagePrompt] = useState("");
    const [aiRefImage, setAiRefImage] = useState<string | null>(null);
    const [aiRefImageName, setAiRefImageName] = useState<string | null>(null);
    const [aiInputMode, setAiInputMode] = useState<'image' | 'text' | null>(null);
    const [foundImages, setFoundImages] = useState<string[]>([]);
    const [isFindingImages, setIsFindingImages] = useState(false);

    // Layout Engine
    const [leftIndent, setLeftIndent] = useState(160);
    const [logoHeight, setLogoHeight] = useState(360);
    const [logoTopPadding, setLogoTopPadding] = useState(50);
    const [logoBottomPadding, setLogoBottomPadding] = useState(68);
    const [textTopPadding, setTextTopPadding] = useState(0);
    const [textBottomPadding, setTextBottomPadding] = useState(0);
    const [genCount, setGenCount] = useState(0);

    // Brand Engine
    const [brand, setBrand] = useState('wtf-x-logo.jpg');


    // Responsive Scale Engine
    const [previewScale, setPreviewScale] = useState(0.14);

    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth < 768) {
                setPreviewScale(0.065);
            } else if (window.innerWidth < 1200) {
                setPreviewScale(0.11);
            } else {
                setPreviewScale(0.14);
            }
        };
        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // Brand Switcher Scaling logic
    useEffect(() => {
        if (brand === 'wtf-x-logo.jpg') {
            setFontSize(140);
            setLineHeight(1.45);
            setLeftIndent(140);
            setLogoHeight(260);
            setLogoTopPadding(42);
            setLogoBottomPadding(68);
            setTextTopPadding(0);
        } else if (brand === 'bets-x-logo.jpg') {
            setFontSize(140);
            setLineHeight(1.45);
            setLeftIndent(140);
            setLogoHeight(260);
            setLogoTopPadding(42);
            setLogoBottomPadding(68);
            setTextTopPadding(0);
        } else if (brand === 'vfl-logo.png') {
            setFontSize(110);
            setLineHeight(1.4);
            setLeftIndent(260);
            setLogoHeight(360);
            setLogoTopPadding(50);
            setLogoBottomPadding(25);
            setTextTopPadding(0);
        }
    }, [brand]);

    // Local Storage Loading
    useEffect(() => {
        const saved = localStorage.getItem('wtf_layout_defaults');
        if (saved) {
            try {
                const d = JSON.parse(saved);
                if (d.fontSize) setFontSize(d.fontSize);
                if (d.lineHeight) setLineHeight(d.lineHeight);
                if (d.leftIndent !== undefined) setLeftIndent(d.leftIndent);
                if (d.logoHeight !== undefined) setLogoHeight(d.logoHeight);
                if (d.logoTopPadding !== undefined) setLogoTopPadding(d.logoTopPadding);
                if (d.logoBottomPadding !== undefined) setLogoBottomPadding(d.logoBottomPadding);
                if (d.textTopPadding !== undefined) setTextTopPadding(d.textTopPadding);
                if (d.textBottomPadding !== undefined) setTextBottomPadding(d.textBottomPadding);
                if (d.brand) setBrand(d.brand);
            } catch (e) { }
        }
    }, []);

    const saveDefaults = () => {
        const d = { fontSize, lineHeight, leftIndent, logoHeight, logoTopPadding, logoBottomPadding, textTopPadding, textBottomPadding, brand };
        localStorage.setItem('wtf_layout_defaults', JSON.stringify(d));
        alert('Layout Defaults Locked Successfully!');
    };

    // Step 3 initialization: auto-populate prompt + auto-select input mode
    useEffect(() => {
        if (currentStep === 3) {
            if (!aiImagePrompt) setAiImagePrompt(statText);
            if (!aiRefImage) setAiInputMode('text');
            else if (!aiInputMode) setAiInputMode('image');
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentStep]);

    const [photoUrl, setPhotoUrl] = useState<string | null>(null);
    const [photoZoom, setPhotoZoom] = useState(100);
    const [photoPanX, setPhotoPanX] = useState(0);
    const [photoPanY, setPhotoPanY] = useState(0);

    // Multi-photo state
    const [photoUrls, setPhotoUrls] = useState<(string | null)[]>([null, null, null, null]);
    const [photoCount, setPhotoCount] = useState(1); // 1-4
    const [photoLayout, setPhotoLayout] = useState<'vertical' | 'horizontal'>('vertical');
    const [photoZooms, setPhotoZooms] = useState<number[]>([100, 100, 100, 100]);
    const [photoPanXs, setPhotoPanXs] = useState<number[]>([0, 0, 0, 0]);
    const [photoPanYs, setPhotoPanYs] = useState<number[]>([0, 0, 0, 0]);

    // Circle overlay image
    const [circleImageUrl, setCircleImageUrl] = useState<string | null>(null);
    const [circleImageSize, setCircleImageSize] = useState(700);
    const [circleImagePosX, setCircleImagePosX] = useState(-1200);
    const [circleImagePosY, setCircleImagePosY] = useState(-800);
    const [circleBorderWidth, setCircleBorderWidth] = useState(20);
    const [circleImageZoom, setCircleImageZoom] = useState(100);
    const [circleImgOffsetY, setCircleImgOffsetY] = useState(0);
    const [circleImgOffsetX, setCircleImgOffsetX] = useState(0);
    const [showCircleImage, setShowCircleImage] = useState(false);

    const exportRef = useRef<HTMLDivElement>(null);
    const imageOnlyRef = useRef<HTMLDivElement>(null);

    // Helper: capture a ref to a data URL
    const captureRef = async (ref: React.RefObject<HTMLDivElement | null>, bg: string = "#ffffff") => {
        if (!ref.current) return null;
        const canvas = await html2canvas(ref.current, {
            scale: 1,
            useCORS: true,
            backgroundColor: bg,
        });
        return canvas.toDataURL("image/jpeg", 0.9);
    };

    // Helper: download or share a data URL
    const downloadOrShare = async (dataUrl: string, fileName: string) => {
        const nav = navigator as Navigator & {
            canShare?: (data?: { files?: File[] }) => boolean;
        };
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

        if (isMobile && typeof nav.share === 'function') {
            try {
                const arr = dataUrl.split(',');
                const mimeMatch = arr[0].match(/:(.*?);/);
                const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
                const bstr = atob(arr[1]);
                let n = bstr.length;
                const u8arr = new Uint8Array(n);
                while (n--) u8arr[n] = bstr.charCodeAt(n);
                const blob = new Blob([u8arr], { type: mime });
                const file = new File([blob], fileName, { type: 'image/jpeg' });
                if (nav.canShare && nav.canShare({ files: [file] })) {
                    await nav.share({ files: [file], title: 'WTF Stat' });
                    return;
                }
            } catch (shareErr) {
                if ((shareErr as Error).name === 'AbortError') return;
            }
        }
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    const handleExportFull = async () => {
        if (!exportRef.current) return;
        setIsExporting('full');
        try {
            const ts = Date.now();
            const fullUrl = await captureRef(exportRef);
            if (fullUrl) await downloadOrShare(fullUrl, `wtf_FULL_${ts}.jpg`);
        } catch (err) {
            console.error("Failed to export:", err);
            alert("Failed to export the image.");
        } finally {
            setIsExporting(false);
        }
    };

    const handleExportImageOnly = async () => {
        if (!imageOnlyRef.current) return;
        setIsExporting('imageOnly');
        try {
            const ts = Date.now();
            await new Promise(r => setTimeout(r, 400));
            const imgUrl = await captureRef(imageOnlyRef);
            if (imgUrl) await downloadOrShare(imgUrl, `wtf_IMAGE_ONLY_${ts}.jpg`);
        } catch (err) {
            console.error("Failed to export image-only:", err);
            alert("Failed to export the image.");
        } finally {
            setIsExporting(false);
        }
    };

    const GraphicTemplate = useCallback(({ containerRef, imageRef, isHidden = false }: { containerRef?: React.RefObject<HTMLDivElement>, imageRef?: React.RefObject<HTMLDivElement>, isHidden?: boolean }) => (
        <div
            ref={containerRef}
            className={`w-[4000px] h-[5333px] bg-white flex flex-col ${isHidden ? 'fixed -left-[5000px] -top-[5000px]' : ''}`}
            style={{
                transform: !isHidden ? `scale(${previewScale})` : 'none',
                transformOrigin: 'top left',
            }}
        >
            {/* HEADER (LOCKED STATIC IMAGE) */}
            <div
                className="w-full"
                style={{
                    paddingLeft: `${leftIndent}px`,
                    paddingTop: `${logoTopPadding}px`,
                    paddingBottom: `${logoBottomPadding}px`
                }}
            >
                <img
                    src={`/${brand}`}
                    alt="Brand Header"
                    className="w-auto object-contain"
                    style={{ height: `${logoHeight}px` }}
                    crossOrigin="anonymous"
                />
            </div>

            {/* STAT TEXT */}
            <div
                className="pr-[220px] text-[#0F1419] font-normal whitespace-pre-wrap font-sans"
                style={{
                    paddingLeft: `${leftIndent}px`,
                    fontSize: `${fontSize}px`,
                    lineHeight: `${lineHeight}`,
                    paddingTop: `${textTopPadding}px`,
                    paddingBottom: `${textBottomPadding}px`,
                }}
            >
                {statText}
            </div>

            {/* MEDIA / PHOTO LAYER */}
            <div ref={imageRef} className="flex-1 w-[4000px] relative overflow-hidden mt-[150px]">
                {photoCount === 1 ? (
                    // Single photo — original behavior
                    photoUrl ? (
                        <img
                            src={photoUrl.startsWith('blob:') || photoUrl.startsWith('data:') ? photoUrl : proxyUrl(photoUrl)}
                            alt="Background"
                            className="absolute max-w-none"
                            style={{
                                width: `${photoZoom}%`,
                                left: `calc(50% + ${photoPanX}px)`,
                                top: `calc(50% + ${photoPanY}px)`,
                                transform: 'translate(-50%, -50%)',
                            }}
                            crossOrigin="anonymous"
                        />
                    ) : (
                        <div className="absolute inset-0 bg-zinc-100 flex items-center justify-center border-t-[4px] border-zinc-200">
                            <p className="text-zinc-400 text-[80px]">No media selected</p>
                        </div>
                    )
                ) : (
                    // Multi-photo layout (2-4 photos)
                    <div className="absolute inset-0 flex" style={{ flexDirection: photoCount === 4 ? 'column' : (photoLayout === 'horizontal' ? 'column' : 'row') }}>
                        {photoCount === 4 ? (
                            // 2x2 grid
                            <>
                                <div className="flex flex-1" style={{ borderBottom: '20px solid white' }}>
                                    {[0, 1].map((i, arrIdx) => (
                                        <div key={i} className="flex-1 relative overflow-hidden" style={{ [arrIdx === 0 ? 'borderRight' : 'borderLeft']: '10px solid white' }}>
                                            {photoUrls[i] ? (
                                                <img src={photoUrls[i]!.startsWith('blob:') || photoUrls[i]!.startsWith('data:') ? photoUrls[i]! : proxyUrl(photoUrls[i]!)} alt={`Photo ${i + 1}`} className="absolute max-w-none" crossOrigin="anonymous" style={{ width: `${photoZooms[i]}%`, left: `calc(50% + ${photoPanXs[i]}px)`, top: `calc(50% + ${photoPanYs[i]}px)`, transform: 'translate(-50%, -50%)' }} />
                                            ) : <div className="absolute inset-0 bg-zinc-100 flex items-center justify-center"><p className="text-zinc-400 text-[60px]">{i + 1}</p></div>}
                                        </div>
                                    ))}
                                </div>
                                <div className="flex flex-1" style={{ borderTop: '20px solid white' }}>
                                    {[2, 3].map((i, arrIdx) => (
                                        <div key={i} className="flex-1 relative overflow-hidden" style={{ [arrIdx === 0 ? 'borderRight' : 'borderLeft']: '10px solid white' }}>
                                            {photoUrls[i] ? (
                                                <img src={photoUrls[i]!.startsWith('blob:') || photoUrls[i]!.startsWith('data:') ? photoUrls[i]! : proxyUrl(photoUrls[i]!)} alt={`Photo ${i + 1}`} className="absolute max-w-none" crossOrigin="anonymous" style={{ width: `${photoZooms[i]}%`, left: `calc(50% + ${photoPanXs[i]}px)`, top: `calc(50% + ${photoPanYs[i]}px)`, transform: 'translate(-50%, -50%)' }} />
                                            ) : <div className="absolute inset-0 bg-zinc-100 flex items-center justify-center"><p className="text-zinc-400 text-[60px]">{i + 1}</p></div>}
                                        </div>
                                    ))}
                                </div>
                            </>
                        ) : (
                            // 2 or 3 photos — split vertically or horizontally
                            Array.from({ length: photoCount }).map((_, idx) => (
                                <div
                                    key={idx}
                                    className="flex-1 relative overflow-hidden"
                                    style={{
                                        ...(photoLayout === 'horizontal'
                                            ? { borderTop: idx > 0 ? '20px solid white' : undefined }
                                            : { borderLeft: idx > 0 ? '20px solid white' : undefined }
                                        ),
                                    }}
                                >
                                    {photoUrls[idx] ? (
                                        <img
                                            src={photoUrls[idx]!.startsWith('blob:') || photoUrls[idx]!.startsWith('data:') ? photoUrls[idx]! : proxyUrl(photoUrls[idx]!)}
                                            alt={`Photo ${idx + 1}`}
                                            className="absolute max-w-none"
                                            crossOrigin="anonymous"
                                            style={{ width: `${photoZooms[idx]}%`, left: `calc(50% + ${photoPanXs[idx]}px)`, top: `calc(50% + ${photoPanYs[idx]}px)`, transform: 'translate(-50%, -50%)' }}
                                        />
                                    ) : (
                                        <div className="absolute inset-0 bg-zinc-100 flex items-center justify-center">
                                            <p className="text-zinc-400 text-[60px]">{idx + 1}</p>
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}

                {/* Matchup Overlay Card */}
                {showMatchupOverlay && (
                    <div 
                        className="absolute bottom-[200px] left-1/2 -translate-x-1/2 w-[2600px] rounded-[80px] p-[100px] pb-[80px] border-[12px] border-white/10 shadow-2xl text-white flex flex-col gap-[50px] z-30 font-sans"
                        style={{ backgroundColor: 'rgba(28, 28, 36, 0.95)' }}
                    >
                        {/* Header: MLB · Today, 6:10 PM */}
                        <div className="text-[70px] font-semibold text-white/50 tracking-wider uppercase text-center">
                            {matchupLeague} &middot; {matchupTime}
                        </div>

                        {/* Teams Row: Logos, Names, Records */}
                        <div className="flex items-center justify-between w-full px-[60px]">
                            {/* Away Team */}
                            <div className="flex flex-col items-center gap-[20px] w-[900px]">
                                {awayTeamAbbr ? (
                                    <img
                                        src={`https://a.espncdn.com/i/teamlogos/mlb/500/scoreboard/${awayTeamAbbr.toLowerCase()}.png`}
                                        alt="Away Logo"
                                        className="w-[320px] h-[320px] object-contain"
                                        crossOrigin="anonymous"
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).style.display = 'none';
                                        }}
                                    />
                                ) : (
                                    <div className="w-[320px] h-[320px] bg-white/5 rounded-full flex items-center justify-center text-[100px] font-black text-white/20">A</div>
                                )}
                                <div className="text-[90px] font-black uppercase tracking-tight leading-none text-center w-full px-[20px]">{awayTeamName || 'Away'}</div>
                                {awayTeamRecord && (
                                    <div className="text-[55px] font-bold text-white/40 tracking-wider">({awayTeamRecord})</div>
                                )}
                            </div>

                            {/* "at" badge */}
                            <div className="text-[80px] font-medium italic text-white/30 lowercase">at</div>

                            {/* Home Team */}
                            <div className="flex flex-col items-center gap-[20px] w-[900px]">
                                {homeTeamAbbr ? (
                                    <img
                                        src={`https://a.espncdn.com/i/teamlogos/mlb/500/scoreboard/${homeTeamAbbr.toLowerCase()}.png`}
                                        alt="Home Logo"
                                        className="w-[320px] h-[320px] object-contain"
                                        crossOrigin="anonymous"
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).style.display = 'none';
                                        }}
                                    />
                                ) : (
                                    <div className="w-[320px] h-[320px] bg-white/5 rounded-full flex items-center justify-center text-[100px] font-black text-white/20">H</div>
                                )}
                                <div className="text-[90px] font-black uppercase tracking-tight leading-none text-center w-full px-[20px]">{homeTeamName || 'Home'}</div>
                                {homeTeamRecord && (
                                    <div className="text-[55px] font-bold text-white/40 tracking-wider">({homeTeamRecord})</div>
                                )}
                            </div>
                        </div>

                        {/* Odds Bar — dedicated bottom section */}
                        {(awayMl || homeMl || awayRl || homeRl) && (
                            <div className="w-full bg-white/5 rounded-[50px] border border-white/10 px-[80px] py-[60px]">
                                <div className="flex items-stretch justify-between w-full">
                                    {/* Away Odds */}
                                    <div className="flex flex-col items-center gap-[25px] w-[900px]">
                                        {awayMl && (
                                            <div className="flex items-center gap-[30px]">
                                                <span className="text-[48px] font-bold text-white/40 uppercase tracking-widest">ML</span>
                                                <span className="text-[80px] font-black tracking-tight text-[#58a6ff]">{awayMl}</span>
                                            </div>
                                        )}
                                        {awayRl && (
                                            <div className="flex items-center gap-[30px]">
                                                <span className="text-[48px] font-bold text-white/40 uppercase tracking-widest">RL</span>
                                                <span className="text-[68px] font-bold text-white/70 tracking-tight">{awayRl}</span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Divider */}
                                    <div className="w-[4px] bg-white/10 rounded-full mx-[40px]"></div>

                                    {/* Home Odds */}
                                    <div className="flex flex-col items-center gap-[25px] w-[900px]">
                                        {homeMl && (
                                            <div className="flex items-center gap-[30px]">
                                                <span className="text-[48px] font-bold text-white/40 uppercase tracking-widest">ML</span>
                                                <span className="text-[80px] font-black tracking-tight text-[#58a6ff]">{homeMl}</span>
                                            </div>
                                        )}
                                        {homeRl && (
                                            <div className="flex items-center gap-[30px]">
                                                <span className="text-[48px] font-bold text-white/40 uppercase tracking-widest">RL</span>
                                                <span className="text-[68px] font-bold text-white/70 tracking-tight">{homeRl}</span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Circle Overlay Image */}
                {showCircleImage && circleImageUrl && (
                    <div
                        className="absolute z-20"
                        style={{
                            left: `calc(50% + ${circleImagePosX}px)`,
                            top: `calc(50% + ${circleImagePosY}px)`,
                            transform: 'translate(-50%, -50%)',
                            width: `${circleImageSize}px`,
                            height: `${circleImageSize}px`,
                        }}
                    >
                        <div style={{
                            width: '100%',
                            height: '100%',
                            borderRadius: '50%',
                            border: `${circleBorderWidth}px solid #ffffff`,
                            filter: 'drop-shadow(0 20px 50px rgba(0,0,0,0.5)) drop-shadow(0 8px 20px rgba(0,0,0,0.25))',
                            overflow: 'hidden',
                            background: '#000',
                            position: 'relative',
                        }}>
                            <img
                                src={circleImageUrl}
                                alt="Circle overlay"
                                className="absolute max-w-none"
                                style={{ 
                                    width: `${circleImageZoom}%`,
                                    left: `calc(50% + ${circleImgOffsetX}px)`,
                                    top: `calc(50% + ${circleImgOffsetY}px)`,
                                    transform: 'translate(-50%, -50%)',
                                }}
                                crossOrigin="anonymous"
                            />
                        </div>
                    </div>
                )}

                {/* Chart Builder Overlay 1 */}
                {showChartOverlay && chartData && (
                    <div 
                        className="absolute z-30 font-sans"
                        style={{ 
                            bottom: `${chartPanY}px`,
                            left: `calc(50% + ${chartPanX}px)`,
                            transform: 'translateX(-50%)',
                        }}
                    >
                        <div style={{ transform: `scale(${chartScale / 100})`, transformOrigin: 'bottom center' }}>
                            <ChartRenderer chartType={chartType} data={chartData} />
                        </div>
                    </div>
                )}

                {/* Chart Builder Overlay 2 */}
                {showChart2Overlay && chart2Data && (
                    <div 
                        className="absolute z-30 font-sans"
                        style={{ 
                            bottom: `${chart2PanY}px`,
                            left: `calc(50% + ${chart2PanX}px)`,
                            transform: 'translateX(-50%)',
                        }}
                    >
                        <div style={{ transform: `scale(${chart2Scale / 100})`, transformOrigin: 'bottom center' }}>
                            <ChartRenderer chartType={chart2Type} data={chart2Data} />
                        </div>
                    </div>
                )}

                {/* AI Generation Overlay */}
                {isGeneratingImage && (
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-md flex flex-col items-center justify-center z-50 animate-in fade-in duration-300">
                        <div className="relative">
                            <div className="w-64 h-64 border-8 border-zinc-800 rounded-full animate-spin" style={{ borderTopColor: BRAND.crimson }}></div>
                            <Sparkles className="absolute inset-0 m-auto h-20 w-20 animate-pulse" style={{ color: BRAND.crimson }} />
                        </div>
                        <h3 className="mt-12 text-[120px] font-black italic tracking-tighter text-white animate-bounce">AI GENERATING...</h3>
                        <p className="text-[40px] font-bold uppercase tracking-[1em] mt-4 ml-[1em]" style={{ color: BRAND.crimson }}>Please wait</p>
                    </div>
                )}
            </div>
        </div>
    ), [previewScale, leftIndent, logoTopPadding, logoBottomPadding, brand, logoHeight, fontSize, lineHeight, textTopPadding, textBottomPadding, statText, photoUrl, photoZoom, photoPanX, photoPanY, photoUrls, photoCount, photoLayout, photoZooms, photoPanXs, photoPanYs, isGeneratingImage, showMatchupOverlay, matchupLeague, matchupTime, awayTeamAbbr, awayTeamName, awayTeamRecord, awayMl, awayRl, homeTeamAbbr, homeTeamName, homeTeamRecord, homeMl, homeRl, showChartOverlay, chartData, chartType, chartScale, chartPanY, chartPanX, showChart2Overlay, chart2Data, chart2Type, chart2Scale, chart2PanY, chart2PanX, showCircleImage, circleImageUrl, circleImageSize, circleImagePosX, circleImagePosY, circleBorderWidth, circleImageZoom, circleImgOffsetY, circleImgOffsetX]);


    const [isAILoading, setIsAILoading] = useState(false);

    const handleAIReword = async () => {
        if (!statText) return;
        setIsAILoading(true);
        console.log("Starting handleAIReword...");
        try {
            const res = await fetch("/api/ai/reword", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: statText }),
            });
            console.log("Reword Response Status:", res.status);
            const data = await res.json();
            console.log("Reword Response Data:", data);

            if (data.text) {
                setPrevStatText(statText);
                setStatText(data.text);
                alert("SUCCESS: WTF Style Applied!");
            } else if (data.error) {
                alert("API ERROR: " + data.error + (data.details ? "\n\nDetails: " + data.details : ""));
            } else {
                alert("UNKNOWN API RESPONSE: " + JSON.stringify(data));
            }
        } catch (error: any) {
            console.error("Reword fetch failed", error);
            alert("FETCH FAILED: " + error.message);
        } finally {
            setIsAILoading(false);
        }
    };

    const handleAIRead = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsAILoading(true);
        try {
            const reader = new FileReader();
            reader.onloadend = async () => {
                try {
                    const res = await fetch("/api/ai/vision", {
                        method: "POST",
                        body: JSON.stringify({ image: reader.result }),
                    });
                    const data = await res.json();
                    if (data.text) {
                        setPrevStatText(statText);
                        setStatText(data.text);
                    }
                    else if (data.error) alert("AI Scan Error: " + data.error);
                } catch (error) {
                    console.error("Vision API failed", error);
                    alert("AI Scan failed to connect.");
                } finally {
                    setIsAILoading(false);
                }
            };
            reader.readAsDataURL(file);
        } catch (error) {
            console.error("FileReader failed", error);
            setIsAILoading(false);
        }
    };

    const removeWhiteBackground = (dataUrl: string): Promise<string> => {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
                const canvas = document.createElement("canvas");
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext("2d");
                if (!ctx) return resolve(dataUrl);
                ctx.drawImage(img, 0, 0);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const d = imgData.data;
                for (let i = 0; i < d.length; i += 4) {
                    const r = d[i];
                    const g = d[i + 1];
                    const b = d[i + 2];
                    // Convert white / near-white background pixels (R, G, B > 215) to 100% transparent
                    if (r > 215 && g > 215 && b > 215) {
                        d[i + 3] = 0; // Alpha = 0
                    }
                }
                ctx.putImageData(imgData, 0, 0);
                resolve(canvas.toDataURL("image/png"));
            };
            img.onerror = () => resolve(dataUrl);
            img.src = dataUrl;
        });
    };

    const handleAIGenerate = async () => {
        const promptToUse = aiImagePrompt || statText;
        if (!promptToUse && !aiRefImage) {
            alert("Please enter a stat or text prompt first.");
            return;
        }
        setGenCount(prev => prev + 1);
        setIsAILoading(true);
        setIsGeneratingImage(true);
        setAiImageResult(null);
        try {
            const res = await fetch("/api/ai/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    prompt: promptToUse,
                    referenceImage: aiRefImage || undefined,
                    brand,
                    mode: brand === 'book-illustrations' ? 'book-illustrations' : 'clay',
                }),
            });
            const data = await res.json();

            let rawUrl = data.imageDataUrl || data.imageUrl;
            if (!rawUrl && data.generatedPrompt) {
                rawUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(data.generatedPrompt)}?width=1024&height=1024&nologo=true&seed=${Math.floor(Math.random() * 1000000)}`;
            }

            if (rawUrl) {
                let finalUrl = rawUrl;
                if (brand === 'book-illustrations') {
                    finalUrl = await removeWhiteBackground(rawUrl);
                }
                setAiImageResult({
                    url: finalUrl,
                    prompt: brand === 'book-illustrations' ? '[Book Illustration] Transparent PNG Sketch' : `[${data.source || "gemini"}] Clay Model`
                });
            } else if (data.error) {
                alert("API ERROR: " + (typeof data.error === 'object' ? JSON.stringify(data.error) : data.error));
            }
        } catch (error: any) {
            console.error("Generate fetch failed", error);
            alert("Generation failed: " + error.message);
        } finally {
            setIsAILoading(false);
            setIsGeneratingImage(false);
        }
    };

    const handleAIRefImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setAiRefImageName(file.name);
        const reader = new FileReader();
        reader.onloadend = () => {
            setAiRefImage(reader.result as string);
            setAiInputMode('image');
        };
        reader.readAsDataURL(file);
    };

    const handleFindImages = async () => {
        if (!statText) return;
        setIsFindingImages(true);
        setFoundImages([]);
        try {
            const res = await fetch("/api/ai/find-image", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ statText }),
            });
            const data = await res.json();
            if (data.images?.length) {
                setFoundImages(data.images);
            } else if (data.error) {
                alert("API Error: " + data.error);
            } else {
                alert("Couldn't find images. Try a more specific stat.");
            }
        } catch (e: any) {
            console.error(e);
            alert("Error finding images: " + (e.message || e));
        } finally {
            setIsFindingImages(false);
        }
    };

    const [isDragOver, setIsDragOver] = useState(false);

    useEffect(() => {
        const handlePaste = (e: ClipboardEvent) => {
            if (currentStep !== 3) return;
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of items) {
                if (item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) {
                        setAiRefImageName(file.name || "pasted-image.png");
                        const reader = new FileReader();
                        reader.onloadend = () => setAiRefImage(reader.result as string);
                        reader.readAsDataURL(file);
                        break;
                    }
                }
            }
        };
        window.addEventListener('paste', handlePaste);
        return () => window.removeEventListener('paste', handlePaste);
    }, [currentStep]);

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const url = URL.createObjectURL(file);
            setPhotoUrl(url);
        }
    };

    const [hasApiKey, setHasApiKey] = useState(true);

    useEffect(() => {
        if (!process.env.NEXT_PUBLIC_GEMINI_API_KEY) {
            setHasApiKey(false);
        }
    }, []);

    const steps = [
        { id: 0, icon: <HomeIcon size={20} />, label: "Brand" },
        { id: 1, icon: <Type size={20} />, label: "Enter Text" },
        { id: 2, icon: <Settings2 size={20} />, label: "Edit Text" },
        { id: 3, icon: <ImageIcon size={20} />, label: "Add Photo" },
        { id: 5, icon: <Maximize size={20} />, label: "Visuals" },
        { id: 6, icon: <Download size={20} />, label: "Finalize" },
        { id: 7, icon: <FileText size={20} />, label: "Video Maker" },
    ];

    return (
        <div className="flex flex-col md:flex-row h-screen overflow-hidden text-white font-sans relative" style={{ background: BRAND.navyDark }}>

            {/* Mobile Header Overlay — tapping logo goes to Step 0 */}
            <div className="md:hidden absolute top-4 left-4 z-50 flex flex-col items-start gap-0">
                <button onClick={() => setCurrentStep(0)} className="flex flex-col items-start gap-0 active:opacity-70">
                    <img src="/wtf-logo-transparent.png" alt="WTF Sports" className="h-10 w-auto object-contain mb-1 drop-shadow-sm" />
                    <h1 className="text-xl font-black italic tracking-tighter drop-shadow-md leading-none">
                        <span style={{ color: BRAND.crimson }}>WTF</span>
                        <span className="text-white">.AI</span>
                    </h1>
                </button>
            </div>

            {/* SIDEBAR WIZARD — order-2 on mobile so preview shows first */}
            <div
                className="w-full md:w-80 border-t md:border-t-0 md:border-r flex flex-col z-10 shadow-2xl order-2 md:order-1 shrink-0 relative h-[50vh] md:h-screen"
                style={{ background: BRAND.navy, borderColor: BRAND.navyLight + '40' }}
            >
                {!hasApiKey && (
                    <div className="text-red-200 text-[10px] p-2 text-center border-b animate-pulse" style={{ background: BRAND.crimsonDark + '80', borderColor: BRAND.crimsonDark }}>
                        ⚠️ GEMINI_API_KEY MISSING
                    </div>
                )}
                {/* Desktop sidebar header — click logo to go back to Step 0 */}
                <div className="p-4 md:p-6 border-b space-y-3 md:space-y-4 hidden md:block" style={{ borderColor: BRAND.navyLight + '40' }}>
                    <button onClick={() => setCurrentStep(0)} className="flex flex-col items-start text-left hover:opacity-80 transition-opacity active:opacity-60">
                        <img src="/wtf-logo-transparent.png" alt="WTF Sports" className="h-12 w-auto object-contain mb-1 drop-shadow-sm" />
                        <h1 className="text-xl md:text-2xl font-black italic tracking-tighter leading-none mt-1">
                            <span style={{ color: BRAND.crimson }}>WTF</span>
                            <span className="text-white">.AI</span>
                        </h1>
                        <p className="text-[10px] md:text-sm md:mt-1 hidden md:block" style={{ color: BRAND.navyLight }}>Sports Stats Engine</p>
                    </button>
                </div>

                {/* Step Navigation — hidden on Step 0 brand picker */}
                {currentStep !== 0 && (
                    <nav className="flex space-x-1 border-b px-4 py-3 shrink-0 z-50 shadow-sm relative" style={{ borderColor: BRAND.navyLight + '40', background: BRAND.navy }}>
                        {steps.map((s) => (
                            <button
                                key={s.id}
                                onClick={() => setCurrentStep(s.id as Step)}
                                className={`flex-1 flex justify-center py-2 rounded-md transition-all duration-200 ${currentStep === s.id
                                    ? "text-white shadow-lg"
                                    : "hover:text-white"
                                    }`}
                                style={currentStep === s.id
                                    ? { background: BRAND.crimson, boxShadow: `0 4px 14px ${BRAND.crimson}50` }
                                    : { color: BRAND.navyLight }
                                }
                                title={s.label}
                            >
                                {s.icon}
                            </button>
                        ))}
                    </nav>
                )}

                <div className="overflow-y-auto flex-1 p-4 space-y-4 md:space-y-6 pb-32">

                    {/* ACTIVE TOOL PANEL */}
                    <div className="space-y-6 pb-20 md:pb-0">

                        {/* ── STEP 0: BRAND HOME ── */}
                        {currentStep === 0 && (
                            <div className="space-y-3 animate-in fade-in duration-300 pt-1">
                                <div className="text-center pb-2">
                                    <h2 className="text-lg font-black italic tracking-tight">
                                        <span style={{ color: BRAND.crimson }}>SELECT</span>
                                        <span className="text-white"> BRAND</span>
                                    </h2>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    {[
                                        { file: 'wtf-x-logo.jpg', label: 'WTF Stats' },
                                        { file: 'bets-x-logo.jpg', label: 'WTF Bets' },
                                        { file: 'vfl-x-logo.jpg', label: 'VFL' },
                                        { file: 'pod-x-logo.jpg', label: 'Willing To Fail' },
                                        { file: 'book-illustrations', label: 'Book Illustrations' },
                                    ].map((b) => (
                                        <button
                                            key={b.file}
                                            onClick={() => { setBrand(b.file); setCurrentStep(1); }}
                                            className={`flex items-center justify-center p-4 rounded-xl border-2 transition-all active:scale-95 bg-white ${b.file === 'book-illustrations' ? 'col-span-2' : ''}`}
                                            style={{ borderColor: brand === b.file ? BRAND.crimson : 'transparent' }}
                                            onMouseEnter={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                            onMouseLeave={(e) => e.currentTarget.style.borderColor = brand === b.file ? BRAND.crimson : 'transparent'}
                                        >
                                            {b.file === 'book-illustrations' ? (
                                                <div className="flex flex-col items-center justify-center h-12">
                                                    <span className="text-sm font-black uppercase text-[#3b3b6d] tracking-tight">Book Illustrations</span>
                                                    <span className="text-[10px] font-bold text-gray-500">Transparent PNG Sketch Generator</span>
                                                </div>
                                            ) : (
                                                <img
                                                    src={`/${b.file}`}
                                                    alt={b.label}
                                                    className="w-full h-12 object-contain"
                                                    onError={(e) => { (e.target as HTMLImageElement).style.opacity = '0.3'; }}
                                                />
                                            )}
                                        </button>
                                    ))}
                                </div>
                                <div className="grid grid-cols-2 gap-3 mt-3">
                                    <a
                                        href="/giveaway"
                                        className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-transparent transition-all active:scale-95 bg-white hover:border-[#b42434]"
                                    >
                                        <span className="text-xl">🎁</span>
                                        <span className="text-sm font-black uppercase text-[#3b3b6d] tracking-tight">WTF Giveaway</span>
                                    </a>
                                    <button
                                        onClick={() => { setBrand('wtf-script'); setCurrentStep(7); }}
                                        className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-transparent transition-all active:scale-95 bg-white hover:border-[#b42434]"
                                        style={{ borderColor: brand === 'wtf-script' ? BRAND.crimson : 'transparent' }}
                                    >
                                        <span className="text-xl">🎬</span>
                                        <span className="text-sm font-black uppercase text-[#3b3b6d] tracking-tight">Video Maker</span>
                                    </button>
                                    <a
                                        href="/clip-maker"
                                        className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-transparent transition-all active:scale-95 bg-white hover:border-[#b42434]"
                                    >
                                        <span className="text-xl">✂️</span>
                                        <span className="text-sm font-black uppercase text-[#3b3b6d] tracking-tight">Clip Maker</span>
                                    </a>
                                    <a
                                        href="/puzzle-machine/index.html"
                                        className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-transparent transition-all active:scale-95 bg-white hover:border-[#b42434]"
                                    >
                                        <span className="text-xl">🧩</span>
                                        <span className="text-sm font-black uppercase text-[#3b3b6d] tracking-tight">KDP Puzzles</span>
                                    </a>
                                </div>
                            </div>
                        )}

                        {currentStep === 1 && (
                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
                                <div className="flex justify-between items-center">
                                    <h2 className="text-lg font-bold flex items-center gap-2"><Type style={{ color: BRAND.crimson }} /> Step 1: Enter Stat</h2>
                                    <div className="flex flex-wrap gap-2">
                                        {(brand === 'wtf-x-logo.jpg' || brand === 'bets-x-logo.jpg') && (
                                            <button
                                                onClick={handleFindStats}
                                                disabled={isFindingStats}
                                                className="border p-2 rounded-lg transition-all text-xs flex items-center gap-2 disabled:opacity-40"
                                                style={{ background: BRAND.crimson, borderColor: BRAND.crimsonDark }}
                                            >
                                                {isFindingStats ? <Loader2 className="animate-spin" size={14} /> : <Zap size={14} />}
                                                <span className="font-bold">Find Stats</span>
                                            </button>
                                        )}
                                        {prevStatText && (
                                            <button
                                                onClick={() => {
                                                    const current = statText;
                                                    setStatText(prevStatText);
                                                    setPrevStatText(current);
                                                }}
                                                className="border p-2 rounded-lg transition-all text-xs flex items-center gap-2"
                                                style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40', color: BRAND.navyLight }}
                                            >
                                                <span>Undo</span>
                                            </button>
                                        )}
                                        {(statText || photoUrl || foundStats.length > 0) && (
                                            <button
                                                onClick={handleClearAll}
                                                className="border p-2 rounded-lg transition-all text-xs flex items-center gap-2 hover:scale-[1.02] active:scale-95"
                                                style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40', color: BRAND.navyLight }}
                                            >
                                                <span>Clear</span>
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="relative">
                                    <textarea
                                        value={statText}
                                        onChange={(e) => setStatText(e.target.value)}
                                        className="w-full h-32 border rounded-lg p-3 text-zinc-300 focus:outline-none transition-all resize-none font-sans text-sm"
                                        style={{
                                            background: BRAND.navyDark,
                                            borderColor: BRAND.navyLight + '40',
                                        }}
                                        onFocus={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                        onBlur={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                        placeholder="Type or paste text from found stat below..."
                                    />
                                    <button
                                        onClick={() => navigator.clipboard.writeText(statText)}
                                        title="Copy text"
                                        className="absolute top-2 right-2 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-all hover:scale-105 active:scale-95"
                                        style={{ background: BRAND.navyLight + '22', color: BRAND.navyLight, border: `1px solid ${BRAND.navyLight}44` }}
                                    >
                                        Copy
                                    </button>
                                    {isAILoading && (
                                        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center rounded-lg z-10">
                                            <div className="flex flex-col items-center gap-2">
                                                <Loader2 className="animate-spin" size={32} style={{ color: BRAND.crimson }} />
                                                <span className="text-sm" style={{ color: BRAND.navyLight }}>AI is thinking...</span>
                                            </div>
                                        </div>
                                    )}
                                </div>


                                {foundStats.length > 0 && (
                                    <div className="mt-4 space-y-4">
                                        <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: BRAND.navyLight }}>
                                            <Zap size={14} style={{ color: BRAND.crimson }} />
                                            Generated Stats
                                        </h3>
                                        <div className="grid grid-cols-1 gap-2 max-h-96 overflow-y-auto pr-2 custom-scrollbar">
                                            {foundStats.map((stat, idx) => (
                                                <button
                                                    key={idx}
                                                    onClick={() => { 
                                                        setStatText(stat.text); 
                                                        if (brand === 'bets-x-logo.jpg') {
                                                            handleMatchupSearch(stat.text); 
                                                        } else if (brand === 'wtf-x-logo.jpg') {
                                                            handleStatContextSearch(stat.text, false);
                                                        }
                                                    }}
                                                    className="text-left p-3 rounded-lg border transition-all text-xs hover:scale-[1.02] active:scale-95 flex flex-col gap-1"
                                                    style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                                    onMouseEnter={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                                    onMouseLeave={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                                >
                                                    <div className="flex justify-between items-center w-full">
                                                        <span className="text-[10px] uppercase tracking-wider font-bold flex items-center gap-1" style={{ color: BRAND.crimson }}>
                                                            {stat.section}
                                                            {stat.date && <span className="text-zinc-500 font-normal normal-case tracking-normal"> - {stat.date}</span>}
                                                        </span>
                                                        {stat.source && <span className="text-[9px] text-zinc-500 font-normal tracking-wide">{stat.source}</span>}
                                                    </div>
                                                    <span className="text-zinc-200 leading-snug">{stat.text}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {currentStep === 2 && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                <h2 className="text-lg font-bold flex items-center gap-2"><Settings2 style={{ color: BRAND.crimson }} /> Step 2: Edit Text</h2>

                                <div className="space-y-4 pr-2 pb-12">
                                    {[
                                        { label: "Font Size", value: fontSize, setter: setFontSize, min: 80, max: 250, unit: "px" },
                                        { label: "Line Height", value: lineHeight, setter: setLineHeight, min: 1, max: 2, step: 0.05, unit: "" },
                                        { label: "Left Indent (Image & Text)", value: leftIndent, setter: setLeftIndent, min: 0, max: 1000, unit: "px" },
                                        { label: "Logo Size (Height)", value: logoHeight, setter: setLogoHeight, min: 100, max: 800, unit: "px" },
                                        { label: "Logo Top Padding", value: logoTopPadding, setter: setLogoTopPadding, min: 0, max: 400, unit: "px" },
                                        { label: "Logo Bottom Padding", value: logoBottomPadding, setter: setLogoBottomPadding, min: 0, max: 400, unit: "px" },
                                        { label: "Text Top Padding", value: textTopPadding, setter: setTextTopPadding, min: 0, max: 400, unit: "px" },
                                        { label: "Text Bottom Padding", value: textBottomPadding, setter: setTextBottomPadding, min: 0, max: 400, unit: "px" },
                                    ].map((control) => (
                                        <div key={control.label} className="space-y-3">
                                            <label className="text-sm flex justify-between" style={{ color: BRAND.navyLight }}>
                                                <span>{control.label}</span>
                                                <span className="text-white">{control.value}{control.unit}</span>
                                            </label>
                                            <input
                                                type="range"
                                                min={control.min}
                                                max={control.max}
                                                step={control.step || 1}
                                                value={control.value}
                                                onChange={(e) => control.setter(Number(e.target.value))}
                                                className="w-full"
                                                style={{ accentColor: BRAND.crimson }}
                                            />
                                        </div>
                                    ))}

                                    <button
                                        onClick={saveDefaults}
                                        className="w-full py-3 mt-4 text-white rounded text-sm transition-all border font-bold hover:opacity-90"
                                        style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                        onMouseEnter={(e) => { e.currentTarget.style.background = BRAND.crimson; e.currentTarget.style.borderColor = BRAND.crimson; }}
                                        onMouseLeave={(e) => { e.currentTarget.style.background = BRAND.navyDark; e.currentTarget.style.borderColor = BRAND.navyLight + '40'; }}
                                    >
                                        Lock as Default Settings
                                    </button>
                                </div>
                            </div>
                        )}

                        {currentStep === 3 && (
                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
                                <h2 className="text-lg font-bold flex items-center gap-2"><ImageIcon style={{ color: BRAND.crimson }} /> Step 3: Add Photo</h2>

                                {/* PHOTO COUNT SELECTOR */}
                                <div className="space-y-2">
                                    <label className="text-[10px] uppercase font-bold tracking-widest" style={{ color: BRAND.navyLight }}>Photo Layout</label>
                                    <div className="flex gap-2">
                                        {[1, 2, 3, 4].map(n => (
                                            <button
                                                key={n}
                                                onClick={() => { setPhotoCount(n); if (n === 1) { setPhotoUrl(photoUrls[0]); } }}
                                                className={`flex-1 py-2 rounded-lg text-xs font-black uppercase transition-all ${photoCount === n ? 'text-white' : 'text-white/40'}`}
                                                style={{ background: photoCount === n ? BRAND.crimson : BRAND.navyDark, border: `1px solid ${photoCount === n ? BRAND.crimson : 'rgba(255,255,255,0.1)'}` }}
                                            >
                                                {n} {n === 1 ? 'Photo' : 'Photos'}
                                            </button>
                                        ))}
                                    </div>
                                    {photoCount >= 2 && photoCount <= 3 && (
                                        <div className="flex gap-2">
                                            {(['vertical', 'horizontal'] as const).map(dir => (
                                                <button
                                                    key={dir}
                                                    onClick={() => setPhotoLayout(dir)}
                                                    className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase transition-all ${photoLayout === dir ? 'text-white' : 'text-white/40'}`}
                                                    style={{ background: photoLayout === dir ? BRAND.crimson : BRAND.navyDark, border: `1px solid ${photoLayout === dir ? BRAND.crimson : 'rgba(255,255,255,0.1)'}` }}
                                                >
                                                    Split {dir}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* MULTI-PHOTO UPLOAD SLOTS */}
                                {photoCount > 1 && (
                                    <div className="space-y-2">
                                        <label className="text-[10px] uppercase font-bold tracking-widest" style={{ color: BRAND.navyLight }}>Upload Photos</label>
                                        <div className={`grid gap-2 ${photoCount === 4 ? 'grid-cols-2' : photoCount === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                                            {Array.from({ length: photoCount }).map((_, idx) => (
                                                <label key={idx} className="relative aspect-square rounded-lg border-2 border-dashed cursor-pointer transition-all hover:border-[#b42434] overflow-hidden flex items-center justify-center" style={{ borderColor: photoUrls[idx] ? BRAND.crimson : BRAND.navyLight + '60', background: BRAND.navyDark }}>
                                                    {photoUrls[idx] ? (
                                                        <>
                                                            <img src={photoUrls[idx]!} alt={`Photo ${idx + 1}`} className="absolute inset-0 w-full h-full object-cover" />
                                                            <button
                                                                onClick={(e) => { e.preventDefault(); const next = [...photoUrls]; next[idx] = null; setPhotoUrls(next); }}
                                                                className="absolute top-1 right-1 bg-black/70 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold z-10 hover:bg-red-600"
                                                            >✕</button>
                                                        </>
                                                    ) : (
                                                        <div className="flex flex-col items-center gap-1">
                                                            <Upload size={16} style={{ color: BRAND.crimson }} />
                                                            <span className="text-[10px] font-bold text-white/50">Photo {idx + 1}</span>
                                                        </div>
                                                    )}
                                                    <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                                                        const file = e.target.files?.[0];
                                                        if (file) {
                                                            const reader = new FileReader();
                                                            reader.onloadend = () => { const next = [...photoUrls]; next[idx] = reader.result as string; setPhotoUrls(next); };
                                                            reader.readAsDataURL(file);
                                                        }
                                                    }} />
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* INPUT SOURCE SELECTION */}
                                <div className="space-y-2">
                                    {/* Stat Text radio */}
                                    <label className="flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all" style={{ borderColor: aiInputMode === 'text' ? BRAND.crimson : BRAND.navyLight + '40', background: aiInputMode === 'text' ? BRAND.crimson + '18' : BRAND.navyDark }}>
                                        <input type="radio" name="aiInputMode" checked={aiInputMode === 'text'} onChange={() => setAiInputMode('text')} style={{ accentColor: BRAND.crimson, width: 16, height: 16, flexShrink: 0 }} />
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-bold text-white">Stat Text</p>
                                            <p className="text-[10px] text-zinc-400 truncate">{statText || 'No stat entered yet'}</p>
                                        </div>
                                    </label>
                                    {/* Photo radio or upload button */}
                                    {aiRefImage ? (
                                        <label className="flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all" style={{ borderColor: aiInputMode === 'image' ? BRAND.crimson : BRAND.navyLight + '40', background: aiInputMode === 'image' ? BRAND.crimson + '18' : BRAND.navyDark }}>
                                            <input type="radio" name="aiInputMode" checked={aiInputMode === 'image'} onChange={() => setAiInputMode('image')} style={{ accentColor: BRAND.crimson, width: 16, height: 16, flexShrink: 0 }} />
                                            <img src={aiRefImage} alt="Ref" className="w-10 h-10 rounded-md object-cover flex-shrink-0" />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-bold text-white truncate">{aiRefImageName}</p>
                                                <button onClick={(e) => { e.preventDefault(); setAiRefImage(null); setAiRefImageName(null); setAiInputMode('text'); }} className="text-[10px] hover:text-white transition-colors" style={{ color: BRAND.navyLight }}>Clear photo</button>
                                            </div>
                                        </label>
                                    ) : (
                                        <label className="flex items-center gap-3 p-4 rounded-xl border-2 border-dashed cursor-pointer transition-all" style={{ borderColor: isDragOver ? BRAND.crimson : BRAND.navyLight + '60', background: isDragOver ? BRAND.crimson + '10' : 'transparent' }} onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }} onDragLeave={(e) => { e.preventDefault(); setIsDragOver(false); }} onDrop={(e) => { e.preventDefault(); setIsDragOver(false); const file = e.dataTransfer.files?.[0]; if (file && file.type.startsWith('image/')) { setAiRefImageName(file.name); const reader = new FileReader(); reader.onloadend = () => { setAiRefImage(reader.result as string); setAiInputMode('image'); }; reader.readAsDataURL(file); } }}>
                                            <Upload size={20} style={{ color: BRAND.crimson }} className="flex-shrink-0" />
                                            <div>
                                                <p className="text-sm font-bold text-white">Upload a Photo</p>
                                                <p className="text-[10px]" style={{ color: BRAND.navyLight }}>JPG, PNG — drag &amp; drop or tap</p>
                                            </div>
                                            <input type="file" className="hidden" accept="image/*" onChange={handleAIRefImageUpload} />
                                        </label>
                                    )}
                                </div>


                                {/* Optional extra prompt when text mode active */}
                                {aiInputMode === 'text' && (
                                    <textarea
                                        value={aiImagePrompt}
                                        onChange={(e) => setAiImagePrompt(e.target.value)}
                                        className="w-full border rounded-lg p-3 text-sm text-zinc-300 focus:outline-none resize-none h-14"
                                        style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                        onFocus={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                        onBlur={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                        placeholder="Add extra details... (optional)"
                                    />
                                )}

                                {/* 3 Action Buttons */}
                                <div className="grid grid-cols-3 gap-2">
                                    <button
                                        onClick={handleFindImages}
                                        disabled={isFindingImages || !statText}
                                        className="flex flex-col items-center justify-center gap-1 py-3 rounded-lg border text-xs font-bold transition-all active:scale-95 disabled:opacity-40"
                                        style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40', color: 'white' }}
                                    >
                                        {isFindingImages ? <Loader2 className="animate-spin" size={16} /> : <Search size={16} style={{ color: BRAND.crimson }} />}
                                        <span>FIND IMAGE</span>
                                    </button>
                                    <button
                                        onClick={() => { if (aiRefImage) setPhotoUrl(aiRefImage.startsWith('http') ? proxyUrl(aiRefImage) : aiRefImage); }}
                                        disabled={!aiRefImage}
                                        className="flex flex-col items-center justify-center gap-1 py-3 rounded-lg border text-xs font-bold transition-all active:scale-95 disabled:opacity-40"
                                        style={{ background: BRAND.navyDark, borderColor: aiRefImage ? BRAND.crimson : BRAND.navyLight + '40', color: aiRefImage ? 'white' : BRAND.navyLight }}
                                    >
                                        <Upload size={16} style={{ color: aiRefImage ? BRAND.crimson : BRAND.navyLight }} />
                                        <span>USE PHOTO</span>
                                    </button>
                                    <button
                                        onClick={handleAIGenerate}
                                        disabled={isAILoading || !aiInputMode}
                                        className="flex flex-col items-center justify-center gap-1 py-3 rounded-lg text-white text-xs font-bold transition-all active:scale-95 disabled:opacity-40"
                                        style={{ background: aiInputMode ? BRAND.crimson : BRAND.navyLight }}
                                    >
                                        {isAILoading ? <Loader2 className="animate-spin" size={16} /> : <Zap size={16} />}
                                        <span>AI IMAGE</span>
                                    </button>
                                </div>

                                {(photoUrl || statText) && (
                                    <button
                                        onClick={handleClearAll}
                                        className="w-full py-2 border rounded-lg text-xs font-bold transition-all active:scale-95 text-zinc-400 hover:text-white"
                                        style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                    >
                                        CLEAR WORKSPACE
                                    </button>
                                )}

                                {/* Found Images Grid */}
                                {foundImages.length > 0 && (
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: BRAND.navyLight }}>Found Images — tap to select</p>
                                        <div className="grid grid-cols-2 gap-2">
                                            {foundImages.map((url, i) => (
                                                <button
                                                    key={i}
                                                    onClick={() => { setPhotoUrl(proxyUrl(url)); setAiRefImage(url); setAiRefImageName(`Found Image ${i + 1}`); setAiInputMode('image'); }}
                                                    className="aspect-square rounded-lg overflow-hidden border-2 transition-all active:scale-95 relative bg-zinc-100 flex flex-col items-center justify-center p-2"
                                                    style={{ borderColor: aiRefImage === url ? BRAND.crimson : 'transparent' }}
                                                >
                                                    <span className="absolute text-[10px] text-zinc-500 font-bold z-0 text-center break-all opacity-50 px-1">Link Broken or Protected</span>
                                                    <img 
                                                        src={proxyUrl(url)} 
                                                        alt={`Found ${i + 1}`} 
                                                        className="w-full h-full object-cover absolute inset-0 z-10 bg-zinc-100" 
                                                        onError={(e) => { 
                                                            (e.target as HTMLImageElement).style.opacity = '0'; 
                                                        }} 
                                                    />
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}


                                    {aiImageResult && (
                                        <div className="border rounded-xl overflow-hidden animate-in fade-in zoom-in-95 duration-500" style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }} key={genCount}>
                                            <div className="aspect-square bg-black relative group" key={aiImageResult.url}>
                                                <img
                                                    src={aiImageResult.url}
                                                    key={aiImageResult.url}
                                                    alt="AI Result"
                                                    onLoad={(e) => {
                                                        e.currentTarget.style.opacity = "1";
                                                        const spinner = e.currentTarget.nextElementSibling as HTMLElement;
                                                        if (spinner) spinner.style.display = "none";
                                                    }}
                                                    onError={(e) => {
                                                        const spinner = e.currentTarget.nextElementSibling as HTMLElement;
                                                        if (spinner) spinner.innerHTML = '<p style="color:#ef4444;font-size:12px;font-weight:bold">Failed to load. Try regenerating.</p>';
                                                    }}
                                                    style={{ opacity: 0 }}
                                                    className="w-full h-full object-cover transition-opacity duration-700 group-hover:scale-110"
                                                />
                                                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                                    <Loader2 className="animate-spin opacity-50" size={32} style={{ color: BRAND.crimson }} />
                                                </div>
                                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-4">
                                                    <p className="text-[10px] text-zinc-400 font-mono line-clamp-2 mb-3">{aiImageResult.prompt}</p>
                                                    <div className="flex gap-2">
                                                        <button
                                                            onClick={handleAIGenerate}
                                                            className="flex-1 text-white py-2 rounded font-black text-xs transition-all"
                                                            style={{ background: BRAND.navyDark }}
                                                        >
                                                            REGENERATE
                                                        </button>
                                                        <button
                                                            onClick={() => {
                                                                setPhotoUrl(aiImageResult.url.startsWith('http') ? proxyUrl(aiImageResult.url) : aiImageResult.url);
                                                                setPhotoZoom(188);
                                                                setPhotoPanY(688);
                                                                setPhotoPanX(0);
                                                                alert("Applied to canvas!");
                                                            }}
                                                            className="flex-1 py-2 rounded font-black text-xs transition-all shadow-xl"
                                                            style={{ background: '#fff', color: BRAND.navyDark }}
                                                        >
                                                            APPLY TO GRAPHIC
                                                        </button>
                                                    </div>
                                                    {brand === 'book-illustrations' && (
                                                        <button
                                                            onClick={() => {
                                                                const a = document.createElement("a");
                                                                a.href = aiImageResult.url;
                                                                a.download = `book_illustration_${Date.now()}.png`;
                                                                document.body.appendChild(a);
                                                                a.click();
                                                                document.body.removeChild(a);
                                                            }}
                                                            className="w-full mt-2 py-2.5 rounded font-black text-xs transition-all shadow-xl text-white flex items-center justify-center gap-2 active:scale-95"
                                                            style={{ background: BRAND.crimson }}
                                                        >
                                                            <Download size={14} />
                                                            DOWNLOAD TRANSPARENT PNG
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {photoUrl && <p className="text-xs text-green-400 flex items-center gap-1 font-bold"><CheckCircle2 size={12} /> Live on Canvas</p>}
                            </div>
                        )}



                        {currentStep === 5 && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                <h2 className="text-lg font-bold flex items-center gap-2"><Maximize style={{ color: BRAND.crimson }} /> Step 4: Visuals</h2>

                                {photoCount === 1 ? (
                                    // Single photo — existing sliders
                                    [
                                        { label: "Photo Zoom", value: photoZoom, setter: setPhotoZoom, min: 100, max: 500, unit: "%" },
                                        { label: "Horizontal Pan", value: photoPanX, setter: setPhotoPanX, min: -4000, max: 4000, unit: "px" },
                                        { label: "Vertical Pan (Offset)", value: photoPanY, setter: setPhotoPanY, min: -4000, max: 4000, unit: "px" },
                                    ].map((control) => (
                                        <div key={control.label} className="space-y-3">
                                            <label className="text-sm flex justify-between" style={{ color: BRAND.navyLight }}>
                                                <span>{control.label}</span>
                                                <span className="text-white">{control.value}{control.unit}</span>
                                            </label>
                                            <input
                                                type="range"
                                                min={control.min}
                                                max={control.max}
                                                value={control.value}
                                                onChange={(e) => control.setter(Number(e.target.value))}
                                                className="w-full"
                                                style={{ accentColor: BRAND.crimson }}
                                            />
                                        </div>
                                    ))
                                ) : (
                                    // Multi-photo — per-slot zoom/pan (only shown when photoCount > 1)
                                    <div className="space-y-5">
                                        {Array.from({ length: photoCount }).map((_, idx) => (
                                            <div key={idx} className="space-y-2">
                                                <p className="text-xs font-black uppercase tracking-widest" style={{ color: BRAND.crimson }}>Photo {idx + 1}</p>
                                                {[
                                                    { label: "Zoom", value: photoZooms[idx], min: 50, max: 500, unit: "%", setter: (v: number) => { const next = [...photoZooms]; next[idx] = v; setPhotoZooms(next); } },
                                                    { label: "H Pan", value: photoPanXs[idx], min: -4000, max: 4000, unit: "px", setter: (v: number) => { const next = [...photoPanXs]; next[idx] = v; setPhotoPanXs(next); } },
                                                    { label: "V Pan", value: photoPanYs[idx], min: -4000, max: 4000, unit: "px", setter: (v: number) => { const next = [...photoPanYs]; next[idx] = v; setPhotoPanYs(next); } },
                                                ].map((c) => (
                                                    <div key={c.label} className="space-y-1">
                                                        <label className="text-[11px] uppercase font-bold flex justify-between" style={{ color: BRAND.navyLight }}>
                                                            <span>{c.label}</span>
                                                            <span className="text-white">{c.value}{c.unit}</span>
                                                        </label>
                                                        <input
                                                            type="range" min={c.min} max={c.max}
                                                            value={c.value}
                                                            onChange={(e) => c.setter(Number(e.target.value))}
                                                            className="w-full"
                                                            style={{ accentColor: BRAND.crimson }}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        ))}
                                    </div>
                                )}



                                {/* CIRCLE OVERLAY IMAGE CONTROLS */}
                                <div className="border-t border-white/10 pt-6 mt-6 space-y-4">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-sm font-bold text-white uppercase tracking-wider">Circle Image</h3>
                                        <button
                                            onClick={() => setShowCircleImage(!showCircleImage)}
                                            className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase transition-all duration-200 ${
                                                showCircleImage ? 'text-white' : 'text-white/40'
                                            }`}
                                            style={{
                                                background: showCircleImage ? BRAND.crimson : BRAND.navyDark,
                                                border: `1px solid ${showCircleImage ? BRAND.crimson : 'rgba(255,255,255,0.1)'}`
                                            }}
                                        >
                                            {showCircleImage ? 'ON' : 'OFF'}
                                        </button>
                                    </div>

                                    {circleImageUrl ? (
                                        <div className="flex items-center gap-3 p-2 rounded-lg border" style={{ borderColor: BRAND.crimson, background: BRAND.crimson + '10' }}>
                                            <img src={circleImageUrl} alt="Circle" className="w-10 h-10 rounded-full object-cover flex-shrink-0" style={{ border: '2px solid white' }} />
                                            <p className="text-xs font-bold text-white flex-1 truncate">Circle image loaded</p>
                                            <button onClick={() => { setCircleImageUrl(null); setShowCircleImage(false); }} className="text-[10px] hover:text-white transition-colors" style={{ color: BRAND.navyLight }}>Clear</button>
                                        </div>
                                    ) : (
                                        <label className="flex items-center gap-3 p-3 rounded-lg border border-dashed cursor-pointer transition-all hover:border-[#b42434]" style={{ borderColor: BRAND.navyLight + '60' }}>
                                            <Upload size={16} style={{ color: BRAND.crimson }} className="flex-shrink-0" />
                                            <div>
                                                <p className="text-xs font-bold text-white">Upload circle overlay</p>
                                                <p className="text-[10px]" style={{ color: BRAND.navyLight }}>Layered on top with white border & shadow</p>
                                            </div>
                                            <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) {
                                                    const reader = new FileReader();
                                                    reader.onloadend = () => { setCircleImageUrl(reader.result as string); setShowCircleImage(true); };
                                                    reader.readAsDataURL(file);
                                                }
                                            }} />
                                        </label>
                                    )}

                                    {showCircleImage && circleImageUrl && (
                                        <div className="space-y-3">
                                            {[
                                                { label: "Size", value: circleImageSize, setter: setCircleImageSize, min: 200, max: 2000, unit: "px" },
                                                { label: "Horizontal", value: circleImagePosX, setter: setCircleImagePosX, min: -2000, max: 2000, unit: "px" },
                                                { label: "Vertical", value: circleImagePosY, setter: setCircleImagePosY, min: -3000, max: 2000, unit: "px" },
                                                { label: "Border", value: circleBorderWidth, setter: setCircleBorderWidth, min: 0, max: 60, unit: "px" },
                                                { label: "Zoom", value: circleImageZoom, setter: setCircleImageZoom, min: 100, max: 1000, unit: "%" },
                                                { label: "Pan Vertical", value: circleImgOffsetY, setter: setCircleImgOffsetY, min: -1000, max: 1000, unit: "px" },
                                                { label: "Pan Horizontal", value: circleImgOffsetX, setter: setCircleImgOffsetX, min: -1000, max: 1000, unit: "px" },
                                            ].map((c) => (
                                                <div key={c.label} className="space-y-1">
                                                    <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                        <span>{c.label}</span>
                                                        <span className="text-white">{c.value}{c.unit}</span>
                                                    </label>
                                                    <input
                                                        type="range" min={c.min} max={c.max}
                                                        value={c.value}
                                                        onChange={(e) => c.setter(Number(e.target.value))}
                                                        className="w-full" style={{ accentColor: BRAND.crimson }}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="border-t border-white/10 pt-6 mt-6 space-y-4">
                                    {/* MATCHUP OVERLAY CONTROLS (WTF BETS) */}
                                    {brand === 'bets-x-logo.jpg' && (
                                        <>
                                            <div className="flex items-center justify-between">
                                                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                                                    Matchup Overlay
                                                    {isSearchingMatchup && <Loader2 className="animate-spin" size={14} style={{ color: BRAND.crimson }} />}
                                                </h3>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => handleMatchupSearch(statText)}
                                                        disabled={isSearchingMatchup || !statText}
                                                        className="px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all duration-200 text-white disabled:opacity-30 flex items-center gap-1"
                                                        style={{ background: BRAND.navyDark, border: '1px solid rgba(255,255,255,0.1)' }}
                                                    >
                                                        {isSearchingMatchup ? <Loader2 className="animate-spin" size={10} /> : <Zap size={10} />}
                                                        Auto
                                                    </button>
                                                    <button
                                                        onClick={() => setShowMatchupOverlay(!showMatchupOverlay)}
                                                        className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase transition-all duration-200 ${
                                                            showMatchupOverlay ? 'text-white' : 'text-white/40'
                                                        }`}
                                                        style={{
                                                            background: showMatchupOverlay ? BRAND.crimson : BRAND.navyDark,
                                                            border: `1px solid ${showMatchupOverlay ? BRAND.crimson : 'rgba(255,255,255,0.1)'}`
                                                        }}
                                                    >
                                                        {showMatchupOverlay ? 'ON' : 'OFF'}
                                                    </button>
                                                </div>
                                            </div>

                                            {showMatchupOverlay && (
                                                <div className="space-y-4 animate-in fade-in duration-300">
                                                    {/* Game Info */}
                                                    <div className="grid grid-cols-2 gap-3">
                                                <div className="space-y-1">
                                                    <label className="text-[10px] uppercase font-bold text-white/50 tracking-wider">League</label>
                                                    <input
                                                        type="text"
                                                        value={matchupLeague}
                                                        onChange={(e) => setMatchupLeague(e.target.value)}
                                                        className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white focus:border-[#b42434]"
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <label className="text-[10px] uppercase font-bold text-white/50 tracking-wider">Time</label>
                                                    <input
                                                        type="text"
                                                        value={matchupTime}
                                                        onChange={(e) => setMatchupTime(e.target.value)}
                                                        className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white focus:border-[#b42434]"
                                                    />
                                                </div>
                                            </div>

                                            {/* AWAY TEAM */}
                                            <div className="border border-white/5 bg-white/3 rounded-xl p-3.5 space-y-3">
                                                <div className="text-xs font-black text-[#58a6ff] uppercase tracking-wider">Away Team (Visitor)</div>
                                                <div className="space-y-2">
                                                    <label className="text-[9px] uppercase font-bold text-white/40 block">Select MLB Team</label>
                                                    <select
                                                        onChange={(e) => {
                                                            const selected = MLB_TEAMS.find(t => t.abbr === e.target.value);
                                                            if (selected) {
                                                                setAwayTeamAbbr(selected.abbr);
                                                                setAwayTeamName(selected.name);
                                                            } else {
                                                                setAwayTeamAbbr("");
                                                                setAwayTeamName("");
                                                            }
                                                        }}
                                                        className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        value={awayTeamAbbr}
                                                    >
                                                        <option value="">-- Custom Team --</option>
                                                        {MLB_TEAMS.map(team => (
                                                            <option key={team.abbr} value={team.abbr}>{team.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Name</label>
                                                        <input
                                                            type="text"
                                                            placeholder="Rockies"
                                                            value={awayTeamName}
                                                            onChange={(e) => setAwayTeamName(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Abbr (Logo)</label>
                                                        <input
                                                            type="text"
                                                            placeholder="col"
                                                            value={awayTeamAbbr}
                                                            onChange={(e) => setAwayTeamAbbr(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-3 gap-2">
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Record</label>
                                                        <input
                                                            type="text"
                                                            placeholder="15-28"
                                                            value={awayTeamRecord}
                                                            onChange={(e) => setAwayTeamRecord(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Moneyline</label>
                                                        <input
                                                            type="text"
                                                            placeholder="+180"
                                                            value={awayMl}
                                                            onChange={(e) => setAwayMl(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Runline</label>
                                                        <input
                                                            type="text"
                                                            placeholder="+1.5 (-115)"
                                                            value={awayRl}
                                                            onChange={(e) => setAwayRl(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                </div>
                                            </div>

                                            {/* HOME TEAM */}
                                            <div className="border border-white/5 bg-white/3 rounded-xl p-3.5 space-y-3">
                                                <div className="text-xs font-black text-[#b42434] uppercase tracking-wider">Home Team</div>
                                                <div className="space-y-2">
                                                    <label className="text-[9px] uppercase font-bold text-white/40 block">Select MLB Team</label>
                                                    <select
                                                        onChange={(e) => {
                                                            const selected = MLB_TEAMS.find(t => t.abbr === e.target.value);
                                                            if (selected) {
                                                                setHomeTeamAbbr(selected.abbr);
                                                                setHomeTeamName(selected.name);
                                                            } else {
                                                                setHomeTeamAbbr("");
                                                                setHomeTeamName("");
                                                            }
                                                        }}
                                                        className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        value={homeTeamAbbr}
                                                    >
                                                        <option value="">-- Custom Team --</option>
                                                        {MLB_TEAMS.map(team => (
                                                            <option key={team.abbr} value={team.abbr}>{team.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Name</label>
                                                        <input
                                                            type="text"
                                                            placeholder="Dodgers"
                                                            value={homeTeamName}
                                                            onChange={(e) => setHomeTeamName(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Abbr (Logo)</label>
                                                        <input
                                                            type="text"
                                                            placeholder="lad"
                                                            value={homeTeamAbbr}
                                                            onChange={(e) => setHomeTeamAbbr(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-3 gap-2">
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Record</label>
                                                        <input
                                                            type="text"
                                                            placeholder="29-17"
                                                            value={homeTeamRecord}
                                                            onChange={(e) => setHomeTeamRecord(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Moneyline</label>
                                                        <input
                                                            type="text"
                                                            placeholder="-220"
                                                            value={homeMl}
                                                            onChange={(e) => setHomeMl(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[9px] uppercase font-bold text-white/40 block">Runline</label>
                                                        <input
                                                            type="text"
                                                            placeholder="-1.5 (-105)"
                                                            value={homeRl}
                                                            onChange={(e) => setHomeRl(e.target.value)}
                                                            className="w-full bg-[#161622] border border-white/10 rounded-lg p-2 text-xs focus:outline-none text-white"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                        </>
                                    )}

                                    {/* DATA CHART 2 CONTROLS */}
                                    {(brand === 'wtf-x-logo.jpg' || brand === 'bets-x-logo.jpg' || brand === 'vfl-x-logo.jpg') && (
                                        <>
                                            <div className="flex items-center justify-between">
                                                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                                                    Data Chart 2
                                                    {isSearchingChart2 && <Loader2 className="animate-spin" size={14} style={{ color: BRAND.crimson }} />}
                                                </h3>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => handleChart2Build(statText, true, 'generate')}
                                                        disabled={isSearchingChart2 || !statText}
                                                        className="px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all duration-200 text-white disabled:opacity-30 flex items-center gap-1"
                                                        style={{ background: BRAND.navyDark, border: '1px solid rgba(255,255,255,0.1)' }}
                                                    >
                                                        {isSearchingChart2 ? <Loader2 className="animate-spin" size={10} /> : <Zap size={10} />}
                                                        Auto
                                                    </button>
                                                    <button
                                                        onClick={() => setShowChart2Overlay(!showChart2Overlay)}
                                                        className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase transition-all duration-200 ${
                                                            showChart2Overlay ? 'text-white' : 'text-white/40'
                                                        }`}
                                                        style={{
                                                            background: showChart2Overlay ? BRAND.crimson : BRAND.navyDark,
                                                            border: `1px solid ${showChart2Overlay ? BRAND.crimson : 'rgba(255,255,255,0.1)'}`
                                                        }}
                                                    >
                                                        {showChart2Overlay ? 'ON' : 'OFF'}
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Chart 2 Prompt */}
                                            <div className="space-y-2">
                                                <textarea
                                                    value={chart2UserPrompt}
                                                    onChange={(e) => setChart2UserPrompt(e.target.value)}
                                                    className="w-full border rounded-lg p-2 text-xs text-zinc-300 focus:outline-none resize-none h-12"
                                                    style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                                    onFocus={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                                    onBlur={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                                    placeholder="Optional: describe what chart 2 you want..."
                                                />
                                            </div>

                                            {/* Upload Chart 2 Image */}
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Upload Chart 2 Image</label>
                                                {chart2ImageUpload ? (
                                                    <div className="flex items-center gap-3 p-2 rounded-lg border" style={{ borderColor: BRAND.crimson, background: BRAND.crimson + '10' }}>
                                                        <img src={chart2ImageUpload} alt="Chart 2" className="w-12 h-12 rounded object-cover flex-shrink-0" />
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-xs font-bold text-white truncate">Chart 2 image loaded</p>
                                                            <div className="flex gap-2 mt-1">
                                                                <button
                                                                    onClick={() => {
                                                                        setChart2Type('passthrough-image');
                                                                        setChart2Data({ src: chart2ImageUpload });
                                                                        setShowChart2Overlay(true);
                                                                    }}
                                                                    className="text-[10px] font-bold px-2 py-0.5 rounded transition-colors text-white"
                                                                    style={{ background: BRAND.crimson }}
                                                                >
                                                                    USE AS-IS
                                                                </button>
                                                                <button
                                                                    onClick={() => handleChart2Build(statText, true, 'extract')}
                                                                    disabled={isSearchingChart2}
                                                                    className="text-[10px] font-bold px-2 py-0.5 rounded transition-colors"
                                                                    style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}60`, color: BRAND.navyLight }}
                                                                >
                                                                    {isSearchingChart2 ? 'EXTRACTING...' : 'EXTRACT & RECREATE'}
                                                                </button>
                                                                <button onClick={() => setChart2ImageUpload(null)} className="text-[10px] hover:text-white transition-colors" style={{ color: BRAND.navyLight }}>Clear</button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <label className="flex items-center gap-3 p-3 rounded-lg border border-dashed cursor-pointer transition-all hover:border-[#b42434]" style={{ borderColor: BRAND.navyLight + '60' }}>
                                                        <Upload size={16} style={{ color: BRAND.crimson }} className="flex-shrink-0" />
                                                        <div>
                                                            <p className="text-xs font-bold text-white">Upload a chart screenshot</p>
                                                            <p className="text-[10px]" style={{ color: BRAND.navyLight }}>AI will extract data & recreate in WTF style</p>
                                                        </div>
                                                        <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                                                            const file = e.target.files?.[0];
                                                            if (file) {
                                                                const reader = new FileReader();
                                                                reader.onloadend = () => setChart2ImageUpload(reader.result as string);
                                                                reader.readAsDataURL(file);
                                                            }
                                                        }} />
                                                    </label>
                                                )}
                                            </div>

                                            {showChart2Overlay && !chart2Data && (
                                                <div className="text-xs text-white/50 italic text-center py-4">Click AUTO to generate chart from stat, or upload a chart image to recreate.</div>
                                            )}
                                            {showChart2Overlay && chart2Data && (
                                                <div className="mt-2 space-y-4">
                                                    {!isEditingChart2 ? (
                                                        <div className="text-xs text-white/70 bg-[#161622] border border-white/10 rounded-lg p-3">
                                                            <span className="font-bold text-white block mb-1">
                                                                {chart2Type.replace(/-/g, ' ').toUpperCase()} — {chart2Data.title || chart2Data.playerName || 'Chart'}
                                                            </span>
                                                            Chart loaded. Click Auto to regenerate.
                                                            
                                                            <div className="flex gap-2 mt-3">
                                                                <button
                                                                    onClick={() => {
                                                                        setChart2JsonStr(JSON.stringify({ chartType: chart2Type, data: chart2Data }, null, 2));
                                                                        setIsEditingChart2(true);
                                                                    }}
                                                                    className="px-2 py-1 bg-white/10 hover:bg-white/20 rounded transition-colors text-white text-[10px] font-bold"
                                                                >
                                                                    EDIT DATA
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsChart2Locked(!isChart2Locked)}
                                                                    className="px-2 py-1 hover:opacity-80 rounded transition-colors text-white text-[10px] font-bold"
                                                                    style={{ background: isChart2Locked ? BRAND.crimson : 'rgba(255,255,255,0.1)' }}
                                                                >
                                                                    {isChart2Locked ? 'LOCKED' : 'LOCK DATA'}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-2">
                                                            <textarea
                                                                className="w-full h-48 bg-[#161622] border border-white/10 rounded-lg p-2 text-[10px] font-mono text-zinc-300 focus:outline-none"
                                                                value={chart2JsonStr}
                                                                onChange={(e) => setChart2JsonStr(e.target.value)}
                                                            />
                                                            <div className="flex gap-2">
                                                                <button
                                                                    onClick={() => {
                                                                        try {
                                                                            const parsed = JSON.parse(chart2JsonStr);
                                                                            if (parsed.chartType) setChart2Type(parsed.chartType);
                                                                            if (parsed.data) setChart2Data(parsed.data);
                                                                            setIsEditingChart2(false);
                                                                        } catch (e) {
                                                                            alert("Invalid JSON format");
                                                                        }
                                                                    }}
                                                                    className="flex-1 py-1 bg-emerald-600/50 hover:bg-emerald-600 rounded text-xs font-bold transition-colors"
                                                                >
                                                                    Save
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsEditingChart2(false)}
                                                                    className="flex-1 py-1 bg-white/10 hover:bg-white/20 rounded text-xs font-bold transition-colors"
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}

                                                    <div className="space-y-3">
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Scale</span>
                                                                <span className="text-white">{chart2Scale}%</span>
                                                            </label>
                                                            <input
                                                                type="range" min="10" max="400" step="1"
                                                                value={chart2Scale}
                                                                onChange={(e) => setChart2Scale(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Horizontal Pan</span>
                                                                <span className="text-white">{chart2PanX}px</span>
                                                            </label>
                                                            <input
                                                                type="range" min="-4000" max="4000" step="10"
                                                                value={chart2PanX}
                                                                onChange={(e) => setChart2PanX(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Bottom Offset</span>
                                                                <span className="text-white">{chart2PanY}px</span>
                                                            </label>
                                                            <input
                                                                type="range" min="-2000" max="5000" step="10"
                                                                value={chart2PanY}
                                                                onChange={(e) => setChart2PanY(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}

                                    {/* CHART BUILDER CONTROLS */}
                                    {(brand === 'wtf-x-logo.jpg' || brand === 'bets-x-logo.jpg' || brand === 'vfl-x-logo.jpg') && (
                                        <>
                                            <div className="flex items-center justify-between">
                                                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                                                    Data Chart 1
                                                    {isSearchingChart && <Loader2 className="animate-spin" size={14} style={{ color: BRAND.crimson }} />}
                                                </h3>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => handleChartBuild(statText, true, 'generate')}
                                                        disabled={isSearchingChart || !statText}
                                                        className="px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all duration-200 text-white disabled:opacity-30 flex items-center gap-1"
                                                        style={{ background: BRAND.navyDark, border: '1px solid rgba(255,255,255,0.1)' }}
                                                    >
                                                        {isSearchingChart ? <Loader2 className="animate-spin" size={10} /> : <Zap size={10} />}
                                                        Auto
                                                    </button>
                                                    <button
                                                        onClick={() => setShowChartOverlay(!showChartOverlay)}
                                                        className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase transition-all duration-200 ${
                                                            showChartOverlay ? 'text-white' : 'text-white/40'
                                                        }`}
                                                        style={{
                                                            background: showChartOverlay ? BRAND.crimson : BRAND.navyDark,
                                                            border: `1px solid ${showChartOverlay ? BRAND.crimson : 'rgba(255,255,255,0.1)'}`
                                                        }}
                                                    >
                                                        {showChartOverlay ? 'ON' : 'OFF'}
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Chart Prompt */}
                                            <div className="space-y-2">
                                                <textarea
                                                    value={chartUserPrompt}
                                                    onChange={(e) => setChartUserPrompt(e.target.value)}
                                                    className="w-full border rounded-lg p-2 text-xs text-zinc-300 focus:outline-none resize-none h-12"
                                                    style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                                    onFocus={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                                    onBlur={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                                    placeholder="Optional: describe what chart you want..."
                                                />
                                            </div>

                                            {/* Upload Chart Image */}
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Upload Chart Image</label>
                                                {chartImageUpload ? (
                                                    <div className="flex items-center gap-3 p-2 rounded-lg border" style={{ borderColor: BRAND.crimson, background: BRAND.crimson + '10' }}>
                                                        <img src={chartImageUpload} alt="Chart" className="w-12 h-12 rounded object-cover flex-shrink-0" />
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-xs font-bold text-white truncate">Chart image loaded</p>
                                                            <div className="flex gap-2 mt-1">
                                                                <button
                                                                    onClick={() => {
                                                                        setChartType('passthrough-image');
                                                                        setChartData({ src: chartImageUpload });
                                                                        setShowChartOverlay(true);
                                                                    }}
                                                                    className="text-[10px] font-bold px-2 py-0.5 rounded transition-colors text-white"
                                                                    style={{ background: BRAND.crimson }}
                                                                >
                                                                    USE AS-IS
                                                                </button>
                                                                <button
                                                                    onClick={() => handleChartBuild(statText, true, 'extract')}
                                                                    disabled={isSearchingChart}
                                                                    className="text-[10px] font-bold px-2 py-0.5 rounded transition-colors"
                                                                    style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}60`, color: BRAND.navyLight }}
                                                                >
                                                                    {isSearchingChart ? 'EXTRACTING...' : 'EXTRACT & RECREATE'}
                                                                </button>
                                                                <button onClick={() => setChartImageUpload(null)} className="text-[10px] hover:text-white transition-colors" style={{ color: BRAND.navyLight }}>Clear</button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <label className="flex items-center gap-3 p-3 rounded-lg border border-dashed cursor-pointer transition-all hover:border-[#b42434]" style={{ borderColor: BRAND.navyLight + '60' }}>
                                                        <Upload size={16} style={{ color: BRAND.crimson }} className="flex-shrink-0" />
                                                        <div>
                                                            <p className="text-xs font-bold text-white">Upload a chart screenshot</p>
                                                            <p className="text-[10px]" style={{ color: BRAND.navyLight }}>AI will extract data & recreate in WTF style</p>
                                                        </div>
                                                        <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                                                            const file = e.target.files?.[0];
                                                            if (file) {
                                                                const reader = new FileReader();
                                                                reader.onloadend = () => setChartImageUpload(reader.result as string);
                                                                reader.readAsDataURL(file);
                                                            }
                                                        }} />
                                                    </label>
                                                )}
                                            </div>

                                            {showChartOverlay && !chartData && (
                                                <div className="text-xs text-white/50 italic text-center py-4">Click AUTO to generate chart from stat, or upload a chart image to recreate.</div>
                                            )}
                                            {showChartOverlay && chartData && (
                                                <div className="mt-2 space-y-4">
                                                    {!isEditingChart ? (
                                                        <div className="text-xs text-white/70 bg-[#161622] border border-white/10 rounded-lg p-3">
                                                            <span className="font-bold text-white block mb-1">
                                                                {chartType.replace(/-/g, ' ').toUpperCase()} — {chartData.title || chartData.playerName || 'Chart'}
                                                            </span>
                                                            Chart loaded. Click Auto to regenerate.
                                                            
                                                            <div className="flex gap-2 mt-3">
                                                                <button
                                                                    onClick={() => {
                                                                        setChartJsonStr(JSON.stringify({ chartType, data: chartData }, null, 2));
                                                                        setIsEditingChart(true);
                                                                    }}
                                                                    className="px-2 py-1 bg-white/10 hover:bg-white/20 rounded transition-colors text-white text-[10px] font-bold"
                                                                >
                                                                    EDIT DATA
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsChartLocked(!isChartLocked)}
                                                                    className="px-2 py-1 hover:opacity-80 rounded transition-colors text-white text-[10px] font-bold"
                                                                    style={{ background: isChartLocked ? BRAND.crimson : 'rgba(255,255,255,0.1)' }}
                                                                >
                                                                    {isChartLocked ? 'LOCKED' : 'LOCK DATA'}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-2">
                                                            <textarea
                                                                className="w-full h-48 bg-[#161622] border border-white/10 rounded-lg p-2 text-[10px] font-mono text-zinc-300 focus:outline-none"
                                                                value={chartJsonStr}
                                                                onChange={(e) => setChartJsonStr(e.target.value)}
                                                            />
                                                            <div className="flex gap-2">
                                                                <button
                                                                    onClick={() => {
                                                                        try {
                                                                            const parsed = JSON.parse(chartJsonStr);
                                                                            if (parsed.chartType) setChartType(parsed.chartType);
                                                                            if (parsed.data) setChartData(parsed.data);
                                                                            setIsEditingChart(false);
                                                                        } catch (e) {
                                                                            alert("Invalid JSON format");
                                                                        }
                                                                    }}
                                                                    className="flex-1 py-1 bg-emerald-600/50 hover:bg-emerald-600 rounded text-xs font-bold transition-colors"
                                                                >
                                                                    Save
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsEditingChart(false)}
                                                                    className="flex-1 py-1 bg-white/10 hover:bg-white/20 rounded text-xs font-bold transition-colors"
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}

                                                    <div className="space-y-3">
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Scale</span>
                                                                <span className="text-white">{chartScale}%</span>
                                                            </label>
                                                            <input
                                                                type="range" min="10" max="400" step="1"
                                                                value={chartScale}
                                                                onChange={(e) => setChartScale(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Horizontal Pan</span>
                                                                <span className="text-white">{chartPanX}px</span>
                                                            </label>
                                                            <input
                                                                type="range" min="-4000" max="4000" step="10"
                                                                value={chartPanX}
                                                                onChange={(e) => setChartPanX(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Bottom Offset</span>
                                                                <span className="text-white">{chartPanY}px</span>
                                                            </label>
                                                            <input
                                                                type="range" min="-2000" max="5000" step="10"
                                                                value={chartPanY}
                                                                onChange={(e) => setChartPanY(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}

                                    {/* DATA CHART 2 CONTROLS */}
                                    {(brand === 'wtf-x-logo.jpg' || brand === 'bets-x-logo.jpg' || brand === 'vfl-x-logo.jpg') && (
                                        <>
                                            <div className="flex items-center justify-between">
                                                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                                                    Data Chart 2
                                                    {isSearchingChart2 && <Loader2 className="animate-spin" size={14} style={{ color: BRAND.crimson }} />}
                                                </h3>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => handleChart2Build(statText, true, 'generate')}
                                                        disabled={isSearchingChart2 || !statText}
                                                        className="px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all duration-200 text-white disabled:opacity-30 flex items-center gap-1"
                                                        style={{ background: BRAND.navyDark, border: '1px solid rgba(255,255,255,0.1)' }}
                                                    >
                                                        {isSearchingChart2 ? <Loader2 className="animate-spin" size={10} /> : <Zap size={10} />}
                                                        Auto
                                                    </button>
                                                    <button
                                                        onClick={() => setShowChart2Overlay(!showChart2Overlay)}
                                                        className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase transition-all duration-200 ${
                                                            showChart2Overlay ? 'text-white' : 'text-white/40'
                                                        }`}
                                                        style={{
                                                            background: showChart2Overlay ? BRAND.crimson : BRAND.navyDark,
                                                            border: `1px solid ${showChart2Overlay ? BRAND.crimson : 'rgba(255,255,255,0.1)'}`
                                                        }}
                                                    >
                                                        {showChart2Overlay ? 'ON' : 'OFF'}
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Chart 2 Prompt */}
                                            <div className="space-y-2">
                                                <textarea
                                                    value={chart2UserPrompt}
                                                    onChange={(e) => setChart2UserPrompt(e.target.value)}
                                                    className="w-full border rounded-lg p-2 text-xs text-zinc-300 focus:outline-none resize-none h-12"
                                                    style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                                    onFocus={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                                    onBlur={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                                    placeholder="Optional: describe what chart 2 you want..."
                                                />
                                            </div>

                                            {/* Upload Chart 2 Image */}
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Upload Chart 2 Image</label>
                                                {chart2ImageUpload ? (
                                                    <div className="flex items-center gap-3 p-2 rounded-lg border" style={{ borderColor: BRAND.crimson, background: BRAND.crimson + '10' }}>
                                                        <img src={chart2ImageUpload} alt="Chart 2" className="w-12 h-12 rounded object-cover flex-shrink-0" />
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-xs font-bold text-white truncate">Chart 2 image loaded</p>
                                                            <div className="flex gap-2 mt-1">
                                                                <button
                                                                    onClick={() => {
                                                                        setChart2Type('passthrough-image');
                                                                        setChart2Data({ src: chart2ImageUpload });
                                                                        setShowChart2Overlay(true);
                                                                    }}
                                                                    className="text-[10px] font-bold px-2 py-0.5 rounded transition-colors text-white"
                                                                    style={{ background: BRAND.crimson }}
                                                                >
                                                                    USE AS-IS
                                                                </button>
                                                                <button
                                                                    onClick={() => handleChart2Build(statText, true, 'extract')}
                                                                    disabled={isSearchingChart2}
                                                                    className="text-[10px] font-bold px-2 py-0.5 rounded transition-colors"
                                                                    style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}60`, color: BRAND.navyLight }}
                                                                >
                                                                    {isSearchingChart2 ? 'EXTRACTING...' : 'EXTRACT & RECREATE'}
                                                                </button>
                                                                <button onClick={() => setChart2ImageUpload(null)} className="text-[10px] hover:text-white transition-colors" style={{ color: BRAND.navyLight }}>Clear</button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <label className="flex items-center gap-3 p-3 rounded-lg border border-dashed cursor-pointer transition-all hover:border-[#b42434]" style={{ borderColor: BRAND.navyLight + '60' }}>
                                                        <Upload size={16} style={{ color: BRAND.crimson }} className="flex-shrink-0" />
                                                        <div>
                                                            <p className="text-xs font-bold text-white">Upload a chart screenshot</p>
                                                            <p className="text-[10px]" style={{ color: BRAND.navyLight }}>AI will extract data & recreate in WTF style</p>
                                                        </div>
                                                        <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                                                            const file = e.target.files?.[0];
                                                            if (file) {
                                                                const reader = new FileReader();
                                                                reader.onloadend = () => setChart2ImageUpload(reader.result as string);
                                                                reader.readAsDataURL(file);
                                                            }
                                                        }} />
                                                    </label>
                                                )}
                                            </div>

                                            {showChart2Overlay && !chart2Data && (
                                                <div className="text-xs text-white/50 italic text-center py-4">Click AUTO to generate chart from stat, or upload a chart image to recreate.</div>
                                            )}
                                            {showChart2Overlay && chart2Data && (
                                                <div className="mt-2 space-y-4">
                                                    {!isEditingChart2 ? (
                                                        <div className="text-xs text-white/70 bg-[#161622] border border-white/10 rounded-lg p-3">
                                                            <span className="font-bold text-white block mb-1">
                                                                {chart2Type.replace(/-/g, ' ').toUpperCase()} — {chart2Data.title || chart2Data.playerName || 'Chart'}
                                                            </span>
                                                            Chart loaded. Click Auto to regenerate.
                                                            
                                                            <div className="flex gap-2 mt-3">
                                                                <button
                                                                    onClick={() => {
                                                                        setChart2JsonStr(JSON.stringify({ chartType: chart2Type, data: chart2Data }, null, 2));
                                                                        setIsEditingChart2(true);
                                                                    }}
                                                                    className="px-2 py-1 bg-white/10 hover:bg-white/20 rounded transition-colors text-white text-[10px] font-bold"
                                                                >
                                                                    EDIT DATA
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsChart2Locked(!isChart2Locked)}
                                                                    className="px-2 py-1 hover:opacity-80 rounded transition-colors text-white text-[10px] font-bold"
                                                                    style={{ background: isChart2Locked ? BRAND.crimson : 'rgba(255,255,255,0.1)' }}
                                                                >
                                                                    {isChart2Locked ? 'LOCKED' : 'LOCK DATA'}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-2">
                                                            <textarea
                                                                className="w-full h-48 bg-[#161622] border border-white/10 rounded-lg p-2 text-[10px] font-mono text-zinc-300 focus:outline-none"
                                                                value={chart2JsonStr}
                                                                onChange={(e) => setChart2JsonStr(e.target.value)}
                                                            />
                                                            <div className="flex gap-2">
                                                                <button
                                                                    onClick={() => {
                                                                        try {
                                                                            const parsed = JSON.parse(chart2JsonStr);
                                                                            if (parsed.chartType) setChart2Type(parsed.chartType);
                                                                            if (parsed.data) setChart2Data(parsed.data);
                                                                            setIsEditingChart2(false);
                                                                        } catch (e) {
                                                                            alert("Invalid JSON format");
                                                                        }
                                                                    }}
                                                                    className="flex-1 py-1 bg-emerald-600/50 hover:bg-emerald-600 rounded text-xs font-bold transition-colors"
                                                                >
                                                                    Save
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsEditingChart2(false)}
                                                                    className="flex-1 py-1 bg-white/10 hover:bg-white/20 rounded text-xs font-bold transition-colors"
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}

                                                    <div className="space-y-3">
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Scale</span>
                                                                <span className="text-white">{chart2Scale}%</span>
                                                            </label>
                                                            <input
                                                                type="range" min="10" max="400" step="1"
                                                                value={chart2Scale}
                                                                onChange={(e) => setChart2Scale(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Horizontal Pan</span>
                                                                <span className="text-white">{chart2PanX}px</span>
                                                            </label>
                                                            <input
                                                                type="range" min="-4000" max="4000" step="10"
                                                                value={chart2PanX}
                                                                onChange={(e) => setChart2PanX(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="text-[10px] uppercase font-bold text-white/40 flex justify-between">
                                                                <span>Bottom Offset</span>
                                                                <span className="text-white">{chart2PanY}px</span>
                                                            </label>
                                                            <input
                                                                type="range" min="-2000" max="5000" step="10"
                                                                value={chart2PanY}
                                                                onChange={(e) => setChart2PanY(Number(e.target.value))}
                                                                className="w-full" style={{ accentColor: BRAND.crimson }}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {currentStep === 6 && (
                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
                                <h2 className="text-lg font-bold flex items-center gap-2"><Download style={{ color: BRAND.crimson }} /> Step 5: Export</h2>
                                <p className="text-sm" style={{ color: BRAND.navyLight }}>Choose your export format below.</p>

                                <button
                                    onClick={handleExportFull}
                                    disabled={!!isExporting}
                                    className="w-full py-4 text-white font-black text-lg rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                    style={{
                                        background: BRAND.crimson,
                                        boxShadow: `0 0 40px ${BRAND.crimson}50`,
                                    }}
                                >
                                    {isExporting === 'full' ? <span className="animate-pulse">Rendering...</span> : <><Download size={24} /> FULL EXPORT</>}
                                </button>
                                <p className="text-[10px] text-center -mt-3" style={{ color: BRAND.navyLight }}>Header + stat text + photo (4000×5333)</p>

                                <button
                                    onClick={handleExportImageOnly}
                                    disabled={!!isExporting}
                                    className="w-full py-4 font-black text-lg rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50 text-white"
                                    style={{
                                        background: BRAND.navy,
                                        border: `2px solid ${BRAND.crimson}80`,
                                    }}
                                >
                                    {isExporting === 'imageOnly' ? <span className="animate-pulse">Rendering...</span> : <><Download size={24} /> NO TEXT BAR</>}
                                </button>
                                <p className="text-[10px] text-center -mt-3" style={{ color: BRAND.navyLight }}>Photo zone only — no header or stat text</p>
                            </div>
                        )}

                        {currentStep === 7 && (
                            <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                                <h2 className="text-lg font-bold flex items-center gap-2">
                                    <FileText style={{ color: BRAND.crimson }} /> WTF Video Maker
                                </h2>
                                <div className="grid grid-cols-2 gap-2">
                                    <button onClick={downloadProjectFile} disabled={!scriptResult && !scriptImages.length} className="py-1.5 rounded-lg text-[10px] font-black text-white/80 disabled:opacity-40" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}>💾 SAVE PROJECT FILE</button>
                                    <label className="py-1.5 rounded-lg text-[10px] font-black text-white/80 text-center cursor-pointer" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}>
                                        📂 LOAD PROJECT FILE
                                        <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadProjectFile(f); }} />
                                    </label>
                                </div>
                                {restoreOffer && (
                                    <div className="rounded-xl p-3 space-y-2" style={{ background: '#FFD60A18', border: '1px solid #FFD60A80' }}>
                                        <div className="text-xs font-black text-white">↩️ Restore your last video?</div>
                                        <div className="text-[10px] text-white/70">
                                            Saved {new Date(restoreOffer.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                                            {' · '}{(restoreOffer.images || []).length} photos{restoreOffer.script?.beats ? ` · ${restoreOffer.script.beats.length} lines` : ''}
                                            {restoreOffer.script?.title ? ` · “${restoreOffer.script.title}”` : ''}
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <button onClick={() => restoreProject(restoreOffer)} className="py-2 rounded-lg text-xs font-black text-white" style={{ background: BRAND.crimson }}>RESTORE</button>
                                            <button onClick={() => { clearProject(); setRestoreOffer(null); setAutosaveReady(true); }} className="py-2 rounded-lg text-xs font-black text-white/80" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}>START FRESH</button>
                                        </div>
                                    </div>
                                )}
                                <p className="text-xs" style={{ color: BRAND.navyLight }}>Paste your stat(s) and upload photos / stat screenshots. Tap any photo up top to crop/move it in frame. AI writes a direct, no-filler script for Willy T.</p>

                                {/* Image Upload */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Photos & Stat Screenshots ({scriptImages.length}/38)</label>
                                        {scriptImages.length > 0 && (
                                            <button onClick={() => { setScriptImages([]); setPhotoFraming([]); setCropIndex(null); }} className="text-[10px] hover:text-white transition-colors" style={{ color: BRAND.navyLight }}>Clear all</button>
                                        )}
                                    </div>
                                    {scriptImages.length > 0 && (
                                        <div className="grid grid-cols-5 gap-1">
                                            {scriptImages.map((img, i) => (
                                                <div key={i} className="relative group">
                                                    <img src={img} alt={`Photo ${i}`} onClick={() => setCropIndex(i)} className="w-full h-12 object-cover rounded cursor-pointer" style={{ objectPosition: `${getFraming(i).x}% ${getFraming(i).y}%` }} />
                                                    <span className="absolute bottom-0 left-0 bg-black/75 text-white text-[9px] font-bold px-1 rounded-tr">#{i}</span>
                                                    <button
                                                        onClick={() => removeScriptImage(i)}
                                                        className="absolute top-0 right-0 bg-black/70 text-white text-[10px] w-4 h-4 flex items-center justify-center rounded-bl opacity-80 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
                                                    >×</button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {scriptImages.length < 38 && (
                                        <label className="flex items-center gap-3 p-3 rounded-lg border border-dashed cursor-pointer transition-all hover:border-[#b42434]" style={{ borderColor: BRAND.navyLight + '60' }}>
                                            <Upload size={16} style={{ color: BRAND.crimson }} className="flex-shrink-0" />
                                            <div>
                                                <p className="text-xs font-bold text-white">Upload photos / stat screenshots</p>
                                                <p className="text-[10px]" style={{ color: BRAND.navyLight }}>JPG, PNG — up to 38. AI picks which photo goes where.</p>
                                            </div>
                                            <input type="file" className="hidden" accept="image/*" multiple onChange={async (e) => {
                                                const files = Array.from(e.target.files || []);
                                                const remaining = 38 - scriptImages.length;
                                                for (const file of files.slice(0, remaining)) {
                                                    const compressed = await new Promise<string>((resolve) => {
                                                        const img = new window.Image();
                                                        const url = URL.createObjectURL(file);
                                                        img.onload = () => {
                                                            const MAX = 2160; // full quality for the video (sharp first 2 seconds); the AI gets a small copy
                                                            const scale = Math.min(1, MAX / Math.max(img.width, img.height));
                                                            const canvas = document.createElement('canvas');
                                                            canvas.width = img.width * scale;
                                                            canvas.height = img.height * scale;
                                                            canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
                                                            URL.revokeObjectURL(url);
                                                            resolve(canvas.toDataURL('image/jpeg', 0.92));
                                                        };
                                                        img.src = url;
                                                    });
                                                    setScriptImages(prev => [...prev, compressed]);
                                                    setPhotoFraming(prev => [...prev, defaultFraming()]);
                                                }
                                                e.target.value = '';
                                            }} />
                                        </label>
                                    )}
                                </div>

                                {/* Stats Text */}
                                <div className="space-y-1">
                                    <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Stats / Data (text)</label>
                                    <textarea
                                        value={scriptStatsList}
                                        onChange={(e) => setScriptStatsList(e.target.value)}
                                        className="w-full h-28 border rounded-lg p-3 text-zinc-300 focus:outline-none resize-none text-xs"
                                        style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                        onFocus={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                        onBlur={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                        placeholder="Paste stats, facts, or talking points here..."
                                    />
                                </div>

                                {/* Notes */}
                                <div className="space-y-1">
                                    <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Extra Notes (optional)</label>
                                    <textarea
                                        value={scriptNotes}
                                        onChange={(e) => setScriptNotes(e.target.value)}
                                        className="w-full h-16 border rounded-lg p-3 text-zinc-300 focus:outline-none resize-none text-xs"
                                        style={{ background: BRAND.navyDark, borderColor: BRAND.navyLight + '40' }}
                                        onFocus={(e) => e.currentTarget.style.borderColor = BRAND.crimson}
                                        onBlur={(e) => e.currentTarget.style.borderColor = BRAND.navyLight + '40'}
                                        placeholder="Angle, tone, audience, specific focus..."
                                    />
                                </div>

                                {/* Video Length */}
                                <div className="space-y-1">
                                    <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Video Length</label>
                                    <select
                                        value={scriptLength}
                                        onChange={(e) => setScriptLength(e.target.value)}
                                        className="w-full rounded-lg p-2 text-xs font-bold text-white focus:outline-none"
                                        style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.crimson}80` }}
                                    >
                                        {[10, 20, 30, 40, 50, 60, 70, 80, 90, 120, 150, 180, 240, 300, 360].map((n) => {
                                            const parts = Math.ceil(n / 9); // Willy speaks ~9s per 10s part
                                            const name = n < 120 ? `${n} sec` : `${n / 60} min`;
                                            const tag = n === 60 ? ' (TikTok: lands ~1:01)' : n >= 150 ? ' (Top 10 countdown)' : '';
                                            return (
                                                <option key={n} value={`sec${n}`}>
                                                    {videoMode === 'willy' ? `${name}${tag} · ${parts} Willy part${parts > 1 ? 's' : ''} · ~$${(parts * 0.7).toFixed(2)} · ~${Math.max(1, Math.round(parts * 0.75))} min wait` : `${name}${tag}`}
                                                </option>
                                            );
                                        })}
                                    </select>
                                    {videoMode === 'willy' && <p className="text-[9px] text-white/40">Willy is made in 10-second parts (~$0.70 each), one after another. Keep the tab open while he generates. Edits after that are free.</p>}
                                </div>

                                {/* Willy clips toggle (GM, Dec 17): off by default = voice + photos/effects only */}
                                <label className="flex items-center justify-between gap-3 rounded-lg p-3 cursor-pointer" style={{ background: BRAND.navyDark, border: `1px solid ${videoMode === 'willy' ? BRAND.crimson : BRAND.navyLight + '40'}` }}>
                                    <div>
                                        <div className="text-xs font-black text-white">🎬 Generate Willy clips</div>
                                        <div className="text-[10px] text-white/50">{videoMode === 'willy' ? 'On: Willy on camera (photo / split / desk), ~$0.07 per second' : 'Off: voice + your photos and effects (pennies)'}</div>
                                    </div>
                                    <input type="checkbox" checked={videoMode === 'willy'} onChange={(e) => setVideoMode(e.target.checked ? 'willy' : 'classic')} className="w-5 h-5 accent-[#b42434]" />
                                </label>

                                {/* Voice source (Willy clips off) */}
                                {videoMode === 'classic' && (
                                    <div className="space-y-1">
                                        <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Voice</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <button
                                                onClick={() => { setOwnVoice(null); setNarration(null); }}
                                                className="rounded-lg p-2 text-center transition-all"
                                                style={{ background: !ownVoice ? BRAND.crimson : BRAND.navyDark, border: `1px solid ${!ownVoice ? BRAND.crimson : BRAND.navyLight + '40'}` }}
                                            >
                                                <div className="text-xs font-black text-white">🎙️ Willy (AI)</div>
                                                <div className="text-[9px] text-white/60">captions timed to the voice</div>
                                            </button>
                                            <label
                                                className="rounded-lg p-2 text-center transition-all cursor-pointer"
                                                style={{ background: ownVoice ? BRAND.crimson : BRAND.navyDark, border: `1px solid ${ownVoice ? BRAND.crimson : BRAND.navyLight + '40'}` }}
                                            >
                                                <div className="text-xs font-black text-white">🎤 {ownVoice ? 'My recording ✓' : 'Upload my voice'}</div>
                                                <div className="text-[9px] text-white/60 truncate">{ownVoice ? `${ownVoice.name} · ${ownVoice.duration.toFixed(1)}s · no captions` : 'mp3 / m4a / wav · no captions'}</div>
                                                <input type="file" accept="audio/*" className="hidden" onChange={(e) => {
                                                    const f = e.target.files?.[0];
                                                    e.target.value = '';
                                                    if (!f) return;
                                                    const url = URL.createObjectURL(f);
                                                    const a = document.createElement('audio');
                                                    a.preload = 'metadata';
                                                    a.onloadedmetadata = () => { setOwnVoice({ url, duration: a.duration || 0, name: f.name, blob: f }); setNarration(null); };
                                                    a.onerror = () => alert('Could not read that audio file. Try mp3, m4a or wav.');
                                                    a.src = url;
                                                }} />
                                            </label>
                                        </div>
                                    </div>
                                )}

                                {/* Willy T cameos switch (voice-only style) */}
                                {/* old frozen-Willy cameos: hidden (GM didn't like the look) */}
                                {false && videoMode === 'classic' && (<label className="flex items-center justify-between gap-3 rounded-lg p-3 cursor-pointer" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}>
                                    <div>
                                        <div className="text-xs font-black text-white">🎬 Willy T cameos</div>
                                        <div className="text-[10px] text-white/50">{includeWilly ? 'Script cuts to Willy at his desk 1-2 times' : 'Off: Willy is voice only, no cuts to him'}</div>
                                    </div>
                                    <input type="checkbox" checked={includeWilly} onChange={(e) => setIncludeWilly(e.target.checked)} className="w-5 h-5 accent-[#b42434]" />
                                </label>)}

                                {/* Generate Button */}
                                <button
                                    onClick={async () => {
                                        if (!scriptStatsList && scriptImages.length === 0) return;
                                        setNarration(null);
                                        setWillyResult(null);
                                        setIsGeneratingScript(true);
                                        setScriptError('');
                                        setScriptResult(null);
                                        setShowFullScript(false);
                                        try {
                                            // Browser calls Gemini directly: long scripts take longer than Vercel's 60s limit.
                                            const data = await writeScript({
                                                statsList: scriptStatsList,
                                                images: await Promise.all(scriptImages.map(shrinkForAI)), // small copies: the AI only reads them
                                                additionalNotes: scriptNotes,
                                                length: scriptLength,
                                                willy: videoMode === 'classic' && includeWilly,
                                                mode: videoMode,
                                            }, process.env.NEXT_PUBLIC_GEMINI_API_KEY || '');
                                            if (data.script) setScriptResult(videoMode === 'classic' && includeWilly ? ensureWilly(data.script) : videoMode === 'willy' ? fixBreakLayouts(data.script) : data.script);
                                            else setScriptError(data.error || 'Script generation failed');
                                        } catch (e: any) {
                                            setScriptError(e.message || 'Network error');
                                        } finally {
                                            setIsGeneratingScript(false);
                                        }
                                    }}
                                    disabled={isGeneratingScript || (!scriptStatsList && scriptImages.length === 0)}
                                    className="w-full py-3 text-white font-black text-sm rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-40"
                                    style={{ background: BRAND.crimson, boxShadow: `0 0 30px ${BRAND.crimson}40` }}
                                >
                                    {isGeneratingScript ? <><Loader2 className="animate-spin" size={16} /> WRITING SCRIPT...</> : <><FileText size={16} /> GENERATE SCRIPT</>}
                                </button>

                                {scriptError && <p className="text-xs text-red-400 bg-red-900/20 rounded-lg p-3">{scriptError}</p>}

                                {/* Script Result */}
                                {scriptResult && (
                                    <div className="space-y-4">
                                        {/* Header */}
                                        <div className="rounded-xl p-4 space-y-1" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.crimson}40` }}>
                                            {scriptResult.hookText && (
                                                <div className="rounded-lg p-3 mb-2" style={{ background: '#FFD60A18', border: '1px solid #FFD60A55' }}>
                                                    <div className="text-[9px] font-black tracking-wider" style={{ color: '#FFD60A' }}>SUGGESTED ON-SCREEN HOOK (add when posting){scriptResult.hookStyle ? ` · ${scriptResult.hookStyle}` : ''}</div>
                                                    <div className="text-lg font-black text-white leading-tight">{scriptResult.hookText}</div>
                                                </div>
                                            )}
                                            <h3 className="font-black text-white text-base">{scriptResult.title}</h3>
                                            <p className="text-xs" style={{ color: BRAND.navyLight }}>{scriptResult.topic}</p>
                                            <div className="flex flex-wrap gap-2 pt-1">
                                                <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded" style={{ background: BRAND.crimson + '30', color: BRAND.crimson }}>
                                                    ~{Math.round((scriptResult.beats || []).reduce((n: number, b: any) => n + String(b.line || '').split(/\s+/).filter(Boolean).length, 0) / 145 * 60)}s · {scriptResult.beats?.length || 0} beats
                                                </span>
                                            </div>
                                        </div>

                                        {/* Beats */}
                                        <div className="space-y-2">
                                            {scriptResult.beats?.map((b: any) => (
                                                <React.Fragment key={b.id}>
                                                <div className="rounded-xl p-3 space-y-1" style={{ background: BRAND.navy, border: '1px solid rgba(255,255,255,0.07)' }}>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-[10px] font-black uppercase tracking-wider" style={{ color: BRAND.crimson }}>{b.id}. {b.section}</span>
                                                        <span className="flex items-center gap-1.5">
                                                            <label className="flex items-center gap-1 text-[10px] font-black text-white/70 cursor-pointer" title="Show captions for this box">
                                                                <input type="checkbox" checked={b.captions !== false} onChange={(e) => updateBeat(b.id, { captions: e.target.checked })} /> CC
                                                            </label>
                                                            <button onClick={() => addBeatAfter(b.id)} className="text-[10px] font-black text-white/80 px-1.5 py-0.5 rounded" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }} title="Add a box below">+ BOX</button>
                                                            <button onClick={() => { if (confirm('Remove this box?')) removeBeat(b.id); }} className="text-[10px] font-black text-white/80 px-1.5 py-0.5 rounded" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }} title="Remove this box">✕</button>
                                                        </span>
                                                    </div>
                                                    <div className="text-[9px] text-white/40 font-mono -mt-0.5">
                                                        {VISUAL_LABELS[b.visual] || b.visual}{b.photo !== null && b.photo !== undefined ? ` · photo ${b.photo}` : ''}{b.captions === false ? ' · captions off' : ''}
                                                    </div>
                                                    <textarea
                                                        value={b.line || ''}
                                                        onChange={(e) => editLine(b.id, e.target.value)}
                                                        rows={2}
                                                        className="w-full rounded-lg p-2 text-sm text-white leading-snug focus:outline-none resize-y"
                                                        style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}
                                                    />
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[10px] font-black shrink-0" style={{ color: '#FFD60A' }}>YELLOW:</span>
                                                        <input
                                                            key={`${b.id}-${(b.emphasis || []).join('|')}`}
                                                            defaultValue={(b.emphasis || []).join(', ')}
                                                            onBlur={(e) => updateBeat(b.id, { emphasis: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })}
                                                            placeholder="words that flash yellow, comma separated"
                                                            className="flex-1 rounded px-2 py-1 text-[11px] text-white focus:outline-none"
                                                            style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}
                                                        />
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                                        <select
                                                            value={b.visual || 'photo_callout'}
                                                            onChange={(e) => setBeatVisual(b.id, e.target.value)}
                                                            className="rounded px-1 py-0.5 text-[10px] text-white focus:outline-none"
                                                            style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}
                                                        >
                                                            {Object.keys(VISUAL_LABELS).map((k) => <option key={k} value={k}>{VISUAL_LABELS[k]}</option>)}
                                                        </select>
                                                        <select
                                                            value={b.photo === null || b.photo === undefined ? '' : String(b.photo)}
                                                            onChange={(e) => updateBeat(b.id, { photo: e.target.value === '' ? null : Number(e.target.value) })}
                                                            className="rounded px-1 py-0.5 text-[10px] text-white focus:outline-none"
                                                            style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}
                                                        >
                                                            <option value="">No photo</option>
                                                            {scriptImages.map((_, i) => <option key={i} value={String(i)}>Photo {i}</option>)}
                                                        </select>
                                                        {videoMode === 'willy' ? (
                                                            <>
                                                                <select
                                                                    value={b.layout || 'photo'}
                                                                    onChange={(e) => updateBeat(b.id, { layout: e.target.value })}
                                                                    className="rounded px-1 py-0.5 text-[10px] text-white focus:outline-none"
                                                                    style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.crimson}80` }}
                                                                >
                                                                    <option value="photo">🖼️ Photo full</option>
                                                                    <option value="split">⬓ Split</option>
                                                                    <option value="willy">🎬 Willy full</option>
                                                                </select>
                                                                <select
                                                                    value={b.transition || ''}
                                                                    onChange={(e) => updateBeat(b.id, { transition: e.target.value || null })}
                                                                    className="rounded px-1 py-0.5 text-[10px] text-white focus:outline-none"
                                                                    style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}
                                                                >
                                                                    <option value="">Auto transition</option>
                                                                    <option value="cut">✂️ Cut</option>
                                                                    <option value="zoom">🔍 Zoom</option>
                                                                    <option value="whip">💨 Whip</option>
                                                                </select>
                                                            </>
                                                        ) : (<>
                                                        <label className="flex items-center gap-1 text-[10px] font-bold text-white/70">
                                                            <input type="checkbox" checked={!!b.willyAfter} onChange={(e) => updateBeat(b.id, { willyAfter: e.target.checked })} />
                                                            🎬 Willy on screen
                                                        </label>
                                                        {b.willyAfter && (
                                                            <select
                                                                value={b.willyMood || ''}
                                                                onChange={(e) => updateBeat(b.id, { willyMood: e.target.value || null })}
                                                                className="rounded px-1 py-0.5 text-[10px] text-white focus:outline-none"
                                                                style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}
                                                            >
                                                                <option value="">Auto face</option>
                                                                <option value="shocked">😱 WTF Shock</option>
                                                                <option value="mindblown">🤯 Mind-Blown</option>
                                                                <option value="skeptical">🤷 Shrug</option>
                                                                <option value="leanin">👀 Lean-In</option>
                                                                <option value="point">☝️ Point</option>
                                                                <option value="explain">🙌 Explain</option>
                                                                <option value="count">🔢 Count 1-2-3</option>
                                                                <option value="notes">📄 Desk Notes</option>
                                                                <option value="laugh">😂 Laugh</option>
                                                                <option value="smug">😏 Smug</option>
                                                                <option value="sideeye">🙄 Side-eye</option>
                                                                <option value="neutral">😐 Neutral</option>
                                                            </select>
                                                        )}
                                                        </>)}
                                                    </div>
                                                </div>
                                                {willyBreaks.has(b.id) && (
                                                    <div className="flex items-center gap-2 py-0.5">
                                                        <div className="flex-1 h-px bg-yellow-300/40" />
                                                        <span className="text-[9px] font-black text-yellow-300/90 tracking-wider">✂ WILLY CLIP {willyBreaks.get(b.id)} ENDS · keep Willy off screen on one side</span>
                                                        <div className="flex-1 h-px bg-yellow-300/40" />
                                                    </div>
                                                )}
                                                </React.Fragment>
                                            ))}
                                        </div>

                                        {/* Export Actions — always visible */}
                                        <div className="grid grid-cols-2 gap-2">
                                            <button
                                                onClick={() => navigator.clipboard.writeText(scriptToText(scriptResult))}
                                                className="py-2.5 rounded-xl text-xs font-black transition-all text-white"
                                                style={{ background: BRAND.crimson }}
                                            >
                                                COPY ALL
                                            </button>
                                            <button
                                                onClick={() => downloadBlob(new Blob([scriptToText(scriptResult)], { type: 'text/plain' }), `wtf_script_${slug(scriptResult.title)}.txt`)}
                                                className="py-2.5 rounded-xl text-xs font-black transition-all"
                                                style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40`, color: BRAND.navyLight }}
                                            >
                                                EXPORT TXT
                                            </button>
                                        </div>

                                        {videoMode === 'classic' && (<>
                                        {/* Willy T Voice */}
                                        <div className="rounded-xl p-3 space-y-2" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.crimson}40` }}>
                                            <label className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Narrator Voice</label>
                                            <div className="grid grid-cols-2 gap-2">
                                                <select
                                                    value={willyVoice}
                                                    onChange={(e) => setWillyVoice(e.target.value)}
                                                    className="w-full rounded-lg p-2 text-xs text-white focus:outline-none"
                                                    style={{ background: BRAND.navy, border: `1px solid ${BRAND.navyLight}40` }}
                                                >
                                                    {VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                                                </select>
                                                <button
                                                    onClick={async () => {
                                                        // sample = the first line only (a fraction of a cent); each voice's sample is kept, so replays are free
                                                        const sample = String((scriptResult.beats || []).find((b: any) => String(b?.line || '').trim())?.line || '').trim() || String(scriptResult.fullScript || '').split(/\s+/).slice(0, 20).join(' ');
                                                        if (!sample) return;
                                                        const sKey = `${willyVoice}|${sample}`;
                                                        const cached = voiceSamples.current.get(sKey);
                                                        if (cached) { new Audio(cached).play(); return; }
                                                        setIsTestingVoice(true);
                                                        try {
                                                            const r = await narrateChunks([sample], false);
                                                            const url = URL.createObjectURL(r.blob);
                                                            voiceSamples.current.set(sKey, url);
                                                            new Audio(url).play();
                                                        } catch (e: any) {
                                                            alert('Voice test failed: ' + (e.message || e));
                                                        } finally {
                                                            setIsTestingVoice(false);
                                                        }
                                                    }}
                                                    disabled={isTestingVoice || isGeneratingAudio}
                                                    className="rounded-lg text-xs font-black text-white flex items-center justify-center gap-1 disabled:opacity-50"
                                                    style={{ background: BRAND.navy, border: `1px solid ${BRAND.navyLight}60` }}
                                                >
                                                    {isTestingVoice ? <><Loader2 className="animate-spin" size={12} /> TESTING...</> : <>▶ SAMPLE</>}
                                                </button>
                                            </div>
                                            <p className="text-[10px] text-white/40">Test plays the first few lines only (cheap). Pick a voice, then export.</p>
                                        </div>

                                        {/* Audio Narration Export (chunked, with caption timings) */}
                                        <button
                                            onClick={async () => {
                                                if (!(scriptResult.beats || []).length) return;
                                                setIsGeneratingAudio(true);
                                                try {
                                                    const r = await narrateBeats(scriptResult.beats, (i, n) => setAudioProgress(`VOICING ${i}/${n}...`), (s) => setAudioProgress(s));
                                                    setNarration({ captions: r.captions, duration: r.duration, timingSource: r.timingSource, audioUrl: URL.createObjectURL(r.blob), beatTimes: r.beatTimes, mouth: r.mouth });
                                                    downloadBlob(r.blob, `wtf_willy_${slug(scriptResult.title)}.wav`);
                                                } catch (e: any) {
                                                    alert('Audio export failed: ' + (e.message || e));
                                                } finally {
                                                    setIsGeneratingAudio(false);
                                                    setAudioProgress('');
                                                }
                                            }}
                                            disabled={isGeneratingAudio || isTestingVoice}
                                            className="w-full py-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                            style={{ background: 'linear-gradient(135deg, #1a1a2e 0%, #2d2d54 100%)', border: `1px solid ${BRAND.crimson}60`, color: 'white' }}
                                        >
                                            {isGeneratingAudio
                                                ? <><Loader2 className="animate-spin" size={14} /> {audioProgress || 'GENERATING AUDIO...'}</>
                                                : <>🎙️ EXPORT WILLY T AUDIO (WAV)</>}
                                        </button>

                                        {narration && (
                                            <button
                                                onClick={() => downloadBlob(new Blob([JSON.stringify({ title: scriptResult.title, voice: willyVoice, ...narration }, null, 2)], { type: 'application/json' }), `wtf_captions_${slug(scriptResult.title)}.json`)}
                                                className="w-full py-2 rounded-xl text-[11px] font-bold transition-all"
                                                style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}30`, color: BRAND.navyLight }}
                                            >
                                                EXPORT CAPTION TIMINGS ({narration.captions.length} chunks · {narration.duration.toFixed(1)}s · {narration.timingSource})
                                            </button>
                                        )}
                                        </>)}

                                        {/* Make Video (voices the script first if needed) */}
                                        <button
                                            onClick={async () => {
                                                if (videoMode === 'willy') {
                                                    if (willyResult) { setShowVideo(true); return; }
                                                    if (!willyLines().length) return;
                                                    setIsGeneratingAudio(true);
                                                    try {
                                                        const r = await makeWillyTrack(willyLines(), { onProgress: (m) => setAudioProgress(m) });
                                                        setWillyResult(r);
                                                        setShowVideo(true);
                                                    } catch (e: any) {
                                                        alert('Willy video failed: ' + (e.message || e));
                                                    } finally {
                                                        setIsGeneratingAudio(false);
                                                        setAudioProgress('');
                                                    }
                                                    return;
                                                }
                                                if (ownVoice) {
                                                    // GM's own recording: lines spread across it by word count, no captions (added later by the GM)
                                                    const lines = (scriptResult.beats || []).map((b: any) => String(b?.line || '').trim()).filter(Boolean);
                                                    const w = lines.map((l: string) => Math.max(1, l.split(/\s+/).length));
                                                    const tot = w.reduce((x: number, y: number) => x + y, 0) || 1;
                                                    let t = 0;
                                                    const beatTimes = w.map((x: number) => { const st = t; t += (x / tot) * ownVoice.duration; return { start: +st.toFixed(3), end: +t.toFixed(3) }; });
                                                    setNarration({ captions: [], duration: ownVoice.duration, timingSource: 'own voice', audioUrl: ownVoice.url, beatTimes });
                                                    setShowVideo(true);
                                                    return;
                                                }
                                                if (narration?.audioUrl) { setShowVideo(true); return; }
                                                if (!(scriptResult.beats || []).length) return;
                                                setIsGeneratingAudio(true);
                                                try {
                                                    const r = await narrateBeats(scriptResult.beats, (i, n) => setAudioProgress(`VOICING ${i}/${n}...`), (s) => setAudioProgress(s));
                                                    setNarration({ captions: r.captions, duration: r.duration, timingSource: r.timingSource, audioUrl: URL.createObjectURL(r.blob), beatTimes: r.beatTimes, mouth: r.mouth });
                                                    setShowVideo(true);
                                                } catch (e: any) {
                                                    alert('Make video failed: ' + (e.message || e));
                                                } finally {
                                                    setIsGeneratingAudio(false);
                                                    setAudioProgress('');
                                                }
                                            }}
                                            disabled={isGeneratingAudio || isTestingVoice || !(scriptResult.beats || []).length}
                                            className="w-full py-3 rounded-xl text-sm font-black text-white transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                            style={{ background: BRAND.crimson, boxShadow: `0 0 30px ${BRAND.crimson}40` }}
                                        >
                                            {isGeneratingAudio ? <><Loader2 className="animate-spin" size={14} /> {audioProgress || 'WORKING...'}</> : <>🎬 MAKE VIDEO</>}
                                        </button>

                                        {/* Full Script Toggle */}
                                        <div className="space-y-2">
                                            <button
                                                onClick={() => setShowFullScript(v => !v)}
                                                className="w-full py-2 rounded-xl text-xs font-bold transition-all"
                                                style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}30`, color: BRAND.navyLight }}
                                            >
                                                {showFullScript ? 'Hide Full Script' : 'Show Full Read-Aloud Script'}
                                            </button>
                                            {showFullScript && scriptResult.fullScript && (
                                                <div className="rounded-xl p-4" style={{ background: '#0d0d18', border: '1px solid rgba(255,255,255,0.06)' }}>
                                                    <p className="text-sm text-white/90 leading-relaxed whitespace-pre-wrap">{scriptResult.fullScript}</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}



                    </div>
                </div>
            </div>

            {/* PHOTO CROP / POSITION MODAL (Video Maker) */}
            {cropIndex !== null && scriptImages[cropIndex] && (() => {
                const fr = getFraming(cropIndex);
                return (
                    <div className="fixed inset-0 z-[110] bg-black/90 flex items-center justify-center p-4" onClick={() => setCropIndex(null)}>
                        <div className="w-full max-w-sm rounded-2xl p-4 space-y-3" style={{ background: BRAND.navy, border: `1px solid ${BRAND.navyLight}50` }} onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-white uppercase tracking-wider">Crop Photo #{cropIndex} (9:16 Frame)</span>
                                <button onClick={() => setCropIndex(null)} className="text-xs font-black text-white px-3 py-1 rounded" style={{ background: BRAND.crimson }}>DONE</button>
                            </div>
                            <div
                                className="mx-auto overflow-hidden rounded-xl bg-black relative touch-none select-none cursor-move"
                                style={{ width: 216, height: 384, border: `2px solid ${BRAND.crimson}` }}
                                onPointerDown={(e) => {
                                    const startX = e.clientX;
                                    const startY = e.clientY;
                                    const origX = fr.x;
                                    const origY = fr.y;
                                    const move = (ev: PointerEvent) => {
                                        const nx = Math.max(0, Math.min(100, Math.round(origX - (ev.clientX - startX) * 0.45)));
                                        const ny = Math.max(0, Math.min(100, Math.round(origY - (ev.clientY - startY) * 0.45)));
                                        setFramingAt(cropIndex, { x: nx, y: ny });
                                    };
                                    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
                                    window.addEventListener('pointermove', move);
                                    window.addEventListener('pointerup', up);
                                }}
                            >
                                <img
                                    src={scriptImages[cropIndex]}
                                    alt={`Crop ${cropIndex}`}
                                    draggable={false}
                                    className="w-full h-full object-cover pointer-events-none"
                                    style={{ objectPosition: `${fr.x}% ${fr.y}%`, transform: `scale(${fr.zoom})`, transformOrigin: `${fr.x}% ${fr.y}%` }}
                                />
                                <div className="absolute bottom-2 inset-x-0 text-center text-[10px] font-bold text-white/80 drop-shadow pointer-events-none">Drag photo or use sliders below</div>
                            </div>
                            <div className="space-y-2 text-[11px]">
                                <div className="flex items-center gap-2">
                                    <span className="w-12 text-white/70 font-bold">Left/Right</span>
                                    <input type="range" min={0} max={100} value={fr.x} onChange={(e) => setFramingAt(cropIndex, { x: Number(e.target.value) })} className="flex-1 accent-[#b42434]" />
                                    <span className="w-9 text-right text-white/60">{fr.x}%</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="w-12 text-white/70 font-bold">Top/Bot</span>
                                    <input type="range" min={0} max={100} value={fr.y} onChange={(e) => setFramingAt(cropIndex, { y: Number(e.target.value) })} className="flex-1 accent-[#b42434]" />
                                    <span className="w-9 text-right text-white/60">{fr.y}%</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="w-12 text-white/70 font-bold">Zoom</span>
                                    <input type="range" min={1} max={2.5} step={0.05} value={fr.zoom} onChange={(e) => setFramingAt(cropIndex, { zoom: Number(e.target.value) })} className="flex-1 accent-[#b42434]" />
                                    <span className="w-9 text-right text-white/60">{fr.zoom.toFixed(1)}x</span>
                                </div>
                            </div>
                            <label className="flex items-center justify-between gap-2 rounded-lg p-2 cursor-pointer text-[11px]" style={{ background: BRAND.navyDark }}>
                                <span className="font-black text-white">↕ Tallify <span className="font-normal text-white/60">whole photo moved up, blurred copy behind</span></span>
                                <input type="checkbox" checked={!!fr.tall} onChange={(e) => setFramingAt(cropIndex, { tall: e.target.checked })} className="w-4 h-4 accent-[#b42434]" />
                            </label>
                            <div className="grid grid-cols-4 gap-1.5 pt-1 text-[10px] font-bold">
                                <button onClick={() => setFramingAt(cropIndex, { x: 50, y: 0, zoom: 1 })} className="py-1.5 rounded text-white" style={{ background: BRAND.navyDark }}>Top (default)</button>
                                <button onClick={() => setFramingAt(cropIndex, { x: 50, y: 50 })} className="py-1.5 rounded text-white/80" style={{ background: BRAND.navyDark }}>Center</button>
                                <button onClick={() => setFramingAt(cropIndex, { x: 50, y: 100 })} className="py-1.5 rounded text-white/80" style={{ background: BRAND.navyDark }}>Bottom</button>
                                <button onClick={() => setFramingAt(cropIndex, { x: 50, y: 0, zoom: 1 })} className="py-1.5 rounded text-white/80" style={{ background: BRAND.navyDark }}>Reset</button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* WILLY T VIDEO PREVIEW (modal) */}
            {showVideo && scriptResult && (videoMode === 'willy' ? !!willyResult : !!narration?.audioUrl) && (
                <div className="fixed inset-0 z-[100] bg-black/90 flex items-start justify-center p-4 overflow-y-auto" onClick={() => { if (exportPct === null) setShowVideo(false); }}>
                    <div className="my-auto py-2" style={{ width: 'min(400px, calc(68vh * 9 / 16))' }} onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-black text-white tracking-wider">WILLY T VIDEO PREVIEW</span>
                            <button onClick={() => setShowVideo(false)} className="text-white text-xs font-black px-3 py-1 rounded" style={{ background: BRAND.crimson }}>CLOSE</button>
                        </div>
                        {(() => {
                            const v = buildProps();
                            return <VideoPreview props={v.props} durationInFrames={v.durationInFrames} />;
                        })()}
                        <button
                            onClick={async () => {
                                setExportPct(0);
                                try {
                                    const v = buildProps();
                                    // Clean export: built frame by frame from the same composition as the preview (no screen recording).
                                    const { exportMp4Clean } = await import('@/components/video/exportClean');
                                    const r = await exportMp4Clean(v.props, v.durationInFrames, (p) => setExportPct(Math.round(p * 100)));
                                    const name = `wtf_${slug(scriptResult.title)}.${r.ext}`;
                                    const nav: any = navigator;
                                    const file = new File([r.blob], name, { type: r.blob.type });
                                    let shared = false;
                                    if (/iPhone|iPad|Android/i.test(navigator.userAgent) && nav.canShare && nav.canShare({ files: [file] })) {
                                        try { await nav.share({ files: [file], title: name }); shared = true; } catch { shared = false; }
                                    }
                                    if (!shared) downloadBlob(r.blob, name);
                                } catch (e: any) {
                                    alert('MP4 export failed: ' + (e.message || e) + '\n\nUse Chrome (or Safari 26+). Tell Claude this exact message.');
                                } finally {
                                    setExportPct(null);
                                }
                            }}
                            disabled={exportPct !== null}
                            className="w-full mt-3 py-3 rounded-xl text-sm font-black text-white flex items-center justify-center gap-2 disabled:opacity-80"
                            style={{ background: BRAND.crimson, boxShadow: `0 0 30px ${BRAND.crimson}40` }}
                        >
                            {exportPct !== null ? <><Loader2 className="animate-spin" size={14} /> BUILDING MP4 {exportPct}%: KEEP THIS TAB OPEN</> : <>⬇️ EXPORT MP4</>}
                        </button>
                        <button
                            onClick={async () => {
                                // Backup: old real-time recorder (can freeze/drop frames). Kept until the clean export is proven.
                                const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
                                const actx = new AC();
                                actx.resume().catch(() => undefined);
                                setExportPct(0);
                                try {
                                    const v = buildProps();
                                    const { exportMp4 } = await import('@/components/video/exportMp4');
                                    const r = await exportMp4(v.props, v.durationInFrames, (p) => setExportPct(Math.round(p * 100)), actx);
                                    downloadBlob(r.blob, `wtf_${slug(scriptResult.title)}_backup.${r.ext}`);
                                } catch (e: any) {
                                    actx.close().catch(() => undefined);
                                    alert('Backup export failed: ' + (e.message || e));
                                } finally {
                                    setExportPct(null);
                                }
                            }}
                            disabled={exportPct !== null}
                            className="w-full mt-1 text-[10px] text-white/40 underline disabled:opacity-50"
                        >
                            backup export (old real-time recorder)
                        </button>
                        <p className="text-[10px] text-white/50 mt-2 text-center">Change photos / layout / transition on each beat, then reopen: free, Willy is not regenerated. The MP4 is built frame by frame (a 60s video takes ~1-3 min).</p>
                        {videoMode === 'classic' && narration && !ownVoice && (
                            <p className="text-[10px] text-center mt-1" style={{ color: narration.timingSource.startsWith('exact') ? '#86efac' : '#FFD60A' }}>Captions: {narration.timingSource}</p>
                        )}
                        {videoMode === 'willy' && willyResult && (
                            <div className="mt-3 rounded-xl p-2 space-y-1" style={{ background: BRAND.navyDark, border: `1px solid ${BRAND.navyLight}40` }}>
                                <div className="text-[10px] font-black text-white/60 tracking-wider">WILLY PARTS (redo one if he misreads a word, ~$0.70 each)</div>
                                {willyResult.chunks.map((c) => (
                                    <div key={c.idx} className="flex items-center gap-2">
                                        <span className="flex-1 text-[10px] text-white/80 truncate">{c.idx + 1}. {c.text}</span>
                                        <button
                                            onClick={() => redoWilly(c.idx)}
                                            disabled={!!willyBusy || exportPct !== null}
                                            className="text-[10px] font-black text-white px-2 py-0.5 rounded disabled:opacity-50"
                                            style={{ background: BRAND.crimson }}
                                        >REDO</button>
                                    </div>
                                ))}
                                {willyBusy && <div className="text-[10px] text-yellow-300 flex items-center gap-1"><Loader2 className="animate-spin" size={10} /> {willyBusy}</div>}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* MAIN STAGE PREVIEW — fixed 50vh on mobile, flex-1 on desktop */}
            <div
                className="w-full h-[50vh] md:h-screen md:flex-1 relative flex items-center justify-center order-1 md:order-2 shrink-0 overflow-hidden"
                style={{ background: `linear-gradient(135deg, ${BRAND.navyDark} 0%, #1a1a2e 100%)` }}
            >
                {currentStep === 7 ? (
                    <div className="w-full h-full pt-24 md:pt-8 px-4 pb-4 overflow-y-auto flex flex-col">
                        <div className="flex items-center justify-between mb-3 shrink-0">
                            <div>
                                <h3 className="text-sm font-black uppercase tracking-wider text-white">Uploaded Photos ({scriptImages.length}/38)</h3>
                                <p className="text-[11px]" style={{ color: BRAND.navyLight }}>Match each # to the beats below · Tap a photo to crop or move it</p>
                            </div>
                            {scriptImages.length < 38 && (
                                <label className="px-3 py-1.5 rounded-lg text-xs font-black text-white cursor-pointer shrink-0" style={{ background: BRAND.crimson }}>
                                    + ADD PHOTOS
                                    <input type="file" className="hidden" accept="image/*" multiple onChange={async (e) => {
                                        const files = Array.from(e.target.files || []);
                                        const remaining = 38 - scriptImages.length;
                                        for (const file of files.slice(0, remaining)) {
                                            const compressed = await new Promise<string>((resolve) => {
                                                const img = new window.Image();
                                                const url = URL.createObjectURL(file);
                                                img.onload = () => {
                                                    const MAX = 2160; // full quality for the video (sharp first 2 seconds); the AI gets a small copy
                                                    const scale = Math.min(1, MAX / Math.max(img.width, img.height));
                                                    const canvas = document.createElement('canvas');
                                                    canvas.width = img.width * scale;
                                                    canvas.height = img.height * scale;
                                                    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
                                                    URL.revokeObjectURL(url);
                                                    resolve(canvas.toDataURL('image/jpeg', 0.92));
                                                };
                                                img.src = url;
                                            });
                                            setScriptImages(prev => [...prev, compressed]);
                                            setPhotoFraming(prev => [...prev, defaultFraming()]);
                                        }
                                        e.target.value = '';
                                    }} />
                                </label>
                            )}
                        </div>
                        {scriptImages.length === 0 ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-center border-2 border-dashed rounded-2xl p-6" style={{ borderColor: BRAND.navyLight + '40' }}>
                                <ImageIcon size={32} className="mb-2 opacity-50" style={{ color: BRAND.crimson }} />
                                <p className="text-sm font-bold text-white/80">No photos uploaded yet</p>
                                <p className="text-xs mt-1" style={{ color: BRAND.navyLight }}>Tap + ADD PHOTOS above (or upload below). Each photo stays pinned here with its # so you don&apos;t have to scroll up on iPhone.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-3 lg:grid-cols-4 gap-3 pb-4">
                                {scriptImages.map((img, i) => {
                                    const fr = getFraming(i);
                                    return (
                                        <div key={i} className="rounded-xl overflow-hidden bg-black/50 border border-white/10 flex flex-col">
                                            <div className="relative w-full aspect-[9/16] bg-black overflow-hidden cursor-pointer" onClick={() => setCropIndex(i)}>
                                                {fr.tall ? (
                                                    <>
                                                        <img src={img} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ filter: 'blur(10px) brightness(0.45)', transform: 'scale(1.15)' }} />
                                                        <img src={img} alt={`Photo ${i}`} className="absolute left-0 right-0 w-full object-contain" style={{ top: `${(200 / 1920) * 100}%`, height: `${(960 / 1920) * 100}%`, objectPosition: '50% 0%' }} />
                                                    </>
                                                ) : (
                                                <img
                                                    src={img}
                                                    alt={`Photo ${i}`}
                                                    className="w-full h-full object-cover"
                                                    style={{ objectPosition: `${fr.x}% ${fr.y}%`, transform: fr.zoom !== 1 ? `scale(${fr.zoom})` : undefined, transformOrigin: `${fr.x}% ${fr.y}%` }}
                                                />
                                                )}
                                                <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md text-xs font-black text-white shadow" style={{ background: BRAND.crimson }}>
                                                    #{i}
                                                </span>
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); removeScriptImage(i); }}
                                                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 text-white text-xs font-bold flex items-center justify-center"
                                                    title="Remove photo"
                                                >×</button>
                                                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white/90 text-[10px] font-bold">
                                                    Crop
                                                </span>
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); setFramingAt(i, { tall: !fr.tall }); }}
                                                    className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-black"
                                                    style={{ background: fr.tall ? '#FFD60A' : 'rgba(0,0,0,0.75)', color: fr.tall ? '#000' : 'rgba(255,255,255,0.9)' }}
                                                    title="Tallify: whole photo moved up, blurred copy behind (9:16 friendly)"
                                                >↕ TALLIFY{fr.tall ? ' ON' : ''}</button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    <>
                        {/* Render-ready hidden target (Perfect for html2canvas) */}
                        <GraphicTemplate containerRef={exportRef} imageRef={imageOnlyRef} isHidden={true} />

                        {/* Canvas visual view — overflow-hidden wrapper prevents 4000px layout bleed */}
                        <div
                            style={{
                                width: `${4000 * previewScale}px`,
                                height: `${5333 * previewScale}px`,
                                overflow: 'hidden',
                                position: 'relative',
                                flexShrink: 0,
                            }}
                        >
                            <GraphicTemplate />
                        </div>
                    </>
                )}
            </div>

        </div>
    );
}
