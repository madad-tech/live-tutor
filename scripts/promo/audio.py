# Music (soft paper-pluck arpeggios), sound effects and the voice, mixed to mix.wav (48 kHz stereo).
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly

SR = 48000
DUR = 52.5
N = int(DUR * SR)
rng = np.random.default_rng(3)
t_all = np.arange(N) / SR

def hz(m):  # midi -> Hz
    return 440 * 2 ** ((m - 69) / 12)

def env_ad(n, a, d):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)

def pluck(m, dur=1.6, bright=1.0):
    n = int(dur * SR); t = np.arange(n) / SR; f = hz(m)
    # kalimba / soft mallet: fundamental + inharmonic partial, quick attack
    s = np.sin(2 * np.pi * f * t) + .28 * bright * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t / .12) + .12 * np.sin(2 * np.pi * f * 2 * t)
    return s * env_ad(n, .004, dur / 3.2)

def piano(m, dur=3.0):
    n = int(dur * SR); t = np.arange(n) / SR; f = hz(m)
    s = sum(a * np.sin(2 * np.pi * f * k * t * (1 + .0004 * k * k)) * np.exp(-t * (1.1 + k * .7)) for k, a in [(1, 1), (2, .5), (3, .22), (4, .1), (5, .05)])
    return s * np.minimum(1, t / .006)

def pad(ms, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.zeros(n)
    for m in ms:
        for det in (-.12, .12):
            f = hz(m + det)
            s += np.sin(2 * np.pi * f * t) + .25 * np.sin(2 * np.pi * 2 * f * t)
    e = np.minimum(1, t / 1.2) * np.minimum(1, (dur - t) / 1.2)
    return s * e / len(ms)

def add(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf): return
    x = x[: len(buf) - i]
    buf[i:i + len(x)] += x * gain

def lp(x, fc, order=2):
    return sosfilt(butter(order, fc, 'low', fs=SR, output='sos'), x)

def bp(x, lo, hi):
    return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)

# ---------------- music ----------------
mus = np.zeros(N)
beat = 60 / 88
bar = beat * 4
# chords (midi): F, C/E, Dm7, Bbmaj7 ; night section uses Fmaj7 / Am7
prog = [[53, 57, 60, 64], [52, 55, 60, 67], [50, 57, 60, 65], [46, 53, 57, 62]]
night = [[53, 57, 60, 64], [45, 52, 55, 60]]
# night: pad + sparse piano (0 - 9.5)
t0 = 0.3
for i in range(4):
    c = night[i % 2]
    add(mus, pad([m for m in c], bar + 1.2), t0 + i * bar - .3, .09)
    add(mus, piano(c[-1] + 12, 3.0), t0 + i * bar + beat * .02, .09)
    add(mus, piano(c[-2] + 12, 2.5), t0 + i * bar + beat * 2.5, .06)
# paper world: arpeggios from 9.6 to 45.3
start = 9.6
arp_pat = [0, 2, 1, 3, 2, 1, 3, 2]
k = 0
tt = start
while tt < 45.2:
    ci = int((tt - start) // bar) % 4
    c = prog[ci]
    for s8 in range(8):
        at = tt + s8 * beat / 2
        if at >= 45.2: break
        note = c[arp_pat[s8]] + 12
        add(mus, pluck(note, 1.4, 1.0), at, .11 if s8 % 2 == 0 else .08)
    add(mus, pad(c, bar + 1.0), tt - .2, .05)
    # bass
    add(mus, pluck(c[0] - 12, 2.4, .2), tt, .16)
    if tt > 28: add(mus, pluck(c[0] - 12, 1.2, .2), tt + beat * 2.5, .1)
    tt += bar
# light shaker in the bright part
for i in range(int((45.2 - 17.0) / (beat / 2))):
    at = 17.0 + i * beat / 2
    n = int(.06 * SR)
    sh = bp(rng.standard_normal(n), 5000, 11000) * env_ad(n, .003, .018)
    add(mus, sh, at, .05 if i % 2 else .025)
# ending: F add9 chord, ringing (45.9)
endc = [41, 53, 57, 60, 67, 72]
for j, m in enumerate(endc):
    add(mus, piano(m, 6.0), 46.0 + j * .05, .1)
add(mus, pad([53, 57, 60, 67], 6.5), 45.9, .07)
for j, m in enumerate([77, 81, 84, 88]):
    add(mus, pluck(m, 2.0), 48.1 + j * .11, .07)

# simple reverb
ir_n = int(2.2 * SR)
ir = rng.standard_normal(ir_n) * np.exp(-np.arange(ir_n) / SR / .55)
ir = lp(ir, 5000)
ir /= np.sqrt(np.sum(ir ** 2))
wet = fftconvolve(mus, ir)[:N]
mus = lp(mus, 9000) * .8 + wet * .45

# ---------------- sound effects ----------------
sfx = np.zeros(N)
def whoosh(dur, lo=300, hi=3000, rise=.5):
    n = int(dur * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n)
    e = np.where(t < dur * rise, t / (dur * rise), (dur - t) / (dur * (1 - rise))) ** 1.6
    return bp(x, lo, hi) * e
def tear(dur=.5):
    n = int(dur * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n) * (1 + 2.5 * (rng.random(n) < .02))
    crackle = bp(x, 1500, 7000)
    am = (np.sin(2 * np.pi * 40 * t) * .5 + .5) ** 2
    return crackle * am * np.minimum(1, t / .05) * np.exp(-t / (dur / 2.2))
def pop(f0=700, f1=180, dur=.12):
    n = int(dur * SR); t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / .02)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .035)
