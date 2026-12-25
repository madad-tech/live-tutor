"""The soundtrack of "Keep asking.": a slow felt piano, soft strings, a few small sounds. No voice. -> out/sound.wav
Bars of 3.6 s. Every question is the same rising phrase that does not come home; at the end it is still open, but the chord under it is home."""
import json, os, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D + "/../lib")
import synth
from synth import *
from synth import start
S, T, n, dry, wet, music = start(D); sec = np.arange(n) / SR
C = json.loads(open(D + "/cut-times.js").read().split("=", 1)[1].rstrip().rstrip(";")); K = C["knots"]; at = lambda s: float(np.interp(s, [k[1] for k in K], [k[0] for k in K])) # second in the story -> second here
r = np.random.default_rng(11); BAR = 3.6; B = BAR / 4
def felt(m, t, g, pan=0.0, soft=2600): # a piano with cloth on the strings: darker, slower to speak
    d = 6.0; q = np.arange(int(d * SR)) / SR; f = hz(m); t = t + r.normal(0, .009)
    x = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + .0004 * k * k) * q + k) * np.exp(-q * (.42 + .4 * k) * (f / 260) ** .45) * .40 ** (k - 1) for k in range(1, 7)); x += band(noise(d), 120, 500) * np.exp(-q * 45) * .10
    add(music, band(x, 30, soft) * np.clip(q / .014, 0, 1) * np.clip((d - q) / .6, 0, 1), max(0, t), g * r.uniform(.9, 1.06), pan)
def strings(ms, t, d, g, a=1.6, rel=2.2): # many slow bows
    q = np.arange(int(d * SR)) / SR
    for m in ms:
        for v in range(4):
            f = hz(m) * (1 + (v - 1.5) * .0016); ph = 2 * np.pi * np.cumsum(f * (1 + .0025 * np.sin(2 * np.pi * (4.6 + .3 * v) * q + v * 2) + .002 * (slow(d, 2) - .5))) / SR
            x = sum(np.sin(k * ph + v * k) / k ** 1.25 for k in range(1, 12)); add(music, band(x, 90, 2400) * env(d, a, rel), max(0, t), g / 4, (v - 1.5) * .5)
key = lambda t, g: add(dry, (lambda q: band(noise(.09), 900, 3800) * np.exp(-q * 95) * .7 + np.sin(2 * np.pi * 210 * q) * np.exp(-q * 70) * .5)(np.arange(int(.09 * SR)) / SR), t, g * r.uniform(.7, 1.1), .1)
def question(t, tr=0, g=.10): # the phrase
    for i, (m, dt) in enumerate([(69, 0), (74, .9), (76, 1.8), (81, 2.7)]): felt(m + tr, t + dt, g * (1 - .06 * i), .15); 

# --- nature, far away
air = np.interp(sec, [0, 2, 7.1, 7.3, 12.5, 12.7, 18, 21], [0, 1, 1, .55, .55, 1, .8, 0]); add(dry, norm(band(noise(T), 200, 1200)) * (.5 + .5 * slow(T, .5)) * air, 0, .035)
for t, f, p in ((1.4, 3000, -.7), (1.7, 3400, -.7), (5.2, 2700, .8), (13.6, 3200, -.6), (13.9, 3600, -.6)): q = np.arange(int(.17 * SR)) / SR; add(wet, np.sin(2 * np.pi * (f * q + 700 * np.sin(q * 36) / 36)) * np.sin(np.pi * q / .17) ** 2, t, .05, p)
buzz(.6, 6.6, [[0, 5, 6.6], [150, 142, 138]], [[0, 2, 5.5, 6.6], [.03, .15, .7, .8]], [[0, 6.6], [-.9, .1]], .10, a=.8, r=.1); buzz(7.2, 5.4, [[0, 5.4], [136, 132]], [[0, 5.4], [1, .7]], [[0, 5], [-.4, -.3]], .04, a=.05, r=.3); buzz(12.6, 3.7, [[0, 2.4, 3.7], [148, 138, 104]], [[0, 2.6, 3.7], [.7, .6, .1]], [[0, 3.7], [-.5, .1]], .075, a=.05, r=.3)

# --- harmony: (time, length, bass, chord)
P = [(0, 3.6, 38, [62, 66, 69]), (3.6, 3.6, 43, [62, 66, 71]), (7.2, 5.4, 40, [62, 67, 71]), (12.6, 5.4, 45, [62, 64, 69]),
     (18, 3.6, 38, [62, 66, 69]), (21.6, 3.6, 47, [62, 66, 69]), (25.2, 3.6, 43, [62, 66, 71]), (28.8, 3.6, 45, [61, 64, 69]), (32.4, 3.2, 47, [62, 66, 73]),
     (36, 5.0, 34, [62, 65, 69, 76]), (41.0, 3.3, 36, [60, 64, 67]), (44.3, 3.5, 40, [59, 62, 67]), (47.7, 3.3, 47, [59, 62, 66]), (51.0, 3.0, 45, [61, 64, 69]),
     (54, 3.6, 38, [62, 66, 69]), (57.6, 3.6, 47, [62, 66, 69]), (61.2, 3.6, 43, [62, 67, 71]), (64.8, 3.6, 45, [61, 64, 69]),
     (68.4, 4.8, 43, [59, 62, 66]), (73.2, 4.2, 40, [59, 62, 67]), (77.4, 3.6, 45, [62, 64, 69]), (81, 3.6, 38, [62, 66, 69]), (84.6, 3.0, 43, [59, 62, 66]), (87.6, 2.4, 45, [61, 64, 67]),
     (90, 4.2, 38, [62, 66, 69]), (94.2, 3.4, 43, [62, 66, 71]), (97.6, 5.2, 38, [62, 64, 69])]
