// Shared by the films: small maths, the chalkboard, chalk strokes and handwriting. No network, no fonts, no images.
const W = 1920, H = 1080, CX = 960, CY = 540, TAU = Math.PI * 2;
const CHALK = "#eef3ef", YELLOW = "#f2c94c";
const cv = document.getElementById("c"), up = window.TALL, out = cv.getContext("2d"); // up: the film is upright, for phones (follow-the-gold-tall/tall.js)
const layer = (w = W, h = H) => { const c = document.createElement("canvas"), [cw, ch, kind] = up ? up.size(w, h) : [w, h]; c.width = cw; c.height = ch; const x = c.getContext("2d"); return kind ? up.mark(x, kind) : x; }; if (up) up.mark(out, "scene");

// ---- small maths ----
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const ramp = (t, a, b) => ease((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const keys = (t, ks) => { // [[t, v], ...] eased between keys
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return mix(ks[i - 1][1], ks[i][1], ramp(t, ks[i - 1][0], ks[i][0]));
  return ks[ks.length - 1][1];
};
const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const wob = (s, t) => Math.sin(s * 9.1 + t * 2.3) * 0.5 + Math.sin(s * 23.7 - t * 3.9) * 0.3 + Math.sin(s * 51.3 + t * 6.1) * 0.2;

// ---- textures ----
function noiseTile(size, cells, r) { // smooth value noise that tiles
  const g = Array.from({ length: cells * cells }, r), a = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = (x / size) * cells, fy = (y / size) * cells, ix = fx | 0, iy = fy | 0;
    const s = (v) => v * v * (3 - 2 * v), u = s(fx - ix), v = s(fy - iy), i2 = (ix + 1) % cells, j2 = (iy + 1) % cells;
    a[y * size + x] = mix(mix(g[iy * cells + ix], g[iy * cells + i2], u), mix(g[j2 * cells + ix], g[j2 * cells + i2], u), v);
  }
  return a;
}
function grain(cut, soft, seed) { // how much chalk each point of the board refuses
  const n = 1024, r = rnd(seed), a = noiseTile(n, 512, r), b = noiseTile(n, 200, r), c = noiseTile(n, 24, r), x = layer(n, n), im = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) im.data[i * 4 + 3] = 255 * clamp((a[i] * 0.55 + b[i] * 0.33 + c[i] * 0.12 - cut) / soft);
  x.putImageData(im, 0, 0);
  return x.canvas;
}
const grainEdge = grain(0.4, 0.16, 3), grainCore = grain(0.56, 0.2, 8);
const board = (() => {
  const w = 2560, h = 1440, x = layer(w, h), r = rnd(21), n = 1024;
  x.fillStyle = "#1f3a33"; x.fillRect(0, 0, w, h);
  const a = noiseTile(n, 5, r), b = noiseTile(n, 17, r), c = noiseTile(n, 512, r), im = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = a[i] * 0.55 + b[i] * 0.25; im.data.set([225, 240, 230, 255 * clamp((v - 0.3) * 0.13 + (c[i] - 0.5) * 0.05)], i * 4); }
  const tile = layer(n, n); tile.putImageData(im, 0, 0);
  x.fillStyle = x.createPattern(tile.canvas, "repeat"); x.fillRect(0, 0, w, h);
  x.lineCap = "round"; // old wiped-off strokes
  for (let i = 0; i < 46; i++) { const px = r() * w, py = r() * h, an = -0.35 + r() * 0.5, l = 200 + r() * 520; x.strokeStyle = `rgba(230,242,234,${0.006 + r() * 0.009})`; x.lineWidth = 50 + r() * 110; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + l / 2, py + l * an - 60, px + l, py + l * an); x.stroke(); }
  return x.canvas;
})();

