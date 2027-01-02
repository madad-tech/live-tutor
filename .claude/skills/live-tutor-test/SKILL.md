---
name: live-tutor-test
description: Test Live Tutor for real. Runs tutoring sessions against the real DeepSeek API (or mock mode) in headless Chromium and reports each step, tool call, error, timing and cost, with screenshots of the board. Use after changing the prompt, the tools, the agent loop, pointing, the shared board or the voice, or when asked to diagnose, test or measure the tutor.
---

# Testing Live Tutor

Read `CLAUDE.md` first: it lists the model's known bad habits to look for.

## 1. Start the dev server

Real DeepSeek (about $0.003 per lesson, a few cents for a full run). The key comes from the owner or the environment, never from a file in the repo:

```bash
cd live-tutor && (DEEPSEEK_API_KEY="$DEEPSEEK_API_KEY" NODE_USE_ENV_PROXY=1 ADMIN_PASSWORD=adminpw PORT=3200 node scripts/dev-server.mjs > /tmp/dev.log 2>&1 &) ; sleep 1
```

The tutor needs a signed-in user and lives at `/app`. The dev server allows dev sign-in (`DEV_LOGIN=1` by default): `POST /api/login {"dev":"any@email"}`; `diagnose.cjs` does this itself. For ad-hoc Playwright, call `page.request.post(url + '/api/login', {data:{dev:'t@localhost'}})` before opening `/app`, or start the server with `AUTH=off`.

- `NODE_USE_ENV_PROXY=1` makes Node's fetch use the sandbox proxy; without it requests fail with ENOTFOUND.
- If the environment stores the DeepSeek key as a network secret for api.deepseek.com, use any dummy value for DEEPSEEK_API_KEY: the proxy injects the real one.
- No key: `MOCK=1` instead (canned interactive triangle, fake costs).
- The dev server keeps the admin data in memory (`LT_DEV=1`), which the script reads back.

## 2. Run sessions

```bash
node scripts/test/diagnose.cjs --port 3200 --out /tmp/diag            # default set: math, cell (3 turns), french, chat, quiz
node scripts/test/diagnose.cjs my-sessions.json --port 3200 --out /tmp/diag
node scripts/test/diagnose.cjs --voice ...                            # also exercises DeepSeek TTS (costs ~10x more)
node scripts/test/diagnose.cjs --device phone ...                     # screen: laptop (default), phone, phone-land, tablet
```

The mic with ElevenLabs Scribe (WebSockets can't leave the sandbox, so a stand-in server speaks the same messages and gets the words from the real HTTPS Scribe):

```bash
ELEVENLABS_API_KEY=... GEMINI_API_KEY=... NODE_USE_ENV_PROXY=1 node scripts/test/fake-scribe.mjs 3299      # then the dev server with ELEVENLABS_LISTEN_WS=ws://localhost:3299 GEMINI_LISTEN_URL=http://localhost:3299 (and MOCK=1 for canned lessons)
node scripts/test/listen.cjs --audio dir --version scribe-v3 --only question,barge,yes  # or scribe-v2, google-1; dir: recordings, see the top of the file; --voice elf-sarah lets the tutor's voice leak into the mic
```

`my-sessions.json` is `{ "name": ["first message", "follow-up", ...] }`. Sessions run in parallel; each turn waits until the tutor has finished speaking.

What the app puts right by itself, without paying: `node scripts/test/repairs.cjs --port 3200` shows small faulty pages (too much text beside a drawing, dark pages, lost shapes, a broken number, ...) and measures them, and plays lessons with a canned tutor: a part added later gets explained even when it has flaws.

The second look (public/look.js) without paying: `node scripts/test/look.cjs --port 3200` uses a canned tutor and canned repairs and checks that the board shows the repaired page while the voice talks, that harmful repairs are refused, that an interruption or a refusing provider changes nothing, and that a part added later gets explained even when it has flaws.

Is a change to the drawings better? Don't trust one nice lesson: `scripts/bench/README.md` (real lessons on fixed questions, a blind judge, the same page before and after).

## 3. Read the report

For every turn: time to first text, time until the work is done, time until everything was spoken, the cost line. For every step: tokens (cached), each tool call, and the result it got back. Look for:

- `✗` results: failed edits, points at missing ids, page errors, "Not finished" nudges.
- `⚠ content`: a write_file whose content is tiny. The model copying a placeholder instead of a page (it happened with `(omitted: N lines)`).
- A lesson that ends after one point (`final` too early), or a reply with many steps (splitting).
- What the tutor says out loud about its own trouble ("it wasn't drawing properly") is a symptom; find the step that caused it.

Look at the screenshots in `--out` (`<name>-t<turn>-end.png`, `-p<n>.png` taken while pointing) to judge the drawings and whether points land on the right part.

## 4. Finish

Stop the server (`pkill -f scripts/dev-server.mjs`), `node --check` changed files, `git grep -n "sk-"` must be empty, then commit and push (to `main`, or the working branch you were given). Report the measured numbers to the owner.