def lvl(t): return float(np.interp(t, [0, 7, 12, 18, 30, 35, 36, 42, 47, 54, 61, 67, 69, 76, 81, 87, 90, 97, 102], [.45, .5, .6, .8, .85, .6, 1.1, .6, .8, .95, 1.2, 1.3, .8, .6, .95, .85, 1.25, .9, .7]))
for t, d, bs, ch in P:
    g = lvl(t); felt(bs, t, .115 * g, -.1, 1500); felt(bs + 12, t + .02, .06 * g, -.1); strings(ch, t - .5, d + 1.4, .030 * g); drone(bs - (12 if bs > 40 else 0), max(0, t - .2), d + .8, .016 * g, .9, 1.0)
    if t < 7: [felt(m, t + B * (1 + i), .055 * g, .3 * (-1) ** i) for i, m in enumerate(ch)]
# --- a slow figure under the drawing parts, one note for every half beat, fuller in the city
def figure(a, b, half, g, up=0):
    t = a
    i = 0
    while t < b - .05:
        ch = next(c for s, d, _, c in P if s <= t + .01 < s + d); o = [0, 2, 1, 2, 0, 2, 1, 2] if half else [0, 1, 2, 1]; m = ch[o[i % len(o)]] + (12 if i % 4 == 3 else 0) + up; felt(m, t, .062 * g * lvl(t), .35 * np.sin(i * 1.7)); i += 1; t += B / 2 if half else B
figure(18, 23.4, False, 1); figure(27, 35.1, True, .95); figure(47.7, 54, True, .9); figure(54, 68.4, True, 1.15); figure(81, 86.4, True, .9)
for i in range(int(14.4 / B)): t = 54 + i * B; heart(t, .06 if i % 2 == 0 else .03); t >= 61.2 and add(dry, band(noise(.08), 5000, 11000) * np.exp(-np.arange(int(.08 * SR)) / SR * 70), t + B / 2, .012, .3) # a quiet pulse as the city grows
for i, (m, t) in enumerate([(78, 57.6 + 2 * B), (81, 57.6 + 3 * B), (83, 61.2), (81, 61.2 + 2 * B), (78, 61.2 + 3 * B), (76, 64.8), (78, 64.8 + 2 * B), (85, 64.8 + 3 * B), (86, 68.4)]): felt(m, t, .10, .1)
# --- the five questions, and the soft keys that type them
for a, (t, tr) in zip(C["asks"], [(7.8, 0), (23.6, 0), (41.0, -2), (55.2, 0), (73.4, 0)]): question(t, tr, .095)
for a in C["asks"]:
    t = a["from"] + .45
    for c in "\n".join(a["text"]): key(t, .05); t += .075 if c == " " else .12 if c == "\n" else .062
# --- moments
bell(74, 18, .05); bell(81, 18.03, .035); boom(18, .12); swell(16.2, 1.8, .025, 600, 4000); [bell(m, at(19.5) + i * .22, .018, .5 - i * .1) for i, m in enumerate((74, 76, 78, 81, 83, 86))]
swell(33.6, 2.4, .035, 300, 3000); boom(36, .28); [bell(m, 36 + i * .16, .032, (-1) ** i * .5) for i, m in enumerate((70, 74, 77, 81, 86))]; [felt(m, 36.4 + i * .45, .075, .3 * (-1) ** i) for i, m in enumerate((74, 77, 81, 86, 89, 86, 81))]
buzz(43.6, 10.6, [[0, 10], [147, 147]], [[0, 1.5, 9, 10.6], [0, 1, 1, 0]], [[0, 10], [-.5, -.4]], .018, a=.8, r=.8); [bell(m, at(s), .03, .4) for s, m in ((33.64, 74), (34.44, 78), (36.8, 81))]
swell(53, 1.1, .03); swell(67.2, 1.2, .035); boom(68.4, .16); scratch(68.6, 2.2, .018, .1, 6); [bell(m, 69.8 + i * .7, .012, np.sin(i * 2.1) * .8) for i, m in enumerate((86, 90, 93, 88, 95))]
q = np.arange(int(3.5 * SR)) / SR; add(wet, np.sin(2 * np.pi * np.cumsum(np.interp(q, [0, 3.5], [587, 1174])) / SR) * env(3.5, .6, .2), 77.4, .016, .1); bell(86, 81, .05); bell(81, 81.04, .035); [felt(m, 81.1 + i * .3, .06, .3 * (-1) ** i) for i, m in enumerate((74, 78, 81, 86, 90))]
scratch(at(62.1), 90 - at(62.1) - 1.2, .022, 0, 9); swell(87.6, 2.38, .03, 500, 3500); tap(90, .22, 0, 150); boom(90, .24); [bell(m, 90.02, .025) for m in (74, 81, 86)]
scratch(*[C["slogan"][0], C["slogan"][1] - C["slogan"][0]], .03, 0, 11); scratch(97.6, .8, .02, 0, 11)
for m, t in ((69, 94.3), (74, 95.2), (76, 96.1), (81, 97.6), (88, 98.6)): felt(m, t, .12, .1)
finish([[0, 99.8, 102.95], [1, 1, 0]], [[0, 34.6, 35.5, 36, 103], [1.1, 1, .5, 1, 1]], 1.35)
