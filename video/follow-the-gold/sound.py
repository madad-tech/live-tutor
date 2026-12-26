"""The soundtrack of "Follow the gold": 120 beats a minute, no voice. Every question is typed, sent, and answered on the beat. -> out/sound.wav"""
import json, os, subprocess, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D + "/../lib")
import synth
from synth import *
from synth import start
S, T, n, dry, wet, music = start(D); sec = np.arange(n) / SR; r = np.random.default_rng(7); B = .5
ASKS, STORY = json.loads(subprocess.check_output(["node", "-e", "eval(require('fs').readFileSync(process.argv[1],'utf8') + ';console.log(JSON.stringify([ASKS,STORY]))')", D + "/script.js"]))
# The music counts in film seconds. Everything that belongs to a picture is written in the pictures' own seconds (script.js), and "film" says when that is.
def film(s):
    for (a, p), (b, q) in zip(STORY, STORY[1:]):
        if b > a and p - 1e-6 <= s < q - 1e-6: return a + (s - p) * (b - a) / (q - p)
    return None # this moment is not in the film
WARP, plain, wings = False, synth.add, synth.buzz
def add(bus, x, t, g=1.0, pan=0.0):
    t = film(t) if WARP else t
    if t is not None: plain(bus, x, t, g, pan)
def buzz(t, *a, **k): wings(film(t), *a, **k)
synth.add = add
def kick(t, g): q = np.arange(int(.32 * SR)) / SR; add(dry, np.sin(2 * np.pi * (48 * q + 95 * (1 - np.exp(-q * 34)) / 34)) * np.exp(-q * 10) * np.clip(q / .002, 0, 1), t, g)
def hat(t, g, p=.25, d=.05): add(dry, band(noise(d), 6500, 14000) * np.exp(-np.arange(int(d * SR)) / SR * 85), t, g, p)
def clap(t, g):
    q = np.arange(int(.22 * SR)) / SR; x = band(noise(.22), 900, 5200) * (np.exp(-q * 26) + sum(np.exp(-np.abs(q - k) * 420) * .8 for k in (.008, .018))); add(dry, norm(x), t, g, -.05); add(wet, norm(x), t, g * .35, .1)
def bass(m, t, d, g): q = np.arange(int(d * SR)) / SR; f = hz(m); x = np.sin(2 * np.pi * f * q) + .35 * np.sin(4 * np.pi * f * q) * np.exp(-q * 5) + .12 * np.sin(6 * np.pi * f * q) * np.exp(-q * 9); add(music, x * np.exp(-q * 1.1) * env(d, .008, .06), t, g)
def pad(ms, t, d, g, a=.5, rel=.9, hi=2600): # many soft bows
    q = np.arange(int(d * SR)) / SR
    for m in ms:
        for v in range(3):
            f = hz(m) * (1 + (v - 1) * .0024); ph = 2 * np.pi * np.cumsum(f * (1 + .0022 * np.sin(2 * np.pi * (4.4 + .4 * v) * q + v * 2))) / SR; add(music, band(sum(np.sin(k * ph + v * k) / k ** 1.2 for k in range(1, 10)), 120, hi) * env(d, a, rel), max(0, t), g / 3, (v - 1) * .6)
def marimba(m, t, g, pan=0.0): q = np.arange(int(.9 * SR)) / SR; f = hz(m); x = np.sin(2 * np.pi * f * q) * np.exp(-q * 7.5) + .22 * np.sin(2 * np.pi * f * 4 * q) * np.exp(-q * 26) + .06 * np.sin(2 * np.pi * f * 9.8 * q) * np.exp(-q * 70); x *= np.clip(q / .0025, 0, 1); add(music, x, max(0, t), g * r.uniform(.88, 1.08), pan); add(wet, x, max(0, t), g * .25, pan)
def key(t, g): q = np.arange(int(.07 * SR)) / SR; add(dry, band(noise(.07), 1200, 5200) * np.exp(-q * 130) * .6 + np.sin(2 * np.pi * 260 * q) * np.exp(-q * 85) * .5, t, g * r.uniform(.65, 1.1), r.uniform(-.1, .2))
def blip(t, g, f0=520, f1=1250): q = np.arange(int(.16 * SR)) / SR; x = np.sin(2 * np.pi * (f0 * q + (f1 - f0) * q ** 2 / .32)) * np.exp(-q * 16) * np.clip(q / .003, 0, 1); add(dry, x, t, g); add(wet, x, t, g * .6)
def whoosh(t, d, g, lo=250, hi=4200, pan=(0, 0)): t = film(t); q = np.linspace(0, 1, int(d * SR)); x = norm(band(noise(d), lo, hi) * np.sin(np.pi * q ** 1.7) ** 2); p = (np.interp(q, [0, 1], pan) + 1) * np.pi / 4; i = int(t * SR); st = np.stack([x * np.cos(p), x * np.sin(p)], 1) * 1.414 * g; st = st[:n - i]; dry[i:i + len(st)] += st; wet[i:i + len(st)] += st * .4

