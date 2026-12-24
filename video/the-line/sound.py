"""The soundtrack of "The line", made from scratch with numpy (no samples, no downloads). -> out/sound.wav
Put recorded voices in voices/1.wav, 2.wav, 3.wav (48 kHz) and build.sh mixes them in at VOICE_AT."""
import json, os, wave
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); S = json.load(open(D + "/scenes.json"))
SR = 48000; T = S["duration"]; n = int(T * SR); rng = np.random.default_rng(4)
dry = np.zeros((n, 2)); wet = np.zeros((n, 2)); music = np.zeros((n, 2))
VOICE_AT = [4.3, 22.0, 46.6]

def band(x, lo, hi, soft=0.25):
    f = np.fft.rfftfreq(len(x), 1 / SR) + 1e-6
    g = 1 / (1 + (lo / f) ** (2 / soft)) / (1 + (f / hi) ** (2 / soft))
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))
def noise(d): return rng.standard_normal(int(d * SR))
def slow(d, rate): # smooth random curve 0..1
    k = max(4, int(d * rate) + 3); return np.interp(np.linspace(0, k - 1, int(d * SR)), np.arange(k), rng.random(k))
def norm(x): return x / (np.abs(x).max() + 1e-9)
def add(bus, x, t, g=1.0, pan=0.0):
    i = int(t * SR); x = x[: max(0, n - i)]
    bus[i:i + len(x), 0] += x * g * np.cos((pan + 1) * np.pi / 4) * 1.414; bus[i:i + len(x), 1] += x * g * np.sin((pan + 1) * np.pi / 4) * 1.414
def env(d, a, r):
    t = np.arange(int(d * SR)) / SR; return np.sin(np.pi / 2 * np.clip(t / a, 0, 1)) ** 2 * np.sin(np.pi / 2 * np.clip((d - t) / r, 0, 1)) ** 2

def scratch(t, d, g, pan=0.0, busy=8):
    x = band(noise(d), 1600, 6500) + 0.5 * band(noise(d), 500, 1100)
    x *= (0.2 + slow(d, busy) ** 1.6) * (0.75 + 0.25 * slow(d, 70)) * env(d, 0.05, 0.08)
    add(dry, norm(x), t, g, pan); add(wet, norm(x), t, g * 0.25, pan)
def tap(t, g, pan=0.0, body=190):
    q = np.arange(int(0.25 * SR)) / SR
    x = np.sin(2 * np.pi * body * q) * np.exp(-q * 42) + 0.35 * np.sin(2 * np.pi * 1450 * q) * np.exp(-q * 120) + 0.25 * band(noise(0.25), 1500, 7000) * np.exp(-q * 190)
    add(dry, x, t, g, pan); add(wet, x, t, g * 0.5, pan)
def click(t, g, pan=0.0, pitch=1.0): # a machine: hard, dry
    q = np.arange(int(0.16 * SR)) / SR
    x = band(noise(0.16), 2200, 9000) * np.exp(-q * 330) * 0.5 + np.sin(2 * np.pi * 2350 * pitch * q) * np.exp(-q * 95) * 0.3 + np.sin(2 * np.pi * 105 * q) * np.exp(-q * 38) * 0.9
    x += np.roll(band(noise(0.16), 1800, 6000) * np.exp(-q * 400) * 0.25, int(0.035 * SR))
    add(dry, x, t, g, pan); add(wet, x, t, g * 0.1, pan)
