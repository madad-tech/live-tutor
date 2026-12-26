"""The real shots for the tall film: each picture of follow-the-gold/ai/*.mp4 gets room above and below, because the tall screen shows more there.
The meadow behind the bee and the flower is out of focus, so its own blurred reflection, without the bee, continues it. -> out/real/<scene>/0000.jpg ..."""
import cv2, numpy as np, os, subprocess, sys
from multiprocessing import Pool
D = os.path.dirname(os.path.abspath(__file__)); AI = D + "/../follow-the-gold/ai/"; W, H, ROOM = 1920, 1080, 420
smooth = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
LEAVES = [  # their outline where the wide picture ends (x, y on it at first), completed below; then where the stalk leaves
    ([[480, 1000], [520, 1020], [552, 1050], [588, 1070], [632, 1086], [685, 1112], [728, 1124], [748, 1112], [745, 1088], [731, 1060], [690, 1030], [640, 1010], [575, 985], [520, 960]], [[738, 1112], [840, 1150], [958, 1222]], (600, 700)),
    ([[1420, 975], [1370, 1005], [1312, 1045], [1278, 1078], [1222, 1112], [1155, 1130], [1100, 1122], [1084, 1098], [1096, 1073], [1130, 1040], [1190, 1000], [1265, 975], [1340, 955]], [[1096, 1114], [1040, 1150], [966, 1222]], (1120, 1250))]
