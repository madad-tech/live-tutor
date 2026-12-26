"""Follows smoke and dust through the computed air (out/air.npz) and writes out/air.js for the film."""
import base64, io, json, multiprocessing, os, sys
import numpy as np
from PIL import Image
D = os.path.dirname(os.path.abspath(__file__)); Z = np.load(D + "/out/air.npz"); us, vs, ws = Z["u"], Z["v"], Z["w"]; OX, OY, dx, dy, U0, FPB, PX = Z["meta"]; FPB = int(FPB)
NF = min(len(ws), int(sys.argv[1]) if len(sys.argv) > 1 else 999); W, H = 1920 / PX, 1080 / PX; NY, NX = ws[0].shape; rng = np.random.default_rng(3)
def at(f, p): # f: list of grids, p: (n,2) in box units
    x = np.clip(p[:, 0] / dx - .5, 0, NX - 1.001); y = np.clip(p[:, 1] / dy - .5, 0, NY - 1.001); i, j = x.astype(int), y.astype(int); a, b = x - i, y - j
    return [g[j, i] * (1 - a) * (1 - b) + g[j, i + 1] * a * (1 - b) + g[j + 1, i] * (1 - a) * b + g[j + 1, i + 1] * a * b for g in f]
def move(p, k): # one picture (two half-pictures of flow), midpoint rule
    for h in (0, 1):
        g = (us[min(2 * k + h, len(us) - 1)].astype(np.float32), vs[min(2 * k + h, len(us) - 1)].astype(np.float32))
        for _ in range(3): d = 1 / FPB / 6; a, b = at(g, p); a, b = at(g, p + .5 * d * np.stack([a, b], 1)); p = p + d * np.stack([a, b], 1)
    return p
DS, X1 = .05, OX + W + .35; rows = np.linspace(OY - .6, OY + H + .5, 54); base = np.arange(X1, OX - .6, -DS); lines = [np.stack([base, np.full(len(base), y), np.zeros(len(base))], 1) for y in rows]  # x, y, how much it has been spun
def keep(p, tol): # the fewest points that draw the same curve
    if len(p) < 3: return np.arange(len(p))
    m = np.zeros(len(p), bool); m[[0, -1]] = 1; st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        q = p[a + 1:b] - p[a]; e = p[b] - p[a]; L = np.hypot(*e); d = np.abs(q[:, 0] * e[1] - q[:, 1] * e[0]) / L if L > 1e-6 else np.hypot(q[:, 0], q[:, 1]); i = int(d.argmax())
        if d[i] > tol or b - a > 60: m[a + 1 + i] = 1; st += [(a, a + 1 + i), (a + 1 + i, b)]
    return np.flatnonzero(m)
SPUN = 7.5; NM = 760; mot = np.stack([OX + rng.random(NM) * W, OY + rng.random(NM) * H], 1); buf, idx, M, IMG = [], [], [], []; ofs = 0; carry = 0.0
def draw(k, lines): # what the film needs of one picture
    w = ws[k].astype(np.float32); pic, buf = [], []
    for p in lines:
        s = at((w,), p)[0]; q = (p[:, :2] - [OX, OY]) * PX; gap = np.r_[0, np.hypot(*np.diff(q, axis=0).T)]; cut = np.flatnonzero(gap > 26)
        for a, b in zip(np.r_[0, cut], np.r_[cut, len(q)]):
            if b - a < 4: continue
            i = a + keep(q[a:b], .7); spin = np.clip(np.abs(s[i]) / 26 * 255, 0, 255); xy = np.round(q[i] * 8).clip(-32000, 32000).astype("<i2"); pic.append(len(i)); buf.append(np.column_stack([xy, np.round(spin).astype("<i2")]))
    g = w[int(OY / dy):int((OY + H) / dy), int(OX / dx):int((OX + W) / dx)]; a = np.tanh(np.abs(g) / 16) ** 1.3 * 235; col = np.where(g[..., None] > 0, [242, 176, 92], [98, 206, 178]); im = Image.fromarray(np.dstack([col, a]).astype(np.uint8), "RGBA").resize((640, 360), Image.BICUBIC); o = io.BytesIO(); im.save(o, "WEBP", quality=70, method=4); return pic, np.concatenate(buf), base64.b64encode(o.getvalue()).decode()
pool = multiprocessing.get_context("fork").Pool(3); jobs = []
for k in range(NF):
    w = ws[k].astype(np.float32); jobs.append(pool.apply_async(draw, (k, lines)))
    M.append(np.round((mot - [OX, OY]) * PX * 4).clip(-32000, 32000).astype("<i2"))
    n = [len(p) for p in lines]; al = move(np.concatenate([p[:, :2] for p in lines] + [mot]), k); mot = al[sum(n):]; new = []; o = 0; carry += U0 / FPB / DS; m = int(carry); carry -= m
    for y, c, old in zip(rows, n, [p.T for p in lines]):
        p = np.column_stack([al[o:o + c], old[2]]); p[:, 2] += np.abs(at((w,), p)[0]) / FPB; o += c; head = np.stack([X1 - (np.arange(m, 0, -1)[::-1] - 1 + carry) * DS, np.full(m, y), np.zeros(m)], 1); p = np.concatenate([head, p]); p = p[(p[:, 0] > OX - 1) & (p[:, 1] < OY + H + 1.2) & (p[:, 1] > OY - 1.4) & (p[:, 2] < SPUN)]
        d = np.hypot(*np.diff(p[:, :2], axis=0).T); j = np.flatnonzero((d > DS * 1.5) & (d < .22))
        if len(p) < 5000 and len(j): p = np.insert(p, j + 1, (p[j] + p[j + 1]) / 2, axis=0)
        new.append(p)
    lines = new; gone = (mot[:, 0] < OX - .3) | (mot[:, 1] > OY + H + .4) | (mot[:, 1] < OY - .4); mot[gone] = np.stack([np.full(gone.sum(), OX + W + .2), OY + rng.random(gone.sum()) * H], 1)
for q in jobs: pic, b, im = q.get(); idx.append(pic); buf.append(b); IMG.append(im)
B = lambda a: base64.b64encode(a.tobytes()).decode(); wing = Z["wing"][:NF].copy(); wing[:, 0] = (wing[:, 0] - OX) * PX; wing[:, 1] = (wing[:, 1] - OY) * PX
all_ = np.concatenate(buf); open(D + "/out/air.js", "w").write("window.AIR = " + json.dumps({"n": NF, "lines": B(all_), "parts": idx, "motes": B(np.concatenate(M)), "nm": NM, "spin": IMG, "wing": np.round(wing, 3).tolist(), "force": np.round(Z["force"][:2 * NF].reshape(-1, 2, 2).mean(1), 2).tolist()}) + ";\n")
print(NF, "pictures,", len(all_), "points,", os.path.getsize(D + "/out/air.js") // 1000, "kB")
