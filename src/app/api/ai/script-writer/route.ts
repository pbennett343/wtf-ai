import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type LengthKey = "short" | "standard" | "long";

const LENGTHS: Record<LengthKey, { label: string; seconds: string; words: string; beats: string; cameos: string; structure: string }> = {
    short: {
        label: "Short (~30s)",
        seconds: "20-35 seconds",
        words: "about 50-90 spoken words",
        beats: "6-11 beats",
        cameos: "1-2",
        structure: `Lead straight with the hook stat -> deliver the exact stat lines cleanly -> quick payoff or Willy T reaction -> tight closer.`,
    },
    standard: {
        label: "Standard (60-90s, TikTok payouts)",
        seconds: "60-80 seconds (over 60 seconds when stats support it)",
        words: "about 160-210 spoken words",
        beats: "15-24 beats",
        cameos: "2-3",
        structure: `Lead straight with the hook stat -> deliver each stat cleanly (word-for-word when provided) -> brief context connecting them -> biggest stat payoff -> tight closer.`,
    },
    long: {
        label: "Long (5+ min countdown)",
        seconds: "5 to 6 minutes (MUST be over 5 minutes)",
        words: "about 800-900 spoken words",
        beats: "70-95 beats",
        cameos: "4-6",
        structure: `COUNTDOWN format ("Top 10 ..."). Hook teasing #1 -> #10 down to #1 directly using the provided stats and context -> #1 is the craziest anomaly -> tight closer.`,
    },
};

const HOOK_STYLES = `
- binary: a statement with no in-between ("NEVER HAPPENED", "ONLY ONE EVER")
- reversal: contradict what fans believe ("HE'S NOT WASHED")
- question: a rhetorical question ("HOW?", "WAIT, WHAT?")
- hidden: hidden knowledge ("NOBODY NOTICED THIS")
- identity: call out the fanbase ("BEARS FANS...")
- freeze: freeze the exact moment + 1-2 words ("THIS PLAY")
- escalation: stair-step tease ("#1 IS INSANE")`;

