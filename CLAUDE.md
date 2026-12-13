# Live Tutor: notes for Claude

An always-on AI tutor (avatar) you talk to or type to. It answers by voice, draws SVG "papers" on a board while you watch, lets the student draw and write on them with a pen, points at their parts while explaining, and reacts to what the student does on the board (shared board). Deployed on Vercel from `main` (repo `madad-tech/live-tutor`). The README has the user-facing details; this file is what a new session needs to know to work on it.

## How the owner works

- Short, informal messages; wants things done and pushed, not long questions. Work on `main` and push: Vercel deploys `main`.
- Wants to see real results: test with the real DeepSeek API (cheap: a lesson costs about $0.003) and report measured numbers (time, requests, cost), with screenshots of the board.
- Cares a lot about **token cost** and **speed**. Report costs.
- Decisions they made, don't undo them:
  - Papers are **SVG** (branch `claude/svg-board`, 2026-12-13: the owner asked for "all SVG, no HTML", with the student drawing and writing too). HTML only inside `<foreignObject>` for controls. Still no "plot" command: the model writes files with tools, like a coding agent: write_file, read_file, edit_file, view_file (sees a screenshot), point. (Before: HTML papers on `main`.)
  - The student has a **pen** (draw, type text, erase, undo) on every paper; the tutor gets a picture of the board with the ink.
  - **Don't make the model review its work by habit**; view_file only when necessary.
  - Lessons are **staged** (draw a stage, explain it with point, add the next stage) and the board follows the voice.
  - Voice: **DeepSeek text-to-speech** by default, browser voice as fallback.
  - Provider is **DeepSeek** (they have no Anthropic key). Testing on another model would hide DeepSeek-specific bugs.

## Architecture

- `public/app.js`: the agent loop runs **in the browser**. Streams each step from `/api/chat`, runs tool calls **as soon as each call's arguments are complete** (while the model keeps writing), sends results back, at most 20 steps per reply (wrap-up note at 12). Speech queue (independent of the turn), barge-in, echo detection, pointing queue, board display, compaction, saving, cost display, shared-board reactions.
- `public/papers.js`: papers (in memory + localStorage) and the student's ink per paper, the tools, the sandboxed iframe document (`paperDoc`: the SVG goes into a small HTML page on line 1 with the CSP + one-line `HELPER`, `INK_LIB` (pen) and `LIB` (shared board); the ink layer `#lt-ink` is an SVG over the paper; the paper's scripts are deferred, see below), page inspection in an off-screen iframe (errors, counts, captures, empty spots, drawing problems), the shared-board library.
- `api/chat.js`: Vercel function. System prompt + tool definitions, request validation, streams DeepSeek's SSE straight through (`relay`), reading it on the way to record the step (admin) and add `{"lt":{"cost":…}}` after the usage chunk. Mock mode (`MOCK=1`).
- `api/tts.js`: one sentence → DeepSeek TTS (`/v1/tools/tts`, `format: "pcm"`, 16-bit mono 24 kHz). Cost in `x-cost` header.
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

## SVG papers (checked in real tests, 2026-12-13)

- A paper is `<svg viewBox="0 0 1000 600">…</svg>` written as inline SVG in an HTML page (HTML parser, so not strict XML). write_file refuses HTML pages and paths not ending in `.svg`. Old `.html` papers in saved lessons still render.
- Scripts inside inline SVG are parsed as markup ("i<n" starts a tag): `deferScripts` wraps them in CDATA and holds them back (`type="text/x-lt"`); `RUN_SCRIPTS` at the end runs them after the whole drawing loaded, in document order except that a script using a top-level name another declares runs after it (the model put a drag script above the one defining `sx`: "sx is not defined"). Each is padded with newlines so error line numbers are the paper's. Watch the escaping: these helpers are template literals, so in the file a regex `\s` must be written `\\s`, and the closing tag must be `<\/script>` with exactly one backslash (two broke every paper).
- The model hand-wrote ticks and a Bézier for y = x² (curve missed its own points): the prompt now says graphs, ticks and points always come from a script with shared `sx`, `sy`. It also wrote a loop that `break`s at once (empty path): the end-of-reply check reports empty paths.
- Layout check (`drawingProblems`: text overlapping text, text partly off the board, empty paths) runs **once when a reply is about to end** (with `emptySpots`), one combined note. Reported after every staged edit it made the model chase overlaps for 20 steps and break the lesson.
- Write/edit results say "Checked automatically: scripts and controls run without errors." With that, habitual view_file after drawing mostly stopped (Pythagoras with drag: 11 steps/51 s → 1-2 steps/9-13 s).
- Show maths units, not board coordinates: it used to write "base = 400", "a² = 57600".
- Typical: staged lesson 4-6 steps, 12-25 s, $0.002-0.004; reaction to pen work 1 step, $0.0002-0.0009, first words about 4-6 s after the student stops (3 s wait + picture + model). It reads handwritten digits/fractions and simple sketches correctly ("x = 4", "2/5" wrong → hint, "5/6" right, triangle, circle with radius).

