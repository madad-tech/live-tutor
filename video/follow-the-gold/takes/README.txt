Real videos made so far (google/veo-3.1-lite on OpenRouter, 720p, no sound). To use one: copy it to ai/<scene>.mp4, run render.cjs --over, then build.sh.

01-fly-1.mp4 (2026-12-25, 6 s, $0.18, from words only): looks real; the bee reaches the drawn bee's place at 3.7 s without any correction. Prompt:
Real macro wildlife documentary footage, slow motion, shot on a 100mm macro lens. A summer meadow in warm morning light, completely out of focus: soft green grass and round blurred spots of yellow, orange and white flowers. A single honey bee flies in from the far left, small and blurred at first, comes closer and into sharp focus, then hovers just right of the centre of the picture, seen exactly from the side, her head pointing right, her wings beating in a blur, her legs hanging, tiny golden pollen grains floating in the light. Fuzzy golden hair on her back, dark glossy eye, striped abdomen. The camera does not move. Very shallow depth of field, natural colours, photorealistic. One bee only. No people, no text.

Not kept ($0.12 each): 07-land from our first picture, 10b-dance from our first and last pictures. They move well but keep our computer-made look, so next time those two from words only, then moved and scaled to fit.

10b-dance-1.mp4 (2026-12-26, meta/muse-video-2 on OpenRouter, 720p, 4 s, $0.32, from words only; this model takes no first or last picture and always makes sound, which we drop): looks real; the dancer starts at the drawn dancer's angle. To fit the scene:
crop=1066:600:55:119,scale=1920:1080:flags=lanczos,eq=gamma=1.38:saturation=1.12:contrast=1.06,unsharp=5:5:0.5,fps=30
Prompt:
Real nature documentary footage filmed inside a living beehive with a macro lens, looking straight down at a vertical honeycomb that fills the whole frame. The camera is locked off and does not move or zoom. The comb is real beeswax: neat rows of regular hexagonal cells, all the same size, some filled with glossy amber honey, some empty and dark, some capped with pale wax.

In the centre of the frame one honey bee performs the waggle dance: she walks forward in a short straight line towards the upper right, shaking her abdomen very fast from side to side while her folded wings buzz, then she stops shaking, turns and circles back to where she started, and begins the straight shaking run again. About twelve other worker bees stand on the comb in a loose ring around her, facing her, following her with their antennae, shuffling a little. The centre of the comb stays visible around the dancer.

The bees are ordinary western honey bees with true anatomy: fuzzy tan thorax, brown and black banded abdomen, six thin dark legs, two pairs of clear veined wings lying flat over the back, worn and slightly different from one another. Dim warm light from one side, soft shadows, darker edges, shallow depth of field, natural colours, slight sensor noise. One continuous shot, no cuts. No people, no text, no floating particles.
