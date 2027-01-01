---
name: instagram-videos
description: Make vertical Instagram / Reels / Shorts videos for Bayna. Each one is one trendy question, asked aloud, that Bayna answers by drawing and talking in the real app, with music, captions and the "Keep asking." end card. Use when the owner asks for new Instagram videos, reels or shorts, "videos like the other ones", a video about a topic or the news, or changes to one of these videos.
---

# Instagram videos of Bayna

The owner approved this format on 2026-12-28 ("Perfect") and asked to keep it as a skill. Tools: `scripts/reels/` (read its README first). A real lesson is recorded, then replayed frame by frame in the real app with a pretend clock: 1080 x 1920, 30 fps, 30-43 s.

## What a video is

1. The question, spoken from the first moment (ElevenLabs v3), over the finished first drawing (see "The opening").
2. Bayna says one short sentence and draws at once; the drawing fills the board and keeps moving.
3. Five short points. Picture and sentence always match. The fifth is a question to the viewer, for the comments.
4. End card: logo, "Bayna", "Keep asking.", "Coming soon" (remove that line after the launch, January 26, 2027).
5. Quiet music under the voice; its last chord comes with the end card.

## The opening (owner, 2026-12-30)

Instagram's numbers for the first "Red or blue button" (43 s): 65% swiped away, 7 s watched on average. All old videos open on a typed question over plain green, then an empty board. For every video from now on:

1. The first frame already shows the most striking, colorful picture: no plain green, no empty board.
2. The whole question stands over it in large text from the first frame, never typed.
3. Something moves within the first second, and the voice starts at once.
4. No waiting after it; something new on screen every 2 to 3 seconds.
5. The opening never gives away the ending.
6. Important text stays away from the top and bottom edges. Files under 10 MB if possible (`fit.sh`). New versions are named `-v2`; originals are never overwritten.

How: a `hook` entry in `videos.json` (examples: `button2`, `resolutions2`; layout in `hook.css`, code in `overlay.js`). The first drawing is made before the video starts and fills the screen under the question; the camera steps back to the board during the opening sentence; `cam` moves it inside the board: `"sentence number": [[seconds, x, y, zoom], ...]`. `rate` makes the voice faster (1.1). So the first stage has to be complete, colorful and moving by itself ("the balls keep changing between red and blue"). Points of at most 10 words. `CAST=takes/cast-button.json bash q.sh ...` gives a new take the character of an old one. The surest way: write and check the whole page first (`resolutions2.page.txt`, stages switched with `show(n)`), and give it to the tutor in the question; its four takes all had the right drawing, two of them skipped the opening sentence. Since 2027-01-01 this is the usual way for every video: `openings.py` + `pages/` (README, "The `-v2` videos"); 19 videos took about 2 takes each. An opening sentence that sounds like an order ("Say you will meet twelve people") or a description of the scene in the question gets talked about instead of said: leave both out.

## The owner's rules

- **Trendy questions**, the kind people send to a friend or argue about: relationships, money, phones, sleep, pets, games of chance. Not normal science questions. For a US audience, in English, for anyone (not only students).
- Bayna's voice: OpenAI `gpt-4o-mini-tts`, coral. The question: ElevenLabs. Music in every video, no computer-made sound effects.
- No people's faces, no blush or cheek dots on characters, almost no text in the drawing.
- **Redo a wrong take, never edit one to look right.**
- Nothing runs on OpenRouter unless the owner says so for that job. If a key or credit is missing, tell the owner which one.
- Facts are checked with a web search before the prompt is written. Say "in one study" when it is one study, "about" for estimates, and drop a topic whose study did not hold up. Money: "which nobody can promise". Health: no advice.
- News: attribute every disputed claim, take no side, draw no violence, use `4-sober` music, search again right before rendering, and tell the owner to check the news again before posting.

## Steps

Work in `scripts/reels/`. App on port 3200: the start command is in the README (in the cloud the keys are added by the proxy, so dummy values work, and every Node script needs `NODE_USE_ENV_PROXY=1`).

