# Live Tutor: notes for Claude

An always-on AI tutor (a small character on the board) you talk to or type to. It answers by voice, draws HTML "papers" on a board while you watch, points at their parts while explaining, and reacts to what the student does on the board (shared board). Deployed on Vercel from `main` (repo `madad-tech/live-tutor`). The README has the user-facing details; this file is what a new session needs to know to work on it.

## How the owner works

- Short, informal messages; wants things done and pushed, not long questions. Work on `main` and push: Vercel deploys `main`.
- Wants to see real results: test with the real DeepSeek API (cheap: a lesson costs about $0.003) and report measured numbers (time, requests, cost), with screenshots of the board.
- Cares a lot about **token cost** and **speed**. Report costs.
- Decisions they made, don't undo them:
  - Papers are **HTML** (not SVG only, no "plot" command). The model writes files with tools, like a coding agent: write_file, read_file, edit_file, view_file (sees a screenshot), point.
  - **Don't make the model review its work by habit**; view_file only when necessary.
  - Lessons are **staged** (draw a stage, explain it with point, add the next stage) and the board follows the voice.
  - Voice: **browser voice by default** (owner's choice, 2026-12-13); options: OpenAI `gpt-4o-mini-tts` voices (`gpt-coral`, …; `OPENAI_API_KEY`) and DeepSeek TTS (stella, tide). Same PCM format (16-bit mono 24 kHz). Saved choice key `lt-voice2`.
  - Provider is **DeepSeek** (they have no Anthropic key). Testing on another model would hide DeepSeek-specific bugs.

## Architecture

- `public/app.js`: the agent loop runs **in the browser**. Streams each step from `/api/chat`, runs tool calls **as soon as each call's arguments are complete** (while the model keeps writing), sends results back, at most 20 steps per reply (wrap-up note at 12). Speech queue (independent of the turn), barge-in, echo detection, pointing queue, board display, compaction, saving, cost display, shared-board reactions.
- Player (`app.js`, "the player" section): each speech item that starts becomes a scene `{item, board}` (`scenes`, `cursor`); `replay {i, ctl}` replays earlier scenes (live queue waits; a live item cut by ⏮ is requeued); `paused` suspends the AudioContext / speechSynthesis, and `playTimer` timeouts don't count paused time. `stopSpeech()` (any interrupt, typing, sending) ends replay and pause. `showActive` does nothing during replay.
- `public/character.js` (LIV-15/18): the character on a layer above the board (`#stage`, board units like the papers, clicks pass through). **Drawn by the choreographer** (owner's choice, 2026-12-16: the second model draws the character and new versions of it, not a fixed puppet). Each drawing follows a parts contract (viewBox -50 -60 100 110; ids eye-l/r, pupil-l/r, mouth, mouth-open, arm-l/r with data-pivot/data-hand; data-head), cleaned by `cleanSvg` (ids prefixed, parts marked data-part); the engine adds blink, talking mouth, arm angles, bob/tilt, a light rim, thought bubble and held object on top of whatever is drawn. `DEFAULT_CHARACTER` stands in until the lesson's drawing arrives. One rAF loop. Default behaviours from the app's mood (`chMood` in app.js: idle/listening/thinking/speaking/writing), `pointAt(box)` for each point (box comes back from the helper's `lt-point`), `writingAt(region)` from the page's layout comment, `sentence({steps, dur, pointBox})` plays plan steps (a late plan still applies its `as`/`prop`), `stop()`/`turnToStudent()` on interrupt/barge-in. Keeps off text, `data-lt-drag`/controls (`lt-boxes` from the shown frame: els, texts, hot) and the student's drag area (`lt-busy`), settles off text after arriving. Each page may have its own character (owner's choice, 2026-12-16): characters are sets of versions (`sets`, `pageSet` path -> set), `setPage(path)` from `showPaper` switches to the page's set, `newForPage`/`keepForPage` record the choreographer's decision (app.js `pageCharacter`: on a new page's title while it streams, or when its write_file runs; skipped for the first page of the reply that drew the lesson's character; `madeFor` tells the model what the current character was drawn for, without it the model always answered KEEP). Versions are drawn from and added to the character shown when asked. Objects are shared. Built-in pen/pointer/magnifier; drawn ones saved with the lesson (`cast` in `lt-lesson`: sets, pages, active, props, about; older `looks` format still loads). `#ch-look[data-look]` and `window.ltCharacter` are for tests.
- Character directions (LIV-16/17): the `direct` tool returns at once; app.js groups directions per stage with the sentences that follow (`chOpen`; a group with no sentences yet stays open across steps and stages; directions after the last sentence carry over), sends each group once to `/api/choreo` (at the next stage with sentences, the end of a step, the end of the reply, or when the voice reaches it), and plays the checked steps (`checkPlan`) when each sentence starts. `api/choreo.js`: plan = DeepSeek flash, thinking off, `response_format: json_object`, picture first (`paperView` in papers.js: 500x300 JPEG + element boxes, with 9 points along lines/curves), returns steps + `draw` list; `mode: "draw"` (kind character/look/prop) = plain-text SVG answer, messages [DRAW_SYSTEM, lesson's first request, base SVG, ask] so the base is cached for every version. app.js `drawCharacter` starts with the lesson's first message, `drawThing` per missing version/object (also ones a plan uses but forgot to list). All recorded with `kind: "choreo"` (admin tag; inputs start with "[" so they aren't taken for the student's words).
- `public/papers.js`: papers (in memory + localStorage), the tools, the sandboxed iframe document (`paperDoc`: CSP blocking all network + a one-line `HELPER` script injected before the paper's code), page inspection in an off-screen iframe (errors, counts, captures, empty spots), the shared-board library.
- `api/chat.js`: Vercel function. System prompt + tool definitions, request validation, streams DeepSeek's SSE straight through (`relay`), reading it on the way to record the step (admin) and add `{"lt":{"cost":…}}` after the usage chunk. Mock mode (`MOCK=1`).
- `api/tts.js`: one sentence → DeepSeek TTS (`/v1/tools/tts`, `format: "pcm"`) or OpenAI (`/v1/audio/speech`, `gpt-<voice>`, `response_format: "pcm"`, 501 without `OPENAI_API_KEY`), both 16-bit mono 24 kHz. Cost in `x-cost` header.
- `api/admin.js` + `public/admin.html|js|css`: admin page at `/admin` (password `ADMIN_PASSWORD`): costs per day, conversations, every step with tool calls and results.
- `api/_lib.js`: prices (single source), storage (Upstash Redis REST, or in-memory when `LT_DEV=1`, which the dev server sets), recording, daily limit (`DAILY_LIMIT_USD`), access code (`ACCESS_CODE`). Files starting with `_` in `api/` are not endpoints.
- `scripts/dev-server.mjs`: local server only (excluded by `.vercelignore`). **Never put a server file at the repo root**: Vercel detected a root `server.mjs` as the app and every page failed.

## DeepSeek facts (checked)

- OpenAI-compatible `https://api.deepseek.com/chat/completions`. `deepseek-chat` is served by **deepseek-flash** (DeepSeek-V4.1-Flash, text + images). `deepseek-v4-pro` is text only.
- **Images inside a `tool` message are not seen.** view_file returns text, and the app adds a separate `user` message with the image.
- Every assistant `tool_calls` must be followed by a tool message per call (else 400). `interrupt()` fills missing ones with "Not run: the user interrupted.".
- A `tool` message followed directly by a `user` message is accepted, which is how a reply can end on a final point with no extra request.
- `stream_options: {include_usage: true}` gives usage (with `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`) in the last chunk.
- Prices (US$/1M tokens, peak): flash 0.006 cached in / 0.30 in / 1.20 out; off-peak half (peak = 01-04 and 06-10 UTC, Mon-Fri). TTS $0.225 / 10k characters (limited-time price, list $0.45). The voice costs about 10x the AI.
- TTS voices `stella` (default) and `tide`. Languages: en, zh, yue, ja, ko, ms, ar, id, th, vi; not French/Spanish/German. First audio about 1.2-1.5 s; synthesis about 3x faster than playback.

## Behaviours of the model to remember (found in real tests)

- It **copies whatever placeholder** replaces old content in the history. `(omitted: N lines)` in past write_file args was written back as a page. Compaction now deletes `content` from past write_file args (and long old/new strings from edit_file) and keeps only the path; write_file refuses non-HTML content.
- It may put `final: true` on its **first** point, which ended a lesson after one sentence. A reply now ends on a final point only if no paper touched in the reply still has empty stage spots (`emptySpots`); otherwise the model is told which ones (once per reply).
- It splits a lesson over 5-17 requests even when asked for one message. Mostly cached, so cheap, but slower.
- Edits inside an existing `<script>` often fail (whitespace mismatch); the prompt says to put a stage's JS in its own new script inside the spot it fills.
- Fixing a drawing: the prompt makes it view_file before and after (it does, and passes `times` for animations), capped at two rounds per reply. Before the cap it went round 5 times on a moon animation (137 s, $0.015).
- DeepSeek streams sometimes go silent (seen 2 times in about 10 animation replies, once for 4 minutes). The app gives up on a stream after 15 s of silence (`STALL_MS`, was 45 s), keeps what came (minus a half-written call), and carries on, or asks again if nothing came.
- Removing an older screenshot mid-reply changes earlier messages and breaks DeepSeek's cache from there; renders are kept within a reply (`KEEP_IMAGES` 4, about 550 tokens each) and dropped by compaction at the end.
- Maths pages: first drafts were mostly correct (checked 10 lessons by hand); errors were hand-placed axis labels (e.g. "4π" where 2π belongs) and script errors in slider/button handlers that only happen when used. The prompt now says to place ticks with the curve's scale functions and compute every shown number in code; the load check (`pageProblems`) now also moves every slider (min/mid/max), select, checkbox and button and reports errors; errors on the live board are sent with the next message. A screenshot can't tell the model that a curve is mathematically wrong.
- It skipped the opening sentence on follow-up replies (read/write first: 12-19 s of silence). The prompt now says it holds for changes too: back to about 1 s.
- **Thinking mode** (why opencode writes better): `deepseek-chat` = flash with thinking OFF; opencode uses thinking. Measured on 6 lessons: thinking low = first word after 29-188 s, about 2x cost, cleaner layouts; high = 90-120 s, 4-6x cost. Too slow for a live tutor: default stays off (`THINKING` env / `effort` in the request body can turn it on; reasoning_content is kept within a reply and dropped by compaction; the API accepts history without it).
- **Layout**: the model's pages often had labels on lines, cards over the drawing, overlapping cards, cut-off text. Fixes: the prompt asks for a layout plan comment (boxes on the 1000x600 board) and label rules; after every write/edit the helper runs a layout check (text over text, text hidden under a box/shape, text cut off by the board or its container, cards overlapping, text cards on top of the drawing, re-checked 1.6 s later on animated pages) and the app adds a pixel check (capture with all text hidden: labels over busy lines/shapes, a line through a label, low contrast). Problems go back in the tool result with positions; each is reported at most twice per reply. Measured: 12 lessons, the final pages went from 6/12 with visible faults to clean or nearly clean. Check time is about 1.1 s per write/edit.
- **Correctness**: the prompt asks for a `<!-- facts: ... -->` comment right after the doctype (the key facts the drawing must get right), like the layout plan: cheap reasoning inside the file, no delay. Before it: Pythagoras squares on the wrong sides, demand curve sloping up. After it: Pythagoras (2 versions), supply/demand shift, Taylor, lens all right; moon phases still had the new moon in the wrong place.
- **Silent gaps** (measured with `window.ltTrace` events say/hush/board/ask/done; diagnose.cjs prints first audio, silent gaps, board changes per turn): spoken text before a tool call waited for whitespace after punctuation, so the first sentence was held until the call ended (first audio 6-50 s). The speech buffer is now flushed on the first tool_call delta. The prompt asks for 2-3 teaching sentences (~10 s) before any new paper. Measured on 6 lessons: first audio 1.4-2.8 s, 0 s silent gaps.
- **Fix rounds hidden**: while a written page is being checked, or for up to 15 s (`FIX_HOLD_MS`) after a check found problems, the board keeps the previous good version; queued points on a flagged version get the fixed content. Released at turn end / interrupt. Board changes per lesson went from up to 11 to 1-6.
- edit_file accepts a match that differs only in leading/trailing spaces per line (like opencode) when exactly one place matches.
- Fix the root cause in prompt + code together; check by running real sessions again.
- **Drawing library / maths / fixer (2026-12-15, LIV-2/4/5/7/8).** Papers get `LT` (`public/lt-draw.js`, joined into one line, so block comments and semicolons only) and, only when they call `LT.math`, KaTeX (`public/vendor/katex-inline.js`, rebuild with `scripts/build-katex.mjs`). In real runs the model used `LT.axes`/`LT.label`/`LT.math` but not `LT.triangle`. It once put the stage spots above the setup script (`ax is not defined` on reload); the prompt now says setup first. A stage edit that only fills an empty spot is patched into the running frame (`lt-patch`, `filledSpot`), no reload. The page check runs `LT._fix` first: it moves flagged hand-placed SVG `<text>` and writes the moves back (`applyFixes`: x/y in the tag, or a `<script data-lt-fix>` for script-made labels with an id). On the saved real pages it fixed 4 of 11 problems with no regressions; it skips HTML text, transformed or animated text, and text rewritten by scripts. The layout check treats a KaTeX formula as one text block.
- **Pen (LIV-6): removed (2026-12-15)** at the owner's request: no student drawing on the board for now (the pen, its toolbar and the 📓 notebook page are gone; old `lt-ink` data is deleted on load).

- **Repeats (2026-12-16)**: the tutor often said sentences twice in one reply. In the recorded runs before the fix, 16 of 41 replies had a near-word-for-word repeat. Causes:
  - a final point said, but an edit in the same message had layout problems: it rebuilt the page and explained it all again;
  - a final point refused for empty spots: it removed them and said the same final point again;
  - a page rewritten mid-reply was explained again;
  - the wrap-up note's "finish with one short sentence" made it ask its question again.

  Fixes:
  - app.js `saidBefore` drops a sentence already said in the reply (all meaning words of a short one, 3/4 of one of 8+ words, unless it adds a number, letter, direction or month); checked on about 60 recorded lessons with no wrong drops.
  - The "closing" state after a final point (ends when quiet fixes work, at most `CLOSING_STEPS` 3 more requests, plain text not spoken; only failed points → end).
  - `idCount`: pages sometimes have the same id twice, so a removed empty spot is told apart from a filled one.
  - A reminder appended to edit results with problems on a page it already talked about.
  - A prompt line.

  Measured (real DeepSeek, `heard` = trace `item` events, diagnose prints "⚠ heard twice"): after the fix, 48 replies (559 sentences heard): 2 reworded repeats got through with the first 80% rule (now 3/4), none in the 18 replies with the final code. A/B on the same 8 lessons: old 3/8 replies with repeats, new 0/8; 83 vs 88 requests, $0.048 vs $0.057.

  Not fixed: the model sometimes fixes its first page for many requests before explaining (seen 2-3 of 8 lessons with old and new code alike, e.g. seasons/galaxies/moon), and talks out loud about its repairs ("The hypotenuse square went the wrong way") despite the prompt.
- **Character (2026-12-16, 11 real lessons)**: with "only when it helps" in the prompt the model never called `direct` (0 in 4 lessons); "one direction per stage" plus a `direct` in the example lesson gives 1-7 per lesson. Choreographer: 1.0-2.4 s, $0.00045 per call on average, cache hit only on the system prompt (~512 tokens). It follows curves well once it gets points along them (with only boxes it guessed). The model sometimes gives a `direct` in one step and its points in the next (handled by keeping the group open). Lesson cost and step count are the same as without the character (compared on the same 4 lessons twice: both $0.003-0.022, 3-20 steps). Drawn character (6 real sessions): DeepSeek draws a whole contract-following character in 2.9-4.8 s ($0.0006-0.0014, 1-2.2k output tokens, ~370 tokens/s), every drawing kept the part ids; plans 0.9-1.3 s, $0.0002. With "use feelings in any reply" the tutor directs "look confused" when it doesn't understand the student (2 of 3 tries) and "delighted" when they're right. A version in the first reply shows ~3.5 s after its sentence starts (the base must be drawn first). The model sometimes mixes Chinese into a reply after a failed tool call (seen once, unrelated to the character). Page decisions (2 lessons): same subject (x² then x³) → KEEP (2 output tokens, 0.7-1.1 s, $0.00004); new subjects (plants, moon after x²) → new characters (3.0-3.4 s, $0.0008-0.001).

## Browser gotchas (checked)

- The page's own CSS applies to the pointing overlay too: a page rule `svg{width:620px}` shrank the effects' SVG and moved circles off their targets. The overlay SVG is pinned with inline `!important` sizes.
- Text in the HELPER/LIB template literals: a regex `\s` must be written `\\s` in the source (a single backslash disappears in a template literal).

- The page's own CSS also applies to the capture wrapper (`<svg><foreignObject>`): a page rule like `svg{position:absolute;left:20px;top:70px}` shifted the whole picture, so dark pages were compared to white (false "contrast 1.1:1", 12 useless edits on a moon lesson) and view_file showed a shifted image. The wrapper is now pinned with inline `!important` styles.
- Capture pages via SVG `<foreignObject>` drawn to a canvas from a **data: URL** (a blob: URL taints the canvas). Canvases are replaced by imgs first.
- `requestAnimationFrame` does not fire in a hidden/off-screen iframe: the helper uses `setTimeout`. The inspection frame is therefore inside the viewport but invisible (opacity 0, z-index -1), so animations run.
- view_file `times` (up to 6 ms moments): the helper snapshots the page at each moment, freezing CSS/Web animations (computed values inlined) and SMIL (transforms baked with `getScreenCTM`, elements removed), and the app stitches them into one labelled image.
- The HELPER is injected as **one line** so script error line numbers match the paper.
- Papers are always laid out at 1000x600 and scaled (CSS transform) to fit; regions for `point` are in that space.
- AudioContext needs a user gesture: unlocked on the first pointerdown/keydown.

## Testing

```bash
# mock mode, no key, fake costs
MOCK=1 ADMIN_PASSWORD=adminpw PORT=3200 node scripts/dev-server.mjs
# real DeepSeek (this sandbox needs NODE_USE_ENV_PROXY=1 for Node's fetch to use the proxy)
DEEPSEEK_API_KEY=... NODE_USE_ENV_PROXY=1 ADMIN_PASSWORD=adminpw PORT=3200 node scripts/dev-server.mjs
```

- Playwright + Chromium are preinstalled in the cloud sandbox (`require('playwright')`). Use the skill `.claude/skills/live-tutor-test` and `scripts/test/diagnose.cjs` to run real sessions and get per-step reports (it reads them back through `/api/admin`).
- The network must allow `api.deepseek.com` (the owner's "live-tutor" cloud environment does).
- **The DeepSeek key is never committed or written to a file.** Pass it as an env var in the command only. Before every push: `git grep -n "sk-"` must find nothing. The production key is the Vercel env var `DEEPSEEK_API_KEY`.
- `node --check` every changed JS file. Voice tests need Chromium flag `--autoplay-policy=no-user-gesture-required`.

## Open items (as of 2026-12-15)

- Check the shared board (`a522ee4`) together with compaction and the final/emptySpots rule.
- Known limitations: no photo upload of homework; no accounts or lesson list (lessons live in one browser); speech recognition only Chrome/Edge/Safari and uses the browser language; voice languages (switch to browser voice automatically for unsupported ones was offered); no fact check or content filter for young students; voice is the main cost.
- Character: LIV-19 (a fast vision model reacting between replies) is not done: it needs the student pen (removed) and a new provider. Not yet tested on a real phone or with Safari's speech events.
- An explainer page ("How Live Tutor works") was published as a claude.ai artifact; it describes the app before the shared board.
