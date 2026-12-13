import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type LengthKey = "short" | "standard" | "long";

const LENGTHS: Record<LengthKey, { label: string; seconds: string; words: string; beats: string; cameos: string; structure: string }> = {
    short: {
        label: "Short (~30s)",
        seconds: "25-35 seconds",
        words: "about 70-90 spoken words",
        beats: "8-12 beats",
        cameos: "1",
        structure: `Hook (0-2s) -> Retention bridge -> The stat + context -> Payoff -> Loop/comment trigger.`,
    },
    standard: {
        label: "Standard (60-90s, TikTok payouts)",
        seconds: "65-80 seconds (MUST be over 60 seconds)",
        words: "about 180-220 spoken words",
        beats: "18-26 beats",
        cameos: "1-2",
        structure: `Hook (0-2s) -> Retention bridge (2-8s) -> Context & foundation -> Midpoint re-hook (~30s, a second surprising number) -> Escalation -> Climax & core payoff -> Loop/comment trigger that flows back into the opening line.`,
    },
    long: {
        label: "Long (5+ min countdown)",
        seconds: "5 to 6 minutes (MUST be over 5 minutes)",
        words: "about 800-900 spoken words",
        beats: "70-95 beats",
        cameos: "3-5",
        structure: `COUNTDOWN format ("Top 10 ..."). Hook (0-2s) teasing #1 without revealing it -> quick promise -> #10 down to #1, each item crazier than the last (ESCALATION / stair-stepping). Each item: name it, the number, why it's insane, a one-line Willy reaction. Re-hook every ~45s ("and it only gets crazier"). #1 is the payoff. End with a comment trigger.`,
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

        const systemPrompt = `You are the head writer for WTF Stats, a viral sports media brand. You write faceless, graphics-heavy short-form videos (TikTok / Reels / Shorts, 9:16).

## THE NARRATOR: WILLY T
Every word is spoken by Willy T, the WTF Sports mascot: a deep, warm, raspy-voiced, laid-back middle-aged man from Atlanta. Confident, dry humor, a storyteller who can't believe these numbers either. Write the way he talks: short punchy sentences, conversational, the occasional light Southern turn of phrase. Never a caricature, never forced slang. He is the VOICE; on screen we mostly see photos and graphics, and only rarely cut to him.

## WHAT A WTF STAT IS
A historical anomaly or glitch-in-the-matrix sports fact: "first time since 19XX", "only player ever", "most/fewest in X years", bizarre coincidences. Facts must be accurate. Use ONLY the stats and facts provided. Never invent numbers.

## THE USER'S STAT WORDING IS EXACT (CRITICAL)
The user writes each stat very carefully; the exact wording is what makes it accurate. Stat sentences come from the pasted text and from any written stat/post text in the uploaded screenshots.
- When Willy states one of those stats, use the user's sentence as written: same words, same order, same numbers, same qualifiers ("first non-transfer", "since 2018", "in 5 years", "regular season", etc.). Do not paraphrase, shorten, round, or reorder it. A long stat may be split across consecutive beats at natural pauses, keeping every word.
- Only allowed changes: spell out symbols/abbreviations so they read aloud ("#1" -> "number one", "yds" -> "yards", "vs." -> "versus").
- Everything AROUND the stats is yours to write as normal: the hook, setup, context, transitions, re-hooks, Willy's reactions, and the closer. Those lines can never change or add facts.
- SCREENSHOT RULE: any beat whose line is read from text inside an uploaded image MUST be "visual": "clipping" with "photo" set to that exact image's index, so viewers see the source while Willy reads it. If the stat spans several beats, every one of those beats shows that same image as a clipping.

## LENGTH: ${L.label}
- Target: ${L.seconds}, ${L.words}, ${L.beats}.
- Structure: ${L.structure}

## BEATS
Break the script into beats of 2-4 seconds each (roughly 5-12 spoken words). Each beat is one visual moment. Mix visuals so attention keeps resetting.
STRICT RULE: the ONLY text that ever appears in the video is the exact spoken captions. Never plan on-screen text, titles, labels, numbers or graphics with words. Visual types:
- "photo_callout": slow zoom on one of the uploaded photos
- "impact": a hard slam-zoom + shake on a photo, for the biggest number / most unbelievable moment (the number is spoken and shows in the captions)
- "clipping": one of the uploaded images shown whole on a tilted card. REQUIRED for any line read from text in an uploaded image (that image's index in "photo")
Willy T on-screen moments are RARE: set "willyAfter": true on only ${L.cameos} beat(s). On those beats the video cuts to Willy T at his desk saying that line (best right after the most unbelievable number, e.g. "Yeah. You heard me."). Keep those lines short. Match "willyMood" to the line from: "shocked" (hands behind head), "mindblown" (hand on forehead), "skeptical" (wide shrug), "leanin" (elbows on desk secret), "point" (pointing at camera/stat), "explain" (talking with hands), "count" (counting 1-2-3), "notes" (checking desk paper), "laugh" (cracking up), "smug" (confident smirk), "sideeye", "neutral". Vary them.

## PACKAGING (the first 2 seconds are the thumbnail)
- The hook MUST open a loop the brain needs closed: tease the anomaly, hold back the payoff.
- Beat 1 is "photo_callout" on the strongest photo, unless its line is read from an image's text (then the screenshot rule applies).
- "hookText": 2-4 word text for the post COVER image only (never shown inside the video), ALL CAPS. Pick ONE style:${HOOK_STYLES}
- "title": the post caption/title. Stack: specific proof (a real number/name) + open loop. No clickbait that the video doesn't pay off.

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

        // Gemini 4 Neon (tested Dec 13: ~9s, copied the GM's stat sentences exactly from a screenshot).
        // Gemini 4 ignores temperature; depth is set with thinkingLevel. REST so the field always reaches Google.
        const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent?key=${key}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: "user", parts }],
                generationConfig: {
                    responseMimeType: "application/json",
                    thinkingConfig: { thinkingLevel: length === "long" ? "low" : "medium" },
                    maxOutputTokens: 65536,
                },
            }),
        });
        const gData: any = await gRes.json().catch(() => ({}));
        if (!gRes.ok) {
            return NextResponse.json({ error: gData?.error?.message || `Script request failed (${gRes.status})` }, { status: gRes.status });
        }

        const raw = (gData.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || "").join("");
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
