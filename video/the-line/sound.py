"""The soundtrack of "The line". -> out/sound.wav"""
import os, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D + "/../lib")
from synth import *
from synth import start
S, T, n, dry, wet, music = start(D)

# --- the thought
add(dry, norm(band(noise(T), 60, 420)) * np.interp(np.arange(n) / SR, [0, 2, 19.95, 20.02, 26.5, 29, 60, 64], [0, 1, 1, .12, .12, .8, .8, 0]), 0, 0.018) # room
breath(0.7, 1.3, 0.10); breath(2.1, 1.7, 0.085, True)
tap(1.55, 0.10)
for a, b in [(2.6, 4.0), (4.5, 5.9), (6.3, 8.2)]: scratch(a, b - a, 0.10, -0.25, 5)
for i, (a, b) in enumerate(S["writing"]): scratch(a, b - a, [0.085, 0.07, 0.085, 0.10, 0.10][i], 0.1, 13)
# --- the machine
for i, t in enumerate(S["snaps"]): click(t + 0.05, 0.42 + 0.035 * i, 0.25 * (-1) ** i, 1 + 0.03 * i)
for i, t in enumerate(S["typing"]): click(t, 0.16, 0.15, 1.5 if i < 6 else 1.2)
t, step = 10.0, 0.75
while t < 19.75: click(t, 0.05 + 0.10 * (t - 10) / 10, -0.35, 1.9); t += step; step = max(0.085, step * 0.945)
q = np.arange(int(12 * SR)) / SR
hum = sum(np.sin(2 * np.pi * f * q) / k for k, f in enumerate([50, 100.4, 150, 201, 301], 1)); add(dry, hum * (q / 12) ** 2, 8, 0.07)
g = norm(band(noise(12), 200, 1400)) * (q / 12) ** 3; add(dry, g, 8, 0.07)

# --- being understood (D major; the A chord at 46 s waits for its answer until the name appears)
breath(26.2, 1.1, 0.07)
drone(38, 27.3, 22.3, 0.085, 6, 0.9); drone(45, 31, 18.5, 0.035, 4, 0.9)
scratch(28.2, 1.4, 0.05, -0.4, 5); scratch(30.1, 2.9, 0.06, 0.1, 5)
for m, t in [(74, 29.7), (69, 31.4), (76, 33.0), (74, 33.9), (78, 35.0), (76, 35.9)]: piano(m, t, 0.055, 0.2)
choir(62, 33, 4.6, 0.06, 2.6, 1.2)
for t, d, bass, ch, tune in [(37, 3.2, 38, [57, 62, 66], [78, 81, 76, 74, 81, 85]), (40, 3.2, 35, [59, 62, 66], [78, 83, 81, 78, 74, 76]), (43, 3.2, 31, [59, 62, 67], [79, 83, 86, 83, 81, 78]), (46, 3.35, 33, [57, 64, 69], [81, 83, 88, 86, 88, 90])]:
    drone(bass, t - 0.1, d + 0.1, 0.075, 0.5, 0.5)
    for m in ch: choir(m, t - 0.4, d + 0.7, 0.075, 0.9, 0.9)
    piano(bass, t, 0.15); piano(bass + 12, t, 0.10)
    for m in ch: piano(m, t + 0.02, 0.055)
    for i, m in enumerate(tune): piano(m, t + i * 0.5, 0.075 + 0.02 * (i == 0), 0.35 * (-1) ** i)
scratch(40.9, 1.4, 0.05, 0.2, 9); breath(45.4, 1.1, 0.05)
q = np.arange(int(4.0 * SR)) / SR; add(wet, norm(band(noise(4), 700, 5000)) * (q / 4) ** 2 * np.clip((4 - q) / 0.12, 0, 1), 49, 0.05) # stars gathering
tap(53, 0.5, 0, 165)
for m, g in [(38, .12), (50, .08), (57, .05), (66, .05), (69, .05), (74, .06)]: piano(m, 59.2, g)
choir(62, 59.0, 4.8, 0.035, 1.5, 2.5); choir(66, 59.0, 4.8, 0.03, 1.5, 2.5); drone(38, 58.8, 5, 0.04, 1.5, 2.5)

# the machine stops dead; quiet moments must survive a phone speaker
finish([[0, 20.02, 20.12, 21.9, 22, 62.8, 63.95], [1, 1, .15, .15, 1, 1, 0]], [[0, 8, 9.4, 21.9, 22, 26.8, 28.5, 49.6, 50.5, 52.6, 52.9, 53.4, 54.5, 58.4, 59], [2, 2, 1, 1, 2, 2, 1, 1, 1.9, 1.9, 1, 1, 1.9, 1.9, 1.15]])
