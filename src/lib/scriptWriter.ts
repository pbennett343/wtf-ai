// WTF Stats script writer, shared by the server route and the browser.
// The browser calls it directly (GM, Dec 13): long scripts take Gemini more than Vercel's 60s limit.
// Video lengths (GM, Dec 13): picked in 10-second steps (Willy parts are exactly 10s). Willy speaks ~2.2-2.4 words/second.
const OLD_KEYS: Record<string, number> = { short: 30, standard: 60, long: 330, s10: 10, s20: 20, s30: 30, s40: 40, s60: 60, s70: 70, s90: 90, s120: 120, m2_5: 210, m5plus: 330 };
const parseLength = (v: any): number => {
    const m = /^sec(\d+)$/.exec(String(v || ""));
    const n = m ? Number(m[1]) : OLD_KEYS[String(v)] || 60;
    return Math.max(10, Math.min(600, n));
};
const lengthSpec = (n: number) => {
    const countdown = n >= 150;
    const tiny = n <= 20;
    const min = n === 60 ? 60 : Math.max(8, n - 3);
    const max = n === 60 ? 64 : n + 2;
    return {
        label: n < 120 ? `${n} seconds` : `${+(n / 60).toFixed(1)} minutes`,
        countdown,
        seconds: `${min}-${max} seconds (never go over the top of this range)`,
        words: `about ${Math.round(min * 2.2)}-${Math.round(max * 2.3)} spoken words TOTAL (Willy speaks ~2.3 words per second). Count them: more words = over time`,
        beats: `${Math.max(2, Math.round(n / 3.5))}-${Math.max(3, Math.round(n / 3))} beats`,
        cameos: n <= 30 ? "1" : n <= 120 ? "1-2" : "3-5",
        structure: tiny
            ? `Hook: the craziest stat with its number -> one line that lands it -> a short loop line back to the start.`
            : countdown
                ? `COUNTDOWN format ("Top 10 ..."). Hook (0-2s) teasing #1 without revealing it -> #10 down to #1, each item crazier than the last (ESCALATION / stair-stepping). Each item: name it, the number, why it's insane, a one-line Willy reaction. Re-hook every ~45s ("and it only gets crazier"). #1 is the payoff. End with a comment trigger.`
                : `Hook (0-2s): the craziest stat with its number -> why it's insane (2-8s) -> the other stats word-for-word with only the context needed to land them -> ${n >= 40 ? "midpoint re-hook (the next most surprising number) -> " : ""}payoff -> closer that loops back into the opening line.`,
    };
};

const HOOK_STYLES = `
- binary: a statement with no in-between ("NEVER HAPPENED", "ONLY ONE EVER")
- reversal: contradict what fans believe ("HE'S NOT WASHED")
- question: a rhetorical question ("HOW?", "WAIT, WHAT?")
- hidden: hidden knowledge ("NOBODY NOTICED THIS")
- identity: call out the fanbase ("BEARS FANS...")
- freeze: freeze the exact moment + 1-2 words ("THIS PLAY")
- escalation: stair-step tease ("#1 IS INSANE")`;

export type ScriptBody = { statsList?: string; images?: string[]; additionalNotes?: string; length?: string; willy?: boolean; mode?: string };
export type ScriptResult = { script?: any; error?: string; status?: number; rawText?: string };

