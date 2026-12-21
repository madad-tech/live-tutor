# Promo video (52.5 s, 1920x1080, 30 fps)

Real footage from Alibaba's `wan3.0-video` (Token Plan) that splits into a paper-cut SVG world along the logo's zigzag cut; the mascot is the logo itself (two bracket halves, face in the window between them) and morphs into a pointer, a circle, a star and back. Voice: ElevenLabs Eleven v3, Sarah (`lines.txt`; line 5 was finally "Now move something on the board... [curious] and it sees what you did."). Music and sound effects are synthesized in `audio.py`.

Scenes: stuck at night (real) → pencil on paper (real) → split into paper → logo halves fly in and snap into the mascot → it draws a right triangle → zoom out to the app → squares on the sides, 9 + 16 tiles slide into c² → the student drags a vertex, numbers update, the mascot reacts → zoom through the mascot's window into the real smiling student → languages as paper stickers → split into the green end card.

## Rebuild

Work in a scratch folder with `anim.html`, `render.cjs`, `stills.cjs`, `audio.py` copied into it.

1. Clips: `POST https://token-plan.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis` with `X-DashScope-Async: enable`, `{"model":"wan3.0-video","input":{"prompt":...},"parameters":{"size":"1920*1080","duration":5}}`, then poll `GET /api/v1/tasks/<id>` for `output.video_url` (about 4 min each). Save as `clips/{stuck,pencil,smile,world}.mp4`, then `ffmpeg -i clips/X.mp4 -vf scale=1920:1080 -q:v 2 frames/X/%04d.jpg`. Prompts used:
   - stuck: "Cinematic shot at night: a 15-year-old student sits at a small wooden desk lit by a warm desk lamp, a math notebook open, pencil tapping, looking puzzled and tired, rubbing their forehead. Soft film grain, shallow depth of field, cozy bedroom, muted green and warm cream tones, slow push-in camera."
   - pencil: "Extreme close-up top-down shot of a hand holding a pencil over a sheet of cream paper with a hand-drawn right triangle, the pencil hesitates and slowly draws a small square on one side of the triangle. Warm lamp light, paper texture visible, shallow depth of field, calm, cinematic."
   - smile: "Cinematic medium shot: a teenage student at a desk at night looks at a laptop screen, their face lit by the screen's soft glow, eyes widen and they break into a delighted smile of understanding, nodding. Warm lamp, cream and deep green tones, film grain, slow camera drift."
   - world: "Quick cinematic montage feel, single shot: a girl sitting on a sunlit kitchen table in the morning talks to a tablet propped against a mug, she gestures and laughs, natural daylight, cream walls, green plants, shallow depth of field, handheld camera."
2. Voice: each line of `lines.txt` → `POST https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL?output_format=pcm_24000` with `model_id: eleven_v3` → `vo/l1.pcm` … `vo/l7.pcm` (`l5b.pcm` for line 5). The start times are `VO` in `anim.html`; build `vo/track.npy` and `vo/env.json` (the mouth follows the voice loudness per frame).
3. Fonts: DM Sans and Caveat woff2 from Google Fonts into `fonts/dmsans.woff2`, `fonts/caveat.woff2`.
4. `node stills.cjs 12.4 26 48.3` for test frames, `WORKERS=4 node render.cjs 0 1575 1 out` (about 2 min), `python3 audio.py` → `mix.wav`, then
   `ffmpeg -framerate 30 -i out/%05d.jpg -i mix.wav -c:v libx264 -crf 17 -pix_fmt yuv420p -c:a aac -b:a 192k -af loudnorm=I=-14:TP=-1.5:LRA=11 -shortest live-tutor-promo.mp4`.

`record.cjs` records a real lesson (page video + every audio buffer the app plays); it was used only for ideas.
