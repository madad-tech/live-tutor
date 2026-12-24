// "The line": the whole film as one pure function of time, renderFrame(t). No network, no fonts, no images.
const W = 1920, H = 1080, CX = 960, CY = 540, TAU = Math.PI * 2;
const CHALK = "#eef3ef", YELLOW = "#f2c94c";
const cv = document.getElementById("c"), out = cv.getContext("2d");
const layer = (w = W, h = H) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d"); };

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
const G = { a: [42, BOWL + "M42 -48L42 0"], b: [42, "M0 -74L0 0M0 -24A21 24 0 1 1 0 -23.8"], c: [37, "M37 -40A21 24 0 1 0 37 -8"], d: [42, BOWL + "M42 -74L42 0"], e: [41, "M1 -25L41 -25A20.5 24 0 1 0 36 -8"], f: [22, "M24 -72Q10 -76 10 -60L10 0M0 -46L22 -46"], g: [42, BOWL + "M42 -48L42 2Q42 22 21 22Q8 22 3 14"], h: [37, "M0 -74L0 0M0 -26Q0 -48 19 -48Q37 -48 37 -28L37 0"], i: [0, "M0 -48L0 0M0 -67L0.5 -66"], k: [33, "M0 -74L0 0M32 -48L1 -18M12 -28L34 0"], l: [8, "M0 -74L0 -10Q0 0 8 0"], m: [64, "M0 -48L0 0M0 -28Q0 -48 16 -48Q32 -48 32 -28L32 0M32 -28Q32 -48 48 -48Q64 -48 64 -28L64 0"], n: [37, "M0 -48L0 0M0 -26Q0 -48 19 -48Q37 -48 37 -28L37 0"], o: [42, "M21 -48A21 24 0 1 0 21.2 -48"], r: [21, "M0 -48L0 0M0 -26Q2 -48 22 -47"], s: [32, "M31 -40Q26 -48 16 -48Q2 -48 2 -36Q2 -27 16 -25Q32 -22 32 -12Q32 0 16 0Q5 0 0 -9"], t: [23, "M10 -64L10 -12Q10 0 24 -1M0 -46L23 -46"], u: [37, "M0 -48L0 -20Q0 0 18 0Q37 0 37 -22M37 -48L37 0"], v: [38, "M0 -48L19 0L38 -48"], w: [58, "M0 -48L15 0L29 -44L43 0L58 -48"], y: [38, "M0 -48L19 -2M38 -48L17 6Q11 22 -2 20"], A: [54, "M0 0L27 -72L54 0M10 -24L44 -24"], I: [0, "M0 -72L0 0"], L: [36, "M0 -72L0 0L36 0"], T: [52, "M0 -72L52 -72M26 -72L26 0"], Y: [50, "M0 -72L25 -34L50 -72M25 -34L25 0"], "'": [2, "M2 -74L0 -60"], ",": [3, "M3 -2L-1 12"], ".": [0, "M0 -1L0.5 0"], " ": [14, ""] };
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
const T1 = words("I don't know how to say it...", CX, 800, 0.72), T2 = words("That's not what I meant.", CX, 740, 0.72), T3 = words("...Yes. That.", CX, 1010, 0.9);
const L1 = "AI that understands you,", T4 = words(L1, CX, 660, 1.02, 8, 23), T5 = words("so you can understand anything.", CX, 772, 1.02), T6 = words("Live Tutor", CX, 950, 0.78);

