# The drawing benchmark

Measures how good the pages are that the tutor draws, so that a change to the prompt, the drawing library or the second look is kept because it is better, not because one lesson looked nice.

| file | what it does |
|---|---|
| `topics.json` | the questions, each with three facts a right drawing respects: 14 to work with (`dev`) and 18 kept aside (`held`) for a last check on questions nobody tuned for |
| `run.cjs` | real lessons in the real app with the real AI; saves the final pages (picture and HTML), every recorded step, speed, cost, what the app's own checks still find |
| `repair.cjs` | no tutor: takes saved pages and gives them the app's second look, or only shows them again with other code (`--rounds 0`) |
| `judge.mjs` | a blind judge (`gpt-6.1-terra:low`, never the model that draws) compares two folders page by page without knowing which is which |

```bash
# the server of the version to measure
DEEPSEEK_API_KEY=... OPENAI_API_KEY=... NODE_USE_ENV_PROXY=1 ADMIN_PASSWORD=adminpw PORT=3200 node scripts/dev-server.mjs
# 28 lessons (about $0.14 and 6 minutes; more than 5 at once is too much for 4 cores)
node scripts/bench/run.cjs --port 3200 --out /tmp/new --runs 2 --parallel 5
# against the same lessons of another version ($0.09)
OPENAI_API_KEY=... NODE_USE_ENV_PROXY=1 node scripts/bench/judge.mjs pair /tmp/old /tmp/new --once
```

**How to read it.** 71% [61–82] means: the new version won 71% of the comparisons (a tie counts half), and with other lessons the number would most likely fall between 61 and 82. Below 50% is worse; a range that includes 50 proves nothing.

**Lessons differ a lot from one time to the next.** Two runs of the *same* version came out at 71% [46–89] with 14 lessons. So 14 against 14 lessons only shows very big differences. Where it is possible, compare the *same page* before and after a change (`repair.cjs`): far sharper, and it needs no tutor.

**The judge.** `gpt-6.1-terra:low` gives the same answer when the two pages change places in 26 of 28 pairs, so one look at each pair is enough (`--once`). Others tried against its answers: Gemini 3.5 Flash the same in 5 of 5 (its free key allows only 20 requests a day), Gemini 3 Flash 10 of 13, DeepSeek with high thinking 23 of 28 for more money, DeepSeek with low thinking 19 of 28, the two Gemini Flash Lite models 34 of 56. Those are too unsure for close calls.

## What was tried (December 30, 2026)

"Today" is the version before this work. Its 28 lessons: first words after 1.0 s, first page after 9 s, work done after 47 s, 9.7 requests, $0.0050; marks out of 10: correct 7.1, clear 7.1, beautiful 6.3.

### Changing how the tutor draws (new lessons against today's, so only big differences show)

| approach | lessons | against today | |
|---|---|---|---|
| today's version again | 14 | 71% [46–89] | how much chance does |
| ready-made drawings it can place (MIT emoji art) | 14 | 61% [43–79] | used on 3 pages of 14, and 4.9 MB more to load |
| lower temperature | 28 | 57% [41–73] | |
| a written plan of the picture inside the page | 28 | 54% [36–71] | |
| an illustrator's rules in the prompt | 14 | 50% [32–68] | |
| a drawing over the whole board, words on it | 14 | 36% [18–54] | |
| the whole page written at once, stages hidden | 14 | 36% [18–54] | |
| three finished example pages in the prompt | 14 | 29% [14–46] | |
| a thinking model plans the picture during the opening words | 14 | 21% [7–39] | two runs got mixed here, but it is far below |

So nothing written into the prompt made the pages better. What is wrong with a page is only visible once it is drawn.

### Changing the finished page (the same 28 pages before and after)

| approach | against today | cost a page, time |
|---|---|---|
| **repairs in code**: colours taken from what is really behind a name, lost shapes put back | 90% [63–100] on the 5 pages of 84 it changed, all others the same | nothing |
| **only the text column that is too long gets smaller**, not the whole page with its drawing | by eye, sides mixed: 21 better, 2 the same, 0 worse of the 23 pages that were shrunk most | nothing |
| **`LT.timeline`: the text grows with its room**, up to 24 px | by eye: 7 better, 1 the same of 8 looked at; bigger on 17 of 20 timelines (smallest text 16.6 → 18–22 px). On a phone the year and the title share a line: text 18 → 22–26 px on all 4 tried | nothing |
| **`LT.axes`: a tangent's length measured on the screen** | by eye: it shows on all 8 pages that use it, before it hid in the curve | nothing |
| Nunito instead of the system font | 39% [23–55] | nothing |
| GPT-6 Luna draws the page again (14 pages) | 36% [14–64] | |
| DeepSeek draws the page again (14 pages) | 29% [7–50] | |
| exact repairs after today's look: Luna, low thinking, one round | 71% [61–82] | |
| the same, two rounds | 73% [63–86] | |
| the same, medium thinking, one round | 80% [70–89] | 23 s, up to 66 s |
| the same, GPT-5.6 Luna | 70% [55–82] | |
| the same, with the measured place of every part | 66% [55–77] | |

