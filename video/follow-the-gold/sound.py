"""The sound of "Follow the gold": recorded-sounding music (music/, made with Lyria 4), the real bee and the real hive (takes/), and a few soft effects made here. The eight questions are spoken (voices/ask.mp3), nothing else is.
python3 sound.py [1|2|3] [file]   -> out/sound.wav (or the file). The number is the music: 1 acoustic, 2 modern, 3 cinematic. VOICE=off: the questions are typed on soft keys instead of spoken."""
import json, os, re, subprocess, sys, wave
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); SR = 48000; rng = np.random.default_rng(11)
T = json.load(open(D + "/scenes.json"))["duration"]; n = int(T * SR); music, fx, room, voice = (np.zeros((n, 2)) for _ in range(4)); VOICE = os.environ.get("VOICE") != "off"
ASKS, STORY = json.loads(subprocess.check_output(["node", "-e", "eval(require('fs').readFileSync(process.argv[1],'utf8') + ';console.log(JSON.stringify([ASKS,STORY]))')", D + "/script.js"]))
def film(s): # the pictures count in their own seconds (script.js); this says when a moment is in the film, or None
    for (a, p), (b, q) in zip(STORY, STORY[1:]):
        if b > a and p - 1e-6 <= s < q - 1e-6: return a + (s - p) * (b - a) / (q - p)
def read(path, *f): return np.frombuffer(subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", D + "/" + path, *f, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"]), "<f4").reshape(-1, 2).astype(float)
db = lambda v: 10 ** (v / 20)

# --- the music. Every track runs at 120 beats a minute, like the film; "off" is where its beat sits. cut: (from, to in the film, from in the track). Its last chord comes exactly when the brackets divide, at 64 s
SPLIT = 64.0; TRACKS = {
    "1": dict(file="1-acoustic", cut=[(0, 4, .53), (4, T, .53)], level=[(0, 0), (60.2, 0), (63.5, -8), (63.93, -8), (63.98, 1.5), (71.5, 1.5)], note=74),
    "2": dict(file="2-modern", cut=[(0, 4, .07), (4, 18, .07), (18, T, 10.07)], level=[(0, 3), (11, 3), (13, 0), (48, 0), (52, -1.5), (64, -1.5), (68, 1.5), (71.5, 1.5)], note=72), # its first four seconds come twice, and at 18 s two bars that sound the same (measured: the closest match in the track), then it plays whole to its own end: a join near the logo was heard at once
    "3": dict(file="3-cinematic", cut=[(0, 4, .065), (4, 59.5, .065), (59.5, SPLIT, 23.565), (SPLIT, T, 55.565)], level=[(0, 1), (59.4, 0), (60, -2), (63.4, -7), (63.93, -7), (63.98, 2), (69.5, 1), (71.4, -30)], note=74)}
pick = TRACKS[sys.argv[1] if len(sys.argv) > 1 else "2"]; m = read(f"music/{pick['file']}.mp3"); X = .05
for a, b, c in pick["cut"]:
    i, j = int(max(0, a - X) * SR), int(b * SR); t = np.arange(i, j) / SR; k = ((t - a + c) * SR).astype(int); ok = (k >= 0) & (k < len(m)); g = np.sin(np.pi / 2 * np.clip((t - a + X) / X, 0, 1)) if a else 1.0; g = g * (np.cos(np.pi / 2 * np.clip((t - b + X) / X, 0, 1)) if b < T else 1.0); s = np.zeros((j - i, 2)); s[ok] = m[k[ok]]; music[i:j] += s * np.reshape(g, (-1, 1))
sec = np.arange(n) / SR; music *= db(np.interp(sec, *zip(*pick["level"])))[:, None]

