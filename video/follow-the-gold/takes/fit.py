"""Fits two real takes to the drawings: takes/01-fly-2.mp4 -> ai/01-fly.mp4 and takes/07-land-1.mp4 -> ai/07-land.mp4.
Run from video/: python3 follow-the-gold/takes/fit.py [fly|land] [folder for the result]   (needs numpy, opencv-python, ffmpeg; about 30 s each)
Both takes have 24 pictures a second and are shown at 30, a quarter faster, so no picture is shown twice.
It also prints where the real bee is on the screen; 1-fly.js and 3-see.js hold those numbers, so the drawn bee and the real one are in the same place."""
import cv2, glob, os, subprocess, sys, tempfile
import numpy as np
from concurrent.futures import ThreadPoolExecutor
here = os.path.dirname(os.path.abspath(__file__)); W, H, FPS = 1920, 1080, 30; cv2.setNumThreads(1)
mix = lambda a, b, k: a + (b - a) * k
seg = lambda t, a, b: min(1.0, max(0.0, (t - a) / (b - a)))
ease = lambda k: k * k * (3 - 2 * k)

def pictures(name):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["ffmpeg", "-loglevel", "error", "-i", f"{here}/{name}.mp4", d + "/%03d.png"], check=True); return [cv2.imread(f) for f in sorted(glob.glob(d + "/*.png"))]
def follow(a, b, mask, n, win, thr):  # how the points under the mask move from one picture to the other: shift, turn and size
    p0 = cv2.goodFeaturesToTrack(a, n, 0.01, 4, mask=mask); p, st, _ = cv2.calcOpticalFlowPyrLK(a, b, p0, None, winSize=(win, win), maxLevel=4); q, sq, _ = cv2.calcOpticalFlowPyrLK(b, a, p, None, winSize=(win, win), maxLevel=4)
    ok = (st[:, 0] == 1) & (sq[:, 0] == 1) & (np.linalg.norm(q - p0, axis=2)[:, 0] < 1); return np.vstack([cv2.estimateAffinePartial2D(p0[ok], p[ok], method=cv2.RANSAC, ransacReprojThreshold=thr)[0], [0, 0, 1]])
Y, X = np.mgrid[0:H, 0:W].astype(np.float32); EDGE = (1 - 0.26 * np.clip((np.hypot(X - 960, (Y - 540) * 1.15) / 1000 - 0.4) / 0.75, 0, 1) ** 1.5)[..., None].astype(np.float32); SUN = np.exp(-(((X - 1500) / 1100) ** 2 + ((Y + 80) / 800) ** 2))[..., None].astype(np.float32)
GRAIN = np.random.default_rng(3).normal(0, 1, (H + 256, W + 256, 1)).astype(np.float32); GRAIN = cv2.GaussianBlur(GRAIN, (0, 0), 0.8)[..., None] * 2.2
def grade(im, n, gamma, sat, warm):
    im = np.power(np.clip(im.astype(np.float32) / 255, 0, 1), 1 / gamma); l = im.mean(2, keepdims=True); im = (l + (im - l) * sat) * np.array([2 - warm, 1.0, warm], np.float32); im = im + (cv2.GaussianBlur(im, (0, 0), 1.7) - im) * -0.6
    im = 1 - (1 - np.clip(im, 0, 1)) * (1 - SUN * np.array([0.05, 0.13, 0.17], np.float32)); r = np.random.default_rng(n); a, b = r.integers(0, 256, 2); return np.uint8(np.clip(im * EDGE + GRAIN[a:a + H, b:b + W] * 0.007, 0, 1) * 255)
def write(name, frame, count):
    out = (sys.argv[2] if len(sys.argv) > 2 else here + "/../ai") + f"/{name}.mp4"
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", out], stdin=subprocess.PIPE)
    with ThreadPoolExecutor(4) as ex:
        for im in ex.map(frame, range(count)): p.stdin.write(im.tobytes())
    p.stdin.close(); p.wait()

def fly():
    """She ends where the drawn bee stands: her back at AT, body SIZE times the take's. From 2.3 s the picture follows her, a camera that keeps her in place."""
    AT, SIZE, TURN = np.array([1060.0, 480.0]), 1.65, 2.5; src = pictures("01-fly-2"); g = [cv2.cvtColor(x, cv2.COLOR_BGR2GRAY) for x in src]; ref = 99; back = np.array([665.0, 325.0, 1]); T = {ref: np.eye(3)}
    for order in (range(ref + 1, len(g)), range(ref - 1, -1, -1)):
        M, prev = np.eye(3), ref
        for i in order: m = np.zeros_like(g[0]); s = np.hypot(*M[:2, 0]); c = M @ [660, 330, 1]; cv2.ellipse(m, (int(c[0]), int(c[1])), (int(175 * s), int(85 * s)), -15, 0, 360, 255, -1); M = follow(g[prev], g[i], m, 220, 21, 2.0) @ M; T[i] = M; prev = i
    def view(n):
        t = n / FPS; i = n if n < len(src) else 2 * (len(src) - 1) - n; M = T[i]; b = (M @ back)[:2]; size, turn = np.hypot(*M[:2, 0]), np.degrees(np.arctan2(M[1, 0], M[0, 0])); k = ease(seg(t, 0.4, 3)); s = mix(1.5, SIZE, k)
        w = ease(seg(t, 2.3, 3.4)); at = mix(np.array([960 + s * (b[0] - mix(640, 605, k)), 540 + s * (b[1] - mix(360, 361, k))]), AT, w); s = mix(s, SIZE / size, w); a = np.radians(mix(0, TURN - turn, w)); R = s * np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]); return i, np.column_stack([R, at - R @ b])
    for n in range(0, 150, 15): i, m = view(n); print("fly", round(n / FPS, 2), "back", np.round(m @ (T[i] @ back)).tolist(), "tail", np.round(m @ (T[i] @ [375, 480, 1])).tolist(), "head", np.round(m @ (T[i] @ [780, 325, 1])).tolist())
    def frame(n): i, m = view(n); return grade(cv2.warpAffine(src[i], m, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT), n, 1.28, 1.16, 1.05)
    write("01-fly", frame, 150)