export async function POST(req: Request) {
    const key = process.env.NEXT_PUBLIC_GEMINI_API_KEY || "";
    if (!key) return NextResponse.json({ error: "GEMINI_API_KEY missing" }, { status: 500 });

    try {
        const body = await req.json();
        const { statsList, images, additionalNotes } = body;
        const length: LengthKey = (["short", "standard", "long"].includes(body.length) ? body.length : "standard") as LengthKey;
        const L = LENGTHS[length];
        const photoCount = Array.isArray(images) ? images.length : 0;

        if (!statsList && photoCount === 0) {
            return NextResponse.json({ error: "No stats or images provided" }, { status: 400 });
        }

        const ai = new GoogleGenAI({ apiKey: key });

        const systemPrompt = `You are the writer for WTF Stats, a sports stat brand known for tight, dead-direct delivery. You write short-form videos (TikTok / Reels / Shorts, 9:16) narrated by Willy T.

## ZERO FILLER — DIRECT WORDING FIRST (CRITICAL)
- WTF Stats are already written to hit hard. Do NOT pad the script with generic hype filler ("let me break this down for you", "you're not gonna believe this", "let's dive in", fake banter, or repetitive fluff).
- When the user pastes text OR uploads screenshots/graphics containing written stats/posts, PREFER reading their exact stat sentences word-for-word (only splitting long posts cleanly across beats and making tiny spoken cleanup if needed for abbreviations like "yrds" -> "yards"). Preserve the user's exact phrasing, ordering, and numbers.
- If extra lines are needed to connect stats or reach the target length, add ONLY crisp factual context or a 2-5 word deadpan Willy T reaction — never fluffy filler.

## THE NARRATOR: WILLY T
Willy T is the WTF Sports mascot: deep, laid-back, deadpan Atlanta baritone. Let the absurdity of the stat do the work. He reads straight and reacts dryly ("Read that again.", "Every single time.", "Think about that."). Mostly we see the uploaded photos and stat screenshots; occasionally we cut to Willy T at his desk.

## WHAT A WTF STAT IS
A historical anomaly or glitch-in-the-matrix sports fact: "first time since 19XX", "only player ever", "most/fewest in X years", bizarre coincidences. Use ONLY the stats and facts provided in the text and uploaded images. Never invent numbers.

## LENGTH: ${L.label}
- Target: ${L.seconds}, ${L.words}, ${L.beats}.
- Structure: ${L.structure}

## BEATS
Break the script into tight beats of 2-4 seconds each (roughly 5-12 spoken words). Each beat is one visual moment.
STRICT RULE: the ONLY text that ever appears in the video is the exact spoken captions. Never plan on-screen text, titles, labels, numbers or graphics with words. Visual types:
- "photo_callout": slow zoom on one of the uploaded photos
- "impact": a hard slam-zoom + shake on a photo, for the biggest number / most unbelievable moment (the number is spoken and shows in the captions)
- "clipping": one of the uploaded stat SCREENSHOTS shown as a tilted card (use whenever reading a screenshot/post)
Willy T on-screen cameos: set "willyAfter": true on ${L.cameos} beat(s). On those beats the video cuts to Willy T at his desk delivering that line. Match "willyMood" to the line from: "shocked" (hands behind head), "mindblown" (hand on forehead), "skeptical" (wide shrug), "leanin" (elbows on desk secret), "point" (pointing at camera/stat), "explain" (talking with hands), "count" (counting 1-2-3), "notes" (checking desk paper), "laugh" (cracking up), "smug" (confident smirk), "sideeye", "neutral". Vary them.

## PACKAGING (cover image only)
- Beat 1 must hook immediately with the craziest part of the stat (never a slow intro), on "photo_callout" or "clipping".
- "hookText": 2-4 word text for the post COVER image only (never shown inside the video), ALL CAPS. Pick ONE style:${HOOK_STYLES}
- "title": the post caption/title. Direct, specific number/name + open loop.

## PHOTOS
${photoCount > 0 ? `The user uploaded ${photoCount} image(s), numbered 0 to ${photoCount - 1} in the order received. For each "photo_callout" beat, pick the best matching image index in "photo". Reuse images when needed (different zoom/callout). Some images may be stat screenshots: use them as "clipping" beats with "photo" set to that index.` : `No photos were uploaded. Set "photo" to null; still choose the best visual type for each beat.`}

## CAPTIONS
For each beat, list 1-2 "emphasis" words (exact words from the line) that should flash in YELLOW: the key number, name, or punch word. Everything else shows in white.

## OUTPUT (JSON only)
{
  "title": "post title / caption",
  "topic": "one-line angle",
  "length": "${length}",
  "estimatedSeconds": 70,
  "hookText": "NEVER HAPPENED",
  "hookStyle": "binary",
  "beats": [
    {
      "id": 1,
      "section": "Hook",
      "line": "exact words Willy T says in this beat",
      "visual": "photo_callout",
      "photo": 0,
      "callout": null,
      "emphasis": ["1919"],
      "willyAfter": false,
      "willyMood": null
    }
  ],
  "fullScript": "all beat lines joined into one continuous read-aloud script"
}
"callout" is always null (no shapes). "photo" is an image index or null. "visual" is one of "photo_callout", "impact", "clipping".`;

        const parts: any[] = [];
        let userMessage = "";
        if (statsList) userMessage += `## STATS PROVIDED:\n${statsList}\n\n`;
        if (additionalNotes) userMessage += `## NOTES FROM THE USER:\n${additionalNotes}\n\n`;
        userMessage += `Write the ${L.label} video now.`;
        parts.push({ text: userMessage });

        if (photoCount > 0) {
            for (const img of images) {
                if (typeof img === "string" && img.startsWith("data:")) {
                    const match = img.match(/^data:(.*?);base64,(.*)$/);
                    if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
                }
            }
        }

        const result = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{ role: "user", parts }],
            config: {
                systemInstruction: systemPrompt,
                temperature: 0.4,
                responseMimeType: "application/json",
                thinkingConfig: { thinkingBudget: length === "long" ? 0 : 512 },
            } as any,
        });

        const raw = result.text || "";
        const cleaned = raw.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

        try {
            const parsed = JSON.parse(cleaned);
            if (!parsed.fullScript && Array.isArray(parsed.beats)) {
                parsed.fullScript = parsed.beats.map((b: any) => b.line).filter(Boolean).join(" ");
            }
            return NextResponse.json({ script: parsed });
        } catch {
            return NextResponse.json({ error: "Script came back in the wrong format. Try again.", rawText: raw.slice(0, 300) }, { status: 500 });
        }
    } catch (err: any) {
        console.error("Script writer error:", err);
        return NextResponse.json({ error: err.message || "Script generation failed" }, { status: 500 });
    }
}