## The student's pen

- `INK_LIB` (in the frame, registered before `LIB` so pen mode can stop drags/clicks): modes use/pen/text/erase set by the app (`lt-mode`); strokes simplified (RDP) into `<path id="ink-N">`, text into `<text>`; reported as `lt-event` `ink` (item, box, from/to, closed, ids of the paper's parts under it, big background elements skipped) or `erase`. The app stores ink (`addInk`), groups consecutive strokes into one event, and on the next message attaches a board picture (`boardPicture`) to the user message; compaction keeps the words and drops the picture.
- The tutor can point at `#ink-N`; it can't change ink. Undo/clear in the app post `lt-ink-remove` to the frame (no reload).
- Test pen work with `scripts/test/diagnose.cjs` turns like `{"ink":[{"hand":"x = 4","x":620,"y":500}], "say":"..."}` (a tiny stroke font writes digits, x, y, a, b, c, = + - / ?).

## Behaviours of the model to remember (found in real tests)

- It **copies whatever placeholder** replaces old content in the history. `(omitted: N lines)` in past write_file args was written back as a page. Compaction now deletes `content` from past write_file args (and long old/new strings from edit_file) and keeps only the path; write_file refuses non-HTML content.
- It may put `final: true` on its **first** point, which ended a lesson after one sentence. A reply now ends on a final point only if no paper touched in the reply still has empty stage spots (`emptySpots`); otherwise the model is told which ones (once per reply).
- It splits a lesson over 5-17 requests even when asked for one message. Mostly cached, so cheap, but slower.
- Edits inside an existing `<script>` often fail (whitespace mismatch); the prompt says to put a stage's JS in its own new script inside the spot it fills.
- Fixing a drawing: the prompt makes it view_file before and after (it does, and passes `times` for animations), capped at two rounds per reply. Before the cap it went round 5 times on a moon animation (137 s, $0.015).
- DeepSeek streams sometimes go silent (seen 2 times in about 10 animation replies, once for 4 minutes). The app gives up on a stream after 45 s of silence (`STALL_MS`), keeps what came (minus a half-written call), and carries on, or asks again if nothing came.
- Removing an older screenshot mid-reply changes earlier messages and breaks DeepSeek's cache from there; renders are kept within a reply (`KEEP_IMAGES` 4, about 550 tokens each) and dropped by compaction at the end.
- Maths pages: first drafts were mostly correct (checked 10 lessons by hand); errors were hand-placed axis labels (e.g. "4π" where 2π belongs) and script errors in slider/button handlers that only happen when used. The prompt now says to place ticks with the curve's scale functions and compute every shown number in code; the load check (`pageProblems`) now also moves every slider (min/mid/max), select, checkbox and button and reports errors; errors on the live board are sent with the next message. A screenshot can't tell the model that a curve is mathematically wrong.
- It skipped the opening sentence on follow-up replies (read/write first: 12-19 s of silence). The prompt now says it holds for changes too: back to about 1 s.
- Fix the root cause in prompt + code together; check by running real sessions again.

## Browser gotchas (checked)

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

## Open items (as of 2026-12-13)

- Check the shared board (`a522ee4`) together with compaction and the final/emptySpots rule.
- SVG branch: still seen in real tests: text covered by boxes/foreignObject (the layout check only compares text with text), arithmetic slips in speech (said "a half is six twelfths" for a third), now and then a lesson that rewrites its paper midway (prompt rule added). Merge `claude/svg-board` into `main` when the owner is happy.
- Known limitations: no photo upload of homework; no accounts or lesson list (lessons live in one browser); speech recognition only Chrome/Edge/Safari and uses the browser language; voice languages (switch to browser voice automatically for unsupported ones was offered); no fact check or content filter for young students; maths notation hand-made (pages can't load KaTeX); voice is the main cost.
- An explainer page ("How Live Tutor works") was published as a claude.ai artifact; it describes the app before the shared board.