# --- tools for the effects
def band(x, lo, hi, soft=.35): f = np.fft.rfftfreq(len(x), 1 / SR) + 1e-6; return np.fft.irfft(np.fft.rfft(x) / (1 + (lo / f) ** (2 / soft)) / (1 + (f / hi) ** (2 / soft)), len(x))
noise = lambda d: rng.standard_normal(int(d * SR))
def slow(d, rate): k = max(4, int(d * rate) + 3); return np.interp(np.linspace(0, k - 1, int(d * SR)), np.arange(k), rng.random(k))
def norm(x): return x / (np.sqrt((x ** 2).mean()) + 1e-9)
def fade(d, a, r): q = np.arange(int(d * SR)) / SR; return np.sin(np.pi / 2 * np.clip(q / a, 0, 1)) ** 2 * np.sin(np.pi / 2 * np.clip((d - q) / r, 0, 1)) ** 2
def put(x, t, level, pan=(0, 0), wet=.25, clock=film): # level: loudness in dB; pan from, to
    t = clock(t) if clock else t
    if t is None: return
    if x.ndim == 1: p = (np.linspace(pan[0], pan[1], len(x)) + 1) * np.pi / 4; x = np.stack([x * np.cos(p), x * np.sin(p)], 1) * 1.414
    i = int(t * SR); x = x[:n - i] * db(level); fx[i:i + len(x)] += x; room[i:i + len(x)] += x * wet
def brush(t, d, level, pan=(0, 0)): put(norm(band(noise(d), 180, 850, .6)) * (.8 + .2 * slow(d, 30)) * fade(d, d * .3, d * .55), t, level, pan, .3)
def air(t, d, level, pan=(0, 0), lo=110, hi=750): put(norm(band(noise(d), lo, hi)) * fade(d, d * .5, d * .48), t, level, pan, .4) # something large moves
def tick(t, level, pan=0): q = np.arange(int(.09 * SR)) / SR; put(band(noise(.09), 260, 1700) * np.exp(-q * 120) + .5 * np.sin(2 * np.pi * 185 * q) * np.exp(-q * 75), t, level + rng.uniform(-3, 1), (pan, pan), .12) # a soft key
def bop(t, level, note): q = np.arange(int(.5 * SR)) / SR; f = 440 * 2 ** ((note - 69) / 12); put((np.sin(2 * np.pi * (f * q - f * .05 * np.exp(-q * 45) / 45)) + .12 * np.sin(4 * np.pi * f * q)) * np.exp(-q * 13) * np.clip(q / .005, 0, 1), t, level, wet=.5) # sent

# --- the real sounds: the bee over the meadow, and the hive
bee, hive = read("takes/01-fly-2.mp4", "-af", "atempo=1.25,lowpass=f=2600,lowpass=f=3800,equalizer=f=220:t=q:w=1:g=2"), read("takes/10b-dance-1.mp4", "-af", "lowpass=f=3500"); hover = bee[int(1.6 * SR):int(3.9 * SR)]
def loop(x, d): # as long as needed, back and forth over soft joins
    k = int(.35 * SR); w = np.sin(np.pi / 2 * np.linspace(0, 1, k))[:, None]; out = x.copy()
    while len(out) < d * SR + k: out = np.concatenate([out[:-k], out[-k:] * w[::-1] + x[:k] * w, x[k:]])
    return out[:int(d * SR)]
def live(x, t, d, level, pan, clock=film): # level and pan: [[second, value], …]
    y = loop(x, d); q = np.arange(len(y)) / SR; y = y * db(np.interp(q, *zip(*level)))[:, None]; p = (np.interp(q, *zip(*pan)) + 1) * np.pi / 4; put(y * np.stack([np.cos(p), np.sin(p)], 1) * 1.414, t, 0, wet=.06, clock=clock)
live(np.concatenate([bee[:int(3.9 * SR)], bee[int(1.9 * SR):int(3.9 * SR)]]), 0, 5.2, [[0, -34], [.7, -13], [2.6, -11], [4, -15], [5.2, -45]], [[0, -.7], [2.3, 0]])
live(hover, 5, 9.7, [[0, -45], [.9, -30], [8.4, -30], [9.7, -34]], [[0, 0], [9.7, .1]], clock=None) # while the forces are drawn
live(hover, 10.1, 5.2, [[0, -40], [.8, -25], [3, -24], [4.4, -32], [5.2, -45]], [[0, .1], [2.6, 0], [3.6, .7]]) # the drawn bee has the same voice
live(hover, 30.4, 2.2, [[0, -40], [.7, -23], [1.6, -18], [2.05, -23], [2.2, -50]], [[0, .7], [2.1, .15]]); live(hover, 34.3, 1.0, [[0, -45], [.25, -20], [.6, -22], [1, -45]], [[0, .1], [1, .25]]) # she comes down, and leaves
live(hover, 43.2, 6.2, [[0, -45], [1, -25], [5, -24], [6.2, -45]], [[0, .7], [1.5, .1]])
live(hive, 49.4, 7.4, [[0, -20], [1, 8], [3.5, 6], [6, 1], [7.4, -20]], [[0, 0]])