# --- harmony, two seconds a chord (bass, chord)
Dd, Bm, G, A, Em, Fm = (38, [62, 66, 69]), (35, [62, 66, 71]), (43, [62, 67, 71]), (45, [61, 64, 69]), (40, [64, 67, 71]), (42, [61, 66, 69])
Bb, Gm = (34, [62, 65, 70]), (31, [62, 67, 70])
P = [(0, 3, Dd), (3, 2, A), (5, 2, Bm), (7, 2, G), (9, 1.5, A), (10.5, 2, Dd), (12.5, 1.5, G), (14, 1.5, A),
     (15.5, 2, G), (17.5, 1.5, Em), (19, 2, A), (21, 2, Bb), (23, 2, Gm), (25, 2, G), (27, 2, A), (29, 2, Dd), (31, 2, G), (33, 2, Em), (35, 1.5, A),
     (36.5, 2, Dd), (38.5, 2, Bm), (40.5, 2.5, G), (43, 2.5, Em), (45.5, 2.5, Bm), (48, 2, G), (50, 2, A), (52, 2, Dd), (54, 2, A), (56, 2, Bm), (58, 2, G), (60, 3, Dd), (63, 4.5, (38, [62, 66, 69, 76]))]
LV = lambda t: float(np.interp(t, [0, 3, 4.8, 5, 9.9, 10.5, 15.4, 15.6, 20.5, 21, 24.9, 29, 36.4, 36.5, 43, 47.5, 52, 55.9, 56.1, 59.9, 60, 63.5, 67.5], [.45, .55, .5, .8, .9, 1.08, 1.1, .6, .75, .75, .9, .85, 1, 1.25, .95, .95, 1.2, 1.25, .5, .7, 1.25, .9, .6]))
for t, d, (b, ch) in P:
    pad(ch, t - .06, d + .5, .075 * LV(t), .12 if t in (5, 10.5, 36.5, 52, 60) else .35, .6, 3200 if not 21 <= t < 25 else 1500)
    if t >= 5 and not 15.4 < t < 21 and not 55.9 < t < 59.9:
        for k in np.arange(0, d - .01, 1.0 if t < 10 or t > 59.5 else .5): bass(b if b > 36 else b + 12, t + k, .62 if t < 59.5 else 1.6, .058 * LV(t) * (1 if k % 1 == 0 else .7)); 
    else: drone(b, max(0, t - .1), d + .5, .035, .5, .7)
    # a quick figure on top: sixteenths when it runs, eighths when it rests
    st = .125 if (10.5 <= t < 15.5 or 36.5 <= t < 43 or 52 <= t < 56) else .25; seq = [0, 1, 2, 1, 3, 2, 1, 2] if st == .25 else [0, 2, 1, 3, 2, 1, 3, 2]; tones = [ch[0], ch[1], ch[2], ch[0] + 12, ch[1] + 12]
    if not (t < 3 or 55.9 < t < 59.9 or t >= 62.9):
        for i in range(int(round(d / st))): marimba(tones[seq[i % 8]] + 12, t + i * st, .115 * LV(t) * (1.25 if i % 4 == 0 else .8) * (.6 if 15.4 < t < 25 else 1), .35 * np.sin(i * 1.3))
for i, (m, t) in enumerate([(62, .5), (69, 1), (66, 1.5), (74, 2), (69, 2.5)]): piano(m, t, .07, -.2 + i * .1)

# --- the beat grows with the film
def beats(a, b, k=.5, h=0.0, c=0.0):
    for i in range(int(round((b - a) / B))):
        t = a + i * B; kick(t, k * .55)
        if h: hat(t + .25, h * 2); hat(t + .125, h * .9, -.2); hat(t + .375, h * .9, .4)
        if c and i % 2: clap(t, c * 1.5)
beats(5, 10, .34, .04); beats(10.5, 15, .48, .085, .06); beats(21, 24.5, .36, .05); beats(29, 36, .42, .06, .04); beats(36.5, 42.5, .52, .10, .085); beats(44, 51.5, .42, .06, .05); beats(52, 55.5, .52, .095, .08)
for a, b in ((10, 10.5), (15, 15.5), (36, 36.5), (42.5, 44), (55.5, 56)):
    for i, t in enumerate(np.arange(a, b, .125)): clap(t, .012 + .022 * i * .125 / (b - a))