export async function writeScript(body: ScriptBody, key: string): Promise<ScriptResult> {
    if (!key) return { error: "GEMINI_API_KEY missing", status: 500 };
    const { statsList, images, additionalNotes } = body;
    const withWilly = body.willy === true; // GM switch: Willy T on-screen cameos (voice-only style)
    const willyMode = body.mode === "willy"; // Willy Narrates: Willy reads every line on camera; layout per beat
    const lengthSec = parseLength(body.length);
    const length = `sec${lengthSec}`;
    const L = lengthSpec(lengthSec);
    const photoCount = Array.isArray(images) ? images.length : 0;
    if (!statsList && photoCount === 0) return { error: "No stats or images provided", status: 400 };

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

## NO FLUFF
Every line must do one of these: state a fact, react in 5 words or less ("Read that again."), or bridge straight into the next fact. No general musings or scene-setting ("loyalty feels like a thing of the past", "in today's game..."), no repeating a stat in other words, no "let's dive in". Willy's personality comes through in HOW he says things, not in extra sentences.

## BEATS
Break the script into beats of 2-4 seconds each (roughly 5-12 spoken words). Each beat is one visual moment. Mix visuals so attention keeps resetting.
STRICT RULE: the ONLY text that ever appears in the video is the exact spoken captions. Never plan on-screen text, titles, labels, numbers or graphics with words. Visual types:
- "photo_callout": slow zoom on one of the uploaded photos
- "zoom_out": starts tight on the face and slowly pulls back to the full photo (good for reveals and "look at this" moments)
- "data_animate": ONLY for an uploaded chart/table/graphic on a plain background: it builds itself piece by piece (lines, title, labels, numbers, logos) and lands on the exact graphic. Always follow it with a "data_still" beat on the same image, and NEVER show that image (still or photo) before its "data_animate" beat.
- "data_still": the same chart/table shown whole on its own background (use right after "data_animate")
- "impact": a hard slam-zoom + shake on a photo, for the biggest number / most unbelievable moment (the number is spoken and shows in the captions)
- "clipping": one of the uploaded images shown whole on a tilted card. REQUIRED for any line read from text in an uploaded image (that image's index in "photo")
${withWilly ? `Willy T on-screen moments are RARE: set "willyAfter": true on only ${L.cameos} beat(s). On those beats the video cuts to Willy T at his desk saying that line (best right after the most unbelievable number, e.g. "Yeah. You heard me."). Keep those lines short. Match "willyMood" to the line from: "shocked" (hands behind head), "mindblown" (hand on forehead), "skeptical" (wide shrug), "leanin" (elbows on desk secret), "point" (pointing at camera/stat), "explain" (talking with hands), "count" (counting 1-2-3), "notes" (checking desk paper), "laugh" (cracking up), "smug" (confident smirk), "sideeye", "neutral". Vary them.` : `Set "willyAfter": false and "willyMood": null on every beat.`}
${willyMode ? `
## LAYOUT (WILLY NARRATES FORMAT, overrides "rarely cut to him")
In this format Willy T is filmed at his desk reading EVERY line (his real voice and lip-sync). Each beat picks what the viewer sees with "layout":
- "photo": the photo/screenshot full screen, Willy keeps talking off screen. Use for the hook, big reveals, the biggest number.
- "split": photo/screenshot on top, Willy on the bottom. Use for reading stats (screenshot lines MUST be "split" with "visual": "clipping" on that image) and for context lines.
- "willy": Willy full screen at the desk. Use for short reactions, punchlines, the re-hook, and the closer.
Beat 1 is always "photo". Never more than 2 "willy" beats in a row. Aim for roughly 35% photo, 40% split, 25% willy, and change layout often so the screen keeps resetting.` : ""}

## HOOK: THE FIRST 2 SECONDS DECIDE EVERYTHING
Viewers decide to stay or swipe in the first 1-2 seconds. Rules:
- FRONT-LOAD THE PAYOFF: beat 1 states the CRAZIEST stat (usually the first stat the user pasted or the first uploaded image) with its specific number or name, in 10 words or fewer. Specific beats vague: "First non-transfer Heisman winner in 5 years." beats "You won't believe this Heisman stat."
- Then OPEN A LOOP: beat 2 makes them need the why/how ("And it's not even the craziest part." / "Here's why that's insane.") and hold the full explanation for later beats.
- ZERO SETUP: never open with "So", "Here's", "Let's talk about", "Did you know", a greeting, or a question without a number.
- Beats 1-4 are short (1.5-2.5s each) so the visuals cut fast early.
- Beat 1 visual is "impact" on the strongest PHOTO (a player/action photo; if image 0 is a photo, use image 0). Not a screenshot card, even if the words come from a screenshot: the screenshot card comes in the next beat(s) when the stat is read in full.
- The last line flows back into the first line so the video loops.

## PACKAGING
- "hookText": the ON-SCREEN HOOK the user adds on each platform when posting (top of screen for the first 2 seconds; never rendered by us). 2-6 words, ALL CAPS, must work with the beat-1 photo and line without repeating them word-for-word. Pick ONE style:${HOOK_STYLES}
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
      "willyMood": null,
      "layout": "photo"
    }
  ],
  "fullScript": "all beat lines joined into one continuous read-aloud script"
}
"callout" is always null (no shapes). "photo" is an image index or null. "visual" is one of "photo_callout", "zoom_out", "impact", "clipping", "data_animate", "data_still".`;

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

    // Gemini 4 Neon (tested Dec 13: ~9s short scripts, copied the GM's stat sentences exactly from a screenshot).
    // Gemini 4 ignores temperature; depth is set with thinkingLevel. REST so the field always reaches Google.
    const gRes = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts }],
            generationConfig: {
                responseMimeType: "application/json",
                thinkingConfig: { thinkingLevel: L.countdown ? "low" : "medium" },
                maxOutputTokens: 65536,
            },
        }),
    });
    const gData: any = await gRes.json().catch(() => ({}));
    if (!gRes.ok) return { error: gData?.error?.message || `Script request failed (${gRes.status})`, status: gRes.status };

    const raw = (gData.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || "").join("");
    const cleaned = raw.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

    try {
        const parsed = JSON.parse(cleaned);
        if (!parsed.fullScript && Array.isArray(parsed.beats)) {
            parsed.fullScript = parsed.beats.map((b: any) => b.line).filter(Boolean).join(" ");
        }
        if (Array.isArray(parsed.beats)) {
            if (!withWilly) parsed.beats = parsed.beats.map((b: any) => ({ ...b, willyAfter: false, willyMood: null }));
            // hook beat always opens with a hard-hitting photo (GM can still change it in the editor)
            if (parsed.beats[0] && photoCount > 0) parsed.beats[0] = { ...parsed.beats[0], visual: "impact", willyAfter: false };
            if (willyMode) {
                const ok = ["photo", "split", "willy"];
                parsed.beats = parsed.beats.map((b: any, i: number) => ({
                    ...b,
                    willyAfter: false,
                    layout: i === 0 ? "photo" : ok.includes(b.layout) ? b.layout : b.visual === "clipping" ? "split" : i % 3 === 2 ? "willy" : "split",
                }));
            }
        }
        return { script: parsed };
    } catch {
        return { error: "Script came back in the wrong format. Try again.", status: 500, rawText: raw.slice(0, 300) };
    }
}
