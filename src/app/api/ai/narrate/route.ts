import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Willy T voice candidates (Gemini prebuilt voices). The style prompt below does most of the steering.
const VOICES = ["Charon", "Algenib", "Gacrux"] as const; // Charon = Willy T default (GM pick, Dec 12)

const WILLY_STYLE =
    "Read this as Willy T: a deep, warm, raspy baritone voice of a big middle-aged Black man from Atlanta. " +
    "Laid-back and confident with dry humor, like a storyteller who can't believe these numbers either. " +
    "Punchy short-form sports pacing, natural pauses before big numbers. Say only the script below:";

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
        const voice = (VOICES as readonly string[]).includes(body.voice) ? body.voice : VOICES[0];
        const withTimings = body.withTimings !== false;

        const ai = new GoogleGenAI({ apiKey: key });

        const tts = await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ role: "user", parts: [{ text: `${WILLY_STYLE}\n\n${text}` }] }],
            config: {
                responseModalities: ["AUDIO"] as any,
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } as any,
            },
        });

        const audioB64 = (tts.candidates?.[0]?.content?.parts?.[0] as any)?.inlineData?.data;
        if (!audioB64) return NextResponse.json({ error: "No audio data returned from Gemini" }, { status: 500 });

        const pcm = Buffer.from(audioB64, "base64");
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
