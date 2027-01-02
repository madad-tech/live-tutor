# Films

Drawn and scored by the code here: no sound library, stock picture or outside font. No faces. (`follow-the-gold` also has three real shots and its music from AI models, see below.)

- `follow-the-gold/`: 71.5 s, **the current film**. No narrator, fast, and no words but the eight questions (typed and spoken), the slogan and the name. The questions follow one bee, and each answer is a true fact that is drawn: the forces that keep her up and the air her wings move (a real fluid simulation), light from the sun, ultraviolet, pollen, the apple, the crops and the city, the dance in the hive, why cells have six sides. It ends on a honeycomb of regular hexagons: the middle cell fills, then divides equally into the two brackets around "Keep asking", with the name below.
- `follow-the-gold-tall/`: the same film upright (1080 x 1920) for YouTube Shorts and Instagram Reels, see below.
- `keep-asking/`: 103 s. `what-the-bee-sees` slower and with no voice or subtitles: five typed questions, each answered by what is drawn next, a felt piano, and the slogan "Keep asking." It has no pictures of its own: `cut-times.js` says which second of `what-the-bee-sees` is shown when, and holds the questions; `cut.js` types them. The name comes from `APP` in `what-the-bee-sees/film.js`; the slogan is in `cut.js`. Nothing in it comes from an outside service (font: Nunito, OFL, in `lib/fonts`).
- `what-the-bee-sees/`: 76 s, with recorded voices. Someone asks how a bee knows where to go; a voice answers while everything is drawn on the word that names it: ultraviolet, the bee's view of the flower, the dance in the hive, orchards to a whole city, then chalk, the sun's light and the logo.
- `the-song/`: 72 s. A real whale sings and nobody understands; someone listens, and it becomes a clear vector drawing, then the whole world does, then chalk and a solar system where a yellow whale answers.
- `the-dance/`: 48 s, a test of the same idea with a honey bee: its dance tells the others where the flowers are, and nobody knew it was a language. Real bee, vector (the dance is read), chalk (the sun, the planets, a honeycomb, the logo).
- `the-line/`: 64 s, the first idea, all chalk.
- `lib/`: chalkboard and handwriting (`chalk.js`), the whale (`whale.js`: one bent 3D body, lit like a real one or turned into its true outline), the bee (`bee.js`, the same way, with real strands of hair), vector drawing (`vector.js`), instruments (`synth.py`).

```bash
node render.cjs the-song               # the scenes (--only 05-world for one, --stills 11,31 for pictures)
python3 the-song/sound.py              # the sound
./build.sh the-song                    # the-song/out/the-song.mp4
node render.cjs the-song --keyframes   # first and last picture of each scene, without words
```

Each film is one function of time, `renderFrame(t)` in `film.js`; scenes and moments are in `scenes.json`.

## follow-the-gold

```bash
pip install "jax[cpu]"
cd follow-the-gold && python3 air.py 16.5 && python3 air_lines.py   # the air: about 7 minutes, once (out/air.js)
cd .. && node render.cjs follow-the-gold && python3 follow-the-gold/sound.py && ./build.sh follow-the-gold
```