def land():
    """The flower's middle goes to the drawn one's, its seed disc and its petals to the drawn sizes; she starts slowly, where the drawn bee waits, and is at full speed when she lands."""
    MID, END, OUT = np.array([960.0, 500.0]), np.array([960.0, 490.0]), 1.64; src = pictures("07-land-1"); g = [cv2.cvtColor(x, cv2.COLOR_BGR2GRAY) for x in src]; mask = np.zeros_like(g[0]); cv2.circle(mask, (636, 364), 205, 255, -1); F = [follow(g[4], x, mask, 600, 25, 1.0) for x in g]
    RS, RD = [0, 107, 215, 2000], [0, 205, 215 * OUT, 2000 * OUT]  # the take's distance from the middle -> the screen's
    when = lambda n: 18.5 + 7.5 * seg(n, 11, 29) ** 1.9 if n < 29 else n - 3.0
    zoom = lambda n: ease(seg(31.5 + n / FPS, 32.7, 35.6))
    def at(i, p, n): v = (np.linalg.inv(F[i]) @ [*p, 1])[:2] - [638, 362]; r = max(1e-6, np.hypot(*v)); k = zoom(n); return mix(MID, END, k) + v / r * np.interp(r, RS, RD) * (1 + 0.16 * k)
    def frame(n):
        f = when(n); i = int(f + 1e-6); q = f - i; k = zoom(n); c = mix(MID, END, k); vx, vy = (X - c[0]) / (1 + 0.16 * k), (Y - c[1]) / (1 + 0.16 * k); r = np.maximum(1e-3, np.hypot(vx, vy)); s = np.interp(r, RD, RS) / r; x, y = 638 + vx * s, 362 + vy * s; M = F[i]; im = src[i]
        if q > 0.02:  # between two pictures: each one is moved along the bee's way towards the other
            a, b = g[i], g[i + 1]; d = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); ab, ba = d.calc(a, b, None), d.calc(b, a, None); yy, xx = np.mgrid[0:720, 0:1280].astype(np.float32); A = cv2.remap(src[i], xx - ab[..., 0] * q, yy - ab[..., 1] * q, cv2.INTER_CUBIC); B = cv2.remap(src[i + 1], xx - ba[..., 0] * (1 - q), yy - ba[..., 1] * (1 - q), cv2.INTER_CUBIC); im = cv2.addWeighted(A, 1 - q, B, q, 0)
        x, y = (M[0, 0] * x + M[0, 1] * y + M[0, 2]).astype(np.float32), (M[1, 0] * x + M[1, 1] * y + M[1, 2]).astype(np.float32); return grade(cv2.remap(im, x, y, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT), n, 1.22, 1.08, 1.03)
    # seen by eye on the take: picture, back, head, tail
    BEE = [(17, 1065, 118, 1030, 122, 1168, 140), (19, 1000, 168, 955, 170, 1105, 190), (21, 925, 200, 885, 198, 1035, 240), (23, 865, 230, 820, 230, 975, 275), (25, 805, 235, 770, 225, 890, 290), (27, 745, 270, 720, 255, 815, 350), (30, 740, 310, 725, 280, 795, 445), (36, 745, 300, 725, 280, 795, 440), (44, 730, 300, 705, 290, 785, 435), (54, 730, 295, 700, 290, 790, 430), (64, 700, 295, 670, 290, 780, 415), (74, 695, 295, 665, 290, 780, 410), (84, 725, 285, 710, 265, 780, 420), (90, 705, 270, 695, 250, 765, 395), (94, 700, 215, 690, 190, 740, 300), (98, 675, 130, 670, 105, 690, 180), (104, 775, 54, 775, 30, 775, 90)]
    B = np.array(BEE, float); rows = []
    for n in [0, *range(11, 33, 2), *range(36, 90, 9), *range(90, 108, 3)]: f = when(n); p = [np.interp(f, B[:, 0], B[:, j]) for j in range(1, 7)]; i = int(round(f)); rows.append([round(31.5 + n / FPS, 3), *[int(round(v)) for j in (0, 2, 4) for v in at(i, p[j:j + 2], n)]])
    print("land: seconds of the pictures, back, head, tail\n[" + ", ".join(str(r) for r in rows) + "]"); write("07-land", frame, 120)

for name, job in (("fly", fly), ("land", land)):
    if len(sys.argv) < 2 or sys.argv[1] in (name, "all"): job()
