"""The soundtrack of "The song". The whale's call is a rising question; the yellow whale answers with the same call, brought home. -> out/sound.wav"""
import os, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D + "/../lib")
from synth import *
from synth import start
S, T, n, dry, wet, music = start(D)
sec = np.arange(n) / SR

def call(t, keys, g, pan=0.0, rough=0.35, far=1.0, bus=None):
    """one phrase of whale song: keys = [(time, Hz), ...]; gliding, a little rough, with a throat's resonances"""
    d = keys[-1][0]; q = np.arange(int(d * SR)) / SR; k = np.array(keys)
    f = np.exp(np.interp(q, k[:, 0], np.log(k[:, 1]))); step = 480; w = 12; c = np.pad(f[::step], w, mode="edge"); han = np.hanning(2 * w + 1); f = np.interp(q, q[::step], np.convolve(c, han / han.sum(), "same")[w:-w])
    f = f * (1 + 0.007 * np.sin(2 * np.pi * 5.1 * q) * np.clip(q / d * 2, 0, 1) + 0.01 * (slow(d, 6) - 0.5)); ph = 2 * np.pi * np.cumsum(f) / SR; x = 0
    for h in range(1, 13):
        fh = f * h; a = (0.1 + np.exp(-(((fh - 420) / 230) ** 2)) + 0.55 * np.exp(-(((fh - 980) / 260) ** 2)) + 0.2 * np.exp(-(((fh - 1900) / 420) ** 2))) / h ** 0.55; x = x + np.sin(h * ph + h * 0.7) * a * (fh < 6000)
    x = x * (1 - rough * 0.5 + rough * 0.5 * np.sin(2 * np.pi * (23 + 9 * slow(d, 2)) * q)) + 0.10 * norm(band(noise(d), 300, 1500)) * slow(d, 5)
    x = norm(x * env(d, 0.28, 0.6) * (0.75 + 0.25 * slow(d, 3))); b = dry if bus is None else bus
    add(b, x, t, g * 0.7 / far, pan); add(wet, x, t, g * 1.5, pan)
    for e, v in ((0.62, 0.34), (1.37, 0.2), (2.3, 0.1)): add(wet, x, t + e, g * v * 2, -pan * 0.8 + 0.3 * (v < 0.3))
QUESTION = [(0, 147), (0.5, 165), (1.1, 220), (1.7, 233), (2.5, 330), (2.9, 322)]
LOW = [(0, 98), (0.6, 110), (1.6, 92), (2.4, 74)]
CRY = [(0, 294), (0.35, 440), (0.9, 415), (1.5, 262), (1.9, 247)]
ANSWER = [(0, 220), (0.5, 247), (1.1, 330), (1.7, 392), (2.3, 440), (2.9, 440), (3.5, 294), (4.1, 294)]
def pluck(m, t, g, pan=0.0):
    q = np.arange(int(1.1 * SR)) / SR; f = hz(m); add(music, (np.sin(2 * np.pi * f * q) * np.exp(-q * 6.5) + 0.32 * np.sin(2 * np.pi * f * 3.93 * q) * np.exp(-q * 24) + 0.1 * np.sin(2 * np.pi * f * 9.2 * q) * np.exp(-q * 60)) * np.clip(q / 0.002, 0, 1), t, g, pan)
def bell(m, t, g, pan=0.0):
    q = np.arange(int(3.5 * SR)) / SR; f = hz(m); x = sum(a * np.sin(2 * np.pi * f * p * q) * np.exp(-q * r) for p, a, r in ((1, 1, 1.3), (2, .5, 2.1), (2.76, .28, 3.2), (5.4, .12, 6))) * np.clip(q / 0.003, 0, 1); add(dry, x, t, g, pan); add(wet, x, t, g, pan)
def splash(t, g):
    d = 2.6; q = np.arange(int(d * SR)) / SR; x = band(noise(d), 300, 7000) * np.exp(-q * 2.4) * np.clip(q / 0.03, 0, 1) * (0.55 + 0.45 * slow(d, 26)) + 1.5 * band(noise(d), 60, 260) * np.exp(-q * 4); add(dry, norm(x), t, g); add(wet, norm(x), t, g * 0.7)