- `script.js` holds every question, the slogan and the name, with their times. The facts are still there in words, switched off (`SHOW_FACTS`): the owner found the text overwhelming. `STORY` says which second of the pictures each second of the film shows, so a part can be shortened, slowed or left out without touching the pictures; `scenes.json` counts in film seconds. The pictures are in `1-fly.js` to `6-divide.js` (`1-forces.js`: the forces); the real honeycomb is `5-hive.js`. 120 beats a minute, so every change is on a half second.
- **No hard changes**: something always stays on screen and becomes the next thing (real bee, drawn bee, the air around her, the meadow she flies over, the flower, the same flower small on the Earth in the chalk sky, the same flower close up, violet flower, real flower, drawn flower, blossom, apple, its tree, city, hive on a roof, its door, real cells, drawn cells, hive on the map, middle cell, brackets). The violet flower and the real one have the same middle, disc, petals, stem and leaves on the screen, so one turns into the other where it stands.
- The owner's choices (2026-12-26): what is real turns into a drawing by being drawn on the screen, outline first, then colour, part after part, never by a fade: the bee (`drawHer` in `1-fly.js`), the flower (`over8` and `cut8` in `4-fruit.js`), the hive; no plant that grows: the drawn bee flies to the flower (`2-meadow.js`); in the chalk picture the flower stays on the screen, small, on a large Earth (`SMALL`, `RE`); the apple hangs in its tree from the start and the camera goes back (`way9`, `zoomA` in `4-fruit.js`); she flies from the city into her hive without a stop (`zoomH`); the hive is real first, then drawn over it cell by cell and bee by bee (`5-hive.js`); the dancing bee always faces the way she walks (`walk`, `placed` in `5-home.js`); at the end only the brackets, "Keep asking" and the name: no gold dot, no mascot.
- **Why she flies** (`1-forces.js`, 2026-12-26; the owner found that the moving air alone did not answer the question): her weight is drawn and she sinks; every stroke pushes air down and the air pushes back, so the lift grows until it is as long as the weight (two marks on each: equal) and she stays up; she leans forward, the slanted push splits into lift and thrust, and drag grows until it is as large as the thrust. The lengths follow from each other (thrust = lift x tan of the lean), and the lift beats as the computed air pushes on the wing (`force` in `air.py`). It is a diagram: the lean is larger than a real bee's. The arrows have no words: the owner had the names removed (2027-01-02); `FORCE_NAMES` brings them back.
- **Sound** (`sound.py`, 2026-12-26; the owner found the first one, all computer tones, not good): music made with Lyria 4 (`music/`, three tracks: `python3 sound.py 1|2|3` for acoustic, modern, cinematic; modern is the one used), the eight questions spoken by one curious voice while they are typed (`voices/ask.mp3` and `ask1.mp3`, ElevenLabs v3 "Chris", `node voices.mjs`; `VOICE=off` gives soft typing instead; the music dips 6 dB under them), the real bee and hive from the takes' own sound, and very few soft effects: one round note when a question is sent, a little air. The music is not cut anywhere near the end (only its first four seconds come twice, and at 18 s two bars that are the same music again): the owner heard joins at 56 and 60 s at once (seconds of the older, 67.5 s film). No drawing sounds: pencil noise was heard as sandpaper.
- `air.py` solves the Navier-Stokes equations in two dimensions around a flapping wing section (Reynolds number 420), shown about 150 times slower than a bee. It is a slice of the air, not a full three-dimensional bee.

**Real shots.** Three scenes are real footage made with Muse Video 2 (OpenRouter): `ai/01-fly.mp4`, `ai/07-land.mp4` and `ai/10b-dance.mp4`. The untouched takes, their prompts and prices are in `takes/`. The model takes no first or last picture, so each take is fitted to the drawing, and the drawing follows the real shot where they meet. Our words, marks and transitions are laid on top:

```bash
python3 follow-the-gold/takes/fit.py            # takes -> ai/01-fly.mp4 and ai/07-land.mp4 (light, place and size of the bee and the flower)
python3 follow-the-gold/takes/straighten.py     # take  -> ai/10b-dance.mp4 (seen from straight above, on the drawn cells)
node render.cjs follow-the-gold --over          # out/over/<scene>.mov for the three, our layer alone
./build.sh follow-the-gold
```

- **01-fly**: from 2.3 s the picture follows the bee, so she stays in one place while she is drawn. The drawn bee starts with the real one's size and tilt (`REAL` in `1-fly.js`) and with the real legs, feelers and wings (`LIMBS`, `FORE`, … in screen pixels, measured on the shot), then the air is painted in behind her and the drawing moves back.
- **07-land**: the real flower has the drawn one's middle, disc and petals. `REAL` in `3-see.js` says where the real bee is (printed by `fit.py`): the drawn bee waits there and flies in with her, and the pollen and the signs follow her on the flower. The flower is drawn from the left round both sides, so the petals under the bee come when she has left.
- **10b-dance**: in `5-home.js`, `KINDS` says which cells are wax, honey or empty, `HER` and `BEES` where each bee is, `REALZ` how large the comb is, so each cell and bee is drawn exactly over the real one. The real shot begins behind the door of her hive; `S0` and `S1` in `5-hive.js` say when the first and the last cell are drawn.

Another take needs these measured again.

`node mark.cjs follow-the-gold` writes `out/follow-the-gold-marked.mp4`: the film with coloured sides wherever a real video goes (`shots` in `scenes.json`; pink = its place is ready, blue = suggested).

### Upright, for phones (`follow-the-gold-tall/`)

```bash
python3 follow-the-gold-tall/real.py            # the real shots, with room above and below (about 2 minutes, once)
node render.cjs follow-the-gold-tall && mkdir -p follow-the-gold-tall/out && cp follow-the-gold/out/sound.wav follow-the-gold-tall/out/ && ./build.sh follow-the-gold-tall
```