GREEN = None; green = lambda im: [np.median(im[H - 14:H - 2, a:b].reshape(-1, 3), 0) for *_, (a, b) in LEAVES]  # the leaves' colours, from the first picture, before it comes closer
def grow(out, im, k):
    z = 1 + .16 * k; at = lambda p: np.stack([960 + (np.asarray(p, np.float32)[:, 0] - 960) * z, 500 - 10 * k + (np.asarray(p, np.float32)[:, 1] - 500) * z], 1); low = out[ROOM + H - 40:]  # from 40 rows above the end
    def over(mask, color): m = cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 1.5)[:, :, None]; m[:40] = 0; low[:] = low * (1 - m) + color * m
    pts = lambda p: np.round((at(p) - [0, H - 40]) * 16).astype(np.int32); grain = cv2.GaussianBlur(np.random.default_rng(4).normal(0, 1, (len(low), W)).astype(np.float32), (0, 0), 5) * 42
    for (shape, stalk, _), c in zip(LEAVES, GREEN):
        m = np.zeros(low.shape[:2], np.uint8); cv2.polylines(m, [pts(stalk)], False, 255, int(13 * z), cv2.LINE_AA, 4); over(m, c * 1.06)
        m[:] = 0; cv2.fillPoly(m, [pts(shape)], 255, cv2.LINE_AA, 4); down = np.clip(np.arange(len(low)) - 40, 0, 90)[:, None, None] / 90; over(m, c * (1 - .16 * down) + grain[:, :, None]); m[:] = 0
        mid = np.mean(shape, 0); cv2.line(m, tuple(pts([stalk[0]])[0]), tuple(pts([[mid[0] + (mid[0] - stalk[0][0]) * .4, mid[1] - 12]])[0]), 90, 3, cv2.LINE_AA, 4); over(m, c * 1.25)
    d = np.arange(ROOM); n = 170; d = np.where((d // n) % 2 == 0, d % n, n - 1 - d % n); x0, x1 = int(960 - 34 * z), int(960 + 42 * z); a = np.minimum(smooth(np.arange(x1 - x0) / 12), smooth(np.arange(x1 - x0)[::-1] / 12))[None, :, None]; out[ROOM + H:, x0:x1] = im[H - 1 - d, x0:x1] * a + out[ROOM + H:, x0:x1] * (1 - a)
def taller(im, plant=None):  # plant: how far the picture has come closer to the flower, whose stem and leaves go on below. What is sharp (the bee, the flower) must not come back in the reflection
    im = im.astype(np.float32); q = cv2.resize(im, (W // 4, H // 4), interpolation=cv2.INTER_AREA); g = q.mean(2); sharp = cv2.GaussianBlur(np.abs(g - cv2.GaussianBlur(g, (0, 0), 5)), (0, 0), 3)
    clean = (cv2.dilate((sharp > 3).astype(np.uint8), np.ones((21, 21))) == 0).astype(np.float32); R = ROOM // 4; ext = lambda a: np.concatenate([a[1:R + 1][::-1], a, a[-R - 1:-1][::-1]])
    if plant is not None: clean *= cv2.dilate((cv2.GaussianBlur(q[:, :, 2] - q[:, :, 1], (0, 0), 2) > 4).astype(np.uint8), np.ones((25, 25))) == 0; leaf = cv2.GaussianBlur(q[:, :, 1] - q[:, :, 2], (0, 0), 1.2); leaf -= np.median(leaf[-90:]); clean *= cv2.dilate((leaf > 14).astype(np.uint8), np.ones((9, 9))) == 0
    e, w = ext(q), ext(clean)[:, :, None]; w = np.repeat(w, 3, 2); far4 = np.maximum(np.maximum(R - np.arange(len(e)), np.arange(len(e)) - (R + H // 4 - 1)), 0); soft = []
    for s in (4, 12, 30): a, b = cv2.GaussianBlur(e * w, (0, 0), s, borderType=cv2.BORDER_REPLICATE), cv2.GaussianBlur(w, (0, 0), s, borderType=cv2.BORDER_REPLICATE); wide = cv2.GaussianBlur(e * w, (0, 0), 110) / (cv2.GaussianBlur(w, (0, 0), 110) + 1e-3); soft.append((a + wide * .02) / (b + .02))
    lay = lambda k, a, b: k[0] * (1 - smooth((far4 - a) / (b - a)))[:, None, None] + k[1] * smooth((far4 - a) / (b - a))[:, None, None]
    o = lay([lay([soft[0], soft[1]], 6, 40), soft[2]], 25, 90); mean = lambda a: cv2.GaussianBlur(a, (0, 0), sigmaX=90, sigmaY=.1)  # the light stays as it is at the edge: the reflection of a darker border would show as a band
    m = mean(o); top, bot = m[R], m[R + H // 4 - 1]
    for i in range(len(o)):
        if i < R: o[i] += (top - m[i]) * smooth(np.float32((R - i) / 12))
        elif i >= R + H // 4: o[i] += (bot - m[i]) * smooth(np.float32((i - R - H // 4 + 1) / 12))
    out = cv2.resize(o, (W, H + 2 * ROOM), interpolation=cv2.INTER_CUBIC); y = np.arange(H, dtype=np.float32); k = smooth(np.minimum(y, H - 1 - y) / 70)[:, None, None]; mask = cv2.resize(clean, (W, H))[:, :, None]; k = 1 - (1 - k) * mask  # the last rows of the real picture go over into it
    out[ROOM:ROOM + H] = im * k + out[ROOM:ROOM + H] * (1 - k)
    if plant is not None: grow(out, im, plant)
    fade = lambda n: 1 - smooth(np.arange(90, dtype=np.float32) / n)[:, None, None]; row = lambda r, s: cv2.GaussianBlur(r, (0, 0), sigmaX=s, sigmaY=.1)
    def join(real, new): d = np.median(real, 0, keepdims=True) - np.median(new, 0, keepdims=True); wide = row(np.clip(d, -6, 6), 40); return wide * fade(90) + row(d - wide, 3) * fade(16)  # what still differs where the real picture ends: its light goes away slowly, a leaf's edge at once
    out[ROOM + H:ROOM + H + 90] += join(out[ROOM + H - 4:ROOM + H], out[ROOM + H:ROOM + H + 4]); out[ROOM - 90:ROOM] += join(out[ROOM:ROOM + 4], out[ROOM - 4:ROOM])[::-1]
    grain = np.random.default_rng(int(im[0, 0].sum())).normal(0, 1.2, out.shape[:2] + (1,)); far = np.maximum(np.maximum(ROOM - np.arange(len(out)), np.arange(len(out)) - (ROOM + H - 1)), 0); return np.clip(out + grain * (far > 0)[:, None, None], 0, 255).astype(np.uint8)
near = lambda n: (lambda x: x ** 3 * (x * (x * 6 - 15) + 10))(min(1, max(0, (31.5 + n / 30 - 32.7) / 2.9)))  # as in takes/fit.py
def one(a): name, n, im = a; cv2.imwrite(f"{D}/out/real/{name}/{n:04d}.jpg", im if name == "10b-dance" else taller(im, near(n) if name == "07-land" else None), [cv2.IMWRITE_JPEG_QUALITY, 95])  # the comb is shown close enough to fill the screen
def pictures(name):
    p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", f"{AI}{name}.mp4", "-vf", "scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=bgr24", "-f", "rawvideo", "-"], stdout=subprocess.PIPE); n = 0
    while len(b := p.stdout.read(W * H * 3)) == W * H * 3: yield name, n, np.frombuffer(b, np.uint8).reshape(H, W, 3); n += 1
if __name__ == "__main__":
    cv2.setNumThreads(1)
    for name in sys.argv[1:] or ["01-fly", "07-land", "10b-dance"]:
        os.makedirs(f"{D}/out/real/{name}", exist_ok=True); all = list(pictures(name))
        if name == "07-land": GREEN = green(all[0][2])
        with Pool(4) as pool: pool.map(one, all, 5)
        print(name, len(all))
