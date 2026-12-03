# KDP Puzzle Machine — Passing the Baton

## 🎯 GOAL
Build a tool that produces **print-ready Amazon KDP crossword books**. First deliverable: a ~125-page, 50-puzzle **Large Print Football Terms Crossword** PDF for the GM (Peyton) to approve. Releasing ~2 books/month, adjusting to what sells.

**Current focus (GM, Dec 2, 2026): GREAT PUZZLES FIRST. Don't over-complicate.**

## 🚨 STRICT PROTOCOL (PERMANENT INK — NEVER DELETE, ONLY ADD)
1. **Repeat & clarify before acting.** Answer in plain English first, explain the *why*, and get approval before writing or changing code. The GM is not a tech-stack person; explain in plain terms.
2. **Preserve credits.** NEVER open the browser (no browser subagent, no screenshots/recordings) unless the GM explicitly says to. Prefer pasted text and cheap commands. Keep research targeted.
3. **Keep it simple.** No extra features, pages, or systems unless asked. (GM: "no need for extra stat for now.")
4. **Preview branch only.** Lives inside `wtf-ai` (`/Users/pey10/.gemini/antigravity/scratch/wtf-ai`). Push ONLY to `preview` (`git push origin preview`). NEVER push to `main`. **No local Node / npm / next build / dev servers.**
   - **Approved exception (GM, Dec 2, 2026):** Deno (already installed at `/opt/homebrew/bin/deno`) may be used ONLY for one-shot PDF generation + checks via `public/puzzle-machine/cli/build.js`. Never npm, never packages, never a server. Command (run from `public/puzzle-machine`):
     `DENO_DIR=<scratch>/denodir deno run --no-prompt --allow-read --allow-write --allow-env cli/build.js proof <outDir>`
   - Page images for self-checks: `sips -s format png --resampleWidth 700 check_pN.pdf --out check_pN.png` (keep image checks few to save credits).
5. **Don't touch existing wtf-ai features.** Add only. The only change outside the tool folder is one home-screen tile on Step 0 in `src/app/page.tsx`.
6. **Verify the PDF before handing it over.** The agent must check every page of the exported PDF (cheaply, no browser) before the GM reviews it.
7. **Journal.** Add a dated entry at the bottom of this file at the end of every session. Never edit or delete old entries.

## ✅ LOCKED DECISIONS
| Item | Decision |
|---|---|
| Location | `wtf-ai/public/puzzle-machine/` — zero-build plain HTML/CSS/JS + `pdf-lib`. WTF navy `#3b3b6d` / crimson `#b42434` UI. Linked from a new tile on the wtf-ai home screen. Note: Next.js won't auto-serve folder index, so link to `/puzzle-machine/index.html`. |
| Book 1 content | **Football terms only** (simple American football). ~350–450 real terms exist. Widen to "sports terms" only if football runs thin. |
| Puzzle count | **50 crosswords** |
| Format | Crosswords only (word search later) |
| Price | **$19.97** paperback (GM has proven this price sells and wins ad bids) |
| Category target | **Puzzle Dictionaries** (Books › Humor & Entertainment › Puzzles & Games › Crosswords › Dictionaries, node 4420) — only ~12 new releases → easy #1 Hot New Release badge for ads. |
| Trim / ink | 8.5" × 11", black & white, no bleed |
| Layout | **2-page facing spread per puzzle** (large print). Left/even page = clues. Right/odd page = grid. |
| Trivia/stat box | **Dropped for now.** |
| Working title | **Football Terms Crossword Dictionary: 50 Large Print Puzzles + A–Z Glossary of 400 Football Words** (approved by GM Dec 2, 2026 as the title to build around) |
| Glossary | **IN.** A–Z glossary of ~400 football words (every term used in the puzzles, bold headword + short definition, 16pt). The title promises 400, so the word list must hit 400. |
| Content writer | The agent writes the words/clues (no in-app AI generator for now). |

