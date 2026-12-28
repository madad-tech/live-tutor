"""Background music for a finished video: python3 music.py <voice-only.mp4> <out.mp4> <1-acoustic|2-modern|3-cinematic|4-sober> <second the end card starts>
One unbroken piece of the track, placed so that its last chord comes with the end card. Quiet under the voice, a little louder in the pauses. The picture is copied as it is."""
import os, subprocess, sys
import numpy as np
SR = 48000; D = os.path.dirname(os.path.abspath(__file__)); src, out, track, end = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
CHORD = {"1-acoustic": 60.53, "2-modern": 56.07, "3-cinematic": 55.565}  # the last chord, in the track; 4-sober has none, it is a loop
UNDER, PAUSE, CARD = -30.0, -23.0, -19.0  # loudness of the music in dB (RMS); the voice is about -18
def read(f, ch): return np.frombuffer(subprocess.check_output(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"]), "<f4").reshape(-1, ch).astype(float)
db = lambda v: 10 ** (v / 20)
def smooth(x, s): k = max(1, int(s * 100)); return np.convolve(np.pad(x, (k, k), "edge"), np.hanning(k + 2)[1:-1] / np.hanning(k + 2).sum(), "same")[k:-k]  # x has 100 values a second
def rms(x): n = SR // 100; k = -(-len(x) // n); y = np.zeros(k * n); y[:len(x)] = (x ** 2).mean(1); return y.reshape(k, n).mean(1)
v = read(src, 1); n = len(v); sec = np.arange(n) / SR; m = read(f"{D}/music/{track}.mp3", 2); card = end + .3
if track in CHORD: a = CHORD[track] - card; assert a > 0; i = int(a * SR); m = m[i:i + n]
else: m = np.concatenate([m] * (n // len(m) + 1))[:n]
m = np.concatenate([m, np.zeros((n - len(m), 2))]) if len(m) < n else m
level = 10 * np.log10(smooth(rms(m), 3) + 1e-9); flat = np.median(level) + .35 * (level - np.median(level))  # keep a third of its ups and downs
talk = rms(v) > db(-42) ** 2; hold = np.array([talk[max(0, i - 45):i + 15].any() for i in range(len(talk))])  # 0.15 s before a word, 0.45 s after it
t = np.arange(len(level)) / 100; want = np.where(hold, UNDER, PAUSE); want = np.where((t >= card - .1) & ~hold, CARD, want).astype(float)
gain = smooth(want, .35) + (flat - np.median(level)) - level
if track in CHORD: k = t >= card - .1; gain[k] = gain[k][min(10, k.sum() - 1)]; gain = np.minimum(gain, gain[k][0] + 6) if k.any() else gain  # let the chord ring out by itself
m *= db(np.interp(sec, t, gain))[:, None] * (np.clip(sec / .5, 0, 1) * np.sin(np.pi / 2 * np.clip((n / SR - sec) / 1.1, 0, 1)))[:, None]
mix = v + m; mix *= min(1, .84 / np.abs(mix).max())
on = np.interp(sec, t, talk.astype(float)) > .5; r = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9); q = sec > card
print(f"{os.path.basename(out)}: music under the voice {r(m[on]):.1f} dB, voice {r(v[on]):.1f} dB, in pauses {r(m[~on & ~q]):.1f} dB, end card {r(m[q]):.1f} dB")
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", src, "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], input=mix.astype("<f4").tobytes(), check=True)
