import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Willy T voice: Gemini 3.8 Flash TTS, prebuilt voice Charon (GM pick, Dec 12).
// 3.8 reads the text field word-for-word, so delivery directions go in speechMetadata.style (never in the text).
// Called over REST because the SDK may drop the speechMetadata field.
const TTS_MODEL = "gemini-3.8-flash-tts";
// GM (Dec 19): Gemini prebuilt voices in 3 proven sports-stats styles. Each voice gets its own delivery direction.
const WILLY_STYLE =
    "Willy T: deep, warm, raspy baritone, big middle-aged Black man from Atlanta. Laid-back, confident, dry humor, " +
    "amused by how crazy the stat is. Talks like a real person telling a friend, natural rises and falls. Quick TikTok pace.";
const ANCHOR = "Confident sports-TV anchor reading a wild stat: clear, authoritative, energetic, punchy emphasis on the numbers. Natural rises and falls, quick TikTok pace.";
const GEEK = "Sports-stats fan telling a friend an unbelievable stat: fast, conversational, genuinely amazed, clear on every number. Natural, human, quick TikTok pace.";
const DOC = "Calm documentary narrator revealing a shocking stat: low, measured, smooth, a hint of suspense before the big number. Natural, human, steady pace.";
const VOICE_STYLES: Record<string, string> = {
    Charon: WILLY_STYLE,
    Orus: ANCHOR,
    Alnilam: ANCHOR,
    Puck: GEEK,
    Achird: GEEK,
    Zubenelgenubi: GEEK,
    Gacrux: DOC,
    Algenib: DOC,
};
const VOICES = Object.keys(VOICE_STYLES);

const SAMPLE_RATE = 24000; // Gemini TTS returns raw 24kHz 16-bit mono PCM

function wavHeader(pcmBytes: number): Buffer {
    const buf = Buffer.alloc(44);
    buf.write("RIFF", 0);
    buf.writeUInt32LE(36 + pcmBytes, 4);
    buf.write("WAVE", 8);
    buf.write("fmt ", 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(SAMPLE_RATE, 24);
    buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write("data", 36);
    buf.writeUInt32LE(pcmBytes, 40);
    return buf;
}

type Caption = { text: string; start: number; end: number };

// Fallback: spread 1-3 word chunks across the audio by word length.
function estimateCaptions(text: string, duration: number): Caption[] {
    const words = text.split(/\s+/).filter(Boolean);
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += 3) chunks.push(words.slice(i, i + 3).join(" "));
    const weights = chunks.map((c) => c.replace(/[^a-z0-9]/gi, "").length + 2);
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let t = 0;
    return chunks.map((c, i) => {
        const d = (weights[i] / total) * duration;
        const cap = { text: c, start: +t.toFixed(2), end: +(t + d).toFixed(2) };
        t += d;
        return cap;
    });
}