// ---- the shapes the line is made to take ----
const wander = sample(smooth([[500, 560], [590, 520], [690, 590], [765, 500], [700, 425], [645, 520], [800, 615], [930, 560], [1015, 465], [1095, 520], [1040, 605], [955, 555], [1080, 465], [1230, 500], [1340, 595], [1430, 540]]));
const kbd = (press) => { let d = "M340 610"; for (let i = 0; i < 8; i++) { const x = 380 + i * 148, top = i === press ? 540 : 480; d += `H${x}V${top}H${x + 124}V610`; } return sample(d + "H1580"); };
const box = (h) => sample(`M1480 540V${540 + h}H440V${540 - h}H1480V540`);
const lever = (d) => sample(`M430 ${540 + d}L960 540L880 700L1040 700L960 540L1490 ${540 - d}`);
const straight = line((s) => [360 + 1200 * s, 540]);
const SNAPS = [[9.6, sample("M340 640H590V450H800V630H1050V430H1310V580H1580")], [12, lever(110)], [13.2, lever(-110)], [14.4, kbd(-1)], [15.1, kbd(2)], [15.5, kbd(5)], [15.8, kbd(1)], [16.05, kbd(6)], [16.6, box(74)], [18.9, box(38)], [19.4, box(14)], [19.8, straight]];
const TYPING = [[17, 1], [17.2, 2], [17.38, 3], [17.54, 4], [17.7, 5], [17.86, 6], [18.1, 5], [18.2, 4], [18.3, 3], [18.4, 2], [18.5, 1], [18.6, 0]];
function whiteEarly(t) {
  let p = wander;
  const free = 1 - ramp(t, 9.4, 9.7);
  if (free > 0) p = p.map(([x, y], i) => { const s = i / N; return [x + wob(s * 3 + 5, t) * 7 * free, y + wob(s * 3, t) * 11 * free]; });
  for (const [a, q] of SNAPS) { const k = clamp((t - a) / 0.22); p = morph(p, q, k >= 1 ? 1 : 1 - Math.pow(1 - k, 3)); } // hard, like a machine
  return p;
}

// ---- being understood: the white line breathes again, the yellow one follows it ----
function breath(s, t) { const env = Math.pow(Math.sin(Math.PI * clamp(s)), 0.7); return env * (Math.sin(s * 9 - t * 1.5) * 0.55 + Math.sin(s * 17 + t * 1.1) * 0.28 + Math.sin(s * 31 - t * 2.6) * 0.17); }
const ell = (rx, ry, rot, ph) => line((s) => { const a = ph + s * TAU, x = Math.cos(a) * rx, y = Math.sin(a) * ry; return [CX + x * Math.cos(rot) - y * Math.sin(rot), CY + x * Math.sin(rot) + y * Math.cos(rot)]; });
const leafA = sample("M560 730C620 420 980 250 1390 330"), leafB = sample("M560 730C880 830 1290 700 1390 330");
const ROT = -0.2, orbA = ell(400, 140, ROT, Math.PI), orbB = ell(640, 232, ROT, Math.PI);
const HALF_A = [[12.1, 33.6], [40.5, 23.35], [32.6, 56.1], [59.5, 76.65], [30.8, 87.1], [6.1, 65.8]], HALF_B = [[40.5, 23.35], [69.2, 12.9], [93.9, 34.2], [87.9, 66.4], [59.5, 76.65], [67.4, 43.9]];
const logo = (h, cx, cy, s) => h.map(([x, y]) => [cx + (x - 50) * s, cy + (y - 50) * s]);
const closed = (ps) => sample("M" + ps.map((p) => p.join(" ")).join("L") + "Z");
const logoS = (t) => mix(4.9, 2.7, ramp(t, 54.4, 56)), logoY = (t) => mix(CY, 330, ramp(t, 54.4, 56));
const apart = (t) => 210 * (1 - ramp(t, 51.3, 53)); // slow, then they touch
function pair(t) { // both lines from 27 s on
  const amp = keys(t, [[27.4, 0], [30, 26], [34, 62], [37, 90]]);
  const lag = keys(t, [[29, 0.9], [35.5, 0]]), off = keys(t, [[28, 150], [31, 96], [35.5, 24]]);
  let a = line((s) => [360 + 1200 * s, 540 + breath(s, t) * amp]);
  let b = line((s) => [360 + 1200 * s, 540 + off + breath(s, t - lag) * amp]);
  if (t > 36.4) {
    const k = ramp(t, 36.4, 38), wave = (ph, o) => line((s) => { const x = -120 + 2160 * s; return [x, 540 + o + Math.sin(s * 11 - t * 1.7 + ph) * 170 * (0.75 + 0.25 * Math.sin(s * 5 + t)) ]; });
    a = morph(a, wave(0, 0), k); b = morph(b, wave(0.55, 14), k);
    const l = ramp(t, 39.9, 41.1), o = ramp(t, 43, 44.3);
    a = morph(morph(a, leafA, l), orbA, o); b = morph(morph(b, leafB, l), orbB, o);
  }
  if (t > 49) {
    const k = ramp(t, 49, 51), s = logoS(t), y = logoY(t), d = apart(t);
    a = morph(a, closed(logo(HALF_A, CX - d, y, s)), k); b = morph(b, closed(logo(HALF_B, CX + d, y, s)), k);
  }
  return [a, b];
}

