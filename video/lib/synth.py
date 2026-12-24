"""Instruments shared by the films, made from scratch with numpy (no samples, no downloads)."""
import json, os, wave
import numpy as np
SR = 48000; rng = np.random.default_rng(4)
def start(folder):
    global S, D, T, n, dry, wet, music
    D = folder; S = json.load(open(D + "/scenes.json")); T = S["duration"]; n = int(T * SR); dry = np.zeros((n, 2)); wet = np.zeros((n, 2)); music = np.zeros((n, 2)); return S, T, n, dry, wet, music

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

def finish(cut, lift, drive=1.5, voice=None, duck=None):
    """one room for everything; cut and lift are [times, gains]"""
    send = wet + 0.55 * music; d = 3.4; q = np.arange(int(d * SR)) / SR; m = 1 << int(np.ceil(np.log2(n + len(q)))); x = np.arange(n) / SR
    rev = np.stack([np.fft.irfft(np.fft.rfft(send[:, c], m) * np.fft.rfft(band(noise(d), 160, 5200) * np.exp(-q * 2.0) * np.clip(q / 0.02, 0, 1), m), m)[:n] for c in (0, 1)], 1)
    mixd = np.tanh((dry + music + rev / 190) * np.interp(x, *cut)[:, None] * np.interp(x, *lift)[:, None] * drive); mixd *= 0.84 / np.abs(mixd).max()
    if voice is not None: mixd = np.tanh((mixd * 0.8 * duck[:, None] + voice) * 1.15); mixd *= 0.86 / np.abs(mixd).max()
    os.makedirs(D + "/out", exist_ok=True)
    with wave.open(D + "/out/sound.wav", "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mixd * 32767).astype("<i2").tobytes())
    for a in range(0, int(T), 2): print(a, round(20 * np.log10(np.sqrt((mixd[a * SR:(a + 2) * SR] ** 2).mean()) + 1e-9), 1), end=" | ")
    print("\npeaks:", {s["id"]: round(float(np.abs(mixd[int(s["from"] * SR):int(s["to"] * SR)]).max()), 2) for s in S["scenes"]})