### A new second look in place of today's

Today's look: Luna lists what is wrong, the tutor repairs it. It is worth having: 75% [63–86] against no look at all. But it costs the tutor 2.2 more requests, $0.0015 and 16 s.

| approach | against today's look | cost a page, time |
|---|---|---|
| Luna repairs the page itself, a strict check of the result | 57% [45–68] | $0.0015, 17 s |
| the same, a fairer check (names in the way are moved; one more flaw may wait for the next round) | 71% [54–86] | $0.0013, 20 s |
| **two specialists at the same time**, facts and looks, two rounds | **79% [66–89]** (correct 61, clear 79, beautiful 71) | $0.0030, 23 s |

The last one is in the app (`public/look.js`, `api/_routes/review.js`), with the repairs in code and the text column. It changed 25 of the 28 pages and left none of the 18 flaws the checks had found.

The text column (`fit` in papers.js): 1 page in 6 was too tall by a few lines of text beside the drawing, so all of it was shown at 80–98% with an empty strip on the right. Of 254 saved pages 212 look exactly as before and 42 changed; no text is newly cut off, and only 3 pages got clearly smaller text (by 1–2 px). 5–40 ms of work.

Two mistakes in the library, found by looking at the pictures, not by a check:

- The tangent's length was counted in the graph's own units, so on a graph that rises quickly it shrank to a few pixels and hid in the curve: in a lesson about the derivative, the one line it is about.
- `LT.svg` with an element instead of a box (2 of the 8 lessons that used it) made a drawing "undefined" wide in the corner of the board: the graph ran into the title and names didn't know where the drawing ends. Now the drawing fills the element.

All 300 saved pages again with these changes: no text became smaller, and the checks find 68 problems instead of 69 (two gone, and one real one that nothing had reported, see "shapes that never show" below).

**A refused round.** When the repaired page would be worse, the whole round used to be dropped, the good repairs with the bad one: 2 of 45 rounds with Luna, 11 of 82 with DeepSeek. Now each specialist's repairs are then tried by themselves. 12 of those 13 rounds again (in the last one only one specialist had repairs): 11 keep something, no page has more problems; by eye (sides known) 7 pages better, 2 the same, 2 worse. The two worse ones are DeepSeek's repairs (it turned a right arrow round); both of Luna's are better.

**How sure is the 79%?** All percentages here come from one judge, GPT-6.1 Terra. The weaker ones saw less in the same 28 pairs: DeepSeek with high thinking 61%, with low thinking 55%, the two Gemini Flash Lite models 50%. So the pairs were compared once more by eye, with the sides mixed and the key opened only afterwards (Claude, not a person): new look better 16 times, worse 4 times, no difference 8 times, which makes 71% [62–80]; the same answer as Terra in 20 pairs, the opposite in 2. These 14 questions were also used to choose the winner, so expect somewhat less on others.

What still went wrong there: on a lens page the facts specialist changed the word "smaller" to "larger" while the other one moved the object, so that the image really became smaller. The prompts now say what to do when a text and the drawing disagree (see the last check below).

### Tried on top of it

- **DeepSeek as the two specialists**, on 18 questions it had not seen: not good enough, 50% [31–72] against today's look (Gemini 2.5 Flash as the judge, itself unproven). It hid a finished boat "so the zig-zag is clear", piled arrowheads onto the fridge, and wrote a price next to a curve that shows another one. Since then a repair may not take a part of the drawing away (`lostPart` in papers.js): of 41 saved repairs tried again, the rule stops only that one.
- **The tutor hears nothing about overlaps after two silent rounds**, because the look repairs them anyway: as many silent requests as before (3.9 a lesson, 3.8 without) and more flaws left (1.1 a page, 0.6 without). Not kept.

### A check for shapes that never show

A script that divides 0 by 0 gives a line a place of "NaN": it isn't drawn, and the browser raises no error. 1 page of 253 lost its tangent that way. The page check now reports it, so that the tutor or the second look can repair it (tested on that page only; no other of the 300 pages is reported for it).

### The last check: the 18 questions kept aside

The same 18 pages, as the tutor left them, with today's look and with the new one (both GPT-6 Luna). To do it again: lessons from a server with `REVIEW=off`, then `repair.cjs` with `--rounds 0` and `--rounds 2`, then the judge with `--set held`.

| | the 28 pages used to choose it | the 18 kept aside | all 46 |
|---|---|---|---|
| the new look as chosen | 79% | 78% | 78%: 33 better, 7 worse, 6 the same |
| the new look as it is now | 66% | 75% | **70% [57–82]**: 30 better, 12 worse, 4 the same |

The second row has the small changes below, made after looking at these pages. Are they worse? No: put side by side (by eye, sides mixed, the key opened afterwards; 17 pages where they differ) each version was better 7 times, 3 were the same. The look simply repairs the same page a little differently each time, and the judge doesn't always answer the same: two of the five pages that lost look the same in both. So expect the new look to be better on about 7 pages of 10, not 8, and worse on 2.