// ---- sky ----
const STARS = (() => { const r = rnd(77), l = []; const A = closed(logo(HALF_A, CX, CY, 4.9)), B = closed(logo(HALF_B, CX, CY, 4.9)); for (let i = 0; i < 520; i++) { const left = i % 2 === 0; l.push({ x: CX + (r() - 0.5) * 3900, y: CY + (r() - 0.5) * 2250, r: 2 + Math.pow(r(), 5) * 9, born: 44.4 + r() * 2.6, tw: r() * TAU, left, to: (left ? A : B)[Math.floor(r() * N)], lag: r() * 0.9, y2: r() < 0.16 }); } return l; })();
const CONST = [[[-560, -300], [-430, -370], [-330, -300], [-220, -340], [-190, -250], [-310, -215], [-330, -300]], [[430, 260], [520, 330], [620, 300], [700, 380], [800, 350]], [[-760, 330], [-690, 270], [-600, 300], [-560, 390], [-660, 420], [-690, 270]]].map((c) => c.map(([x, y]) => [CX + x * 1.9, CY + y * 1.9]));
const moon = sample("M2540 90A150 150 0 1 0 2650 350A125 125 0 0 1 2540 90", 120).map(([x, y]) => [x - 120, y - 440]);

// ---- dust ----
const BURSTS = SNAPS.map(([t, s], i) => { const r = rnd(i + 100); return { t, g: 260, ps: Array.from({ length: i > 3 && i < 8 ? 26 : 90 }, () => { const p = s[Math.floor(r() * N)]; return [p[0], p[1], (r() - 0.5) * 90, -r() * 60, 0.8 + r() * 1.9, 0.9 + r() * 1.5]; }) }; });
{ const r = rnd(500); BURSTS.push({ t: 53, g: 46, gold: true, ps: Array.from({ length: 260 }, (_, i) => { const p = logo([i % 2 ? [40.5, 23.35] : [59.5, 76.65]], CX, CY, 4.9)[0], a = r() * TAU, v = 20 + Math.pow(r(), 2) * 330; return [p[0], p[1], Math.cos(a) * v, Math.sin(a) * v, 1 + r() * 2.6, 1.2 + r() * 2]; }) }); }
const MOTES = (() => { const r = rnd(9); return Array.from({ length: 70 }, () => [r() * W, r() * H, 6 + r() * 16, r() * TAU, 0.7 + r() * 1.8]); })();

const WIDTH = [[0, 10], [9.5, 9.5], [12, 7.8], [14.4, 6.6], [16.6, 5.4], [19, 4], [20, 2.6], [27.4, 2.4], [33, 7], [37, 11], [44, 10], [49, 9], [51, 6]];

