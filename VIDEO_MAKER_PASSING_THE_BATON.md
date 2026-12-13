# WTF Video Maker — Passing the Baton

## 🎯 GOAL
Turn a WTF stat (or a list of stats) into a finished, narrated, captioned **9:16 short-form video** inside WTF.AI. Pipeline: **Script → Voice → Animated Video → MP4**. Built to test formats fast, with daily posting as the end goal.

## 🚨 STRICT PROTOCOL (PERMANENT INK — NEVER DELETE, ONLY ADD)
1. **Repeat & clarify before acting.** Plain English first, explain the *why*, get the GM's OK before changing code. The GM (Peyton) is the social media expert. Ask for his opinion on anything creative.
2. **Preserve credits.** No browser checks. No re-reading big files. Few, targeted tool calls.
3. **Keep it simple.** Build the smallest version, post it, measure, then add. No extra formats or systems unless asked.
4. **Preview branch only.** Lives in `wtf-ai`. Push ONLY to `preview`. Never `main`. No local Node / npm / dev servers.
5. **Don't break existing WTF.AI features.** Add only.
6. **Journal.** Add a dated entry at the bottom every session. Never edit or delete old entries.
7. **NO ON-SCREEN TEXT except the exact script captions at their timing (GM, Dec 12, 2026).** No hook text, labels, number stamps, counters, highlighter text or "?" glyphs. Visuals = photos, shapes (circle/arrow/x), GM-uploaded screenshots, Willy T clips.

