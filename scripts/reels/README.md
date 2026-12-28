# Instagram videos made from real Bayna lessons

1080 x 1920, 30 fps. A real lesson is recorded once (`rec.cjs`: every server answer with its timing), then played again in the real app frame by frame with a pretend clock (`play.cjs`), so the picture is smooth and the voice lands on the right moment. Silent waits are left out and the writing of the drawing is sped up (`speed` in `videos.json`). Nothing in the drawing or the words is edited: a wrong take is recorded again.

Voices: the question = ElevenLabs v3 (`voices.mjs` -> `ask/`), Bayna = OpenAI gpt-4o-mini-tts, voice coral (`voice.mjs` -> `voice/`, through the app's own `/api/tts`).

    # app on port 3200 (keys from the environment)
    LT_DEV=1 PORT=3200 node scripts/dev-server.mjs
    cd scripts/reels
    node rec.cjs faster a                  # record a take of a question in questions.json
    node voice.mjs faster-i                # Bayna's voice for a take
    node play.cjs faster-i                 # -> out/faster.mp4 (several minutes)
    node play.cjs faster-i --stills 5,10   # only pictures at these seconds
    python3 check.py faster faster-i       # finished video: size, loudness, words heard against the captions (needs out/<take>.txt = the output of play.cjs)
    bash music.sh voice-only with-music    # background music for all finished videos (two folders; which track and where the end card starts are in the file)
    python3 sync.py out/x.mp4              # sync test, with beeps in place of the voice

The five chosen takes (2026-12-27) are in `takes/`: faster-i, button-f, dates-c, billion-n, mirror-b. News video (2026-12-28): cuba-n, facts as of that day, each claim named with who says it; check the news again before posting or recording it anew. A take needs `rec.json` and `ask.json` (the exact prompt). Voice and review answers were taken out of the recordings.

Music (`music/`): 1-acoustic, 2-modern and 3-cinematic are the three tracks made for the promo film "Follow the gold" (Lyria 4, Google's inaudible AI watermark). 4-sober is a calm 30 s loop for news, from ElevenLabs sound effects (300 credits). `music.py` uses one unbroken piece of a track, so that its last chord comes with the end card, about 14 dB under the voice.
