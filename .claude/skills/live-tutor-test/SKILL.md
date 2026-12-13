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

- `NODE_USE_ENV_PROXY=1` makes Node's fetch use the sandbox proxy; without it requests fail with ENOTFOUND.
- If the environment stores the DeepSeek key as a network secret for api.deepseek.com, use any dummy value for DEEPSEEK_API_KEY: the proxy injects the real one.
- No key: `MOCK=1` instead (canned interactive triangle, fake costs).
- The dev server keeps the admin data in memory (`LT_DEV=1`), which the script reads back.

## 2. Run sessions

```bash
node scripts/test/diagnose.cjs --port 3200 --out /tmp/diag            # default set: math, cell (3 turns), french, chat, quiz
node scripts/test/diagnose.cjs my-sessions.json --port 3200 --out /tmp/diag
node scripts/test/diagnose.cjs --voice ...                            # also exercises DeepSeek TTS (costs ~10x more)
```

`my-sessions.json` is `{ "name": ["first message", "follow-up", ...] }`. A turn can also be pen work on the board: `{"ink": [{"line": [x1,y1,x2,y2]}, {"circle": [cx,cy,r]}, {"hand": "x = 4", "x": 620, "y": 500, "size": 55}, {"text": "why?", "x": 600, "y": 560}, {"color": "#1d4ed8"}, {"undo": true}], "say": "optional words"}` (paper coordinates, 1000 x 600; without "say" it waits for the automatic reaction). Screenshots `<name>-t<turn>-ink.png` show the ink before the tutor answers. Sessions run in parallel; each turn waits until the tutor has finished speaking.

## 3. Read the report

For every turn: time to first text, time until the work is done, time until everything was spoken, the cost line. For every step: tokens (cached), each tool call, and the result it got back. Look for:

- `✗` results: failed edits, points at missing ids, page errors, "Not finished" nudges.
- Drawing problems reported at the end of a reply (overlapping/cut-off text, empty paths) and whether one extra step fixed them.
- `⚠ content`: a write_file whose content is tiny. The model copying a placeholder instead of a page (it happened with `(omitted: N lines)`).
- A lesson that ends after one point (`final` too early), or a reply with many steps (splitting).
- What the tutor says out loud about its own trouble ("it wasn't drawing properly") is a symptom; find the step that caused it.

Look at the screenshots in `--out` (`<name>-t<turn>-end.png`, `-p<n>.png` taken while pointing) to judge the drawings and whether points land on the right part.

## 4. Finish

Stop the server (`pkill -f scripts/dev-server.mjs`), `node --check` changed files, `git grep -n "sk-"` must be empty, then commit and push to `main`. Report the measured numbers to the owner.