// ---- paths: everything is a list of points ----
const N = 420;
function sample(d, n = N) {
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d);
  const L = p.getTotalLength();
  return Array.from({ length: n }, (_, i) => { const q = p.getPointAtLength((L * i) / (n - 1)); return [q.x, q.y]; });
}
const morph = (a, b, k) => k <= 0 ? a : k >= 1 ? b : a.map((p, i) => [mix(p[0], b[i][0], k), mix(p[1], b[i][1], k)]);
const line = (f) => Array.from({ length: N }, (_, i) => f(i / (N - 1)));
const part = (pts, a, b) => pts.slice(Math.floor(clamp(a) * (pts.length - 1)), Math.ceil(clamp(b) * (pts.length - 1)) + 1);
function smooth(ps) { let d = `M${ps[0]}`; for (let i = 0; i < ps.length - 1; i++) { const a = ps[i - 1] ?? ps[i], b = ps[i], c = ps[i + 1], e = ps[i + 2] ?? c; d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c[0]} ${c[1]}`; } return d; }

// ---- chalk: strokes go to two layers, each rubbed with its own grain ----
const edge = layer(), core = layer(), glow = layer(W / 8, H / 8);
let cam = { z: 1, x: CX, y: CY };
const setCam = (c, z = cam.z) => c.setTransform(z, 0, 0, z, CX - cam.x * z, CY - cam.y * z);
function stroke(pts, w, color = CHALK, alpha = 1) {
  if (pts.length < 2 || alpha <= 0.003) return;
  for (const [c, k, a] of [[edge, 1.55, 0.75], [core, 0.86, 0.95]]) {
    c.lineCap = c.lineJoin = "round"; c.strokeStyle = color; c.globalAlpha = alpha * a; c.lineWidth = w * k;
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke();
  }
}
function dot(x, y, r, color = CHALK, alpha = 1) { if (alpha <= 0.003 || r <= 0) return; for (const [c, k, a] of [[edge, 1.3, 0.6], [core, 0.9, 0.95]]) { c.fillStyle = color; c.globalAlpha = alpha * a; c.beginPath(); c.arc(x, y, r * k, 0, TAU); c.fill(); } }
function fill(pts, color, alpha) { if (alpha <= 0.003) return; for (const [c, a] of [[edge, 0.55], [core, 0.9]]) { c.fillStyle = color; c.globalAlpha = alpha * a; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.fill(); } }

// ---- handwriting: a round one-stroke alphabet, so words are really drawn ----
const BOWL = "M42 -24 A21 24 0 1 0 42 -23.8";
const G = { a: [42, BOWL + "M42 -48L42 0"], b: [42, "M0 -74L0 0M0 -24A21 24 0 1 1 0 -23.8"], c: [37, "M37 -40A21 24 0 1 0 37 -8"], d: [42, BOWL + "M42 -74L42 0"], e: [41, "M1 -25L41 -25A20.5 24 0 1 0 36 -8"], f: [22, "M24 -72Q10 -76 10 -60L10 0M0 -46L22 -46"], g: [42, BOWL + "M42 -48L42 2Q42 22 21 22Q8 22 3 14"], h: [37, "M0 -74L0 0M0 -26Q0 -48 19 -48Q37 -48 37 -28L37 0"], i: [0, "M0 -48L0 0M0 -67L0.5 -66"], j: [8, "M8 -48L8 6Q8 21 -6 20M8 -67L8.5 -66"], k: [33, "M0 -74L0 0M32 -48L1 -18M12 -28L34 0"], l: [8, "M0 -74L0 -10Q0 0 8 0"], m: [64, "M0 -48L0 0M0 -28Q0 -48 16 -48Q32 -48 32 -28L32 0M32 -28Q32 -48 48 -48Q64 -48 64 -28L64 0"], n: [37, "M0 -48L0 0M0 -26Q0 -48 19 -48Q37 -48 37 -28L37 0"], o: [42, "M21 -48A21 24 0 1 0 21.2 -48"], p: [42, "M0 -48L0 22M0 -24A21 24 0 1 1 0 -23.8"], r: [21, "M0 -48L0 0M0 -26Q2 -48 22 -47"], s: [32, "M31 -40Q26 -48 16 -48Q2 -48 2 -36Q2 -27 16 -25Q32 -22 32 -12Q32 0 16 0Q5 0 0 -9"], t: [23, "M10 -64L10 -12Q10 0 24 -1M0 -46L23 -46"], u: [37, "M0 -48L0 -20Q0 0 18 0Q37 0 37 -22M37 -48L37 0"], v: [38, "M0 -48L19 0L38 -48"], w: [58, "M0 -48L15 0L29 -44L43 0L58 -48"], y: [38, "M0 -48L19 -2M38 -48L17 6Q11 22 -2 20"], A: [54, "M0 0L27 -72L54 0M10 -24L44 -24"], I: [0, "M0 -72L0 0"], K: [44, "M0 -72L0 0M42 -72L1 -29M15 -42L44 0"], L: [36, "M0 -72L0 0L36 0"], T: [52, "M0 -72L52 -72M26 -72L26 0"], N: [44, "M0 0L0 -72L44 0L44 -72"], U: [46, "M0 -72L0 -24Q0 0 23 0Q46 0 46 -24L46 -72"], G: [56, "M54 -58Q46 -73 29 -73Q0 -73 0 -36Q0 0 29 0Q54 0 54 -32L32 -32"], M: [58, "M0 0L0 -72L29 -22L58 -72L58 0"], x: [34, "M0 -48L34 0M34 -48L0 0"], H: [44, "M0 -72L0 0M44 -72L44 0M0 -36L44 -36"], O: [60, "M30 -73A30 36.5 0 1 0 30.2 -73"], S: [40, "M39 -60Q32 -73 20 -73Q2 -73 2 -55Q2 -41 20 -37Q40 -33 40 -18Q40 0 20 0Q5 0 0 -13"], P: [42, "M0 0L0 -72L22 -72Q42 -72 42 -53Q42 -34 22 -34L0 -34"], B: [44, "M0 0L0 -72L21 -72Q39 -72 39 -55Q39 -39 21 -39L0 -39M21 -39Q44 -39 44 -20Q44 0 21 0L0 0"], "?": [34, "M0 -56Q0 -73 17 -73Q34 -73 34 -56Q34 -44 24 -37Q17 -31 17 -20M17 -1L17.5 0"], "!": [0, "M0 -72L0 -20M0 -1L0.5 0"], Y: [50, "M0 -72L25 -34L50 -72M25 -34L25 0"], "'": [2, "M2 -74L0 -60"], ",": [3, "M3 -2L-1 12"], ".": [0, "M0 -1L0.5 0"], " ": [14, ""] };
function words(text, x, y, s, yellowFrom = -1, yellowTo = -1) {
  const r = rnd(text.length * 7), strokes = []; let px = 0, total = 0;
  [...text].forEach((ch, i) => {
    const [adv, d] = G[ch], dy = (r() - 0.5) * 3, tilt = (r() - 0.5) * 0.03;
    for (const sub of d.split(/(?=M)/).filter(Boolean)) {
      const pts = sample(sub, 28).map(([a, b]) => [px + a - b * tilt, b + dy]);
      const len = Math.max(14, pts.reduce((l, p, j) => j ? l + Math.hypot(p[0] - pts[j - 1][0], p[1] - pts[j - 1][1]) : 0, 0));
      strokes.push({ pts, len, at: total, yellow: i >= yellowFrom && i < yellowTo }); total += len + 10;
    }
    px += adv + 17;
  });
  const w = (px - 17) * s;
  for (const k of strokes) k.pts = k.pts.map(([a, b]) => [x - w / 2 + a * s, y + b * s]);
  return { strokes, total };
}
function write(txt, t, a, b, w, alpha = 1) {
  const L = txt.total * clamp((t - a) / (b - a));
  for (const k of txt.strokes) if (L > k.at) stroke(part(k.pts, 0, (L - k.at) / k.len), w, k.yellow ? YELLOW : CHALK, alpha);
}

// board + light + rubbed chalk: draws what draw() stroked (screen coordinates) onto ctx
function chalkOn(ctx, draw, glowA = 0.4, bz = 1, bx = 0, by = 0) {
  for (const c of [edge, core]) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, W, H); }
  draw();
  for (const [c, gr] of [[edge, grainEdge], [core, grainCore]]) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "destination-out"; c.fillStyle = c.createPattern(gr, "repeat"); c.fillRect(0, 0, W, H); }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.drawImage(board, CX - 1280 * bz + bx, CY - 720 * bz + by, 2560 * bz, 1440 * bz);
  glow.globalCompositeOperation = "source-over"; glow.clearRect(0, 0, W / 8, H / 8); glow.filter = "blur(3px)"; glow.drawImage(core.canvas, 0, 0, W / 8, H / 8); glow.filter = "none";
  ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = glowA; ctx.imageSmoothingQuality = "high"; ctx.drawImage(glow.canvas, 0, 0, W, H);
  ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.drawImage(edge.canvas, 0, 0); ctx.drawImage(core.canvas, 0, 0);
}

// the two halves of the logo
const HALF_A = [[12.1, 33.6], [40.5, 23.35], [32.6, 56.1], [59.5, 76.65], [30.8, 87.1], [6.1, 65.8]], HALF_B = [[40.5, 23.35], [69.2, 12.9], [93.9, 34.2], [87.9, 66.4], [59.5, 76.65], [67.4, 43.9]];
const logo = (h, cx, cy, s) => h.map(([x, y]) => [cx + (x - 50) * s, cy + (y - 50) * s]);
const closed = (ps) => sample("M" + ps.map((p) => p.join(" ")).join("L") + "Z");
function mixColor(a, b, k) { const h = (c, i) => parseInt(c.slice(i, i + 2), 16); return "#" + [1, 3, 5].map((i) => Math.round(mix(h(a, i), h(b, i), k)).toString(16).padStart(2, "0")).join(""); }
