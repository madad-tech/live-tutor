# Questions for the Instagram videos. `python3 topics.py` writes questions.json (the prompts) and videos.json (title on screen, voice, music); older entries in both files are kept.
# To add one: copy a block, change it, run the file. The rules for prompts that work are in .claude/skills/instagram-videos/SKILL.md.
import json

# said at the end of every prompt
TAIL = " This is for a 25-second video. Say exactly the opening sentence, then draw the first stage right away and say nothing more until the first point. Draw one stage, point at it, and only then draw the next one. Never say what you draw, will draw or repair, no introductions to the drawing, and never say a sentence twice. After that speak only by pointing at the drawing: exactly 5 points, each one short, friendly spoken sentence of at most 14 words, very close to the words given, then stop; the fifth is a question to the viewer, and nothing comes after it. Point at small, precise parts with glow, circle or arrow, never at a big area. The board is 600 x 800. The drawing must fill the whole board edge to edge from the first stage, look rich and polished like a professional poster (gradients, glow, depth, bright colors on a dark background), move all the time, and visibly gain something new at each stage. Things that belong to a later stage are not there before it. No people's faces, no blush or rosy cheeks on any character. No words or numbers written on it at all. Keep the code simple and correct."

# question: on screen and the first words of the prompt; opening: said before the drawing; points: "(what to point at) words to say", exactly five, the last one a question to the viewer;
# stages: which points are said after each drawing stage ("1, 2|3|4, 5" = three stages); guide: the small character; voice: who asks (names in voices.mjs); say: only if the spoken question differs from the one on screen
TOPICS = {
"resolutions": dict(
  question="Why do New Year's resolutions die so fast?", opening='Your motivation and your habits run a race.',
  drawing="""Draw a night landscape as a race from left to right. First stage: a thick blazing orange and pink fire trail, path M20 120 C120 90 170 130 230 300 C300 500 420 690 590 730, with sparks flowing along it and a flame head running down it again and again (this is motivation: it starts very high and falls), (exactly one trail, nothing else like it) over a dark blue starry sky with soft hills at the bottom. Second stage: twelve small glowing green stepping stones, from (40,740) up to (560,130), evenly spaced on a gentle curve, that light up one after another (this is a tiny habit). Third stage: a cute little snail with a glowing shell climbs the steps from the bottom to the top again and again, and a big golden star shines at (555,75).""",
  points=[
    '(top left of the fire trail) in January, motivation burns really high',
    '(low right part of the fire trail) a few weeks later it drops, and many people quit',
    '(the first green step) a tiny habit needs almost no motivation',
    '(the snail) in one study, a new habit took about two months to stick',
    '(the star) What is your tiniest first step?',
  ],
  stages='1, 2|3|4, 5', guide='rabbit in a sports shirt', voice='chris', music='1-acoustic'),
"insta": dict(
  question='How does Instagram know what I want?', opening='It never reads your mind. It counts dots.',
  drawing="""Use one canvas that fills the board, plus small invisible SVG circles with ids to point at. First stage: a dark violet background with 60 glossy glowing dots in cyan, pink and orange drifting slowly all over the board; three of them are much bigger (radius 34): a cyan one at (150,200), a pink one at (440,330), an orange one at (200,600). Second stage: a second canvas on top of the first one, with its own script; the first one stays as it is. On it 900 dots (radius 5) start at random places above the top edge and fly at once, within 1.5 seconds, to fixed places that together form one giant heart filled with dots, and stay there for good: for each dot choose a random angle a from 0 to 2*Math.PI and k = Math.sqrt(Math.random()), its target is x = 300 + k*15.5*16*Math.sin(a)**3, y = 390 - k*17*(13*Math.cos(a) - 5*Math.cos(2*a) - 2*Math.cos(3*a) - Math.cos(4*a)); the dots are plain filled circles in cyan, pink and orange, each one trembling by 2 px. Keep this script under 25 lines, write it once and don't rework it.""",
  points=[
    '(the big cyan dot) every second you keep watching drops a dot',
    '(the big pink dot) every like drops another one',
    '(the big orange dot) and sending it to a friend counts a lot',
    '(the bottom tip of the heart) put together, your dots draw what you love',
    '(the middle of the heart) What shape would yours make?',
  ],
  stages='1, 2, 3|4, 5', guide='robot', voice='jessica', music='2-modern'),
"scroll": dict(
  question="Why can't I stop scrolling?", opening='Your phone works a bit like a slot machine.',
  drawing="""Draw a huge glowing smartphone that nearly fills the board (rounded rectangle x 70 to 500, y 30 to 770) on a dark casino-like background with moving colored lights around it. First stage: inside the phone (clipped to the screen) an endless feed of big colorful cards, each as wide as the whole screen, moves up without ever stopping, each card 220 px high with only 14 px between two cards so the screen is never empty, and on it one big simple shiny picture without text: a pizza slice, a ball, a cactus, a sneaker, a cloud. Second stage: a big shiny slot machine lever with a red ball on top is attached to the right side of the phone (x 500 to 580, y 220 to 460) and is pulled down again and again, and with each pull the feed jumps faster. Third stage: in the middle of the screen, at (285,400), a golden star card pops up, shines and throws gold sparks, then goes away and comes back.""",
  points=[
    '(a card in the feed) most of what you see is just okay',
    '(the red ball of the lever) you never know what the next pull brings',
    '(the golden star) but once in a while, one is perfect, so you pull again',
    '(the bottom edge of the feed) and the feed has no end to stop you',
    '(the red ball of the lever) How many swipes ago did you want to stop?',
  ],
  stages='1|2|3, 4, 5', guide='penguin', voice='will', music='2-modern'),
"ex": dict(
  question="Why can't I stop thinking about my ex?", opening='Think of your mind as a field of grass.',
  drawing="""Draw a magical night meadow seen from above, the whole board covered with hundreds of softly waving glowing blue-green grass blades, with a big glowing broken heart at the top right, made of exactly these two pink shapes with a gradient: left half M456 165 C410 130 388 105 388 80 C388 50 428 38 455 70 L443 95 L466 117 L450 140 Z, right half M468 165 C514 130 536 105 536 80 C536 50 496 38 467 70 L455 95 L478 117 L462 140 Z. First stage: a thin faint path from (300,790) curving to the heart: M300 790 C300 600 180 520 260 400 C330 300 430 280 460 190. Second stage: a bright firefly runs along this path again and again, and the path grows from thin to wide (50 px) and golden. Third stage: a second path branches off at (260,400) to the top left, M260 400 C200 320 120 260 110 140, glowing turquoise, with a warm rising star at (110,100) and a firefly on it; the old path gets narrower and small flowers grow on it.""",
  points=[
    '(the thin path near the bottom) every thought about them walks down this path',
    '(the wide golden path) the more you walk it, the easier it gets to follow',
    "(the broken heart) in one small study, seeing an ex's photo lit up craving areas",
    '(the turquoise path) new paths take time, but the old one slowly fades',
    '(the rising star) Where does your new path go?',
  ],
  stages='1|2, 3|4, 5', guide='fox', voice='sarah', music='3-cinematic'),
"latte": dict(
  question='Where does my $7 latte money go?', opening='Rough numbers, for a typical coffee shop.',
  drawing="""Draw one giant tall latte glass that nearly fills the board: a slightly tapered glass, top edge from x=110 to x=490 at y=90, bottom edge from x=170 to x=430 at y=750, with thick shiny glass walls and highlights, on a dark warm background with floating bokeh lights and steam. The height is the seven dollars, 660 px, true to scale. The liquid layers fill it from the bottom, each with a wavy moving surface, small bubbles and its own clearly different color, clipped to the glass. First stage: the glass, and the first layer rises: coffee brown, from y=750 to y=637 (1.20 dollars: coffee, milk, cup). Second stage: two more layers rise one after the other: bright coral, from y=637 to y=420 (2.30 dollars: the workers), then violet, from y=420 to y=156 (2.80 dollars: rent, machines, bills). Third stage: a thin sparkling golden layer from y=156 to y=90 (70 cents: what the shop keeps) and a big creamy white foam heart, 90 px wide, centered at (300,150) in front of the violet and golden layers.""",
  points=[
    '(the brown layer) coffee, milk and the cup cost only about one dollar',
    '(the coral layer) the people who make it: more than two dollars',
    '(the violet layer) rent, machines and bills: almost three dollars',
    '(the golden layer) what the shop keeps: often less than one dollar',
    '(the foam heart) Would you still pay seven?',
  ],
  stages='1|2, 3|4, 5', guide='bear with an apron', voice='chris', music='1-acoustic', say='[curious] Where does my seven dollar latte money go?'),
"birthday": dict(
  question='How many people until two share a birthday?', opening='Way fewer than you think.',
  drawing="""Use exact geometry computed in code. First stage: a huge ring of 365 small glowing beads (center (300,400), radii 270 across and 360 up and down, an ellipse that fills the board), colored like a rainbow through the year, a slow light running around it, over a dark starry background. Second stage: 23 glossy balls (radius 13, white-gold) sit on beads of the ring, all of them visible from the first moment, twinkling one after the other; 22 of them on clearly different beads spread around the ring, and the 23rd lands on the same bead as one of the others, at the right side of the ring. Third stage: thin glowing lines connect every ball with every other ball (all 253 pairs) like a shining web, all visible from the first moment (one single path with a plain stroke color, no filter, no drawing-in animation), brightness waves softly, and the two balls that share a bead (ids twin1 and twin2) are pink and bigger, pulse and throw sparks.""",
  points=[
    "(a bead at the top of the ring) three hundred sixty-five days, so you'd expect to need a crowd",
    "(one of the balls) but with only twenty-three people, it's already a coin flip",
    '(the middle of the web) because everyone pairs with everyone: two hundred fifty-three pairs',
    "(#twin1) with seventy people, it's almost certain",
    '(#twin2) Who shares your birthday?',
  ],
  stages='1|2|3, 4, 5', guide='penguin with a party hat', voice='jessica', music='2-modern'),
"night": dict(
  question='Why do I wake up at 3 a.m.?', opening='Your sleep moves like waves.',
  drawing="""Draw a dreamy night: deep blue starry sky, a big glowing crescent moon at (470,120), and below it one long glowing wave line across the whole board, exactly this path: M0 330 C30 330 30 700 60 700 C90 700 90 330 120 330 C150 330 150 640 180 640 C210 640 210 330 240 330 C270 330 270 530 300 530 C330 530 330 330 360 330 C390 330 390 450 420 450 C450 450 450 330 480 330 C510 330 510 400 540 400 C570 400 570 330 600 330 (five valleys that get less and less deep). Under the line the water is filled with glowing blue and violet gradients, light rays, slow bubbles. First stage: all this, softly moving. Second stage: a cute sleepy cloud creature, about 110 px wide, made of five overlapping white circles with a violet night cap, two closed eyes (short dark curves) and a small smile, drawn around (0,0) inside one group that has the attribute transform="translate(240,290)" (never animate this group itself with CSS, only a group inside it), so it sits on the crest at (240,330); it breathes slowly, with small bubbles of sleep. Third stage: the same creature stays where it is, its closed eyes are hidden and replaced by two big round white eyes (radius 14, dark outline, big black pupils) that look around and blink, small sparkles around it, and at the right edge, above the line at (600,330), a round orange glow like a first sunrise slowly gets brighter (a radial gradient that fades out completely, no straight edges).""",
  points=[
    '(the first deep valley) early in the night, you sink into deep sleep',
    '(a shallow valley on the right) later the waves get shallow, so little things wake you',
    '(the sleeping creature on its crest) between waves, nearly everyone wakes a little and forgets it',
    "(the creature's open eyes) stress or a drink can turn that into wide awake",
    '(the moon) What do you think about at three a.m.?',
  ],
  stages='1, 2|3|4, 5', guide='owl', voice='sarah', music='3-cinematic'),
"voice": dict(
  question='Why do I hate my own voice?', opening="You've never heard it like others do.",
  drawing="""Draw a big cute furry turquoise monster in the middle of the board (body centered at (270,470), about 380 px wide and 520 px high, big round eyes, a wide open singing mouth at (300,470), one large ear that belongs to the body, its base on the head at (130,340); draw everything in fixed board coordinates and move the whole monster as one group), breathing softly (only the mouth moves, the body stays in place), on a dark purple stage background with colored spotlights. First stage: the monster, and glowing light-blue sound rings that leave the mouth and travel through the air along an arc outside the body on the left side, from (240,520) over (60,480) to the ear at (120,330). Second stage: thick orange glowing waves that go inside the head from the mouth (240,460) along the cheek to the ear (130,350), below the eyes and never over them, through a softly visible cartoon jaw and skull line, deeper and slower than the blue ones. Third stage: a big shiny smartphone with a microphone symbol at (500,640) (150 px wide, 240 px high), which only the blue rings reach; thin blue bars dance on its screen, no orange at all.""",
  points=[
    '(the blue rings) your voice reaches your ears through the air',
    '(the orange waves) and through your bones, which adds a deep, warm sound',
    '(the phone) a recording only catches the part in the air',
    '(the thin bars on the phone) so it sounds thinner, but everyone else knows it that way',
    "(the monster's mouth) Do your friends like your voice?",
  ],
  stages='1|2|3, 4, 5', guide='green frog', voice='will', music='1-acoustic'),
"line": dict(
  question='Why is the other line always faster?', opening="It's not bad luck. It's math.",
  drawing="""Draw three checkout lines seen from above, on a dark shiny floor with soft reflections: three glowing vertical lanes centered at x=110, x=300 and x=490, 150 px wide, each a different color (cyan, violet, orange), each ending at the bottom (y=720) in a big shiny checkout desk with a blinking lamp. In each lane a row of glossy balls (radius 30, people) with small shopping carts waits, spaced 80 px, moving slowly down toward the desk; when one leaves at the desk a new one comes in at the top, so all three lanes are always full from top to bottom. The balls have the color of their lane. First stage: this, with one golden ball with a bright ring in the middle lane, at y=300: that is me; all lanes move at the same slow speed, my ball always stays clearly visible between y=250 and y=330. Second stage: the left lane suddenly moves four times faster with speed lines, and the middle lane stops. Third stage: at the desk of the middle lane, a giant wobbly pile of colorful boxes appears and its lamp turns red.""",
  points=[
    '(the golden ball) this is you: three lines, one choice',
    '(the desk of the middle lane) yours is the fastest only about one time in three',
    '(the fast left lane) so two times out of three, another line beats you',
    '(the pile of boxes) and you remember the slow days best',
    '(the golden ball) Do you switch, or do you stay?',
  ],
  stages='1, 2|3|4, 5', guide='raccoon', voice='chris', music='2-modern'),
"song": dict(
  question='Why do songs get stuck in my head?', opening='Your brain is stuck on one little loop.',
  drawing="""Draw one giant shiny vinyl record that nearly fills the board (center (300,420), radius 285) on a dark background with floating glowing music notes; the record spins, its grooves shimmer in rainbow colors, a glossy pink label in the middle without text, and a big golden tone arm comes from the top right corner to the grooves. First stage: all this. Second stage: one short piece of the outer groove (an arc of 50 degrees, thick, glowing gold, fixed at the right side from -25 to 25 degrees, radius 235) lights up, and a bright ball of light runs along this arc and jumps back to its start again and again, with a small flash at each jump. Third stage: a big glossy pink bubble-gum bubble grows out of the label in the middle (from radius 20 to 130 and back), and the golden arc gets dimmer each time the bubble is big.""",
  points=[
    '(the golden arc) your brain keeps one short, catchy piece',
    '(the end of the golden arc) it reaches the end and jumps right back',
    '(the ball of light) about nine in ten people get this every week',
    '(the pink bubble) chewing gum can help: in one study, the song came back less',
    '(the golden arc) Which song is stuck in yours?',
  ],
  stages='|1, 2, 3|4, 5', guide='purple cat with headphones', voice='jessica', music='1-acoustic'),
"happy": dict(
  question='Can money buy happiness?', opening='Scientists argued about this for years.',
  drawing="""Draw a night sky with a staircase of shiny stacks of gold coins that rises from the bottom left to the top right and fills the board: five stacks, with tops at (70,690), (170,560), (290,430), (420,300), (550,170), each one as a tall column of coins down to the bottom edge, the coins sparkling. First stage: the staircase and a big round smiling yellow balloon creature (radius 45, eyes and smile, no cheeks) that floats up from step to step in 5 seconds and starts again; draw every balloon as a group around (0,0) and move it only with one transform, never leaving the board. Second stage: a second balloon creature, blue, a bit sad, that floats up only to the third step at (290,430) and stays there, bobbing, while the yellow one goes on to the top. Third stage: each stack glows from left to right and is visibly twice as wide in glow as the one before it, and golden confetti falls.""",
  points=[
    '(the first stack) going from too little to enough helps a lot',
    '(the yellow balloon) and for most people, happiness kept rising with income',
    '(the blue balloon) but the unhappiest group stopped near a hundred thousand a year',
    '(the highest stack) and each new step up takes about twice the money',
    '(the yellow balloon) What would you buy to feel happier?',
  ],
  stages='1, 2|3|4, 5', guide='pig', voice='brian', music='3-cinematic'),
"five": dict(
  question='What if I saved $5 a day?', opening="Let's look forty years ahead.",
  drawing="""Draw a chart as a glowing night city, true to scale, computed in code: 40 columns side by side (one a year, year 1 to 40), each 13 px wide with a gap of 1.5 px, from x=10 to x=590, standing on the ground at y=770. First stage: each column has a blue part, its height is what I paid in: 1825 times the year, in dollars, at 500 dollars per pixel (year 40: 73,000 dollars = 146 px), with tiny lit windows, growing from left to right, under a starry sky. Second stage: on top of each blue part a golden shining part grows: the balance with 7% growth a year minus what I paid in; the balance after y years is 1825 * (Math.exp(0.067659*y) - 1) / 0.067659 (year 10: 26,100; year 20: 77,400; year 30: 178,400; year 40: 376,900 dollars = 754 px), so the curve swings up to the top right corner. Third stage: the golden parts of the last ten columns shine brighter with sparks and coins rain down from above.""",
  points=[
    '(the first small columns) five dollars a day is about eighteen hundred a year',
    "(the blue part of the last column) after forty years, you've put in seventy-three thousand",
    '(the golden top of the last column) at seven percent a year, which nobody can promise: over three hundred fifty thousand',
    '(the golden columns of the last ten years) and more than half of it comes in the last ten years',
    '(the first small columns) What is your five dollars a day?',
  ],
  stages='1, 2|3|4, 5', guide='squirrel', voice='will', music='2-modern', say='[curious] What if I saved five dollars a day?'),
"friends": dict(
  question='Why do my friends have more friends than me?', opening="Don't worry. It happens to almost everyone.",
  drawing="""Draw a glowing network that fills the board, computed in code, on a dark background with soft stars: one big glossy pink ball in the middle, H at (312,380), radius 62, with the id hub, and 14 smaller balls (radius 24, ids b0 to b13, plain bright fill colors plus a small white highlight) in this order around it: b0 (300,730) #ffc928, b1 (404,697) #ff5d8f, b2 (488,606) #ff8a3d, b3 (534,473) #ffe14d, b4 (534,327) #b7ec3c, b5 (488,194) #4fe08a, b6 (404,103) #2fe0c4, b7 (300,70) #38c8ff, b8 (196,103) #5b8dff, b9 (112,194) #8a6bff, b10 (66,327) #c45cff, b11 (66,473) #ff5fd0, b12 (112,606) #ff6b6b, b13 (196,697) #ffa552. First stage: only b0, the golden one at the bottom, with a bright ring (that is me), its two neighbors b1 and b13, and H, with exactly three solid bright lines from me (plain stroke color, no gradient, no filter): to b1, to b13, and a long one up to H, light pulses running along the lines. Second stage: all the other balls appear, with exactly 14 solid glowing lines, one from H to every ball, the golden one included, and 14 lines from each ball to its next neighbor around the ellipse, so the ring is closed; pulses run everywhere. No line and no ball is ever missing: give the lines plain stroke colors, no gradient and no filter. Third stage: H grows a little, beams with a crown of light, and all 14 lines to it shine bright.""",
  points=[
    '(the golden ball, #b0) this is you, with three friends',
    '(the big pink ball, #hub) this one has fourteen',
    "(a line from another ball to the pink one) popular people are on almost everybody's friend list",
    "(#b7) so your friends' average goes up, and that's true for most people",
    '(#hub) Who is this in your group?',
  ],
  stages='1|2, 3, 4|5', guide='yellow bird', voice='sarah', music='1-acoustic'),
"dog": dict(
  question='Does my dog really love me?', opening='Look into its eyes for a moment.',
  drawing="""Draw one big adorable cartoon dog that fills most of the board, sitting, seen from the front: large round head (center (300,300), about 300 px wide), floppy brown ears, cream muzzle, shiny black nose at (300,360), two huge shiny brown eyes at (235,275) and (365,275) that blink and look around, tongue out, golden-brown body as one wide shape that starts right under the head and gets wider down to the bottom edge (no gap between head, neck and body), a red collar over the neck with a golden tag, no blush. Its tail at the right (around (500,600)) wags all the time. Background: a warm dark sunset meadow with glowing fireflies. First stage: the dog. Second stage: 24 small glowing pink hearts rise from the dog's eyes and float in a big oval around the whole board, in front of the background, never stopping. Third stage: a small gray wolf (a simple dark-gray sitting silhouette with pointed ears, 90 px high) sits on a small dark hill in the top left corner at (75,130), under a small moon, with no hearts near it, and golden sparkles fly around the dog's tail.""",
  points=[
    "(the dog's eye) when your dog gazes at you, something happens in both of you",
    '(the hearts) in one study, both had more oxytocin, the bonding hormone',
    '(the wolf) with wolves raised by people, that did not happen',
    "(the wagging tail) science can't measure love, but the bond is real",
    "(the dog's nose) What does yours do when you come home?",
  ],
  stages='1|2|3, 4, 5', guide='orange cat', voice='jessica', music='3-cinematic'),
"doors": dict(
  question='Three doors. Do you switch?', opening='One prize, two goats, and you choose first.',
  drawing="""Draw a glamorous game show stage that fills the board: dark blue background with moving spotlights and glitter, and three huge tall shiny closed doors side by side: door A red at x 20 to 200, door B gold at x 210 to 390, door C green at x 400 to 580, all from y=190 to y=700, with panels, round knobs and glowing frames; colored light bulbs blink along the top. First stage: all three doors closed, and a bright pulsing white ring of light on the floor and a big arrow above door A: that is my choice. Second stage: a glowing bracket of light embraces doors B and C together. In the first two stages door C is as solid, green and closed as the other two, with no animation on it. Third stage: door C is open: one black rectangle with a glowing green frame (x 400 to 580, y 190 to 700) covers it completely, and on top of that rectangle stands a big funny cartoon goat (about 160 px wide, 260 px high, seen from the front, drawn around (0,0) in a group with the attribute transform="translate(490,570)"; animate only a group inside it) chewing grass, visible immediately, and all the light of the bracket gathers on door B, which now shines and throws sparks. Never show where the prize is.""",
  points=[
    '(door A) you pick this one: a one in three chance',
    '(the bracket over doors B and C) so two in three is over here',
    '(the goat) the host knows where the goats are, and always opens one',
    '(door B) now the whole two in three sits behind this door',
    '(the knob of door A) Do you switch, or do you stay?',
  ],
  stages='1|2|3, 4, 5', guide='rabbit with a top hat', voice='brian', music='2-modern', say='[playful] Three doors. Do you switch?'),
}

ORDER = ["first", "second", "third", "fourth"]
def stages(p):
    p = p.split("|")
    return f"There are {len(p)} stages. The order is strict, a stage must never be on the board early: " + ", then ".join(f"add the {ORDER[i]} stage" + (f" and say point{'s' if ',' in x else ''} {x}" if x else "") for i, x in enumerate(p)) + "."

q, v = json.load(open("questions.json")), json.load(open("videos.json"))
for k, t in TOPICS.items():
    points = "; ".join(f"{i + 1}. {x}" for i, x in enumerate(t["points"])) + "."
    q[k] = {"ask": f"{t['question']} (My guide character: a small friendly {t['guide']}, only the animal itself on an empty transparent background: no box, no frame, no scenery, no sky behind it.) Your opening sentence: {t['opening']} {t['drawing']} {stages(t['stages'])} The five points, in this order: {points}{TAIL}"}
    v[k] = {"q": t["question"], "ask": k + "-11", "speed": 16, "voice": t["voice"], "say": t.get("say", "[curious] " + t["question"]), "music": t["music"]}
json.dump(q, open("questions.json", "w"), indent=1); json.dump(v, open("videos.json", "w"), indent=1); print(len(TOPICS), "topics written")
