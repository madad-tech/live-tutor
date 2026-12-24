# "The line": launch film, 64 s, 1920x1080

No faces, almost no voice. One chalk line is a thought trying to be understood. Drawn and scored entirely by the code here: no outside site, sound library, stock picture or font.

| Scene | Time | What happens |
|---|---|---|
| 01-thought | 0-8 s | A trembling point becomes a hesitant line. "I don't know how to say it..." |
| 02-machine | 8-20 s | The line is forced into corners, a lever, keys, a search box, and loses its chalk |
| 03-silence | 20-27 s | Straight, thin, silent. "That's not what I meant." |
| 04-listening | 27-37 s | A yellow line comes beside it and follows every tremble |
| 05-understood | 37-49 s | Together: a wave, a leaf, orbits, a whole sky. "...Yes. That." |
| 06-two-halves | 49-55 s | The sky folds into the two halves of the logo. They touch |
| 07-name | 55-64 s | The main line, then the name |

## Make it

```bash
node render.cjs              # the scenes, out/clips (--only 03-silence for one)
python3 sound.py             # the sound, out/sound.wav
./build.sh                   # out/the-line.mp4
node render.cjs --keyframes  # first and last picture of each scene without words, out/keyframes
```

`film.js` is one function of time, `renderFrame(t)`; timings shared with the sound are in `scenes.json`.

## Replacing scenes with a video model

Give the model the scene's first and last picture (`out/keyframes`) and the prompt below, save the result as `ai/<scene>.mp4`, run `./build.sh`. Keep our own 06 and 07: video models distort logos and letters. The handwritten words are part of our clips, so scenes 01, 03 and 05 lose them when replaced (add a voice, or the words again on top).

**Style, for every prompt:** Macro film of a real dark green chalkboard (#1F3A33), one hand-drawn chalk line that draws itself, grainy chalk texture, fine dust falling in soft side light, slow camera, shallow depth of field, quiet and intimate. Only off-white chalk (#EEF3EF); yellow chalk (#F2C94C) only where stated. No people, hands, faces, text or logos.

- **01-thought:** From darkness, a single point of chalk trembles, then becomes a thin hesitant line that wanders, stops, loops back on itself and goes on, as if searching for a word.
- **02-machine:** A faint, cold grid appears. The loose line snaps into right angles, then a tipping lever, a row of typewriter keys, an empty search box. Each snap is hard and mechanical, shakes off dust and leaves the line thinner.
- **03-silence:** The line is perfectly straight, thin and almost erased. Nothing moves but dust. The light narrows around it.
- **04-listening:** The grid fades. A yellow chalk line slowly draws itself below the white one, a little unsure, then moves closer and mirrors each of its trembles, like someone listening.
- **05-understood:** The white and yellow lines, thick and free, flow together as a wave, become the two edges of a leaf with veins, then two orbits around a chalk sun. The camera pulls back to a whole night sky drawn in chalk.

## Voices

The three lines are written, not spoken. Recordings go in `voices/1.wav`, `2.wav`, `3.wav`; `build.sh` places them at 4.3, 22 and 46.6 s. Direction: one person, close to the microphone, almost whispering, unhurried.