def breath(t, d, g, out=False):
    x = noise(d); x = band(x, 350, 900) * 0.8 + band(x, 1300, 2100) * 0.7 + band(x, 2700, 4200) * 0.35
    q = np.linspace(0, 1, len(x)); e = (q ** 0.35 * (1 - q) ** 1.7) if out else (q ** 1.4 * (1 - q) ** 0.45)
    x = norm(x * e / e.max() * (0.85 + 0.15 * slow(d, 9))); add(dry, x, t, g); add(wet, x, t, g * 0.35)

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
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def drone(m, t, d, g, a, r):
    q = np.arange(int(d * SR)) / SR; f = hz(m)
    for pan, det in ((-0.6, 0.9988), (0.6, 1.0012)):
        x = sum(np.sin(2 * np.pi * f * det * k * q + k * pan) * (0.62 ** (k - 1)) / k ** 0.4 * (0.8 + 0.2 * np.sin(q * 0.5 * k + k)) for k in range(1, 7)); add(music, x * env(d, a, r), t, g, pan)
def choir(m, t, d, g, a=1.4, r=1.8): # wordless voices: a buzz shaped by the resonances of "ah/oh"
    q = np.arange(int(d * SR)) / SR; f = hz(m); F = [(480, 90, 1), (860, 110, .55), (2500, 200, .12), (3300, 250, .06)]
    for v in range(4):
        vib = 0.004 * np.sin(2 * np.pi * (4.7 + 0.25 * v) * q + v * 1.9) * np.clip(q / 1.5, 0, 1); ph = 2 * np.pi * np.cumsum(f * (1 + (v - 1.5) * 0.0022 + vib + (slow(d, 3) - .5) * 0.003)) / SR; x = 0
        for k in range(1, int(4200 / f)): x = x + np.sin(k * ph + k * v) / k ** 0.7 * (0.04 + sum(A / (1 + ((k * f - c) / w) ** 2) for c, w, A in F))
        add(music, x * env(d, a, r), t, g / 4, (v - 1.5) * 0.45)
def piano(m, t, g, pan=0.0):
    q = np.arange(int(5 * SR)) / SR; f = hz(m); B = 0.0004
    x = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + B * k * k) * q) * np.exp(-q * (0.55 + 0.42 * k) * (f / 260) ** 0.4) * 0.52 ** (k - 1) for k in range(1, 9))
    x += band(noise(5), 200, 900) * np.exp(-q * 70) * 0.12; x *= np.clip(q / 0.006, 0, 1) * np.clip((5 - q) / 0.3, 0, 1); add(music, x, t, g, pan)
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

# --- one room for everything
send = wet + 0.55 * music; d = 3.4; q = np.arange(int(d * SR)) / SR; m = 1 << int(np.ceil(np.log2(n + len(q))))
rev = np.stack([np.fft.irfft(np.fft.rfft(send[:, c], m) * np.fft.rfft(band(noise(d), 160, 5200) * np.exp(-q * 2.0) * np.clip(q / 0.02, 0, 1), m), m)[:n] for c in (0, 1)], 1)
mixd = dry + music + rev / 190
cut = np.interp(np.arange(n) / SR, [0, 20.02, 20.12, 21.9, 22, 62.8, 63.95], [1, 1, .15, .15, 1, 1, 0])[:, None] # the machine stops dead
lift = np.interp(np.arange(n) / SR, [0, 8, 9.4, 21.9, 22, 26.8, 28.5, 49.6, 50.5, 52.6, 52.9, 53.4, 54.5, 58.4, 59], [2, 2, 1, 1, 2, 2, 1, 1, 1.9, 1.9, 1, 1, 1.9, 1.9, 1.15])[:, None] # quiet moments must survive a phone speaker
mixd = np.tanh(mixd * cut * lift * 1.5) ; mixd *= 0.84 / np.abs(mixd).max()
os.makedirs(D + "/out", exist_ok=True)
with wave.open(D + "/out/sound.wav", "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mixd * 32767).astype("<i2").tobytes())
for a in range(0, int(T), 2): print(a, round(20 * np.log10(np.sqrt((mixd[a * SR:(a + 2) * SR] ** 2).mean()) + 1e-9), 1), end=" | ")
print("\npeaks:", {s["id"]: round(float(np.abs(mixd[s["from"] * SR:s["to"] * SR]).max()), 2) for s in S["scenes"]})
