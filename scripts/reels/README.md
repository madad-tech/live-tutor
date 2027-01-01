# Instagram videos made from real Bayna lessons

1080 x 1920, 30 fps. A real lesson is recorded once (`rec.cjs`: every server answer with its timing), then played again in the real app frame by frame with a pretend clock (`play.cjs`), so the picture is smooth and the voice lands on the right moment. A video ends when the last sentence is over; repairs of the drawing after that are not shown. Silent waits are left out and the writing of the drawing is sped up (`speed` in `videos.json`). Nothing in the drawing or the words is edited: a wrong take is recorded again.

Voices: the question = ElevenLabs v3 (`voices.mjs` -> `ask/`), Bayna = OpenAI gpt-4o-mini-tts, voice coral (`voice.mjs` -> `voice/`, through the app's own `/api/tts`).

The whole method, with the owner's rules and how to write the prompts: `.claude/skills/instagram-videos/SKILL.md`.

    # app on port 3200, from the repository's root (keys from the environment)
    LT_DEV=1 PORT=3200 FREE_DAILY_USD=20 node scripts/dev-server.mjs
    cd scripts/reels
    python3 topics.py                      # the questions -> questions.json and videos.json
    node voices.mjs ex                     # the spoken question -> ask/
    bash q.sh "ex a" "ex b"                # records takes (rec.cjs), four at a time -> takes/, sentences in log/
    bash view.sh ex-a ex-b                 # all.jpg: one row per take, the end first, then the board at each sentence
    bash finish.sh ex a                    # a chosen take -> final/bayna-ex.mp4: voice, picture, music, checks, lk-ex.jpg
    python3 keep.py ex-a                   # takes the voice answers and screenshots out, before committing the take

The single steps, if needed: `voice.mjs ex-a` (Bayna's voice), `hear.py ex-a` (each sentence as heard), `play.cjs ex-a` (picture and voice -> `out/`; `--stills 5,10` = only pictures at these seconds), `music.py`, `check.py` (size, loudness, words heard against the captions), `music.sh` (music for a whole folder), `sync.py out/x.mp4` (sync test, with beeps in place of the voice).

The five chosen takes (2026-12-27) are in `takes/`: faster-i, button-f, dates-c, billion-n, mirror-b. News video (2026-12-28): cuba-n, facts as of that day, each claim named with who says it; check the news again before posting or recording it anew. Fifteen more on 2026-12-29 (`topics.py`): song-a, latte-c, five-g, resolutions-b, happy-d, ex-d, line-e, scroll-f, dog-g, night-i, birthday-l, friends-p, insta-p, voice-o, doors-q. The split of the latte's price is our own estimate from coffee shops' published costs (the video says "rough numbers"). A take needs `rec.json` (or `rec.json.gz`) and `ask.json` (the exact prompt). Voice and review answers were taken out of the recordings.

Music (`music/`): 1-acoustic, 2-modern and 3-cinematic are the three tracks made for the promo film "Follow the gold" (Lyria 4, Google's inaudible AI watermark). 4-sober is a calm 30 s loop for news, from ElevenLabs sound effects (300 credits). `music.py` uses one unbroken piece of a track, so that its last chord comes with the end card, about 14 dB under the voice.

## The `-v2` videos: the finished drawing from the first frame (2026-12-30 and 2027-01-01)

`openings.py` holds all of it per video: question on screen, opening sentence, points with what they point at, camera, music. The drawings are whole pages written by us, `pages/<name>.page.txt` after the shared `pages/_pre.page.txt` (classes `pu` `tw` `sp` `fl` = pulse, twinkle, spin, float; `put`, `rep`, `ball`, `tick`; `data-f="2-3"` = shown in stages 2 and 3; `show(n)` = next stage). Bayna gets the page in the question, so a take is nearly always right the first time.

    node stages.cjs ex                     # out/pg-ex.jpg: the page at each stage, and its script errors
    python3 openings.py                    # questions.json and videos.json get "ex2", cast/ex.json = the guide character of the old take
    bash record2.sh "ex2 a"                # a take, with that character
    python3 verify.py ex2-a                # sentences word for word? page unchanged?
    bash render2.sh "ex2 a"                # voice, picture, music, checks, under 10 MB -> send/bayna-ex-v2.mp4

`hook.pre` in `videos.json` moves the camera while the question is asked (every-year-feels-faster). `verify.py` names parts of the page that differ: small margins are harmless, look at the take (`view.sh`) before rendering.

**Chosen takes**: billion2-b, birthday2-a, cuba2-c, dates2-h, dog2-c, doors2-b, ex2-a, faster2-d, five2-a, friends2-a, happy2-a, insta2-a, latte2-a, line2-a, mirror2-b, night2-b, scroll2-a, song2-e, voice2-a.

Found while making them:
- The replay (`fake.js`) holds back the lesson's answers until the finished first drawing is on the board: a point that waits keeps the board as it is, so the drawing would never appear. `node play.cjs <take> --stills 0.05` shows in under a minute whether the opening works.
- Listen to length as well as words (`hear.py`): one sentence had 1.8 s of silence around it. Rename that file in `voice/` and run `voice.mjs` again.
- Look at which thing is on screen at each sentence in the strip: in song2-c the bubble gum came one sentence early.
- At most two renders and one recording at a time, otherwise everything gets slower.