What the pages showed, and what was done:

| seen | how often | now |
|---|---|---|
| the look asks the tutor to correct itself aloud, mostly for nitpicks ("the cat is sitting, not curled up"), and the tutor says nearly every one | 16 of 46 pages | the model sorts such remarks (false, already corrected, loosely worded, about the picture), and only what it calls false in both rounds is corrected aloud (`toCorrect` in look.js): 4 of 46. The price: a real slip it sees only once stays |
| no picture of a page can be taken, so no look, no `view_file`, no card on the home page: a typing mistake of the tutor in a tag (`style="a="b;c"`) | 1 of 566 saved pages | the picture leaves such attributes out |
| a repair moves a glow in front of its gradient, which has the same id: nothing paints it any more | 1 of 46 | `lostPart` refuses it. On 268 saved repaired pages it refuses 2, both rightly |
| the tutor said 8 loaves, the page says 7 (it is 7.97) | 1 of 46 | what was said can't be taken back: when it is right, the page changes |
| a name moved away from its thing, next to another one | 1 of 46 | a rule in the prompt |
| the benchmark photographed a page that shows its parts one after the other too early | 1 of 46 | it waits 8 s instead of 3 when a page has timers |
| names on a glow got an orange outline and dark letters: our own repair of the colours took a glow that fades out for a solid background | 1 of the 18 real lessons below (6 of 585 saved pages have names and such a glow; only this one looked wrong) | a gradient that fades out no longer counts (`fillOf` in lt-draw.js) |

**Is the second round worth it?** It is half of the price. The 31 pages it changed, before and after it (by eye, sides mixed, the key opened afterwards): 22 better, 1 worse, 8 without a difference worth naming. So it stays.

**The 18 questions as real lessons**, from the question to the end (DeepSeek is the tutor; in brackets the middle lesson). The last column is the same again after the change against silences below:

| | today | new | new, later parts explained |
|---|---|---|---|
| first words | 1.1 s | 1.0 s | 1.2 s |
| first page | 9.7 s (9.2) | 8.0 s (7.5) | 8.8 s (6.6) |
| work done | 46 s (46) | 56 s (54) | 53 s (54) |
| requests to the tutor | 9.7 (11) | 9.1 (6.5) | 8.1 (9) |
| silence while it works | 4.1 s (0.9) | 10.7 s (1.3) | 3.7 s (0) |
| longest silence of all lessons | 15 s | 106 s | 26 s |
| cost of the AI, of which the look | $0.0050, $0.0005 | $0.0075, $0.0032 | $0.0071, $0.0033 |
| flaws the checks still find, a lesson | 0.22 | 0.06 | 0.17 |

No lesson failed, no final page has a script error, and every lesson got its look (1.8 rounds, 3.6 repairs). 3 of the 36 new lessons had a spoken correction, all of real mistakes (a vaccine "can't make you sick"; Rome ruling "the whole Mediterranean" in 146 BC, twice).

### Long silences

In one of these lessons the tutor drew the last part of its sailing page, then repaired it until its 20 requests were used up: 106 s without a word, and the part was never explained. Looking at all 82 recorded lessons, old and new: the last part was never explained in 6 of them (2 of 46 with today's version). The page check isn't the cause (all their pages checked again with both versions: the new one complains a little less, 4.5 against 5.0 lines a lesson). Two faults, both in today's version too:

- "Explain it now, stop polishing" was only said while the page had not been explained at all. Now it also holds for a part added later (`untold` in app.js), and the result that lists a new part's flaws says that nobody has heard about it yet.
- A flaw is reported twice at most, but one with another percentage each time counted as new ("shown at 74% of its size", 76%, 78%…).

18 lessons again with that (the last column above): every part was explained, the silence is that of today's version. How sure: 10.7 → 3.7 s could still be chance (29%, most of it is the one lesson), the free test `scripts/test/look.cjs` (cases `late` and `broken`) shows that the rule works. The pages themselves are as good as before: by eye, sides mixed, 8 better, 9 worse, 1 the same.

The same lessons showed a fault of our own colour repair: a name for a part that isn't on the page (`LT.label("#not-there", …)`, 2 of 281 lessons) stopped the page's script. Now such a name stays hidden until its part exists, and the page check says which part is missing.

What the look didn't put right: an engine whose four strokes lie on top of each other (its repairs would have taken away half of the drawing or more and were rightly refused), numbers far from the colours of a pH scale, a battery's name on a wire.

### Not done yet

- Not solved: the tutor sometimes writes and repairs its *first* page in silence, although it is told to explain it (26 s in the sailing lesson of the last run: four reminders, not followed).
- Written but not measured (the DeepSeek balance was empty when it ran): the tutor sees a picture of its page after each change. Written and never run: thinking only for repairs; a bigger model for the look; GPT-6 Luna as the tutor.