function drawWorld(t) {
  // the grid: the language of machines
  const g = ramp(t, 8, 10.4) * (1 - ramp(t, 26.6, 29.5));
  if (g > 0) {
    const k = mix(0.3, 1, ramp(t, 8, 10.4)), a = 0.17 * g * (1 + 0.5 * ramp(t, 16, 20));
    for (let i = -8; i <= 8; i++) { const x = CX + i * 148; stroke([[x, CY - 700 * k], [x, CY + 700 * k]], 1.6, CHALK, a); }
    for (let i = -5; i <= 5; i++) { const y = CY + (i + 0.5) * 124; stroke([[CX - 1250 * k, y], [CX + 1250 * k, y]], 1.6, CHALK, a); }
  }
  const w = keys(t, WIDTH);
  if (t < 27.2) {
    const reach = keys(t, [[1.2, 0], [1.9, 0.012], [2.6, 0.02], [4, 0.33], [4.5, 0.35], [5.9, 0.69], [6.3, 0.7], [8.2, 1]]);
    const al = keys(t, [[1, 0], [1.6, 1], [12, 0.95], [20, 0.62], [24.5, 0.55], [26.6, 0.4]]), p = whiteEarly(t);
    if (reach > 0.015) stroke(part(p, 0, reach), w, CHALK, al);
    if (t < 8.4) { const q = p[Math.floor(reach * (N - 1))]; dot(q[0], q[1], w * (0.75 + 0.18 * Math.sin(t * 7)), CHALK, al * (1 - ramp(t, 8, 8.4))); }
    if (t > 16.7 && t < 18.9) { // the search box: typing, deleting
      const a = ramp(t, 16.7, 16.9) * (1 - ramp(t, 18.7, 18.9)) * 0.85; let n = 0; for (const [at, c] of TYPING) if (t >= at) n = c;
      stroke(ell(24, 24, 0, 0.8).map(([x, y]) => [x - 445, y - 6]), 4, CHALK, a); stroke([[532, 551], [553, 572]], 4, CHALK, a);
      for (let i = 0; i < n; i++) stroke([[620 + i * 56, 552], [650 + i * 56, 552]], 7, CHALK, a);
      if (n || Math.sin(t * 12) > 0) stroke([[608 + n * 56, 508], [608 + n * 56, 572]], 4, CHALK, a);
    }
  } else {
    const [a, b] = pair(t), al = keys(t, [[27.2, 0.4], [32, 0.9], [36, 1]]);
    const soft = 1 - ramp(t, 53, 54.2) * 0; // both stay visible to the end
    const flash = ramp(t, 53, 54.4), sec = flash > 0 ? mixColor(YELLOW, CHALK, flash) : YELLOW;
    const f = ramp(t, 50.6, 52.4);
    if (f > 0) { fill(a, CHALK, f); fill(b, sec, f); }
    stroke(a, w, CHALK, al * soft);
    const come = keys(t, [[28.2, 0], [29.6, 0.22], [30.1, 0.24], [33, 1]]);
    if (come > 0.002) { stroke(part(b, 0, come), w * 0.95, sec, 1); if (come < 1) { const q = b[Math.floor(come * (N - 1))]; dot(q[0], q[1], w * 0.8, sec, 1); } }
    // leaf veins
    const v = ramp(t, 40.9, 42.3), vo = 1 - ramp(t, 42.8, 43.5);
    if (v > 0 && vo > 0) {
      const mid = line((s) => [mix(560, 1390, s), mix(730, 330, s) - Math.sin(s * Math.PI) * 18]);
      stroke(part(mid, 0, v), 5, CHALK, vo * 0.9);
      for (let i = 1; i < 9; i++) { const s = i / 9.6, m = mid[Math.floor(s * N)], g2 = clamp((v - s * 0.7) / 0.3); if (g2 > 0) for (const [e, c] of [[leafA, CHALK], [leafB, YELLOW]]) { const q = e[Math.floor(clamp(s + 0.13) * (N - 1))]; stroke([m, [mix(m[0], q[0], g2 * 0.9), mix(m[1], q[1], g2 * 0.9)]], 3.2, c, vo * 0.75); } }
    }
    // sun, planets, sky
    const s0 = ramp(t, 43.9, 44.9), so = 1 - ramp(t, 49, 50);
    if (s0 * so > 0) {
      dot(CX, CY, 46 * s0, YELLOW, so); for (let i = 0; i < 12; i++) { const an = i * TAU / 12 + t * 0.12; stroke([[CX + Math.cos(an) * 64, CY + Math.sin(an) * 64], [CX + Math.cos(an) * mix(64, i % 2 ? 84 : 98, s0), CY + Math.sin(an) * mix(64, i % 2 ? 84 : 98, s0)]], 4, YELLOW, so * s0); }
      const pl = (rx, ry, sp, ph, r, c) => { const an = ph + t * sp, x = Math.cos(an) * rx, y = Math.sin(an) * ry; dot(CX + x * Math.cos(ROT) - y * Math.sin(ROT), CY + x * Math.sin(ROT) + y * Math.cos(ROT), r * s0, c, so); };
      pl(400, 140, 0.9, 1, 17, CHALK); pl(640, 232, 0.55, 3.4, 26, CHALK);
      for (let i = 0; i < 3; i++) { const o = ramp(t, 45 + i * 0.4, 46.6 + i * 0.4); if (o > 0) { stroke(part(ell(930 + i * 330, 345 + i * 130, ROT, 2 + i * 2), 0, o), 5, CHALK, 0.5 * so); pl(930 + i * 330, 345 + i * 130, 0.34 - i * 0.08, 5 + i * 2.2, (20 + (i === 1 ? 18 : 0)) * o, i === 1 ? YELLOW : CHALK); } }
    }
    if (t > 44.4 && t < 53.2) for (const s of STARS) {
      const b0 = ramp(t, s.born, s.born + 0.7), k = ramp(t, 49 + s.lag, 50.9 + s.lag * 0.9), al2 = b0 * (0.62 + 0.38 * Math.sin(t * 3 + s.tw)) * (1 - ramp(t, 51.4, 52.4));
      const d = s.left ? -apart(t) : apart(t); dot(mix(s.x, s.to[0] + d, k), mix(s.y, s.to[1], k), s.r * mix(1.5, 0.8, k), s.y2 ? YELLOW : CHALK, al2);
    }
    CONST.forEach((c, i) => { const o = ramp(t, 45.7 + i * 0.4, 47.6 + i * 0.4); if (o > 0 && so > 0) { stroke(part(sample("M" + c.map((p) => p.join(" ")).join("L"), 90), 0, o), 3.6, CHALK, 0.55 * so); c.forEach((p, j) => dot(p[0], p[1], 9 * clamp(o * c.length - j), CHALK, so)); } });
    const mo = ramp(t, 45.8, 47.4); if (mo > 0 && so > 0) { stroke(part(moon, 0, mo), 7, YELLOW, so); fill(moon, YELLOW, 0.4 * ramp(t, 47, 48) * so); }
  }
  for (const b of BURSTS) { const age = t - b.t; if (age < 0 || age > 3.6) continue; for (const [x, y, vx, vy, r, life] of b.ps) { const k = age / life; if (k < 1) { const dr = (1 - Math.exp(-age * 2.2)) / 2.2; dot(x + vx * dr * (b.gold ? 1.6 : 1), y + vy * dr * (b.gold ? 1.6 : 1) + 0.5 * b.g * age * age * 0.7, r, b.gold && r > 1.8 ? YELLOW : CHALK, (1 - k) * 0.85); } } }
}
function mixColor(a, b, k) { const h = (c, i) => parseInt(c.slice(i, i + 2), 16); return "#" + [1, 3, 5].map((i) => Math.round(mix(h(a, i), h(b, i), k)).toString(16).padStart(2, "0")).join(""); }