# --- the questions: spoken while the words appear, and one round note when it is sent. Without the voice: soft keys
SPOKEN = [(.13, 1.76), (1.97, 2.87), (3.67, 4.49), (5.33, 6.24), (7.2, 8.17), (8.84, 9.64), (10.6, 11.79), (12.76, 13.6)] # where each one is in its take: the first is in voices/ask1.mp3, the others in voices/ask.mp3 (which ends on half a breath, left out)
dip = np.zeros(n); hear = lambda take: read(take, "-af", "apad=pad_dur=1,highpass=f=85,equalizer=f=250:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1:g=1.5,acompressor=threshold=-22dB:ratio=2.2:attack=8:release=120:makeup=1")[:, 0]
first, others = hear("voices/ask1.mp3"), hear("voices/ask.mp3")
for q, (a, b) in zip(ASKS, SPOKEN):
    said = first if q is ASKS[0] else others
    t0, t1, k = q["a"] + .28, q["send"] - .34, len(q["text"]); bop(q["send"] - .04, -21, pick["note"])
    if not VOICE:
        for i in range(k): tick(t0 + (i + .5) / k * (t1 - t0) + rng.uniform(-.015, .015), -21, rng.uniform(-.15, .15))
        continue
    d = b - a + .18; i = int(max(0, a - .04) * SR); x = said[i:i + int(d * SR)] * fade(d, .03, .1); core = b - a; x = x / np.sqrt((x ** 2).mean()) * db(-14)
    at = film(q["a"]) + max(.05, min((t0 + t1) / 2 - q["a"] - core / 2, q["send"] - q["a"] - .1 - core)); i = int((at - .04) * SR); x = x[:n - i, None] * np.ones(2); voice[i:i + len(x)] += x; room[i:i + len(x)] += x * .22
    dip = np.maximum(dip, np.interp(sec, [at - .3, at - .02, at + core, at + core + .5], [0, 1, 1, 0])); print(q["text"], "%.2f-%.2f, sent %.2f" % (at, at + core, film(q["send"] - 1e-3)))
music *= db(-6 * dip)[:, None]; fx *= db(-3 * dip)[:, None]

# --- soft air when we travel, and where the paper is painted; the ending is the music alone. Drawing itself is silent: every pencil sound made from noise was heard as sandpaper
brush(4.0, 1.0, -36, (.7, -.6)); air(4.8, 3.2, -40, (-.5, .5)); air(7.4, 1.8, -38, (.6, -.6)); air(10.0, 2.2, -37, (.6, -.6)); air(20.5, 2.0, -36, (.4, -.4)); air(24.7, 1.4, -37, (-.4, .4)); brush(34.93, .6, -36, (.6, -.6)); air(41.9, 1.7, -37); air(48.5, 1.9, -35)

# --- one room for the effects, then the whole at -15 LUFS
q = np.arange(int(1.3 * SR)) / SR; N2 = 1 << int(np.ceil(np.log2(n + len(q)))); wet = np.zeros_like(fx)
for c in (0, 1): ir = band(rng.standard_normal(len(q)) * np.exp(-q * 5.2), 180, 4200); ir /= np.sqrt((ir ** 2).sum()); wet[:, c] = np.fft.irfft(np.fft.rfft(room[:, c], N2) * np.fft.rfft(ir, N2), N2)[:n]
def save(x, path): w = wave.open(path, "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()); w.close()
out = sys.argv[2] if len(sys.argv) > 2 else D + "/out/sound.wav"; mix = (music + fx + voice + wet * .8) * .5 * np.interp(sec, [0, .12, T - 1.0, T - .05], [0, 1, 1, 0])[:, None]; save(mix, out + ".raw.wav")
lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", subprocess.run(["ffmpeg", "-hide_banner", "-i", out + ".raw.wav", "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr)[-1])
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", out + ".raw.wav", "-af", f"volume={-15 - lufs}dB,alimiter=limit=0.8:attack=4:release=80:level=0", "-ar", str(SR), out], check=True); os.remove(out + ".raw.wav")
if len(sys.argv) > 3: save(np.concatenate([fx + wet * .8]) * db(-15 - lufs) * .5, sys.argv[3]) # the effects alone, to check them
print(pick["file"], "was", lufs, "LUFS")