1. **Choose** the questions. If the owner did not name them or say "make them", propose about 10 and let them pick.
2. **Write** each one in `topics.py` (question, opening sentence, drawing, five points, stages, guide character, voice, music), then `python3 topics.py`. It writes `questions.json` and `videos.json`.
3. **Voice of the question**: `node voices.mjs <name>...`, about 50 credits each. Transcribe to check.
4. **Record** two takes each, four at a time: `bash q.sh "ex a" "dog a" "ex b" "dog b"`. 1-3 minutes and about $0.01 each. Expect 2 to 6 takes per video, a hard drawing over 10: after three bad ones, change the prompt, not the number of tries.
5. **Look**: `bash view.sh ex-a dog-a` makes `all.jpg`, one row per take: the end first, then the board at each sentence. Read the sentences in `log/`. Open the good ones at full size before choosing.
6. **Finish** the chosen take: `bash finish.sh ex d` (voice, picture, music, checks; 4-10 minutes, two at a time; not while more than four recordings run). Look at the strip `lk-<name>.jpg` before sending anything (a page reload late in the lesson can restart an animation) and read the check: right words, no "CHECK" beside a caption, about -16 LUFS.
7. **Send** the videos to the owner, with length, cost, and what to check before posting. Send them in groups as they get ready. Commit the topic, the question voice and the chosen take (`python3 keep.py <take>` removes the voice and review answers). The videos themselves are not in the repository.

## Choosing a take: reject it when

- a sentence is missing, said twice or out of order, or a line about the work got in ("I'll start with the stage drawing", "fixing it now"); a natural introduction is fine ("Let me set the stage with our singing monster")
- something shows before its sentence (the goat before the door opens)
- the drawing contradicts the words (Bayna says "three friends", the picture has two lines)
- the guide character stands in a square with scenery, a shape is cut off, stray, or half of the board is empty
- a glow, circle or arrow lands on another part than the one named
- the counts are wrong: count the shapes in code (the first button video said "only forty chose blue" and greyed out sixty)
- a big box or circle covers the whole drawing instead of a part

## Writing prompts that work

- **Exact shapes.** Coordinates on the 600 x 800 board, colors, sizes, counts, whole SVG paths, formulas. Everything left to guess goes wrong: maps, hearts, networks, waves. Test your own path first.
- **Ids for what is pointed at** ("ids b0 to b13", then "(the golden ball, #b0)" in the point). Without them Bayna counts shapes and lights up the wrong one: it said "this golden ball is you" on the pink ball.
- **Stages tied to points**: "add the first stage and say point 1, then add the second stage and say points 2, 3". Without it everything is drawn at once.
- **The guide character goes right after the question**: the part of the app that draws it sees only the start of the prompt and otherwise copies the scenery into a box behind it.
- **One short instruction about talking**: opening sentence, first stage, then nothing until the first point (it is in `TAIL`). "Only six sentences in all" brought more filler, and "no text after the first message" made Bayna draw all stages at once.
- **The points are the words to say.** "The question to me:", "ask me:" and "ask exactly this:" were all read aloud. Write only the question.
- Points of at most 14 words, and the part to point at in brackets before each.
- Many shapes that change together at each stage: give the exact code and the exact list of colors. With the two votes only described, many takes of the hundred balls had wrong counts or script errors; with given code the counts were right in all eight.
- Numbers are drawn to true scale and calculated in code.
- An exactly vertical or horizontal line with a gradient or filter is invisible in browsers: ask for plain stroke colors, or tilt it a little.
- Something that stands at a place and moves: "drawn around (0,0) in a group with transform=translate(x,y), animate only a group inside it". Otherwise it jumps to the top left corner.
- Long clever scripts get reworked until the time is over: say "plain circles, under 25 lines, write it once".
- Every stage or repair can reload the page and start its animations again, so a drawing that builds itself up goes empty in the middle of a sentence. Ask for things that are "visible from the first moment" and only shine, wave or pulse. Hundreds of lines: one single path, no filter (otherwise a render takes 15 minutes).
- The app drops a sentence that repeats an earlier one (`saidBefore` in app.js). A question made of the same words as point 4 ("your dots draw what you love" / "What would your dots draw?") is never heard: use other words.