export async function POST(req: Request) {
    const key = process.env.NEXT_PUBLIC_GEMINI_API_KEY || "";
    if (!key) return NextResponse.json({ error: "GEMINI_API_KEY missing" }, { status: 500 });

    try {
        const body = await req.json();
        // `text` = one chunk of the script. `fullScript` kept for backward compatibility.
        const text: string = (body.text || body.fullScript || "").trim();
        if (!text) return NextResponse.json({ error: "No script provided" }, { status: 400 });
        const voice: string = VOICES.includes(body.voice) ? body.voice : VOICES[0];
        const withTimings = body.withTimings !== false;

        const ai = new GoogleGenAI({ apiKey: key });

        const ttsRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${key}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text, speechMetadata: { style: VOICE_STYLES[voice] } }] }],
                generationConfig: {
                    responseModalities: ["AUDIO"],
                    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
                },
            }),
        });
        const tts: any = await ttsRes.json().catch(() => ({}));
        if (!ttsRes.ok) {
            const msg = String(tts?.error?.message || `Voice request failed (${ttsRes.status})`);
            const delay = (tts?.error?.details || []).find((d: any) => d?.retryDelay)?.retryDelay;
            const retryAfter = delay ? Math.ceil(parseFloat(delay)) : ttsRes.status === 429 ? 20 : ttsRes.status === 503 ? 4 : 0;
            return NextResponse.json({ error: msg, status: ttsRes.status, retryAfter }, { status: ttsRes.status });
        }

        const rawB64 = tts.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!rawB64) return NextResponse.json({ error: "No audio data returned from Gemini" }, { status: 500 });

        // 3.8 returns a full WAV file (24kHz 16-bit mono) followed by ~7KB of C2PA "made by AI" metadata.
        // Keep ONLY the audio samples (exact data-chunk length) or that metadata plays as a loud burst of static.
        let pcm = Buffer.from(rawB64, "base64");
        if (pcm.subarray(0, 4).toString() === "RIFF") {
            const d = pcm.indexOf("data", 12);
            if (d > 0) {
                const size = pcm.readUInt32LE(d + 4);
                pcm = pcm.subarray(d + 8, Math.min(pcm.length, d + 8 + size));
            }
        }
        if (pcm.length % 2) pcm = pcm.subarray(0, pcm.length - 1);
        const audioB64 = pcm.toString("base64");
        const duration = pcm.length / (SAMPLE_RATE * 2);

        let captions: Caption[] = [];
        let timingSource = "estimate";
        if (withTimings) {
            try {
                const wav = Buffer.concat([wavHeader(pcm.length), pcm]).toString("base64");
                const timing = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{
                        role: "user",
                        parts: [
                            { inlineData: { mimeType: "audio/wav", data: wav } },
                            {
                                text: `This audio is ${duration.toFixed(2)} seconds long and is a reading of this exact transcript:\n"""${text}"""\n\n` +
                                    `Split the transcript, in order, into caption chunks of 1 to 3 words (keep every word, exact spelling). ` +
                                    `For each chunk give the start and end time in seconds when it is spoken in the audio. ` +
                                    `Return ONLY a JSON array: [{"text":"...","start":0.00,"end":0.00}]`,
                            },
                        ],
                    }],
                    config: { responseMimeType: "application/json", temperature: 0, thinkingConfig: { thinkingBudget: 0 } } as any,
                });
                const arr = JSON.parse((timing.text || "[]").replace(/```json\s*|```/g, "").trim());
                if (Array.isArray(arr) && arr.length > 0) {
                    captions = arr
                        .filter((c: any) => c && typeof c.text === "string")
                        .map((c: any) => ({
                            text: c.text,
                            start: Math.max(0, Math.min(duration, Number(c.start) || 0)),
                            end: Math.max(0, Math.min(duration, Number(c.end) || 0)),
                        }));
                    timingSource = "gemini";
                }
            } catch (e) {
                console.error("Caption timing failed, using estimate:", e);
            }
        }
        if (captions.length === 0) captions = estimateCaptions(text, duration);

        return NextResponse.json({
            pcmBase64: audioB64,
            sampleRate: SAMPLE_RATE,
            duration: +duration.toFixed(3),
            voice,
            captions,
            timingSource,
        });
    } catch (err: any) {
        console.error("Narrate error:", err);
        const msg = String(err?.message || "Narration failed");
        const status = Number(err?.status) || (/RESOURCE_EXHAUSTED|429|quota/i.test(msg) ? 429 : /UNAVAILABLE|overloaded|503/i.test(msg) ? 503 : 500);
        // Google tells us how long to wait on rate limits: "retryDelay":"36s" or "Please retry in 36.36s"
        const m = msg.match(/retryDelay"?\s*:\s*"?(\d+(?:\.\d+)?)s/i) || msg.match(/retry in (\d+(?:\.\d+)?)s/i);
        const retryAfter = m ? Math.ceil(Number(m[1])) : status === 429 ? 20 : status === 503 ? 4 : 0;
        return NextResponse.json({ error: msg, status, retryAfter }, { status: status >= 400 && status < 600 ? status : 500 });
    }
}
