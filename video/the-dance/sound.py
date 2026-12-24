"""The soundtrack of "The dance". A bee's buzz: only noise at first, then a tune once it is read, then two bees in tune. -> out/sound.wav"""
import os, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D + "/../lib")
from synth import *
from synth import start
S, T, n, dry, wet, music = start(D)
sec = np.arange(n) / SR

def buzz(t, d, pitch, loud, pan, g, rough=1.0, a=0.15, r=0.3, room=0.25):
    """wings: a rich low hum, never quite steady. pitch (Hz), loud and pan are [times, values] inside the sound"""
    q = np.arange(int(d * SR)) / SR; f = np.exp(np.interp(q, pitch[0], np.log(pitch[1]))) * (1 + rough * (0.022 * (slow(d, 9) - 0.5) + 0.03 * (slow(d, 2) - 0.5)) + 0.004 * np.sin(2 * np.pi * 5.5 * q))
    ph = 2 * np.pi * np.cumsum(f) / SR; x = sum(np.sin(k * ph + k * k * 0.6) / k ** 0.95 * (1 + 0.9 * np.exp(-(((k * 235 - 900) / 420) ** 2))) for k in range(1, 15))
    x = x * (1 - 0.28 * rough * slow(d, 28)) + 0.5 * rough * norm(band(noise(d), 500, 3200)) * (0.5 + 0.5 * np.sin(ph)); x = norm(x) * np.interp(q, *loud) * env(d, a, r); p = (np.interp(q, *pan) + 1) * np.pi / 4
    st = np.stack([x * np.cos(p), x * np.sin(p)], 1) * 1.414 * g; i = int(t * SR); st = st[: n - i]; dry[i:i + len(st)] += st; wet[i:i + len(st)] += st * room
def tune(t, notes, g, pan, rough=0.25): # the same wings, singing
    ts, hs, c = [], [], 0
    for m, d in notes: ts += [c + 0.05, c + d - 0.03]; hs += [hz(m)] * 2; c += d
    buzz(t, c + 0.2, [ts, hs], [[0, 1], [1, 1]], [[0, 1], [pan, pan]], g, rough, 0.08, 0.3, 0.7)

# --- a summer meadow: air, crickets, far birds
air = np.interp(sec, [0, 1.6, 4.55, 4.65, 7.95, 8.05, 12, 14], [0, 1, 1, .5, .5, 1, .8, 0]); add(dry, norm(band(noise(T), 180, 1400)) * (0.5 + 0.5 * slow(T, 0.6)) * air, 0, 0.05); cr = norm(band(noise(T), 4300, 5600, 0.1)) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 17 * sec))) * (slow(T, 0.8) > 0.4); add(dry, cr * air, 0, 0.018, 0.5)
for t, f, p in ((1.0, 3100, -.7), (1.25, 3500, -.7), (1.45, 2900, -.7), (3.5, 2600, .8), (3.7, 3000, .8), (9.7, 3300, -.6), (9.95, 3700, -.6), (11.0, 2700, .7)): q = np.arange(int(.16 * SR)) / SR; add(wet, np.sin(2 * np.pi * (f * q + 900 * np.sin(q * 38) / 38)) * np.sin(np.pi * q / .16) ** 2, t, 0.10, p)
drone(38, 0.4, 11.6, 0.04, 3, 1.0)
buzz(0.3, 4.35, [[0, 3, 4.3], [246, 232, 226]], [[0, 1.2, 3.4, 4.3], [.04, .15, .75, .9]], [[0, 4.3], [-.95, .1]], 0.24, a=0.6, r=0.05)
buzz(4.6, 3.45, [[0, 3.4], [224, 220]], [[0, 1], [1, 1]], [[0, 1], [-.2, -.2]], 0.15, a=0.02, r=0.05); [heart(t, 0.34) for t in (5.0, 6.3, 7.5)]
buzz(8.0, 5.0, [[0, 5], [230, 232]], [[0, 3.6, 4.6], [.6, .6, 0]], [[0, 4], [-.1, .3]], 0.18, a=0.02, r=0.8)
for a, b in S["waggle"]: # the waggle run: bursts, like a drum roll
    late = a > 14; q = np.arange(int((b - a) * SR)) / SR; x = sum(np.sin(2 * np.pi * (293.7 if late else 262) * k * q) / k for k in range(1, 9)) * np.clip(np.sin(2 * np.pi * 14 * q) * 3, 0, 1); add(dry, norm(x) * env(b - a, 0.03, 0.05), a, 0.10 if late else 0.17); add(wet, norm(x), a, 0.05)
