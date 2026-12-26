"""Makes ai/10b-dance.mp4 from takes/10b-dance-1.mp4: seen from straight above, on the drawn honeycomb, warmer and lighter.
Run from video/: python3 follow-the-gold/takes/straighten.py [out.mp4]   (needs numpy, opencv-python, ffmpeg; about 20 s)"""
import cv2, glob, os, subprocess, sys, tempfile
import numpy as np
from concurrent.futures import ThreadPoolExecutor
here = os.path.dirname(os.path.abspath(__file__)); take = here + "/10b-dance-1.mp4"; out = sys.argv[1] if len(sys.argv) > 1 else here + "/../ai/10b-dance.mp4"
W, HH, S3 = 1920, 1080, 3 ** 0.5
Z = 1.27; R = 62 * Z  # REALZ in 5-home.js: how much the drawn comb is enlarged; 62 = CELLS.R
# fitted to the walls of the real cells: from a regular grid (corner radius 1) to the 1280x720 picture. The camera does not move, so one is enough.
GRID = np.array([[50.671251039623826, -0.1386174697493474, 777.5161007249634], [0.9368110353581742, 49.003833237524844, 425.0614369084992], [0.0005782255505720747, -0.001005038016761004, 1.0]])
c0 = (-2, -1); gx, gy = (c0[0] + (c0[1] & 1) / 2) * S3, c0[1] * 1.5  # this real cell goes to the middle of the screen
m = np.array([[R, 0, 960 - gx * R], [0, R, 540 - gy * R], [0, 0, 1]]) @ np.linalg.inv(GRID)

Y, X = np.mgrid[0:HH, 0:W].astype(np.float32); x, y = (X - 960) / R, (Y - 540) / R
def cells(x, y):  # place inside the nearest cell, and which cell it is
    best = np.full(x.shape, 1e9, np.float32); cx, cy = np.zeros_like(x), np.zeros_like(x); I, J = np.zeros(x.shape, int), np.zeros(x.shape, int); j0 = np.floor(y / 1.5).astype(int)
    for j in (j0, j0 + 1):
        o = (j & 1) * S3 / 2; i = np.round((x - o) / S3).astype(int); a, b = i * S3 + o, j * 1.5; d = (x - a) ** 2 + (y - b) ** 2; k = d < best
        best[k] = d[k]; cx[k] = a[k]; cy[k] = b[k]; I[k] = i[k]; J[k] = j[k]
    return x - cx, y - cy, I, J
dx, dy, I, J = cells(x, y); wall = S3 / 2 - np.max([np.abs(dx), np.abs(dx / 2 + dy * S3 / 2), np.abs(-dx / 2 + dy * S3 / 2)], 0)  # distance from the middle of the wall

# where the bees are (head x, y, heading in degrees; the drawing's units) in pictures 7, 30, 76 and 91: they keep their own light
BEES = [[(39, -12, -42), (117, -113, -51), (161, -20, -23), (206, -101, -36)], [(-402, -51, 35), (-306, -47, 23), (-290, -46, 20), (-274, -81, 10)], [(-646, -4, -45), (-587, -4, -32), (-602, -117, -70), (-598, -191, -74)],
        [(-504, 67, -68), (-465, 91, -56), (-416, 98, -46), (-425, 83, -51)], [(-63, -303, 106), (6, -280, 85), (-53, -287, 101), (-8, -303, 87)], [(323, -197, 148), (268, -185, 153), (319, -169, 135), (307, -219, 151)],
        [(628, -134, 139), (624, -57, 130), (602, -79, 142), (587, -91, 149)], [(488, 134, 219), (406, 120, 215), (437, 120, 217), (421, 114, 217)], [(201, 295, 222), (114, 272, 220), (83, 299, 212), (22, 343, 196)], [(-762, -484, 220), (-833, -540, 220), (-900, -600, 220), (-900, -600, 220)]]
def bees(f):
    a = np.zeros((HH, W), np.uint8)
    for b in BEES:
        hx, hy, an = [np.interp(f, [7, 30, 76, 91], [q[k] for q in b]) for k in range(3)]; c, s = np.cos(np.radians(an)), np.sin(np.radians(an))
        cv2.ellipse(a, (int(960 + Z * (hx - c * 135)), int(540 + Z * (hy - s * 135))), (int(Z * 160), int(Z * 78)), an, 0, 360, 255, -1)
    return cv2.GaussianBlur(a, (0, 0), 16).astype(np.float32) / 255