## 📐 PRINT SPECS
- Page: 612 × 792 pt. Mirrored margins: inside/gutter 0.875" (63pt), outside 0.625" (45pt), top/bottom 0.75" (54pt).
- **Fonts must be EMBEDDED** (KDP requirement). pdf-lib's built-in Helvetica is NOT embedded → use a real TTF via `@pdf-lib/fontkit` (suggested: Atkinson Hyperlegible or Arimo, both free for commercial use). Sanitize smart quotes/dashes/emoji.
- Large print: clues **18pt** (raised from 17 on Dec 2 — there was room). Never below 16pt anywhere. Puzzle header 22pt bold in a black bar. Bold clue numbers. Bold ACROSS/DOWN headings.
- Font: **Arimo** Regular/Bold (Arial/Helvetica-style, Apache 2.0 — free for commercial use; `fonts/FONT-LICENSE.txt`). GM rejected Atkinson Hyperlegible (slashed zero "1ø"). Never use a font with a slashed/dotted zero.
- Fill-in blanks: write `___` in the data; the PDF draws ONE clean fixed-length line (never multiple dashes — GM: multiple dashes look like a letter count).
- Grid style: **BLACK background — LOCKED by GM (Dec 2).** (KDP black & white print cost doesn't depend on ink coverage.)
- Grid: fills printable width (~6.8"), 0.75pt black lines, ~10pt cell numbers. Footer on grid page: "Answers on page X". Page numbers bottom-outside.
- Page order: p1 Title (right), p2 Copyright © 2026 Peyton Bennett, p3 How to Play, p4 blank/notes, p5 section opener → **Puzzle 1 clues on p6 (left), grid on p7 (right)**. Then 49 more spreads.
- Answer key: divider + 4 solved grids per page (2×2), labeled by puzzle number.
- Glossary: divider + A–Z dictionary of all ~400 terms used in the puzzles (16pt, bold headwords). Adds ~20 pages → book ≈ 145 pages total.
- Back page: simple CTA (optional QR image).
- Estimated length ~145 pages (with glossary). KDP print cost ≈ $1.00 + pages × $0.017 (over 110 pages) ≈ $3.47 → royalty at $19.97 ≈ 60% × 19.97 − 3.47 ≈ **$8.51/sale**.

## 🧩 PUZZLE QUALITY RULES (the most important part)
- **Style (recommended, confirm on first proof):** themed freeform crossword — every answer is football. Unused cells filled black so it reads as a classic crossword (as in the sports competitors). Show both black-fill and white-fill versions in the first proof so the GM can pick.
  - Why not American/NYT style: only 3–5 answers per grid could be football; the rest is generic fill. Doesn't match a "Football Terms" book.
- Aim for **16–20 words per puzzle**, high interlock (lots of crossings), compact grid, ≤15×15.
- No two words touching side-by-side to form fake 2-letter fragments. All words connected.
- Answers: letters only, 3–15 long. Multi-word answers show word lengths in the clue, e.g. "Last-second heave (4,4)" = HAILMARY.
- **Clues: short, simple, varied, real-crossword voice.** ("Six-point score", "Flag on the play".) NO "I am…" riddles, NO filler, NO repetitive phrasing = the AI-slop look to avoid (GM flagged the "Ocean Life" competitor page as slop).
- Each puzzle gets a sub-theme (e.g., Penalties, Positions, Formations, Equipment, Game Day, Officials, Slang).
- Repeats: each term used at most ~2× in the book, never in nearby puzzles, always with a different clue.
- Facts must be accurate. Pre-flight linter: bad characters/length, duplicate answers, clue containing its answer, clue too long to fit at 17pt.
- Answer key generated from the same data as the grid (can't drift).

## 📚 MARKET NOTES (from GM screenshots + research)
- #1 in Puzzle Dictionaries (Dec 2026): Scint Publishing "Medium Crossword Puzzle Book… 100 Puzzles", 8.5×11, large print, 122 pages, $11.78, 602 reviews (3.9★), BSR ~#3,142. The category is full of regular crossword books, so the book does NOT need to be a literal dictionary to fit.
- Hot New Releases there are very winnable (#1 new release had 1 review, BSR ~182k).
- Common 1-star complaints: fake large print/tiny text, gutter swallowing grid, wrong answer keys, factual errors, repetitive/AI-looking clues, thin books.
- KDP does **not** offer spiral binding (paperback/hardcover only). Spiral listings on Amazon (e.g., Scint $27.99) come from outside printers.
- KDP AI disclosure: clues written by AI → answer "Yes" to AI-generated text at upload (private, not shown to buyers). Grids from deterministic code are not AI.
- Trademarks: keep "NFL" and team logos out of title/subtitle/cover/keywords.

## 📎 RELATED ASSETS
- Prior KDP plan (stats book): `/Users/pey10/.gemini/antigravity-ide/brain/53955111-f3af-4252-8ddf-4f49a4b9f479/amazon_category_research.md`
- 1,000 Craziest Sports Stats manuscript drafts: `/Users/pey10/.gemini/antigravity-ide/brain/53955111-f3af-4252-8ddf-4f49a4b9f479/manuscript/`
- Original Gemini planning chat (not yet read; GM to paste text): https://share.gemini.google/a9L3ShONtqJO

## 🗂️ FILES (`wtf-ai/public/puzzle-machine/`)
| File | What it does |
|---|---|
| `crosswordSolver.js` | Deterministic freeform generator (seeded). Entry list order = priority (first words are must-haves). Validates every letter run = a real word, no fake 2-letter fragments, fully connected. Standard numbering. |
| `linter.js` | Pre-flight checks: letters only, 3–15 long, duplicates, clue gives away answer, clue length, missing definition. |
| `pdfExporter.js` | pdf-lib vector pages: clue page (even), grid page (odd, black or white style), answer key (4 per page). Embedded fonts. Throws if clues overflow. |
| `cli/build.js` | Deno one-shot proof builder (same modules as the web app). |
| `data/book1-football.json` | Book content (puzzles, entries with clue + glossary definition, seed). |
| `vendor/` | pdf-lib 1.17.1 + @pdf-lib/fontkit 1.1.1 (self-hosted, no CDN dependency). |
| `fonts/` | Arimo Regular/Bold (Apache 2.0) + `FONT-LICENSE.txt`. |
| `index.html`, `styles.css`, `app.js` | Web UI: loads Book 1 instantly via `data/book1-layouts.json`, supports JSON upload/paste, Pre-Flight Linter report, split-screen QA spread preview, solved overlay, regenerate seed, per-puzzle Approve checkbox, optional QR upload, and 1-click PDF export. |

## ❓ OPEN ITEMS
- Confirm black-fill vs white-fill grid from first proof.
- Cover is made elsewhere (spine width depends on final page count).

---

## Journal Log
*   **(December 2, 2026)** - [Planning — no code yet] Read the VFL Hub and WTF AI baton rules. Researched KDP specs (large print 16pt+, embedded fonts, print cost formula, AI disclosure, title limits), crossword styles (American vs themed freeform), and the competitor pages the GM sent. GM decisions: build inside `wtf-ai` (Option B), football terms only, 50 crosswords, $19.97, Puzzle Dictionaries category, 2-page large-print spreads, no stat box, focus on great puzzles. Mistake to avoid: an agent opened a browser to read the Gemini share link without asking, which wastes credits; the GM stopped it. Added the "Preserve credits" rule. Next step: wait for GM's "go", then build the tool + write 50 puzzles, self-check the PDF, push to `preview`.
*   **(December 2, 2026 — later)** - [Puzzle 1 proof built] GM approved Deno for one-shot PDF checks (no npm/servers). Wrote the full launch plan (submit Fri Dec 4 → live Tue Dec 8; KDP fields, categories, keywords, description, cover specs, ads) — saved as conversation artifact `launch_plan.md`. Built `crosswordSolver.js`, `linter.js`, `pdfExporter.js`, `cli/build.js`; self-hosted pdf-lib + fontkit + Atkinson Hyperlegible. Puzzle 1 "Flags on the Play": 31 candidate penalty/official words in priority order → 16 placed (all core penalties in), pre-flight PASS, fonts verified embedded, page size 612×792. Proof = p6 clues, p7 grid (black), p7 alt (white), sample answer page. Learned: a 15×15 freeform grid tops out around 16–18 words, so each puzzle needs a mix of long and short terms; long-only lists stall at ~14. 600 attempts ≈ 3s; 3000 attempts gave no real gain. Nothing committed/pushed yet. Next: GM picks black vs white + feedback → write the 400-word list → 50 puzzles → web UI → push to `preview`.
*   **(December 2, 2026 — proof v2)** - GM feedback on Puzzle 1 proof: format approved ("keep that the same"); black grid background locked; font changed Atkinson → Arimo (no slashed zero); `___` blanks now render as one clean line. Removed the white-grid option page from the proof. Asked GM whether to keep word-length numbers like "(8,4)" on multi-word answers.
*   **(December 2, 2026 — full 50-puzzle Book 1 + web UI)** - GM approved `(8,4)` enumeration + How-to-Play key at the front and asked for all 50 puzzles. Built curated 400-term American football dictionary (`data/book1-football.json`, 50 sub-themed puzzles) and cached solved layouts (`data/book1-layouts.json`) with **400/400** unique glossary terms placed across all 50 grids (16–18 words/puzzle, 0 linter errors, 0 clue leaks). Expanded `pdfExporter.js` with full book assembly (`exportBookPDF`): Title page (p1), Copyright (p2), How to Play & Clue Key (p3), Game-Day Notes (p4), Part I divider (p5), 50 facing spreads (p6–p105), Part II Answer Key divider + 13 4-up solution pages (p106–p119), Part III A–Z Glossary divider + 400-term 16pt dictionary with bold headwords (p120–p155), Back CTA with optional QR slot (p156). Verified all 156 pages (`612x792`, embedded Arimo Regular/Bold, zero overflows). Built web UI (`index.html`, `styles.css`, `app.js`) in WTF navy/crimson and added a `🧩 KDP Puzzles` tile on `src/app/page.tsx` Step 0. Next: GM reviews `football_crosswords_book1.pdf` + creates 17.602"×11.25" cover for 156 white pages (spine ≈ 0.351"), ready to upload to KDP.
*   **(December 2, 2026 — Front Matter Editor)** - Added an **Edit Pages 1–5** button and modal in the web UI (`index.html`, `styles.css`, `app.js`, `pdfExporter.js`). GM can edit Title page, Copyright, How to Play & Clue Key, Notes, and Part I Divider text directly in the browser (auto-saved in `localStorage`), download a 5-page front-matter preview PDF, or export the full 156-page PDF without touching any of the 50 puzzles. Verified both 5-page and 156-page PDF exports via Deno. Pushed to `preview`.
*   **(December 2, 2026 — Front Pages Manager + Parity Guard)** - Upgraded `Front Pages (5)` modal (`index.html`, `styles.css`, `app.js`, `pdfExporter.js`) so GM can remove any or all of pages 1–5, reorder with `▲`/`▼`, add blank pages or custom 16pt text pages, and restore defaults. Added a live odd/even facing-spread parity indicator with a 1-click `+ Add Blank Page to Fix` button whenever front page count is even, plus synced spread preview and Answer Key page numbers automatically. Verified 0, 3, and 5 front page PDF builds via Deno (151, 154, 156 pages). Pushed to `preview`.
*   **(December 2, 2026 — Live Front Preview + Clean Title Page)** - Updated `data/book1-football.json` and `DEFAULT_FRONT_MATTER` to the approved title (`Football Crossword Puzzle Dictionary` / `50 Large Print Crossword Puzzles for Adults & Seniors + A-Z Glossary of 400 Football Terms`). Removed font-size jargon (`"18pt"`, `"16pt"`) from Title Page, Copyright, and How-to-Play copy so Pages 1–3 read cleanly like a real book. Added live Front Pages preview pills (`P1`, `P2-3`, `P4-5`) right before `1..50` in the web UI (`app.js`, `styles.css`) so the GM can inspect Pages 1–5 directly on screen. Verified 156-page PDF + Title Page image via Deno. Pushed to `preview`.
*   **(December 2, 2026 — Simplified How-to-Play)** - Stripped AI filler from Page 3 (`HOW TO PLAY`) down to 3 concise sections: `Multi-Word Answers: (8,4)`, `Blank Lines`, and `Answers & Glossary`. Updated both `pdfExporter.js` and `app.js` preview, verified Page 3 via Deno/sips, and pushed to `preview`.
*   **(December 2, 2026 — Exact 3-Page Front Matter + Full 154-Page PDF)** - Matched the GM's uploaded 3-page PDF (`p1` Title + Author + Copyright + ISBN `9798148276081`, `p2` blank with folio `2`, `p3` `INTRO / HOW TO PLAY` with vector bullets). Default front pages set to 3 (`[{kind:"title"}, {kind:"blank", showFolio:true}, {kind:"howto"}]`), placing Puzzle 1 Clues on p.4 (Left/Even) and Grid on p.5 (Right/Odd). Rebuilt full PDF: **154 pages**, **400/400** glossary terms, Answer Key starts p.105, Glossary starts p.119, `badSize: 0`. Visually verified p1–p4 PNGs. Pushed to `preview`.
*   **(December 2, 2026 — Clean Back Page + Dual QR Support)** - Updated last page (p.154) to show only `THANKS FOR PLAYING` + short review message + open space (removed `"BOOK 1"` and promo box). Added editable Back Page fields (`backHeader`, `backMessage`, `backQr1Label`, `backQr2Label`) and support for up to 2 optional QR codes side-by-side inside the Pages Manager modal (`pdfExporter.js`, `app.js`). Verified p.154 PNG + rebuilt 154-page PDF via Deno. Pushed to `preview`.
*   **(December 2, 2026 — Final PDF Polish, local commit only)** - Centered `THANKS FOR PLAYING` on the back page (p.154) and removed `Part II` / `Part III` labels from the Answer Key (p.104) and A–Z Football Glossary (p.118) divider pages. Rebuilt and visually verified 154-page `football_crosswords_book1.pdf` (`p104`, `p118`, `p154`). Committed locally to `preview` (not pushed yet).