def tick(f=1500):
    n = int(.05 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) * .7 + bp(rng.standard_normal(n), 2000, 6000) * .3) * np.exp(-t / .009)
def chime(ms, gap=.07, g=1):
    out = np.zeros(int((len(ms) * gap + 2) * SR))
    for j, m in enumerate(ms):
        p = pluck(m, 1.8, 1.4); i = int(j * gap * SR); out[i:i + len(p)] += p
    return out * g
def scratch(dur):
    n = int(dur * SR); t = np.arange(n) / SR
    x = bp(rng.standard_normal(n), 2500, 8000)
    am = .5 + .5 * np.sin(2 * np.pi * 7 * t + 2 * np.sin(2 * np.pi * 1.3 * t))
    return x * am * np.minimum(1, t / .05) * np.minimum(1, (dur - t) / .1)

add(sfx, tear(.55), 9.47, .5)
add(sfx, whoosh(.7, 200, 2500, .7), 9.6, .35)
# halves fly in, snap
add(sfx, whoosh(1.0, 300, 3500, .85), 10.15, .3)
add(sfx, pop(900, 160), 11.15, .7)
add(sfx, chime([84, 88, 91], .05), 11.2, .25)
add(sfx, pop(500, 300, .09), 12.25, .3)
add(sfx, scratch(1.8), 13.4, .12)
add(sfx, whoosh(.9, 150, 1800, .6), 16.0, .25)
# keyboard taps while the question is typed
for i in range(20):
    add(sfx, tick(2200 + (i * 137 % 500)), 16.0 + i * .055, .12)
add(sfx, pop(800, 400, .08), 17.25, .35)
# squares appear
add(sfx, pop(600, 250), 18.25, .45); add(sfx, pop(650, 260), 19.45, .45)
add(sfx, scratch(.9), 20.6, .1)
# 25 tiles landing
for k in range(25):
    add(sfx, tick(1100 + k * 35), 21.6 + k * .1 + .5, .22)
add(sfx, scratch(1.0), 24.6, .1); add(sfx, scratch(.8), 25.7, .1)
add(sfx, chime([72, 76, 79, 84], .08), 26.9, .4)
add(sfx, pop(700, 300, .1), 30.0, .4)  # grab
add(sfx, pop(500, 700, .08), 31.95, .3)  # release
add(sfx, chime([79, 84, 88], .07), 32.9, .3)
add(sfx, whoosh(1.2, 200, 4000, .8), 35.2, .4)
for i, at in enumerate([41.3, 41.8, 42.3, 42.8, 43.2, 43.6, 44.0]):
    add(sfx, pop(600 + i * 60, 250, .1), at, .35)
add(sfx, tear(.6), 45.3, .45)
add(sfx, whoosh(.8, 200, 2500, .5), 45.35, .3)
add(sfx, whoosh(.6, 400, 3000, .6), 45.9, .25)
add(sfx, pop(700, 200), 46.7, .45)
add(sfx, pop(1000, 500, .09), 48.0, .4)

# ---------------- voice ----------------
vo24 = np.load('vo/track.npy')[: int(DUR * 24000)]
vo = resample_poly(vo24, 2, 1)[:N]
vo = np.pad(vo, (0, N - len(vo)))
vo = vo / (np.max(np.abs(vo)) + 1e-9) * .8

# duck music under the voice
venv = np.convolve(np.abs(vo), np.ones(int(.25 * SR)) / int(.25 * SR), 'same')
duck = 1 - .5 * np.clip(venv / .05, 0, 1)
duck = np.convolve(duck, np.ones(int(.15 * SR)) / int(.15 * SR), 'same')
music = mus / (np.max(np.abs(mus)) + 1e-9) * .32 * duck
# fade in / out
fade = np.minimum(1, t_all / .8) * np.clip((DUR - t_all) / 1.6, 0, 1)
music *= fade

# stereo: music slightly wide, sfx centre, voice centre
mL = music + .002 * np.roll(music, 300); mR = music + .002 * np.roll(music, -300)
sf = sfx * .9
L = vo + mL + sf; R = vo + mR + sf
peak = max(np.max(np.abs(L)), np.max(np.abs(R)))
L, R = L / peak * .93, R / peak * .93
out = (np.stack([L, R], 1) * 32767).astype('<i2')
import wave
w = wave.open('mix.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(out.tobytes()); w.close()
print('mix.wav', out.shape[0] / SR, 's')
