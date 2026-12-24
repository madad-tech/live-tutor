"""The soundtrack of "What the bee sees": the recorded voices, and music and sounds that follow their words. -> out/sound.wav"""
import json, os, subprocess, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D + "/../lib")
from synth import *
from synth import start
S, T, n, dry, wet, music = start(D); sec = np.arange(n) / SR
V = {v["id"][:2]: v for v in json.load(open(D + "/timing.json"))}
at = lambda i, w, k=0: [a for x, a, _ in V[i]["words"] if "".join(c for c in x.lower() if c.isalpha() or c == "'") == w][k]
# --- the voices: same loudness, a small room, and the music steps back for them
voice = np.zeros((n, 2)); talk = np.zeros(n)
for v in V.values():
    x = np.frombuffer(subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", f"{D}/voices/{v['id']}.mp3", "-af", "highpass=f=75,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=120,equalizer=f=3200:t=q:w=1:g=2", "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout, "<f4").astype(float)
    loud = np.sqrt((x[np.abs(x) > 0.02] ** 2).mean()); x = x * (0.17 / loud); add(voice, x, v["t"], 1, -0.12 if v["who"] == "person" else 0.05); add(wet, x, v["t"], 0.10 if v["t"] < 50 else 0.2)
    i, j = int((v["words"][0][1] - 0.15) * SR), int((v["end"] + 0.1) * SR); talk[i:j] = 1
k = int(0.22 * SR); c = np.cumsum(np.pad(talk, (k, k), mode="edge")); talk = np.clip((c[2 * k:] - c[:-2 * k]) / (2 * k), 0, 1)[:n]; duck = 1 - 0.56 * talk

PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93]
run = lambda t, m=16, g=0.05, step=0.09: [pluck(PENTA[min(13, i // 2 + (i % 2) * 2)], t + i * step, g, np.sin(i * 1.3) * .7) for i in range(m)]
def pad(t, d, bass, ch, lv=1.0): drone(bass, t - 0.05, d + 0.3, 0.075 * lv, 0.5, 0.6); [choir(m, t - 0.3, d + 0.8, 0.036 * lv, 0.8, 0.8) for m in ch[:3]]; piano(bass, t, 0.12 * lv)
# --- meadow
air = np.interp(sec, [0, 1.6, 4.55, 4.65, 7.35, 7.45, 11, 13], [0, 1, 1, .5, .5, 1, .8, 0]); add(dry, norm(band(noise(T), 180, 1400)) * (0.5 + 0.5 * slow(T, 0.6)) * air, 0, 0.05); cr = norm(band(noise(T), 4300, 5600, 0.1)) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 17 * sec))) * (slow(T, 0.8) > 0.4); add(dry, cr * air, 0, 0.016, 0.5)
for t, f, p in ((1.0, 3100, -.7), (1.25, 3500, -.7), (1.45, 2900, -.7), (3.5, 2600, .8), (3.7, 3000, .8), (8.6, 3300, -.6), (8.85, 3700, -.6)): q = np.arange(int(.16 * SR)) / SR; add(wet, np.sin(2 * np.pi * (f * q + 900 * np.sin(q * 38) / 38)) * np.sin(np.pi * q / .16) ** 2, t, 0.09, p)
drone(38, 0.4, 10.6, 0.045, 3, 1.0); [piano(m, t, 0.05, .3) for m, t in ((74, 2.6), (78, 3.2), (81, 3.8), (76, 8.2), (81, 8.9))]
buzz(0.3, 4.35, [[0, 3, 4.3], [246, 232, 226]], [[0, 1.2, 3.4, 4.3], [.04, .15, .75, .9]], [[0, 4.3], [-.95, .1]], 0.20, a=0.6, r=0.05)
buzz(4.6, 2.85, [[0, 2.8], [224, 220]], [[0, 1], [1, 1]], [[0, 1], [-.2, -.2]], 0.10, a=0.02, r=0.05); heart(5.0, 0.22); heart(6.4, 0.2)
buzz(7.4, 2.45, [[0, 1.6, 2.4], [240, 228, 180]], [[0, 1.8, 2.4], [.8, .7, .1]], [[0, 2.4], [-.5, .1]], 0.15, a=0.02, r=0.15)
# --- the drawing begins
[bell(81, t, g, .5) for t, g in ((9.2, .02), (9.8, .03), (10.4, .04))]; swell(9.7, 1.3, 0.05, 800, 6000); bell(74, 11, .13); bell(81, 11.02, .1); bell(86, 11.05, .06); boom(11, .25); run(11.2, 20)
scratch(12.2, 1.6, 0.03, -.2, 12)
CH = [(38, [62, 66, 69, 74]), (35, [62, 66, 71, 74]), (31, [62, 67, 71, 74]), (33, [61, 64, 69, 73])]
for b in range(5): bs, ch = CH[b % 4]; t = 12.6 + b * 2.4; pad(t, 2.4, bs, ch, 0.8); [pluck(ch[[0, 2, 1, 3][i]] + 12, t + i * 0.6, 0.05, .4 * (-1) ** i) for i in range(4)]
bell(78, at("04", "sunlight"), .05, .5); [pluck(m, 19.5 + i * .13, .07, .5 - i * .1) for i, m in enumerate((62, 66, 69, 74, 78, 81))]
u = at("04", "ultraviolet"); q = np.arange(int(2.2 * SR)) / SR; add(wet, np.sin(2 * np.pi * 1174.7 * q + 3 * np.sin(2 * np.pi * 6 * q)) * env(2.2, .3, 1.2), u, .035, .3); bell(93, u, .035, .3)
# --- what the bee sees: everything stops, then opens
g0 = at("05", "target"); swell(24.4, g0 - 24.4, .06, 300, 3500); boom(g0, .45); [bell(m, g0 + i * .07, .06, (-1) ** i * .5) for i, m in enumerate((70, 74, 77, 82, 86, 89))]
[pluck([70, 74, 77, 82, 86, 89, 94][i % 7], g0 + .1 + i * .055, .045, np.sin(i * 1.9) * .8) for i in range(26)]; pad(g0, 1.9, 34, [62, 65, 70], 1.5); pad(g0 + 2.0, 1.8, 36, [64, 67, 72], 1.1); swell(28.7, 1.4, .07, 200, 2500)
# --- the hive: a crowd humming, a drum for the dance
buzz(29.9, 8.7, [[0, 8.7], [220, 220]], [[0, 1, 8, 8.7], [0, 1, 1, 0]], [[0, 8], [-.6, -.6]], .035, a=.6, r=.5); buzz(29.9, 8.7, [[0, 8.7], [147, 147]], [[0, 1, 8, 8.7], [0, 1, 1, 0]], [[0, 8], [.5, .5]], .035, a=.6, r=.5); drone(26, 30, 8.4, .07, 1, .4)
for i in range(16): t = 31.2 + i * .45; tap(t, .26 if i % 4 == 0 else .13, .2 * (-1) ** i, 95 if i % 4 == 0 else 150); (i % 2 == 0) and pluck([50, 57, 62, 57, 53, 57, 60, 57][i // 2 % 8] + 12, t, .08, .3)
for i in range(3): t = 31.4 + i * 1.8; q = np.arange(int(.7 * SR)) / SR; add(dry, norm(sum(np.sin(2 * np.pi * 262 * k * q) / k for k in range(1, 8)) * np.clip(np.sin(2 * np.pi * 14 * q) * 3, 0, 1)) * env(.7, .03, .06), t, .055, -.3)
for w, m in (("angle", 74), ("way", 81), ("longer", 78), ("farther", 86)): bell(m, at("07", w), .06, .4)
scratch(33.4, .8, .03, .5, 12); swell(37.2, 1.15, .07)
# --- the big drawing: a pluck for every eighth, something new on every word
B0, BAR = 38.4, 2.4
for b in range(5):
    bs, ch = CH[b % 4]; t = B0 + b * BAR; lv = [.75, .85, 1, 1.15, 1.2][b]
    for i in range(8):
        pluck(ch[[0, 2, 1, 3, 2, 1, 3, 2][i]] + 12, t + i * .3, .08 * lv, .45 * (-1) ** i); add(dry, band(noise(.09), 5000, 12000) * np.exp(-np.arange(int(.09 * SR)) / SR * 60), t + i * .3, .028 * lv * (1 + i % 2), .3)
        if b >= 2: pluck(ch[[3, 1, 2, 0, 3, 2, 1, 3][i]] + 24, t + i * .3 + .15, .034 * lv, -.5 * (-1) ** i)
    pad(t, BAR, bs, ch, lv); piano(bs + 12, t + 1.2, .07 * lv); [heart(t + k * 1.2, .24) for k in (0, 1)]
for w, m in (("apples", 78), ("almonds", 81), ("pumpkins", 83), ("market", 86), ("city", 90)): t = at("08", w); [pluck(m - o, t + i * .05, .08, .4 * (-1) ** i) for i, o in enumerate((12, 8, 5, 0))]
for i in range(24): tap(44 + i * .24, .05, np.sin(i * 2.3) * .7, 330 + 60 * (i % 5)) # buildings going up
buzz(38.5, 12, [[0, 12], [294, 294]], [[0, 12], [1, 1]], [[0, 12], [.2, .1]], .028, .3, .4, .8); [piano(m, t, .08, .2) for m, t in ((86, 48.4), (88, 48.7), (90, 49.0), (93, 49.6))]
# --- chalk: eight minutes of light
swell(49.4, 1.1, .08); boom(50.45, .3); scratch(50.4, 2.1, .06, .1, 6)
for t, d, bs, ch, mel in [(50.6, 3.2, 31, [59, 62, 66, 69], [83, 86]), (53.8, 2.6, 35, [59, 62, 66, 69], [78, 85]), (56.4, 2.0, 33, [57, 62, 64, 69], [81, 88])]: pad(t, d, bs, ch, 1.25); [piano(m, t + .3 * i + .2, .06, .4 * (-1) ** i) for i, m in enumerate(ch + mel)]
for i in range(9): bell(PENTA[5 + (i * 5) % 9], 52.4 + i * .6, .016, np.sin(i * 2.1) * .8)
a, b = at("09", "left"), at("09", "ago") + .35; q = np.arange(int((b - a) * SR)) / SR; add(wet, np.sin(2 * np.pi * np.cumsum(np.interp(q, [0, b - a], [587, 1174])) / SR) * env(b - a, .3, .1) * (1 + .3 * np.sin(q * 60)), a, .04, .1)
bell(86, b, .12); bell(81, b + .03, .08); run(b + .05, 14, .055, .08); pad(b, 2.2, 38, [62, 66, 69], 1.3) # it lands, the flower opens
# --- the two halves
pad(60.6, 1.8, 31, [59, 62, 67], .9); drone(33, 62.2, 2.2, .07, .8, .08); swell(62.2, 2.18, .07, 500, 4000); scratch(62.1, 1.45, .07, 0, 10); buzz(61.6, 3.4, [[0, 2.2, 3.4], [220, 220, 330]], [[0, .5, 2.4, 3.4], [.3, 1, .8, 0]], [[0, 2.2, 3.4], [-.35, -.3, -.95]], .04, .4, .3)
tap(64.4, .6, 0, 165); boom(64.4, .4); [bell(m, 64.42, .04) for m in (74, 81, 86)]
for (x, y) in ((V["11"]["words"][0][1], V["11"]["words"][3][2]), (V["11"]["words"][4][1], V["11"]["end"]), (70.3, 71.4)): scratch(x, y - x, .05, 0, 13)
pad(65.6, 2.2, 31, [59, 62, 67], .75); pad(67.8, 2.4, 33, [61, 64, 69], .8)
for m, g in [(38, .13), (50, .09), (57, .055), (66, .055), (69, .055), (74, .065)]: piano(m, 70.3, g)
[choir(m, 70.0, 5.6, .034, 1.2, 2.6) for m in (62, 66, 69)]; drone(38, 69.9, 5.8, .05, 1.2, 2.6); piano(81, 71.4, .06); piano(86, 71.9, .05)
finish([[0, 74.4, 75.95], [1, 1, 0]], [[0, 11, 25.9, 26.4, 30, 38, 39, 50, 62, 64.3, 64.4, 65.6, 70.2], [1.5, 1.2, 1.2, 1.1, 1.3, 1.3, 1, 1.1, 1.3, 1.3, 1, 1.5, 1.4]], 1.3, voice, duck)
lv = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
for v in V.values(): i, j = int(v["words"][0][1] * SR), int(v["end"] * SR); m = np.frombuffer(open(D + "/out/sound.wav", "rb").read()[44:], "<i2").reshape(-1, 2)[i:j] / 32768; print(v["id"], "voice", round(lv(voice[i:j]), 1), "rest", round(lv(m / np.abs(m).max() * np.abs(m).max() - voice[i:j]), 1))