# --- the questions: keys, the send button, the answer
UP = [69, 74, 76, 81]; WARP = True
for j, q in enumerate(ASKS):
    t0, t1, m = q["a"] + .28, q["send"] - .34, len(q["text"])
    for i in range(m): key(t0 + (i + .5) / m * (t1 - t0), .10)
    blip(q["a"], .05, 380, 620); blip(q["send"] - .06, .16); boom(q["send"], .24); bell(86, q["send"], .035, .2); whoosh(q["send"] - .5, .75, .06)
    for i, p in enumerate(UP): piano(p, q["send"] - 1.0 + i * .25, .09, .25)

# --- nature
air = np.interp(sec, [0, .8, 4, 4.9, 25, 26.2, 28.6, 29.4], [0, 1, 1, 0, 0, 1, 1, 0]); add(dry, norm(band(noise(T), 220, 1500)) * (.5 + .5 * slow(T, .5)) * air, 0, .06)
for t, f, p in ((.5, 3000, -.7), (.8, 3500, -.7), (2.1, 2700, .8), (32.9, 3200, .6), (33.15, 3600, .6), (34.2, 2900, -.6)): q = np.arange(int(.15 * SR)) / SR; add(wet, np.sin(2 * np.pi * (f * q + 700 * np.sin(q * 38) / 38)) * np.sin(np.pi * q / .15) ** 2, t, .06, p)
buzz(.1, 4.8, [[0, 2.9, 4.2, 4.8], [238, 230, 62, 34]], [[0, 1.6, 3, 4.8], [.06, .55, .9, .45]], [[0, 3], [-.8, .15]], .17, a=.4, r=.35); buzz(10.1, 4.9, [[0, .5, 3.2, 4.9], [70, 212, 232, 226]], [[0, .7, 3.2, 4.9], [.1, .7, .6, .12]], [[0, 2.4, 3.6, 4.9], [.1, 0, .7, .6]], .085, a=.2, r=.5); buzz(30.2, 2.35, [[0, 1.8, 2.35], [228, 212, 130]], [[0, 1.5, 2.35], [.35, .8, 0]], [[0, 2.35], [.6, .15]], .10, a=.6, r=.25); buzz(34.4, .85, [[0, .3, .85], [150, 224, 240]], [[0, .3, .85], [.3, .8, .05]], [[0, .85], [.1, .2]], .10, a=.12, r=.35); buzz(43, 6.75, [[0, 5.4, 6.75], [232, 226, 206]], [[0, .8, 5, 6.2, 6.75], [.1, .5, .5, .6, 0]], [[0, 1, 6.75], [.7, .1, 0]], .035, a=.2, r=.3) # she goes home, into her hive
buzz(50, 7.6, [[0, 7.6], [128, 132]], [[0, .5, 2, 7.6], [.1, .85, .6, .5]], [[0, 6], [0, -.4]], .085, a=.2, r=.5)
# she is drawn over the real one: each part's outline, then its colour (1-fly.js has the same times); then the air, in broad strokes from the right
for i, (a, m) in enumerate([(2.95, 62), (3.21, 69), (3.25, 66), (3.31, 69), (3.37, 78), (3.41, 71), (3.45, 74), (3.47, 81), (3.57, 86), (3.63, 88), (3.67, 90), (3.88, 93)]):
    scratch(a, .36, .075 if i in (0, 2, 6, 10, 11) else .04, -.5 + i * .09, 9); marimba(m + 12 * (m < 70), a + .42, .075, -.4 + i * .08)