# --- it is seen
for t, g in ((10.5, .025), (11.0, .035), (11.5, .05)): bell(81, t, g, 0.7 - (t - 10.5) * 0.4)
swell(10.6, 1.42, 0.05, 800, 6000); bell(74, 12, 0.14); bell(81, 12.02, 0.10); bell(86, 12.05, 0.06); boom(12, 0.28); swell(13.0, 1.3, 0.05)
PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93]
for i in range(20): pluck(PENTA[min(13, i // 2 + (i % 2) * 2)], 12.2 + i * 0.095, 0.055, np.sin(i * 1.3) * 0.7)
# --- it is read: bars of 2 s, one dance run each; the buzz is now a tune
BAR = 2.0
for b, (bass, ch) in enumerate([(38, [62, 66, 69, 74]), (35, [62, 66, 71, 74]), (31, [62, 67, 71, 74]), (33, [61, 64, 69, 73]), (38, [62, 66, 69, 74])]):
    t = 14.2 + b * BAR; lv = [0.6, 0.8, 0.95, 1.1, 1.1][b]
    for i in range(8):
        pluck(ch[[0, 2, 1, 3, 2, 1, 3, 2][i]] + 12, t + i * 0.25, 0.075 * lv, 0.45 * (-1) ** i)
        if b: add(dry, band(noise(0.09), 5000, 12000) * np.exp(-np.arange(int(.09 * SR)) / SR * 60), t + i * 0.25, 0.028 * lv * (1 + (i % 2)), 0.3)
        if b >= 3: pluck(ch[[3, 1, 2, 0, 3, 2, 1, 3][i]] + 24, t + i * 0.25 + 0.125, 0.03, -0.5 * (-1) ** i)
    drone(bass, t - 0.05, BAR + 0.1, 0.075 * lv, 0.12, 0.3); piano(bass, t, 0.13 * lv); piano(bass + 12, t + 1, 0.07 * lv)
    if b: [choir(m, t - 0.3, BAR + 0.6, 0.036 * lv, 0.5, 0.6) for m in ch[:3]]; [heart(t + k, 0.2) for k in (0, 1)]
tune(16.2, [(62, .5), (66, .5), (69, .75), (67, .25)], 0.13, -.15); tune(18.2, [(66, .5), (69, .5), (74, 1.0)], 0.14, 0); tune(20.7, [(74, .5), (76, .5), (78, .75), (76, .25), (74, 1.3)], 0.13, 0.4)
bell(86, 19.9, 0.05, .5); bell(81, 20.7, 0.06, .6); [pluck(PENTA[4 + i % 9], 20.7 + i * 0.09, 0.05, 0.6) for i in range(12)]
# --- chalk, the sun, the planets
swell(23.0, 1.1, 0.07); scratch(24.0, 2.2, 0.07, 0.2, 6)
for t, d, bass, ch, mel in [(24.2, 3.0, 31, [59, 62, 66, 69], [83, 86]), (27.2, 3.0, 35, [59, 62, 66, 69], [78, 85]), (30.2, 3.6, 33, [57, 62, 64, 69], [86, 88])]:
    drone(bass, t, d + 0.4, 0.085, 0.7, 0.8); piano(bass, t, 0.15); piano(bass + 12, t + 0.03, 0.09); [choir(m, t - 0.3, d + 0.8, 0.052, 0.9, 1.0) for m in ch]; [piano(m, t + 0.32 * i + 0.2, 0.06, 0.4 * (-1) ** i) for i, m in enumerate(ch + mel)]
for i in range(11): bell(PENTA[5 + (i * 5) % 9], 25.6 + i * 0.6, 0.018, np.sin(i * 2.1) * 0.8)
tune(26.6, [(62, .45), (66, .45), (69, .9)], 0.10, 0.4); tune(29.0, [(74, .45), (73, .45), (69, .9)], 0.11, -.6) # a question, an answer
tune(31.2, [(62, .5), (66, .5), (69, 1.5)], 0.085, 0.4); tune(31.2, [(66, .5), (69, .5), (74, 1.5)], 0.085, -.5)
# --- the honeycomb, the two halves
drone(45, 33.6, 4.4, 0.06, 1.0, 0.1); swell(34.2, 3.78, 0.07, 500, 4000); scratch(35.0, 1.9, 0.09, 0, 10)
for i in range(14): pluck(PENTA[i], 33.85 + i * 0.075, 0.05, np.sin(i * 1.7) * .7)
buzz(34.2, 3.9, [[0, 2.6, 3.8], [220, 220, 330]], [[0, 2.8, 3.8], [1, 1, .1]], [[0, 2.8, 3.8], [-.35, -.35, -.95]], 0.055, 0.4, 0.5); buzz(34.2, 3.9, [[0, 2.6, 3.8], [330, 330, 494]], [[0, 2.8, 3.8], [1, 1, .1]], [[0, 2.8, 3.8], [.35, .35, .95]], 0.045, 0.4, 0.5)
tap(38.0, 0.55, 0, 165); bell(86, 38.02, 0.03)
for i, (a, b) in enumerate(S["writing"]): scratch(a, b - a, [0.08, 0.10, 0.10][i], 0, 13)
for m, g in [(38, .13), (50, .09), (57, .055), (66, .055), (69, .055), (74, .065)]: piano(m, 42.7, g)
[choir(m, 42.4, 5.4, 0.032, 1.6, 2.6) for m in (62, 66, 69)]; drone(38, 42.2, 5.6, 0.045, 1.6, 2.6)
finish([[0, 46.5, 47.95], [1, 1, 0]], [[0, 12, 14, 24, 33.6, 35, 37.9, 38, 38.8, 42.2, 42.7], [1.4, 1.3, 1.9, 1.2, 1.2, 1.5, 1.4, 1, 3.4, 3.2, 1.3]], 1.4)