// opts.text = false leaves the words out (start/end pictures for a video model)
window.renderFrame = (t, opts = {}) => {
  cam = { z: keys(t, [[0, 1.42], [4, 1.3], [8.4, 1], [20, 1.02], [26.8, 1.16], [32, 1.06], [37, 1], [44.4, 1.02], [48.6, 0.54], [51.4, 1]]), x: keys(t, [[1, 640], [4.2, 760], [8.4, CX]]), y: CY + 0 };
  for (const c of [edge, core]) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, W, H); setCam(c); }
  drawWorld(t);
  if (opts.text !== false) {
    for (const c of [edge, core]) c.setTransform(1, 0, 0, 1, 0, 0);
    write(T1, t, 4.3, 7, 5.6, 0.9 * (1 - ramp(t, 8.3, 9.3))); write(T2, t, 22, 24.2, 5.6, 0.9 * (1 - ramp(t, 26.4, 27.6))); write(T3, t, 46.6, 47.9, 8, 1 - ramp(t, 49, 49.8));
    if (t > 55) { write(T4, t, 55.6, 57, 8.4); write(T5, t, 57, 58.4, 8.4); write(T6, t, 59, 60, 6.4, 0.95); }
  }
  // rub the chalk with the grain of the board
  for (const [c, gr] of [[edge, grainEdge], [core, grainCore]]) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "destination-out"; c.fillStyle = c.createPattern(gr, "repeat"); c.fillRect(0, 0, W, H); }
  // board
  out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = 1; out.globalCompositeOperation = "source-over";
  const bz = 0.86 + 0.14 * cam.z; out.drawImage(board, CX - 1280 * bz - (cam.x - CX) * 0.4, CY - 720 * bz, 2560 * bz, 1440 * bz);
  // soft light around the chalk
  glow.globalCompositeOperation = "source-over"; glow.clearRect(0, 0, W / 8, H / 8); glow.filter = "blur(3px)"; glow.drawImage(core.canvas, 0, 0, W / 8, H / 8); glow.filter = "none";
  out.globalCompositeOperation = "lighter"; out.globalAlpha = keys(t, [[0, 0.5], [20, 0.12], [27, 0.12], [36, 0.55], [48, 0.7], [53, 0.45], [53.15, 1], [54.6, 0.35]]); out.imageSmoothingQuality = "high"; out.drawImage(glow.canvas, 0, 0, W, H);
  out.globalCompositeOperation = "source-over"; out.globalAlpha = 1; out.drawImage(edge.canvas, 0, 0); out.drawImage(core.canvas, 0, 0);
  // dust in the air
  for (const [x, y, v, p, r] of MOTES) { const a = 0.05 + 0.05 * Math.sin(t * 0.8 + p); out.fillStyle = `rgba(238,243,239,${a})`; out.beginPath(); out.arc((x + v * t + Math.sin(t * 0.4 + p) * 20) % W, (y - v * 0.5 * t + H * 4) % H, r, 0, TAU); out.fill(); }
  // light: from darkness, to a cold narrow pool, to open
  const open = keys(t, [[0.6, 0], [3.5, 0.34], [8.6, 0.8], [20, 0.62], [26, 0.36], [28.2, 0.36], [37, 0.86], [46, 1], [50, 0.75], [53, 0.7], [56, 1]]);
  const lx = keys(t, [[1, CX - 200], [8, CX]]), R = mix(260, 1500, open), g = out.createRadialGradient(lx, CY, R * 0.12, lx, CY, R);
  g.addColorStop(0, `rgba(6,14,12,${mix(0.62, 0, clamp(open * 2.4))})`); g.addColorStop(1, `rgba(6,14,12,${mix(1, 0.5, open)})`); out.fillStyle = g; out.fillRect(0, 0, W, H);
  const black = Math.max(1 - ramp(t, 0.5, 2.2), ramp(t, 62.6, 63.9)); if (black > 0) { out.fillStyle = `rgba(0,0,0,${black})`; out.fillRect(0, 0, W, H); }
};