- The same scenes, times, music and voice: it has no pictures of its own. `tall.js` makes the canvas upright and says where the camera is at each second (`CAM`); the scenes keep the wide film's coordinates. Where a scene is laid out differently its code asks `up` (from `lib/chalk.js`; undefined in the wide films, whose pictures stay the same bit for bit): the sun above the Earth, the hive above its map, "Keep" above "asking", where the bee waits by the flower. The question box stands at three quarters of the height, above the buttons and captions of the apps.
- The real shots are not made again. The bee and the flower are too wide for a crop, so they keep almost their size and `real.py` continues the blurred meadow above and below (and the flower's stem and leaves); the honeycomb is cropped. The bee comes to the flower from above: the violet picture stays around her until she is where the real one is (`around` in `3-see.js`).

## what-the-bee-sees: voices and name

- Voices are ElevenLabs v3, the only outside service. Lines and voices: `voices/lines.json`. `node voices.mjs [ids]` records them (delete the line's `.words.json`), `node timing.mjs` finds when each word is said, and both `film.js` and `sound.py` follow those times. When a line starts: `say` in `scenes.json`.
- The product's name is never spoken. It is written once at the end: change `APP` in `film.js`, then `node render.cjs what-the-bee-sees --only 09-name` and `./build.sh what-the-bee-sees`.
- For a video model, replace 01, 02 and 03; 03 must END on our last picture, because 04 traces that flower and bee. 01 and 02: the prompts of the-dance. 03: *Real macro footage, a honey bee comes down onto the brown centre of a large yellow flower in a sunny meadow and stays there; a tiny warm light drifts in from the upper right and touches the flower.* The subtitles are part of our clips.

## Replacing scenes with a video model

Give the model the scene's first and last picture (`out/keyframes`) and its prompt, save the result as `<film>/ai/<scene>.mp4`, run `build.sh`. Recorded voices go in `<film>/voices/1.wav`, `2.wav`, `3.wav`. Words are part of our clips, so a replaced scene loses them.

### the-song

Replace **01, 02 and 03**, the real ones. Scene 03 must END on our last picture: scene 04 traces that exact whale. Keep 04-08: the vector whale is traced from our own body, and video models distort logos and letters.

- **01-far:** Real underwater documentary footage, deep dark blue ocean, soft rays of light from the surface. A lone humpback whale emerges slowly from the haze and glides toward the right, one long pale fin sweeping. Marine snow, slow camera, vast and lonely. No people, no text.
- **02-eye:** Real underwater close-up: the head and eye of a humpback whale gliding past very near, wet dark skin, grooves of the throat, knobs and barnacles, light rippling on its back. It seems to look at us. Slow, silent.
- **03-alone:** Real underwater footage, side view of the whole humpback whale in the middle of an empty ocean, almost still. A tiny warm yellow light drifts in from the upper right and stops beside its eye.

### the-dance

Replace **01, 02 and 03**; 03 must END on our last picture, because 04 traces that exact bee. Keep 04-07.

- **01-meadow:** Real macro nature footage, a summer meadow out of focus in warm morning light. A single honey bee flies in from the far left and hovers near the centre, facing right, wings a blur, pollen drifting. No people, no text.
- **02-eye:** Real extreme macro of a hovering honey bee's head: large dark compound eye, golden hairs, antennae moving a little.
- **03-dance:** Real macro footage, side view of the whole honey bee hovering, shaking its body quickly from side to side in short bursts. A tiny warm yellow light drifts in from the upper right and stops at its eye.

### the-line

**Style, for every prompt:** Macro film of a real dark green chalkboard (#1F3A33), one hand-drawn chalk line that draws itself, grainy chalk, fine dust falling in soft side light, slow camera, quiet and intimate. Off-white chalk (#EEF3EF); yellow (#F2C94C) only where stated. No people, hands, faces, text or logos.

- **01-thought:** From darkness, a point of chalk trembles, then becomes a hesitant line that wanders, stops, loops back and goes on, as if searching for a word.
- **02-machine:** A cold grid appears. The line snaps into right angles, a tipping lever, a row of keys, an empty search box, thinner each time.
- **03-silence:** The line is straight, thin, almost erased. Only dust moves.
- **04-listening:** The grid fades. A yellow line draws itself below the white one, moves closer and mirrors each of its trembles.
- **05-understood:** Both lines flow as a wave, become the edges of a leaf, then orbits around a chalk sun; the camera pulls back to a whole chalk sky.