for i in range(10): whoosh(4.0 + abs(i - 4.1) * .045 + (i % 2) * .05, .7, .05, 350 + 60 * i, 5200, (.8, -.8))
swell(3.75, 1.25, .07)
# the air: each half stroke of the wing pushes a soft gust (the film shows 1.5 beats a second)
for i in range(16): t = 4.833 + i / 3; whoosh(t, .42, .085, 160, 1500, (-.5, .5) if i % 2 else (.5, -.5))
# on the way to the flower: a line runs over the land, the small flowers are drawn as she passes, then the big one, petal after petal (2-meadow.js counts these seconds on the film's clock)
at = lambda j: j if j < 12 else j + 5
whoosh(10.05, 1.9, .13, 200, 3600, (.8, -.8)); [scratch(10.65 + i * .14, 1.05, .065, -.4 + i * .4, 11) for i in range(3)]
for i in range(26): j = 11.2 + i * .115; scratch(at(j), .12, .035, r.uniform(-.2, .9)); (marimba([74, 78, 81, 86, 90][(i * 3) % 5], at(j + .2), .05, r.uniform(-.3, .8)) if i % 2 else None)
bell(90, 11.95, .05, -.6); scratch(at(12.45), .35, .08, .6, 10)
for i in range(21): j = 12.62 + i * .053; pluck([62, 66, 69, 74, 78, 81, 86][i // 3] + 12, at(j), .045, .7 - i * .035); scratch(at(j), .10, .035, .7 - i * .035)
for i in range(30): marimba([86, 90, 93, 98][i % 4], at(12.8 + 1.1 * i / 30), .016, .4 * np.sin(i))
scratch(at(13.15), .5, .07, 0, 9); whoosh(at(13.42), .5, .05, 300, 3000); whoosh(at(13.25), 1.1, .07, 400, 4200, (.1, .8)); bell(93, at(14.5), .05, .5)
# chalk: back until the meadow is a place on the Earth; its coasts are drawn; the light on its way, a clock running, and it lands
whoosh(20.55, 1.9, .10, 180, 3000, (.5, -.5)); scratch(21.5, 1.1, .055, -.5, 10); scratch(21.62, .55, .085, .5, 12); whoosh(21.8, .7, .05, 150, 1500, (.6, .3)); boom(22.3, .2)
scratch(22.4, 2.05, .075, .1, 14)
for i in range(20): click(22.4 + i * .1025, .035, -.5 + i * .05, 1.4)
bell(93, 24.45, .07, .4); bell(98, 24.55, .04, .5); whoosh(24.75, 1.3, .10, 200, 3600, (-.4, .5))
# her eyes: the lenses close over everything
for i in range(34): t = 26.15 + .95 * (i / 34); q = np.arange(int(.05 * SR)) / SR; add(wet, np.sin(2 * np.pi * (900 + 45 * i) * q) * np.exp(-q * 70), t, .05, r.uniform(-.8, .8))
for i in range(5): bell(70, 27.4 + i * .72, .035, .2)
# the violet flower turns into the real one, lens by lens, where it stands
for i in range(30): t = 31.55 + 1.1 * (i / 30) ** .8; q = np.arange(int(.09 * SR)) / SR; add(wet, np.sin(2 * np.pi * (2300 - 45 * i) * q) * np.exp(-q * 42), t, .035, r.uniform(-.8, .8))
swell(31.3, 1.5, .06)
for i in range(26): pluck(r.choice([86, 88, 90, 93, 95]), 33.2 + 1.3 * r.random(), .022, r.uniform(-.2, .6)) # pollen jumping
# the flower is drawn over the real one, both ways round, and its seeds; the paper behind it; then the blossom, petal by petal (4-fruit.js has the same times)
scratch(34.2, .45, .08, 0, 10)
for i in range(21): t = 34.22 + i * .0405; scratch(t, .11, .05, (-.6 + i * .06) * (1 if i % 2 else .3)); marimba([62, 66, 69, 74, 78, 81, 86][i // 3] + 12, t + .16, .045, -.5 + i * .05)
for i in range(7): whoosh(34.93 + i * .045, .42, .045, 400 + 90 * i, 5600, (.7, -.7) if i % 2 else (-.7, .7))
scratch(35.12, .45, .06, 0, 9)
for i in range(5): scratch(35.4 + i * .13, .28, .07, -.5 + i * .25, 8); marimba([74, 78, 81, 83, 86][i], 35.62 + i * .13, .08, -.4 + i * .2)
# ten grains, ten seeds; the petals; the apple; its five points
W8 = lambda u: float(np.interp(u, [34.8, 35, 35.6, 36.2, 37.5, 41.4], [36, 36.08, 36.5, 36.9, 38, 41.4]))
for i in range(10): marimba([74, 76, 78, 81, 83, 86, 88, 90, 93, 98][i], W8(36.27 + i * .125), .085, -.4 + i * .08)
whoosh(W8(37.6), 1.0, .07, 900, 6000, (0, -.7)); swell(W8(38), 1.3, .05)
for i in range(5): bell([74, 78, 81, 86, 90][i], W8(40.4 + i * .125), .06, -.4 + i * .2)
whoosh(41.4, .5, .08); tap(41.9, .22); whoosh(41.95, 1.6, .10, 180, 3200); tap(43, .3, 0, 150) # the apple hangs in its tree, and we go back
# the long way: everything is drawn as it passes
for i in range(42): scratch(43 + i * .135, .13, .032, r.uniform(-.9, .1))
for i in range(24): q = np.arange(int(.05 * SR)) / SR; add(dry, np.sin(2 * np.pi * r.choice([1175, 1480, 1760]) * q) * np.exp(-q * 60), 47.2 + i * .045, .04, r.uniform(-.8, .8)) # lights going on
whoosh(48.7, 1.8, .17, 140, 2600); boom(50.33, .34); swell(49.1, 1.2, .07) # through the door
# her home is drawn over the real one: the dancer, then cell after cell, slowly first (5-hive.js has the same times, in seconds of the real shot)
real = lambda s: 50 + s / 1.5 if s < 3 else 49 + s
scratch(real(1.5), .45, .09, .1, 12)
for i in range(56):
    s = 1.97 + 1.5 * (i / 56) ** .6; marimba([62, 66, 69, 74, 78, 81, 86][i % 7] + (12 if i % 3 == 0 else 0), real(s), .05 if i < 12 else .03, .7 * np.sin(i * 1.7)); scratch(real(s), .10, .03, .7 * np.sin(i * 1.7))
for i in range(int((56.8 - 53.6) / .0625)): t = 53.6 + i * .0625; (hat(t, .03 if (t % 1) < .5 else 0, -.4, .03)) # the waggle
whoosh(56.5, 1.0, .08, 250, 4200, (.6, 0))
# circles, squeeze, walls unrolled
for i in range(14): marimba([62, 66, 69, 74, 78][i % 5], 57.5 + i * .04, .05, np.sin(i * 2)); 
click(59.5, .25); click(59.62, .12); boom(59.5, .3)
# the honey leaves the cells, the farthest first, and only the walls are left, in chalk
whoosh(62.55, 1.1, .06, 200, 3000); [marimba([93, 90, 86, 81, 78, 74, 69, 66][i], 62.6 + i * .1, .045, .5 * np.sin(i * 2.2)) for i in range(8)]
# home, one drop, a breath, and it divides
scratch(62.7, 1.2, .07, 0, 9)
for i, m in enumerate([74, 69, 66]): piano(m, 63.75 + i * .25, .07)
q = np.arange(int(.35 * SR)) / SR; add(wet, np.sin(2 * np.pi * (620 * q + 260 * q ** 2)) * np.exp(-q * 13), 65.45, .30); add(dry, np.sin(2 * np.pi * (620 * q + 260 * q ** 2)) * np.exp(-q * 16), 65.45, .16)
heart(66.5, .42); heart(67.0, .5); swell(66, 1.5, .16); [bell(m, 65.6 + i * .12, .03) for i, m in enumerate([74, 78, 81, 86, 90])]
boom(67.5, .95); splash(67.5, .13); clap(67.5, .10); [bell(m, 67.5 + i * .02, .10, (i - 2) * .3) for i, m in enumerate([62, 69, 74, 78, 86])]; whoosh(67.85, 1.1, .10)
for i, (m, t) in enumerate([(69, 68), (74, 68.25), (76, 68.5), (81, 68.75)]): piano(m, t, .11, .1) # the question, one last time
piano(86, 69, .15, .1); bell(86, 69, .07, .2); piano(50, 69, .16, -.2)
blip(67.56, .10, 420, 900); whoosh(67.85, .6, .07, 500, 5000); tap(68.5, .24, 0, 240); marimba(86, 68.5, .06) # the character jumps out, and lands
for i, m in enumerate([86, 90, 93, 98]): marimba(m, 71.55 + i * .09, .06, -.15 + i * .1) # it is glad
scratch(70.6, .8, .07, 0, 8); [piano(m, 71.5 + i * .02, .08, (i - 1) * .3) for i, m in enumerate([50, 62, 69, 78])]; [piano(m, 73.0 + i * .25, .035, .3) for i, m in enumerate([81, 86])]
finish([[0, .25, 59.86, 59.94, 59.98, 66.1, 67.4, 67.5], [0, 1, 1, .25, 1, 1, 0, 0]], [[0, 3, 4.6, 5.1, 10.4, 10.6, 15.5, 16, 21, 28.5, 36.5, 43, 52, 55.9, 56.3, 59.9, 60, 62.5, 67.5], [.8, .9, .8, 1, 1, 1.08, 1.05, .85, .95, 1, 1.12, 1, 1.1, 1.1, .8, .9, 1.25, 1.05, .95]], 1.7)
with wave.open(D + "/out/sound.wav", "rb") as w: x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float)
with wave.open(D + "/out/sound.wav", "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * .74).astype("<i2").tobytes()) # room above the loudest moment