# cells closed with wax: nothing to correct inside them
CLOSED = {(-7, -3), (-6, -3), (-5, -3), (-4, -3), (-3, -3), (-2, -3), (-7, -4), (-6, -4), (-5, -4), (-4, -4), (-3, -4), (-2, -4), (-1, -4), (-8, -4), (-8, -3), (-8, -2), (-7, -2), (-5, -2), (-4, -2), (-3, -2), (-8, -1), (-4, -1), (-5, 0), (-4, 0), (-6, 1), (-5, 1), (-4, 1)} | {(i, -5) for i in range(-9, -1)}

def light(frames):
    """The camera was tilted, so only the upper wall of each cell shows. From above all six look the same: a brightness gain takes the usual open cell to its six-fold average."""
    plate = np.median(np.array(frames[::4]), 0).astype(np.uint8); plate = cv2.warpPerspective(plate, m, (W, HH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32); L = plate.mean(2); occ = bees(48)
    rim = ((wall < 0.075) & (occ < 0.1)).astype(np.float32); lit = cv2.GaussianBlur(L * rim, (0, 0), 110) / np.maximum(1e-3, cv2.GaussianBlur(rim, (0, 0), 110)); N = L / np.maximum(4, lit)
    n = 64; u, v = [np.clip(((q + 1) / 2 * n).astype(int), 0, n - 1) for q in (dx, dy)]; tiles = []
    for i, j in np.unique(np.stack([I.ravel(), J.ravel()], 1), axis=0):
        k = (I == i) & (J == j)
        if k.sum() < R * R * 2.3 or occ[k & (wall > 0.25)].max() >= 0.05 or N[k & (dy > 0.05) & (wall > 0.3)].mean() >= 0.62: continue
        s, c = np.zeros((n, n)), np.zeros((n, n)); np.add.at(s, (v[k], u[k]), N[k]); np.add.at(c, (v[k], u[k]), 1); tiles.append(np.where(c > 0, s / np.maximum(c, 1), np.nan))
    P = np.nanmedian(np.array(tiles), 0); P[np.isnan(P)] = 1; P = cv2.GaussianBlur(P.astype(np.float32), (0, 0), 1.2); c = (n - 1) / 2
    rot = [cv2.warpAffine(P, cv2.getRotationMatrix2D((c, c), a, 1), (n, n), borderMode=cv2.BORDER_REPLICATE) for a in range(0, 360, 60)]; Q = np.mean(rot + [r[:, ::-1] for r in rot], 0)
    g = np.clip(Q * 0.9 / np.maximum(P, 0.03), 0.25, 1.12); g = np.stack([g * np.minimum(1, g) ** e for e in (0.55, 0.18, 0)], 2)
    G = cv2.remap(g.astype(np.float32), (dx + 1) / 2 * n - 0.5, (dy + 1) / 2 * n - 0.5, cv2.INTER_CUBIC); open_ = np.ones((HH, W), np.float32)
    for i, j in CLOSED: open_[(I == i) & (J == j)] = 0
    return 1 + (G - 1) * (np.clip((wall - 0.05) / 0.07, 0, 1) * cv2.GaussianBlur(open_, (0, 0), 5))[..., None]

with tempfile.TemporaryDirectory() as d:
    subprocess.run(["ffmpeg", "-loglevel", "error", "-i", take, d + "/%03d.png"], check=True); src = [cv2.imread(f) for f in sorted(glob.glob(d + "/*.png"))]
G = light(src); edge = (1 - 0.2 * np.clip((np.hypot(X - 960, (Y - 540) * 1.15) / 1000 - 0.35) / 0.75, 0, 1) ** 1.5)[..., None].astype(np.float32)
def frame(f):
    im = cv2.warpPerspective(src[f - 1], m, (W, HH), flags=cv2.INTER_LANCZOS4).astype(np.float32) / 255; im *= 1 + (G - 1) * (1 - bees(f))[..., None]
    im = np.power(np.clip(im, 0, 1), 1 / 1.72); l = im.mean(2, keepdims=True); im = (l + (im - l) * 1.32) * np.array([0.9, 1.0, 1.07], np.float32) * edge; im = np.clip(im * 1.08 - 0.018, 0, 1)
    return np.uint8(np.clip(im + (im - cv2.GaussianBlur(im, (0, 0), 1.6)) * 0.55, 0, 1) * 255)
cv2.setNumThreads(1)
with ThreadPoolExecutor(4) as ex: done = list(ex.map(frame, range(1, len(src) + 1)))
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{HH}", "-r", "30", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", out], stdin=subprocess.PIPE)
for k in range(120): p.stdin.write(done[min(len(done) - 1, int(k * 0.8 + 1e-6))].tobytes())  # 24 to 30 pictures a second
p.stdin.close(); sys.exit(p.wait())