def boom(t, g):
    q = np.arange(int(2.5 * SR)) / SR; add(dry, np.sin(2 * np.pi * (38 * q + 42 * (1 - np.exp(-q * 9)) / 9)) * np.exp(-q * 2.2), t, g)
def swell(t, d, g, lo=300, hi=5000):
    q = np.linspace(0, 1, int(d * SR)); add(wet, norm(band(noise(d), lo, hi) * q ** 2.5 * np.clip((1 - q) / 0.04, 0, 1)), t, g)
def heart(t, g):
    for dt, v in ((0, 1), (0.34, 0.7)): q = np.arange(int(0.5 * SR)) / SR; add(dry, np.sin(2 * np.pi * (44 * q + 3 * (1 - np.exp(-q * 30)) / 3)) * np.exp(-q * 11) * np.clip(q / 0.01, 0, 1) * v, t + dt, g)

# --- the deep: pressure, a heartbeat, one voice
deep = np.interp(sec, [0, 2.5, 8.9, 9.1, 13.1, 13.3, 18, 20.5], [0, 1, 1, 1.4, 1.4, 1, .9, 0]); w1 = norm(band(noise(T), 28, 150)); w2 = norm(band(noise(T), 150, 700)) * (0.5 + 0.5 * slow(T, 0.7))
add(dry, w1 * deep, 0, 0.13); add(dry, w2 * deep, 0, 0.05); drone(26, 0.5, 18, 0.05, 4, 1.5); drone(33, 3, 15.5, 0.035, 4, 1.5)
call(1.3, QUESTION, 0.16, -0.5, far=2.5); call(5.0, LOW, 0.20, -0.3, far=1.8); call(7.2, CRY, 0.13, -0.1, far=1.8)
for t in (9.5, 11.3, 13.1): heart(t, 0.36)
call(10.0, LOW, 0.34, 0.1, 0.6); call(14.2, QUESTION, 0.30, 0.0)
for i in range(26): t = rng.uniform(1, 19); q = np.arange(int(.09 * SR)) / SR; f = rng.uniform(500, 1100); add(wet, np.sin(2 * np.pi * (f * q + f * 4 * q * q)) * np.exp(-q * 45) * np.clip(q / 0.006, 0, 1), t, 0.06, rng.uniform(-.8, .8))
# --- someone listens
for t, g in ((15.8, .025), (16.5, .035), (17.1, .045), (17.6, .055)): bell(81, t, g, 0.6 - (t - 15.8) * 0.3)
bell(74, 18.0, 0.14); bell(81, 18.02, 0.10); bell(86, 18.05, 0.06); boom(18.0, 0.25); swell(16.6, 1.45, 0.05, 800, 6000); swell(18.2, 1.4, 0.05)
PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93]
for i in range(22): pluck(PENTA[min(13, i // 2 + (i % 2) * 2)], 18.25 + i * 0.095, 0.05 + 0.001 * i, np.sin(i * 1.3) * 0.7)
# --- the world draws itself: bars of 2.4 s, a pluck for every eighth
B0, BAR = 20.4, 2.4; CH = [(38, [62, 66, 69, 74]), (35, [62, 66, 71, 74]), (31, [62, 67, 71, 74]), (33, [61, 64, 69, 73])] * 2
for b, (bass, ch) in enumerate(CH):
    t = B0 + b * BAR; big = b >= 4; lv = [0.55, 0.65, 0.75, 0.9, 1.1, 1.1, 1.1, 1.0][b]
    for i in range(8 if b < 7 else 6):
        pluck(ch[[0, 2, 1, 3, 2, 1, 3, 2][i]] + 12, t + i * 0.3, 0.075 * lv, 0.45 * (-1) ** i)
        if big: pluck(ch[[3, 1, 2, 0, 3, 2, 1, 3][i]] + 24, t + i * 0.3 + 0.15, 0.03 * lv, -0.5 * (-1) ** i)
        if b >= 2: add(dry, band(noise(0.09), 5000, 12000) * np.exp(-np.arange(int(.09 * SR)) / SR * 60), t + i * 0.3, 0.03 * lv * (1 + (i % 2)), 0.3)
    drone(bass, t - 0.05, BAR + 0.1, 0.07 * lv, 0.15, 0.3); piano(bass, t, 0.12 * lv); piano(bass + 12, t + 1.2, 0.07 * lv)
    if b >= 1: [choir(m, t - 0.3, BAR + 0.6, 0.035 * lv, 0.6, 0.6) for m in ch[:3]]
    if big: [heart(t + k * 1.2, 0.22) for k in (0, 1)]
for m, t in [(86, 30.6), (88, 31.2), (90, 31.5), (93, 32.4), (90, 33.0), (88, 33.6), (86, 34.2), (85, 34.8), (83, 35.4), (86, 36.3), (88, 36.9), (90, 37.5)]: piano(m, t, 0.085, 0.15)
splash(30.75, 0.13); splash(32.75, 0.10); swell(36.9, 1.8, 0.10); splash(38.75, 0.26); boom(38.75, 0.55); call(38.9, CRY, 0.16)
# --- chalk and stars: everything opens and slows down
scratch(40.0, 2.3, 0.07, 0, 6)
for t, d, bass, ch, tune in [(39.6, 3.8, 38, [57, 62, 66, 69], [81, 86]), (43.2, 3.6, 31, [59, 62, 66, 69], [83, 90, 86]), (46.6, 3.8, 35, [59, 62, 66, 69], [78, 85]), (50.2, 3.6, 31, [55, 59, 62, 69], [83, 81]), (53.6, 3.6, 33, [57, 62, 64, 69], [86, 88])]:
    drone(bass, t, d + 0.4, 0.085, 0.8, 0.9); piano(bass, t, 0.15); piano(bass + 12, t + 0.03, 0.09)
    for m in ch: choir(m, t - 0.3, d + 0.9, 0.05, 1.1, 1.1)
    for i, m in enumerate(ch + tune): piano(m, t + 0.35 * i + 0.2, 0.06, 0.4 * (-1) ** i)
for i in range(12): bell(PENTA[5 + (i * 5) % 9], 43.6 + i * 0.52, 0.018, np.sin(i * 2.1) * 0.8)
call(46.6, QUESTION, 0.24, -0.35, 0.2); call(48.6, [(0, 330), (0.5, 392), (1.2, 330)], 0.12, -0.3, 0.2)
call(50.5, ANSWER, 0.24, 0.45, 0.12)                        # the answer
call(54.4, [(0, 220), (0.6, 294), (2.6, 294)], 0.17, -0.3, 0.1); call(54.6, [(0, 330), (0.6, 370), (2.4, 370)], 0.15, 0.4, 0.1) # together, in tune
# --- two halves
swell(57.2, 3.35, 0.07, 500, 4000); drone(45, 57, 3.6, 0.05, 2, 0.15); tap(60.6, 0.55, 0, 165); bell(86, 60.62, 0.03)
for i, (a, b) in enumerate(S["writing"]): scratch(a, b - a, [0.08, 0.10, 0.10][i], [-0.4, 0, 0][i], 13)
for m, g in [(38, .13), (50, .09), (57, .055), (66, .055), (69, .055), (74, .065)]: piano(m, 66.1, g)
for m in (62, 66, 69): choir(m, 65.8, 5.6, 0.032, 1.6, 2.8)
drone(38, 65.6, 6, 0.045, 1.6, 2.8); call(67.2, [(0, 220), (0.7, 294), (2.4, 294)], 0.07, 0.2, 0.1, 2.5)
finish([[0, 70.5, 71.95], [1, 1, 0]], [[0, 18, 20, 36, 40, 57, 58.5, 60.5, 60.6, 61.4, 65.6, 66.1], [1.2, 1.2, 1.7, 1.5, 1.15, 1.1, 1.6, 1.4, 1, 1.9, 1.9, 1.2]], 1.4)