## ✅ LOCKED DECISIONS (Dec 12, 2026)
| Item | Decision |
|---|---|
| Where it lives | Inside WTF.AI. A "Make Video" button under the Script Writer (Step 7) results. |
| Hook (first 2s) | ALWAYS b-roll: zooms on real photos the GM uploads. Video b-roll later. |
| Mascot | White clay character born from the WTF logo. Mostly b-roll, mascot cuts in now and then. Per-video setting: **Off / Occasional / Frequent**. Some videos have no mascot at all. |
| Mascot talking | Pre-made talking clips + zoom cuts. **No lip-sync for now.** |
| Logo walk-out | **Standalone teaser trailer**, not in every video. Mascot jumping back into the logo at the end of videos = later test. |
| Voice | ~~The current WTF.AI narrator voice (`Charon`)~~ **UPDATED Dec 12 afternoon:** Willy T's voice = deep, warm, raspy baritone of a big middle-aged Black man from Atlanta (match the intro teaser). Steer Gemini TTS via voice choice + style prompt; A/B a few voices. |
| Captions | **UPDATED Dec 12 afternoon (GM reference images):** ALL CAPS, heavy rounded sans (Montserrat ExtraBold/Black style), thin dark outline/shadow, 1–3 words at a time, centered around ~65% of frame height. **White = normal words. Yellow (~#FFD60A) = emphasis words** (key number/name/punch word), slightly larger. |
| Length picker | Short (~30s) / **60–90s** (TikTok payouts need 60s+) / **5+ min** (TikTok incentive). Chosen at the start. |
| 5+ min format | **Countdown** ("Top 10 craziest stats…"). Easier to fill, holds attention. |
| Photos | As many as it takes. Start photo-heavy for simplicity, add more animated graphics over time. |
| Photo → moment matching | **AI picks, GM can change.** |
| Layouts | Full-screen b-roll / Split screen (b-roll top, mascot bottom) / Mascot at desk. Switch between them to keep attention. |
| Starting graphics (3) | Big number counter, ranked bars/list, highlighted tweet/article quote. In WTF navy `#3b3b6d` / crimson `#b42434`. |
| Volume goal | Daily videos eventually → one-click MP4 export matters. |
| Credits rule | **No AI video generation per video.** Mascot clips are made ONCE (Google Flow) and reused forever. Each video = photo zooms + code-drawn graphics + captions (free to draw) + cheap Gemini text/voice calls. |

## 🧭 STEPS
1. **Mascot clips (GM, no code):** about 5 clips made in a video generator (2 talking at desk, 1 shocked "WTF", 1 pointing up for split screen). Save to `public/mascot/`. Not needed for the first draft (draft can run "Mascot: Off" or use a still image).
2. **Script Writer update:** length picker + output short beats (line, layout, graphic type, key number, photo pick).
3. **Voice + word timing:** keep the voice. Get word timings (reuse the Gemini timestamp pattern from Clip Maker). Long scripts are voiced in chunks and stitched.
4. **Video preview in WTF.AI:** Remotion player. Photo zooms, 3 layouts, yellow-keyword captions, 3 graphics.
5. **MP4 export:** one rendering route, chosen once the look is approved.
6. **Post, measure, add:** more formats, graphics, SFX, logo ending, based on performance.

## 🎬 STYLE REFERENCES
- GM's reference videos: `~/Downloads/video1.mp4` – `video4.mp4` (stat graphic overlays + creator-style b-roll with zoom cuts + split screen). Videos 2 and 3 are creators. The GM likes their b-roll and wants the mascot speaking like them with similar zooms.
- Mascot storyboard (12 frames): logo → mascot steps out → waves → walks into WTF Sports building → studio → sits at anchor desk. Saved in conversation `c6abdfcb-60d7-41ae-8e1a-b8651db6f65c` uploads.

## 🎬 STYLE REFERENCES (added Dec 12, 2026 — afternoon)
- **Mascot name: Willy T** (working name). He is the NARRATOR's voice but is **barely shown** on screen.
- `video5` (61s, 9:16): faceless 3D map/globe explainer — map zooms, glowing highlights, labels, motion lines, dashed-circle icons (?, X), one real footage cut, small white captions. No presenter.
- `video6` (30s, 16:9): faceless paper/collage documentary — yellow-highlighted date stamp ("April 15th 1912"), big number with icon ("1500"), newspaper clippings, corkboard with photos + red string + red circles.
- Intro teaser (Willy born from logo → backstage → desk) is DONE. Frames in `public/mascot/frames/`.

## ❓ OPEN ITEMS
- MP4 render route (Vercel Sandbox vs Railway worker), decided at Step 5.
- Mascot name.

---

## Journal Log
*   **(December 12, 2026 — afternoon)** - Intro teaser finished by GM (Flow clips stitched). Mascot named Willy T. GM wants faceless, graphics-heavy videos (refs video5/video6) with Willy as narrator voice and rare on-screen cameos. No code yet.
*   **(December 12, 2026)** - [Planning — no code yet] Researched Dec 2026 tools: Claude Code + Remotion (code-driven video, exact numbers/text, no AI garbling) and image-to-video generators (Veo / Kling / Runway) for character clips. Chose Remotion inside WTF.AI for assembly, with generators used only for one-time mascot clips. Cut over-engineering: 1 format, 3 graphics, no lip-sync, no logo intro per video, render route decided later. GM answered all creative questions (see Locked Decisions). Next: GM gives "go" → Step 2 (Script Writer length picker + beats) and a first draft with "Mascot: Off".
*   **(December 12, 2026 — Step 2 + 3 built)** - Script Writer (`/api/ai/script-writer`) rewritten: length picker (`short` ~30s / `standard` 65–80s / `long` 5+ min Top-10 countdown), output is beats `{id, section, line, visual (photo_callout|big_number|clipping|counter_bars), photo (uploaded image index), callout, onScreen, keyNumber, emphasis[], willyAfter}` + `hookText`, `hookStyle`, `title`, `fullScript`. Willy T persona + packaging rules (open loop hook, 2–4 word hook text styles from the GM's thumbnail article) in the prompt. Old per-section AI video prompts (`visualSuggestion`) removed (replaced by beats). Narrator (`/api/ai/narrate`) now returns JSON `{pcmBase64, sampleRate, duration, captions[{text,start,end}], timingSource}` per ~90-word chunk; Willy T style prompt; voices A/B/C = Algenib / Gacrux / Charon; caption timings from a second Gemini call on the audio, with a word-length estimate fallback. Step 7 UI: length picker, photo uploads up to 20 (index badges), beats view with yellow emphasis, Test Voice (first 3 lines only), chunked Export Willy T Audio (stitched to one WAV in the browser, progress shown), Export Caption Timings JSON. NOT verified locally (no local builds); GM to test on Vercel preview. Open risks: caption timing accuracy from Gemini (check the JSON on first test); `long` scripts may be slow against the 60s function limit.
*   **(December 12, 2026)** - GM picked Voice C (`Charon` + Willy T style prompt) as the default Willy T voice. 30s scripts tested fine. Testing small samples first.
*   **(December 12, 2026 — Step 4: video preview built)** - Added Remotion (`remotion` + `@remotion/player` ^4, installed by Vercel). New `src/components/video/`: `WtfVideo.tsx` (1080×1920 @30fps composition: photo zoom + animated callouts circle/arrow/x/question, big number stamp, clipping card with highlighter sweep, counter (years roll back from 2026), Willy T talking clip with punch-in zoom, hook text on beat 1, red label for on-screen text, global captions ALL CAPS Montserrat 900 white + yellow emphasis at ~62% height, WTF logo top-right, Willy T audio), `buildVideoProps.ts` (maps beats onto caption word timeline), `VideoPreview.tsx` (Player). Step 7: "🎬 MAKE VIDEO" (voices first if needed) opens a full-screen preview modal; each beat card now has graphic-type + photo dropdowns and a "Willy on screen" checkbox (field still named `willyAfter`; meaning changed to "Willy talks this beat on screen"). Willy clip: `public/mascot/clips/willy_talking.mp4` (GM's 8s desk clip, audio stripped). No music/SFX/MP4 export yet. Not built locally — verify on Vercel preview.
*   **(December 12, 2026 — no-text rule + Willy fix)** - GM test: Willy T clip never appeared (30s scripts were allowed 0 cameos). Fix: short = 1 cameo, and the app auto-flags one beat (~60% through) if the script picks none (`ensureWilly` in page.tsx). New permanent rule #7: no on-screen text except exact captions. Removed hook text overlay, red labels, big-number/counter graphics, clipping highlighter text, "?" glyph. Visual types now: `photo_callout`, `impact` (slam zoom + shake + flash; old big_number/counter_bars map here), `clipping` (uploaded screenshot card only). `hookText` kept only as COVER text suggestion (not in video).
*   **(December 12, 2026 — precise timing)** - GM: image + caption timing way off, and red circles appeared with nothing to circle. Fix: narration is now voiced PER BEAT (3 parallel TTS calls), each beat's PCM is silence-trimmed (amplitude threshold, 40ms pad) and stitched with 80ms gaps, so beat start/end times are measured exactly (`narration.beatTimes`). Captions = exact script words, split into 1-3 word chunks inside each beat and timed by syllable weight (digits count long). Gemini audio-timestamp call no longer used by the app. Callout shapes disabled (never rendered; prompt sets callout null) until we can point at a real detail.
*   **(December 12, 2026 — polish)** - GM: timing now good. Trimmed first 0.5s off `willy_talking.mp4` (re-encoded, 7.5s) so Willy is already mid-talk when he appears. Each beat line is now an editable textarea (edits rebuild `fullScript` and clear the voice-over so it re-voices on next Make Video/Export) plus a YELLOW words field (comma separated, saves on blur). New animation option `none` = still photo, no zoom, no punch.

*   **(December 12, 2026 — Step 5: MP4 export)** - Added `src/components/video/exportMp4.ts`: browser-only export. Redraws the video onto a 1080×1920 canvas in real time using the same beat timing + Remotion `spring`/`interpolate` math as the preview (photo zoom, impact, screenshot card, still, Willy clip, punch-in, captions in Montserrat 900 white/yellow, logo), mixes the Willy T WAV via WebAudio, records with MediaRecorder (MP4 if the browser supports it, else WebM). Real time: tab must stay open/visible. iPhone/Android: tries the share sheet, falls back to download. Button: '⬇️ EXPORT MP4' under the preview player. Note: two renderers now (Remotion preview + canvas export) — any visual change must be made in BOTH `WtfVideo.tsx` and `exportMp4.ts`. Safari may skip the backdrop blur (canvas filter) and darken instead.

*   **(December 12, 2026 — Lip-sync v1, option B)** - GM pointed out the talking clip already contains the mouth shapes. Built a rig from it with no AI credits: `public/mascot/rig/` = `base.jpg` (frame 166, mouth closed) + `mouth_1_small.png`, `mouth_2_mid.png`, `mouth_3_wide.png` (feathered mouth patches cut from frames 157/153/152, re-centered on the base mouth; full-frame transparent PNGs). Generator script saved as `public/mascot/rig/make_rig.py` (Python/PIL + ffmpeg). Narration now also returns `mouth[]` (shape per 30fps frame from voice loudness, 95th-percentile normalized, mouth leads audio by 1 frame, shapes held >= 2 frames). Willy beats render `WillyRig` (base + mouth overlay + subtle breathe/bob + punch-ins) in both preview and MP4 export; falls back to the old clip if no mouth data. No round 'O' shape yet (none usable in the clip) — could add from a new clip later.

*   **(December 12, 2026 — Willy T expressions + clean mouth)** - GM: 'needs way more expressions, not a talking robot' + visible oval around the mouth. Rig v2 (`public/mascot/rig/make_rig_v2.py`, no AI credits): 10 expression poses from the clip (2 each: neutral 7/181, shocked 97/127, skeptical 79/85, smug 145/151, sideeye 55/67) with the mouth ERASED by skin diffusion (`p_<mood>_<n>.jpg`), plus 5 dark-masked mouth sprites (`m_closed/small/mid/wide/o.png`, only mouth pixels, no skin oval). `src/components/video/rig.ts` is generated from `rig.json` (pose mouth centers + face scale). Willy beats: pose A first half, pose B second half (jump-cut at the punch-in), small head tilt, breathe/bob; mouth sprite per frame from loudness, 'o' sprite on mid-loud frames when the caption has o-words. Script writer now sets `willyMood`; beat card has a face dropdown (Auto/Neutral/Shocked/Skeptical/Smug/Side-eye). Both preview and MP4 export updated.

