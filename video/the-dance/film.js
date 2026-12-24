// "The dance": bees tell each other where the flowers are by dancing, and for ages nobody knew it was a language.
// A real bee, then vector (where the dance is read), then chalk: the sun, the planets, a honeycomb, the logo.
const SEEN = 12, CH0 = 24, TAPB = 38;
const buzz = (t, k) => [Math.sin(t * 13.1 + k) * 0.6 + Math.sin(t * 7.7 + k * 2) * 0.4, Math.sin(t * 11.3 + k * 3) * 0.5 + Math.sin(t * 5.9 + k) * 0.5];
const WAG = [[8.4, 9.5], [10.3, 11.4], [16.2, 17.2], [18.2, 19.2]];
const wagAt = (t) => { let a = 0; for (const [p, q] of WAG) a = Math.max(a, clamp((t - p) / 0.15) * clamp((q - t) / 0.15)); return a * Math.sin(t * TAU * 7) * 0.3; };

// ---- 1. the real meadow ----
function shotB(t) {
  const b = { fov: 0.5, key: 1, sun: [0.35, 0.8, -0.45], wag: wagAt(t) };
  if (t < 4.6) { const k = ease(t / 4.7), [a, c] = buzz(t, 1); return { ...b, x: mix(-13, 0.3, k) + a * 0.12, y: mix(3.4, 0.2, k) + Math.sin(k * 9) * 0.5 + c * 0.1, z: mix(-44, -13.5, k), yaw: mix(-0.9, -0.42, k), roll: 0.12 + a * 0.05, pitch: 0.1 + c * 0.04, blur: 13 * (1 - ramp(t, 0.6, 3.6)) }; }
  if (t < 8) { const k = (t - 4.6) / 3.4, [a, c] = buzz(t, 2); return { ...b, x: mix(-2.3, -1.65, k) + a * 0.015, y: mix(-0.05, 0.1, k) + c * 0.015, z: mix(-6.3, -5.5, k), yaw: mix(-1.0, -0.62, ease(k)), roll: 0.1, pitch: 0.05, blur: 0, hair: 0.0042 }; }
  const [a, c] = buzz(t, 3), k = ramp(t, 8, 12), s = Math.sin((t - 8) * 1.65); return { ...b, x: 0.35 + s * 0.75 * (1 - ramp(t, 11, 12)) + a * 0.05, y: 0.72 + Math.sin((t - 8) * 3.3) * 0.28 * (1 - ramp(t, 11, 12)) + c * 0.04, z: mix(-13.4, -12, k), yaw: -0.36 - s * 0.1, roll: 0.2, pitch: 0.1, blur: 0 };
}
const viewB = (s) => { const f = H / 2 / Math.tan(s.fov / 2); return (p) => { const q = rot(p, s.yaw, s.pitch ?? 0, s.roll ?? 0), z = q[2] + s.z; return [CX + ((q[0] + s.x) * f) / -z, CY - ((q[1] + s.y) * f) / -z, z]; }; };
const BOKEH = (() => { // three meadows out of focus, painted once
  return [7, 23, 40].map((seed, m) => {
    const w = 640, h = 360, x = layer(w, h), r = rnd(seed), g = x.createLinearGradient(0, 0, 0, h); [["#dfe6a6", "#a9bd5b", "#55752b", "#2c451a"], ["#c5d089", "#7d9a3f", "#3f5f22", "#213813"], ["#e6e3ac", "#b4c063", "#5f7f2f", "#2f4a1c"]][m].forEach((c, i) => g.addColorStop([0, 0.38, 0.75, 1][i], c)); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.filter = "blur(16px)"; for (let i = 0; i < 26; i++) { x.fillStyle = ["#35521f", "#93ac48", "#e9e3a0", "#4d6f28", "#d8c354"][i % 5]; x.globalAlpha = 0.35; x.beginPath(); x.ellipse(r() * w, h * (0.25 + r() * 0.8), 30 + r() * 80, 14 + r() * 40, r() * 3, 0, TAU); x.fill(); }
    x.filter = "blur(9px)"; for (let i = 0; i < 24; i++) { x.strokeStyle = i % 2 ? "#7f9c3c" : "#3d5c22"; x.globalAlpha = 0.4; x.lineWidth = 3 + r() * 7; const a = r() * w; x.beginPath(); x.moveTo(a, h + 20); x.quadraticCurveTo(a + (r() - 0.5) * 60, h * 0.7, a + (r() - 0.5) * 150, h * (0.25 + r() * 0.4)); x.stroke(); }
    for (let i = 0; i < 30; i++) { const big = r(); x.filter = `blur(${(1.2 + big * 2.2).toFixed(1)}px)`; const px = r() * w, py = h * (0.32 + r() * 0.62), R = 6 + big * 21, c = ["#f4cf4a", "#ffffff", "#f2b632", "#c9a2dd", "#f7e08a", "#e98a6a"][Math.floor(r() * 6)]; x.fillStyle = c; x.globalAlpha = 0.3 + r() * 0.35; x.beginPath(); x.arc(px, py, R, 0, TAU); x.fill(); x.globalAlpha = 0.25; x.strokeStyle = "#fffbe0"; x.lineWidth = 1.2; x.stroke(); }
    for (let i = 0; i < 34; i++) { x.filter = "blur(1px)"; x.globalAlpha = 0.1 + r() * 0.2; x.fillStyle = "#fffbd6"; x.beginPath(); x.arc(r() * w, r() * h * 0.5, 3 + r() * 10, 0, TAU); x.fill(); }
    x.filter = "none"; x.globalAlpha = 1; return x.canvas; });
})();
const FRONT = (() => { // a flower too near to be sharp
  const x = layer(960, 540), pet = (cx, cy, R, c, n, sq, rot0) => { for (let i = 0; i < n; i++) { const a = rot0 + (i / n) * TAU; x.save(); x.translate(cx, cy); x.scale(1, sq); x.rotate(a); x.fillStyle = c; x.globalAlpha = 0.9; x.beginPath(); x.ellipse(R * 0.72, 0, R * 0.42, R * 0.15, 0, 0, TAU); x.fill(); x.restore(); } };
  x.filter = "blur(11px)"; x.strokeStyle = "#4e7228"; x.lineWidth = 15; x.beginPath(); x.moveTo(150, 560); x.quadraticCurveTo(140, 500, 170, 440); x.stroke(); pet(170, 440, 150, "#f6f3e4", 17, 0.5, 0.1); x.globalAlpha = 1; x.fillStyle = "#e3aa25"; x.beginPath(); x.ellipse(170, 432, 52, 30, 0, 0, TAU); x.fill();
  x.filter = "blur(15px)"; pet(880, 520, 130, "#f0c33c", 14, 0.55, 0.3); x.fillStyle = "#8a5a18"; x.beginPath(); x.ellipse(880, 512, 40, 24, 0, 0, TAU); x.fill(); x.filter = "none"; return x.canvas;
})();
const POLLEN = (() => { const r = rnd(77); return Array.from({ length: 70 }, () => [r() * W, r() * H, 0.8 + Math.pow(r(), 4) * 9, r() * TAU, r()]); })();
function realB(ctx, t) {
  const s = shotB(t), m = t < 4.6 ? 0 : t < 8 ? 1 : 2, pan = m === 0 ? mix(60, -60, t / 4.6) : m === 1 ? (t - 6) * -16 : (t - 10) * -10; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.imageSmoothingQuality = "high"; const sc = m === 1 ? 1.7 : 1.12;
  ctx.drawImage(BOKEH[m], CX - (W * sc) / 2 + pan, CY - (H * sc) / 2, W * sc, H * sc);
  ctx.globalCompositeOperation = "soft-light"; const g = ctx.createRadialGradient(1500, -80, 60, 1500, -80, 1500); g.addColorStop(0, "rgba(255,246,200,.95)"); g.addColorStop(1, "rgba(255,240,180,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
  if (s.blur > 0.4) ctx.filter = `blur(${s.blur.toFixed(1)}px)`; ctx.drawImage(meadowBee(t, s), 0, 0); ctx.filter = "none";
  if (m !== 1) { ctx.globalAlpha = 0.95; ctx.drawImage(FRONT, pan * 2 - 80, 60 + Math.sin(t * 0.9) * 8, W * 1.08, H * 1.02); ctx.globalAlpha = 1; }
  for (const [x, y, r, p, b] of POLLEN) { const px = (x + t * (14 + r * 6) + Math.sin(t * 0.7 + p) * 22) % W, py = (y - t * (5 + r) + H * 3 + Math.cos(t * 0.6 + p) * 16) % H; ctx.globalAlpha = (0.12 + b * 0.35) * (r > 4 ? 0.35 : 1); ctx.fillStyle = "#fff6cf"; ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1;
  const v = ctx.createRadialGradient(CX, CY, 520, CX, CY, 1200); v.addColorStop(0, "rgba(20,24,4,0)"); v.addColorStop(1, "rgba(20,24,4,.5)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  const f = Math.floor(t * 24); ctx.save(); ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.8; ctx.fillStyle = ctx.createPattern(film, "repeat"); ctx.translate((f * 137) % 512 - 512, (f * 211) % 512 - 512); ctx.fillRect(0, 0, W + 1024, H + 1024); ctx.restore();
}

// ---- 2. the vector bee and its meadow ----
const flap = (t) => 0.75 + 0.5 * Math.sin(t * 34);
function beeVec(ctx, w, wire, col, pts, sc = 1, far = 0) {
  const cl = (ps) => ctl(ps, true), pa = (ps) => toPath(cl(ps), true), ln = (ps) => toPath(ctl(ps, false)); ctx.lineCap = ctx.lineJoin = "round";
  const wing = (q, a) => { ctx.globalAlpha = a * col; ctx.fillStyle = "#ffffff"; ctx.fill(pa(q)); ctx.globalAlpha = col; ctx.strokeStyle = "#5a9480"; ctx.lineWidth = 3 * sc; ctx.stroke(pa(q)); };
  if (col > 0) {
    ctx.globalAlpha = col; ctx.strokeStyle = "#3d2c17"; ctx.lineWidth = 8 * sc; for (const l of w.farLegs) ctx.stroke(ln(l)); wing(w.wings[0], 0.55); wing(w.wings[1], 0.55);
    ctx.globalAlpha = col; ctx.fillStyle = YELLOW; const ab = pa(w.abdomen); ctx.fill(ab); ctx.save(); ctx.clip(ab); ctx.fillStyle = INK; for (const s of w.stripes) { const p = new Path2D(); s.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); ctx.fill(p); } ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 9.5 * sc; for (const l of w.legs) ctx.stroke(ln(l)); ctx.fillStyle = CLAY; ctx.fill(pa(w.thorax)); ctx.lineWidth = 6.5 * sc; for (const l of w.ants) ctx.stroke(ln(l)); ctx.fillStyle = INK; ctx.fill(pa(w.head)); ctx.fillStyle = "#3f7565"; ctx.fill(pa(w.eye)); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(w.shine[0], w.shine[1], 7.5 * sc, 0, TAU); ctx.fill(); wing(w.wings[2], 0.72); wing(w.wings[3], 0.72);
  }
  if (wire > 0 && pts > 0.01) {
    const draw = (sg, c, lw, close) => { const L = plen(segPts(sg)) * 1.03; ctx.globalAlpha = pts; ctx.strokeStyle = c; ctx.lineWidth = lw * sc; ctx.setLineDash([L * wire, L]); ctx.stroke(toPath(sg, close)); };
    for (const q of [...w.wings]) draw(cl(q), "#cfe6da", 2.2, true); for (const q of [w.abdomen, w.thorax, w.head, w.eye]) draw(cl(q), PAPER, 3, true); for (const q of w.stripes) draw(q.slice(0, 13).map((p, i, a) => [p, p, a[Math.min(12, i + 1)], a[Math.min(12, i + 1)]]), "#cfe6da", 2, false); for (const q of [...w.legs, ...w.ants]) draw(ctl(q, false), PAPER, 2.6, false); ctx.setLineDash([]);
    for (const q of [w.abdomen, w.thorax, w.head, w.wings[3]]) anchors(ctx, cl(q), pts, wire, sc);
  }
  ctx.globalAlpha = 1;
}
// the world in one 1920x1080 picture; the camera starts close on the bee
const SUN = [1500, 215], BEE0 = [800, 500], FIELD = [1640, 860], RUN = Math.atan2(FIELD[1] - BEE0[1], FIELD[0] - BEE0[0]);
const camZ = (t) => keys(t, [[14.2, 2.5], [18.6, 1]]), camC = (t) => { const k = ramp(t, 14.2, 18.6); return [mix(BEE0[0] - 20, CX, k), mix(BEE0[1] + 8, CY, k)]; };
const G2 = []; const putG = (at, d, fill, o = {}) => G2.push({ at, d, fill, ...o });
(() => {
  const r = rnd(12); const cloud = (x, y, s) => { const m = (a, b) => `${x + a * s} ${y + b * s}`; return `M${m(-120, 30)}C${m(-170, 30)} ${m(-170, -30)} ${m(-110, -30)}C${m(-100, -90)} ${m(-10, -100)} ${m(10, -50)}C${m(50, -90)} ${m(120, -60)} ${m(110, -20)}C${m(170, -20)} ${m(170, 30)} ${m(120, 30)}Z`; };
  putG(14.6, circle(...SUN, 104), YELLOW, { sun: 1 }); putG(14.8, cloud(420, 190, 0.95), "#ffffff", { drift: 7 }); putG(15, cloud(1090, 140, 0.7), "#ffffff", { drift: 5 }); putG(15.4, cloud(1790, 330, 0.62), "#ffffff", { drift: 6 });
  putG(14.4, "M-200 700C100 520 380 560 640 640C900 560 1200 520 1500 610C1750 560 1950 580 2200 660L2200 1400L-200 1400Z", "#bcd6c8"); putG(14.6, "M-200 780C200 660 520 690 900 740C1300 640 1700 670 2200 760L2200 1400L-200 1400Z", "#8fc0a6");
  // a farm, trees, a hive
  const bx = (x, y, w, h) => box4(x, y, w, h); putG(16.4, bx(1180, 612, 120, 84), "#fffdf8"); putG(16.5, poly([1164, 616], [1240, 556], [1316, 616]), CLAY); putG(16.7, bx(1226, 648, 28, 48), INK); putG(16.7, bx(1194, 636, 22, 22), YELLOW);
  for (let i = 0; i < 9; i++) { const x = 1340 + i * 74 + r() * 30, s = 0.6 + r() * 0.45, y = 692 + r() * 16; putG(16.2 + i * 0.12, bx(x - 5 * s, y - 40 * s, 10 * s, 46 * s), "#7a5b43"); putG(16.3 + i * 0.12, cloud(x, y - 70 * s, 0.4 * s), ["#3f7565", "#5f9f86", "#2f5a4c"][i % 3]); }
  putG(15.2, "M150 940C190 760 160 600 120 420C100 330 60 260 -40 220L-120 230L-120 960Z", "#7a5b43"); putG(15.4, "M110 440C200 390 300 380 400 400C300 400 220 420 130 490Z", "#7a5b43");
  for (const [x, y, s, c, a] of [[60, 250, 2.1, "#3f7565", 15.5], [230, 330, 1.5, "#5f9f86", 15.7], [330, 380, 0.8, "#2f5a4c", 15.9], [-10, 390, 1.5, "#2f5a4c", 15.6]]) putG(a, cloud(x, y, s), c);
  putG(16.1, "M352 412C290 430 284 500 304 548C322 584 388 584 406 548C426 500 420 430 358 412Z", "#e0a63a"); for (let i = 0; i < 4; i++) putG(16.3 + i * 0.1, `M${296 + (i === 3 ? 6 : 0)} ${452 + i * 30}C${330} ${466 + i * 30} ${380} ${466 + i * 30} ${414 - (i === 3 ? 6 : 0)} ${452 + i * 30}L${413 - (i === 3 ? 6 : 0)} ${459 + i * 30}C380 ${474 + i * 30} 330 ${474 + i * 30} ${297 + (i === 3 ? 6 : 0)} ${459 + i * 30}Z`, "#b97b22"); putG(16.8, circle(355, 538, 13), INK);
  putG(15, "M-200 900C300 800 700 850 1100 880C1500 800 1800 800 2200 830L2200 1400L-200 1400Z", "#5a9480");
  // flowers
  const flower = (x, y, s, c, at, k) => { const h = 90 * s; putG(at, `M${x - 3 * s} ${y + h}C${x - 14 * s} ${y + h * 0.6} ${x + 8 * s} ${y + h * 0.4} ${x - 2 * s} ${y}L${x + 4 * s} ${y}C${x + 14 * s} ${y + h * 0.4} ${x - 6 * s} ${y + h * 0.6} ${x + 5 * s} ${y + h}Z`, INK); putG(at + 0.1, `M${x + 2 * s} ${y + h * 0.7}C${x + 14 * s} ${y + h * 0.4} ${x + 40 * s} ${y + h * 0.36} ${x + 48 * s} ${y + h * 0.3}C${x + 46 * s} ${y + h * 0.6} ${x + 26 * s} ${y + h * 0.8} ${x + 2 * s} ${y + h * 0.7}Z`, "#2f5a4c");
    if (k === 1) { putG(at + 0.25, `M${x - 30 * s} ${y - 44 * s}L${x - 14 * s} ${y - 22 * s}L${x} ${y - 50 * s}L${x + 14 * s} ${y - 22 * s}L${x + 30 * s} ${y - 44 * s}C${x + 40 * s} ${y + 16 * s} ${x - 40 * s} ${y + 16 * s} ${x - 30 * s} ${y - 44 * s}Z`, c); return; }
    const n = 8; let d = ""; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = 0.33, f = (q, e) => `${(x + Math.cos(a + e) * q * s).toFixed(1)} ${(y - 6 * s + Math.sin(a + e) * q * s).toFixed(1)}`; d += `M${f(8, 0)}C${f(30, -b)} ${f(50, -b)} ${f(50, 0)}C${f(50, b)} ${f(30, b)} ${f(8, 0)}Z`; } putG(at + 0.25, d, c); putG(at + 0.45, circle(x, y - 6 * s, 15 * s), c === YELLOW ? "#7a5b43" : YELLOW); };
  for (let i = 0; i < 15; i++) { const x = 30 + i * 100 + r() * 40, y = 905 + r() * 70 - (x > 500 && x < 1200 ? -30 : 0); if (Math.abs(x - FIELD[0]) < 260) continue; flower(x, y, 0.75 + r() * 0.6, ["#fffdf8", CLAY, YELLOW, "#e9b9a4", "#fffdf8"][i % 5], 15.6 + r() * 2.2, i % 3 === 1 ? 1 : 0); }
  for (let i = 0; i < 12; i++) flower(FIELD[0] - 190 + (i % 6) * 78 + r() * 18, FIELD[1] - 34 + Math.floor(i / 6) * 76 + r() * 18, 0.72 + r() * 0.3, [YELLOW, "#fffdf8", CLAY][i % 3], 20.6 + i * 0.09, 0);
  putG(16, "M-200 1040C300 960 900 1010 1200 1030C1600 980 1900 990 2200 1020L2200 1400L-200 1400Z", "#3f7565");
  for (const e of G2) { e.path = new Path2D(e.d); const subs = e.d.split(/(?=M)/); e.subs = subs.map((s) => sample(s, subs.length > 1 ? 24 : 90)); e.len = Math.max(...e.subs.map(plen)); e.nodes = (e.d.match(/-?[\d.]+ -?[\d.]+(?=[LCZ]|$)/g) ?? []).map((q) => q.split(" ").map(Number)).slice(0, 18); }
})();
const toScreen = (t, [x, y]) => { const z = camZ(t), c = camC(t); return [CX + (x - c[0]) * z, CY + (y - c[1]) * z]; };

// the dance: a straight waggle run, then a loop back, left and right by turns
const LOOP = (u) => { const R = 150, d = [Math.cos(RUN), Math.sin(RUN)], n = [-d[1], d[0]], q = u - Math.floor(u), half = q < 0.5 ? 1 : -1, v = (q % 0.5) * 2; let a, b; if (v < 0.5) { a = mix(-R, R, v * 2); b = 0; } else { const w = (v - 0.5) * 2 * Math.PI; a = Math.cos(w) * R; b = Math.sin(w) * R * 0.95 * half; } return [BEE0[0] + d[0] * a + n[0] * b, BEE0[1] + d[1] * a + n[1] * b]; };
const D0 = 16.2, uAt = (t) => (t < D0 ? 0 : (t - D0) / 4); // one figure of eight in 4 s: runs at 16.2, 18.2
const danceAt = (t) => { const s = LOOP(uAt(Math.min(t, 20.7))), k = ramp(t, 15, 16.3), h = mix(0, 1, k); return [mix(BEE0[0], s[0], h), mix(BEE0[1], s[1], h)]; };
const fly = curve([[20.7, 0], [21.6, 0.3], [22.6, 0.75], [23.4, 1], [24, 1]]);
const HEAR = [FIELD[0] - 70, FIELD[1] - 160];
function beePos(t) { if (t < 20.7) return danceAt(t); const a = danceAt(20.7), k = clamp(fly(t)); return [mix(a[0], HEAR[0], k), mix(a[1], HEAR[1], k) - Math.sin(k * Math.PI) * 90]; }
const beeSize = (t) => keys(t, [[14.2, 0], [18.6, 1]]);
const yawAt = (t) => { let s = 0; for (let i = -6; i <= 6; i++) { const a = beePos(t + i * 0.045 - 0.03), b = beePos(t + i * 0.045 + 0.03); s += clamp((b[0] - a[0]) / 3, -1, 1); } const k = s / 13; return mix(Math.PI - 0.38, -0.38, clamp(k * 0.8 + 0.5 + 1.6 * (1 - ramp(t, 16.7, 17.3)) + (t > 22.8 ? 0.5 : 0))); };
function meadowView(t) { const p = beePos(t), a = beePos(t - 0.12), b = beePos(t + 0.12), y = yawAt(t), right = Math.cos(y) > 0 ? 1 : -1, tilt = clamp(Math.atan2(b[1] - a[1], Math.abs(b[0] - a[0]) + 6), -0.8, 0.8) * right, z = camZ(t), [j, l] = buzz(t, 5), [sx, sy] = toScreen(t, p); return flat(sx + j * 3 * z, sy + l * 3 * z, ((250 * z) / BL) * WL, { yaw: y, roll: 0.2, pitch: 0.08, angle: tilt * 0.7 * ramp(t, 15.4, 16.6) }); }

function thingB(ctx, e, t) {
  const k = (t - e.at) / 1.05; if (k <= 0) return; const z = camZ(t), c = camC(t); ctx.setTransform(z, 0, 0, z, CX - c[0] * z + (e.drift ? (t - 16) * e.drift : 0) * z, CY - c[1] * z); const a = ease((k - 0.45) / 0.55); ctx.globalAlpha = a; ctx.fillStyle = e.fill; ctx.fill(e.path);
  const o = 1 - ramp(k, 1.1, 2); if (o > 0) { ctx.globalAlpha = o; ctx.strokeStyle = INK; ctx.lineWidth = 2.2 / z; ctx.lineJoin = "round"; const r = ease(k / 0.75); ctx.setLineDash([e.len * r * 1.03, e.len * 3]); ctx.stroke(e.path); ctx.setLineDash([]); const n = Math.ceil(e.nodes.length * r), q = 3.5 / z; for (let i = 0; i < n; i++) { const [x, y] = e.nodes[i]; ctx.fillStyle = "#fffdf8"; ctx.lineWidth = 1.4 / z; ctx.beginPath(); ctx.rect(x - q, y - q, q * 2, q * 2); ctx.fill(); ctx.stroke(); } }
  ctx.globalAlpha = 1;
}
const dash = (ctx, ps, c, w, on, off, a = 1) => { ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.setLineDash(on ? [on, off] : []); ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
const seg = (a, b, k, n = 40) => Array.from({ length: n + 1 }, (_, i) => [mix(a[0], b[0], (i / n) * k), mix(a[1], b[1], (i / n) * k)]);
const TIP = [BEE0[0] + Math.cos(RUN) * 150, BEE0[1] + Math.sin(RUN) * 150], TAIL = [BEE0[0] - Math.cos(RUN) * 150, BEE0[1] - Math.sin(RUN) * 150];
function meaning(t, st) { // the dance is read: st(points, kind, alpha)
  const S = (ps) => ps.map((p) => toScreen(t, p));
  if (t > D0) { const u = Math.min(uAt(t), 1.125), n = Math.ceil(u * 220); st(S(Array.from({ length: n + 1 }, (_, i) => LOOP(Math.min(u, (i / 220))))), "trail", 1); }
  const a = ramp(t, 18.9, 19.9); if (a > 0) st(S(seg(TAIL, SUN, a * 0.86)), "sun", 1);
  const b = ramp(t, 19.6, 20.7); if (b > 0) st(S(seg(TAIL, [FIELD[0] - 90, FIELD[1] - 40], b)), "way", 1);
  const c = ramp(t, 20, 20.8); if (c > 0) { const s0 = Math.atan2(SUN[1] - TAIL[1], SUN[0] - TAIL[0]); st(S(Array.from({ length: 31 }, (_, i) => { const q = mix(s0, RUN, (i / 30) * c); return [TAIL[0] + Math.cos(q) * 118, TAIL[1] + Math.sin(q) * 118]; })), "angle", 1); }
}
function vectorB(ctx, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H); for (const e of G2) thingB(ctx, e, t); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (t > 14.8) for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + t * 0.1, k = ramp(t, 15.8, 16.8), [x, y] = toScreen(t, SUN), z = camZ(t); dash(ctx, [[x + Math.cos(a) * 128 * z, y + Math.sin(a) * 128 * z], [x + Math.cos(a) * (128 + (i % 2 ? 22 : 38) * k) * z, y + Math.sin(a) * (128 + (i % 2 ? 22 : 38) * k) * z]], YELLOW, 7 * z, 0, 0, k); }
  meaning(t, (ps, k) => { if (k === "trail") { dash(ctx, ps, "#fffdf8", 9, 0, 0, 0.75); dash(ctx, ps, INK, 4.5, 2, 13); } if (k === "sun") dash(ctx, ps, "#c9921a", 4, 14, 12); if (k === "way") { dash(ctx, ps, "#fffdf8", 9, 0, 0, 0.75); dash(ctx, ps, CLAY, 6); } if (k === "angle") { const o = toScreen(t, TAIL); ctx.globalAlpha = 0.45; ctx.fillStyle = YELLOW; ctx.beginPath(); ctx.moveTo(...o); ps.forEach((p) => ctx.lineTo(...p)); ctx.fill(); ctx.globalAlpha = 1; dash(ctx, ps, INK, 4); } });
  if (t > 20.7) for (let i = 0; i < 3; i++) { const k = (t - 20.7 - i * 0.35) / 1.6; if (k > 0 && k < 1) { const [x, y] = toScreen(t, FIELD); ctx.globalAlpha = 1 - k; ctx.strokeStyle = CLAY; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(x, y, 90 + k * 230, 50 + k * 120, 0, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; } }
  const view = blend(viewB(shotB(Math.min(t, 14))), meadowView(Math.max(t, 13.9)), ramp(t, 13.9, 15.8)), w = beeShape(view, t, { phi: flap(t), wag: wagAt(t) }); beeVec(ctx, w, 1, 1, 1 - ramp(t, 15.2, 16.6), mix(1, 0.32, ramp(t, 14.4, 18.6)));
}
const blend = (A, B, k) => (k <= 0 ? A : k >= 1 ? B : (p) => { const a = A(p), b = B(p); return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]; });

// ---- 3. chalk: the sun the bee was speaking about ----
const sunAt = (t) => { const k = ramp(t, 25, 27.8); return [mix(SUN[0], CX, k), mix(SUN[1], CY - 75, k)]; }, LEAN = -0.14, FLAT = 0.4;
const orbP = (t, R, a) => { const [sx, sy] = sunAt(t), x = Math.cos(a) * R, z = Math.sin(a) * R, y = z * FLAT; return [sx + x * Math.cos(LEAN) - y * Math.sin(LEAN), sy + x * Math.sin(LEAN) + y * Math.cos(LEAN), z]; };
const PL = [[215, 8, 1.1, 0.5, CHALK], [300, 14, 0.8, 2.7, CHALK], [395, 16, 0.6, 5.1, CHALK], [500, 11, 0.45, 1.3, YELLOW], [880, 38, 0.17, 3.6, CHALK], [1030, 31, 0.13, 0.1, YELLOW]];
const RB = 690, angB = (t, i) => (i ? Math.PI : 0) + 1.95 - (t - 27) * 0.40, HAND = 34.4;
const LSB = (t) => mix(4.9, 2.7, ramp(t, 38.8, 40.2)), LYB = (t) => mix(CY, 330, ramp(t, 38.8, 40.2)), APB = (t) => 230 * (1 - ramp(t, 36.4, TAPB));
const halfAt = (i, t) => closed(logo(i ? HALF_B : HALF_A, CX + (i ? 1 : -1) * APB(t), LYB(t), LSB(t)));
const inkK = (t) => ramp(t, 35, 36.9); // how much of each half the bees have drawn
function chalkBeePos(i, t) { const o = orbP(t, RB, angB(t, i)); let p = [o[0], o[1] - 30, o[2]]; if (!i) { const k = ramp(t, CH0 + 0.6, 27.4), q = toScreen(24, beePos(24)); p = [mix(q[0], p[0], k), mix(q[1], p[1], k) - Math.sin(k * Math.PI) * 120, mix(300, p[2], k)]; } else { const k = ramp(t, 28, 29.8); p = [mix(-260, p[0], k), mix(140, p[1], k), p[2]]; }
  if (t > HAND) { const h = halfAt(i, t), e = h[Math.min(N - 1, Math.floor(inkK(t) * (N - 1)))], k = ramp(t, HAND, 35.1); p = [mix(p[0], e[0], k), mix(p[1], e[1], k), mix(p[2], 0, k)]; } if (t > 37) { const k = Math.pow(clamp((t - 37) / 1.5), 2); p = [p[0] + (i ? 1 : -1) * 1300 * k, p[1] - 760 * k, 0]; } return p; }
function chalkBeeView(i, t) { const p = chalkBeePos(i, t); let vx = 0; for (let k = -5; k <= 5; k++) vx += clamp((chalkBeePos(i, t + k * 0.06 + 0.03)[0] - chalkBeePos(i, t + k * 0.06 - 0.03)[0]) / 4, -1, 1); const y = mix(Math.PI - 0.38, -0.38, clamp((vx / 11) * 0.9 + 0.5)), [j, l] = buzz(t, 5 + i * 3), s = keys(t, [[24, 250], [27.5, 330], [34.2, 330], [35.2, 170]]) * (1 + p[2] / 2600); return flat(p[0] + j * 4, p[1] + l * 4, (s / BL) * WL, { yaw: y, roll: 0.2, pitch: 0.12 }); }
const beeSpan = (v) => { const a = v([-2.4, 0, 0]), b = v([2.4, 0, 0]); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
function beeChalk(w, color, sc, r = 1) {
  const c = (ps) => { const q = segPts(ctl(ps, true), 5); return [...q, q[0]]; }, l = (ps) => segPts(ctl(ps, false), 5), S = (ps, wd, a = 1) => stroke(part2(ps, r), wd * sc, color, a);
  const erase = (ps) => { for (const x of [edge, core]) { x.save(); x.globalCompositeOperation = "destination-out"; x.globalAlpha = r; x.beginPath(); ps.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.fill(); x.restore(); } };
  for (const q of w.farLegs) S(l(q), 4, 0.6); for (const q of w.wings.slice(0, 2)) S(c(q), 3.6, 0.6); const ab = c(w.abdomen); erase(ab); for (const q of w.stripes) { fill(q, color, 0.85 * r); } S(ab, 6); for (const q of w.legs) S(l(q), 5); const th = c(w.thorax); erase(th); fill(th, color, 0.14 * r); S(th, 6); for (const q of w.ants) S(l(q), 4.4); const hd = c(w.head); erase(hd); S(hd, 6); fill(c(w.eye), color, 0.9 * r); for (const q of w.wings.slice(2)) { const p = c(q); fill(p, color, 0.13 * r); S(p, 4.6); }
}
const STB = (() => { const r = rnd(41); return Array.from({ length: 330 }, () => [r() * W, r() * H, 1.6 + Math.pow(r(), 6) * 7, r() * TAU, r() < 0.14, r()]); })();
const CELL = [[12.1, 33.6], [69.2, 12.9], [93.9, 34.2], [87.9, 66.4], [30.8, 87.1], [6.1, 65.8]], TA = [81.8, 0.6], TB = [63.1, -52.9]; // the logo's own outline tiles the plane like a honeycomb
const COMB = (() => { const l = []; for (let a = -6; a <= 6; a++) for (let b = -5; b <= 5; b++) { const x = a * TA[0] + b * TB[0], y = a * TA[1] + b * TB[1]; if ((a || b) && Math.abs(x) < 235 && Math.abs(y) < 150) l.push([x, y, Math.hypot(x, y)]); } return l; })();
const Y3 = words("Until someone understood.", CX, 1012, 0.74), Y4 = words("AI that understands you,", CX, 660, 1.02, 8, 23), Y5 = words("so you can understand anything.", CX, 772, 1.02), Y6 = words("Live Tutor", CX, 950, 0.78);
const SPARK = (() => { const r = rnd(500); return Array.from({ length: 260 }, (_, i) => { const p = logo([i % 2 ? [40.5, 23.35] : [59.5, 76.65]], CX, CY, 4.9)[0], a = r() * TAU, v = 20 + r() * r() * 330; return [p[0], p[1], Math.cos(a) * v, Math.sin(a) * v, 1 + r() * 2.6, 1.2 + r() * 2]; }); })();
function chalkB(t, text) {
  const gone = ramp(t, 33.6, 35); for (const [x, y, r, p, yl, b] of STB) dot(x, y, r, yl ? YELLOW : CHALK, (0.5 + 0.4 * Math.sin(t * 2.4 + p)) * ramp(t, 25 + b * 1.6, 26 + b * 1.6) * (1 - 0.7 * gone));
  const [sx, sy] = sunAt(t), fall = ramp(t, 25, 27.6), dx = sx - SUN[0], dy = fall * 760; // the meadow, only lines now, sinks away
  if (fall < 1) { const erase = (q) => { for (const x of [edge, core]) { x.save(); x.globalCompositeOperation = "destination-out"; x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.fill(); x.restore(); } }; for (const e of G2) { if (e.sun) continue; for (const s of e.subs) { const q = s.map((p) => [p[0] + dx * 0.4, p[1] + dy]); if (e.fill !== "#bcd6c8") erase(q); stroke([...q, q[0]], 3.4, e.fill === YELLOW || e.fill === CLAY || e.fill === "#e0a63a" ? YELLOW : CHALK, 0.8 * (1 - fall * 0.8)); } } meaning(24, (ps, k) => stroke(ps.map((p) => [p[0] + dx * 0.4, p[1] + dy]), k === "way" ? 6 : 4, k === "way" || k === "sun" ? YELLOW : CHALK, 1 - fall)); }
  const all = [];
  if (gone < 1) {
    PL.forEach(([R, r, sp, ph, c], i) => { const o = ramp(t, 26.4 + i * 0.25, 28 + i * 0.25); if (o <= 0) return; stroke(part2(Array.from({ length: 161 }, (_, j) => orbP(t, R, (j / 160) * TAU + i)), o), 3, CHALK, 0.42 * (1 - gone)); const q = orbP(t, R, ph + t * sp); all.push({ z: q[2], draw: () => planet(q, r * o * (1 - gone) * (1 + q[2] / 3000), i, c, t) }); });
    const R = mix(104, 78, ramp(t, 25, 27.5)) * (1 - gone); all.push({ z: 0, draw: () => { dot(sx, sy, R, YELLOW); for (let i = 0; i < 18; i++) { const a = (i * TAU) / 18 + t * 0.1, l = i % 2 ? 1.42 : 1.68; stroke([[sx + Math.cos(a) * R * 1.24, sy + Math.sin(a) * R * 1.24], [sx + Math.cos(a) * R * l, sy + Math.sin(a) * R * l]], 5, YELLOW, 1 - gone); } } });
  }
  // the honeycomb: every cell has the shape of the logo
  const cb = ramp(t, 33.8, 34.4) * (1 - ramp(t, 37.2, 38.4)); if (cb > 0) for (const [x, y, d] of COMB) { const o = ramp(t, 33.8 + d * 0.0055, 34.7 + d * 0.0055); if (o <= 0) continue; const q = logo(CELL.map((p) => [50 + (p[0] - 50) * 0.93 + x, 50 + (p[1] - 50) * 0.93 + y]), CX, CY, 4.9); stroke(part2(resample([...q, q[0]], 80), o), 4, CHALK, 0.4 * cb * clamp(1.25 - d / 260)); if (Math.round(x * 3 + y * 7) % 5 === 0) fill(q, YELLOW, 0.3 * cb * o); }
  // the two bees, their trails, and the halves they draw
  for (const i of [0, 1]) { if (i && t < 28) continue; const c = i ? YELLOW : CHALK, tr = Array.from({ length: 34 }, (_, k) => chalkBeePos(i, t - 0.12 - k * 0.035)); if (t > 25.4 && t < 35 && (!i || t > 28.6)) all.push({ z: chalkBeePos(i, t)[2] - 1, draw: () => { for (let k = 0; k + 1 < tr.length; k += 3) stroke([tr[k], tr[k + 1]], 5, c, (1 - k / 34) * 0.8 * (1 - ramp(t, 34.3, 35))); } }); if (t < 38.6) { const v = chalkBeeView(i, t); all.push({ z: chalkBeePos(i, t)[2] + 5, draw: () => beeChalk(beeShape(v, t, { phi: flap(t + i) }), c, clamp(beeSpan(v) / 330, 0.35, 1.05)) }); } }
  const k = inkK(t); if (t > 35) { const fl = ramp(t, TAPB, TAPB + 1.4), c2 = fl > 0 ? mixColor(YELLOW, CHALK, fl) : YELLOW, f = ramp(t, 36.5, 37.5); for (const i of [0, 1]) { const h = halfAt(i, t), c = i ? c2 : CHALK; if (f > 0) fill(h, c, f); stroke(part2(h, k), 6.5, c); } }
  all.sort((a, b) => a.z - b.z).forEach((p) => p.draw());
  const age = t - TAPB; if (age > 0 && age < 3.4) for (const [x, y, vx, vy, r, life] of SPARK) { const q = age / life; if (q < 1) { const dr = ((1 - Math.exp(-age * 2.2)) / 2.2) * 1.6; dot(x + vx * dr, y + vy * dr + 16 * age * age, r, r > 1.8 ? YELLOW : CHALK, (1 - q) * 0.85); } }
  if (text) { write(Y3, t, 29.2, 30.8, 6.6, 1 - ramp(t, 33.2, 34)); if (t > 39) { write(Y4, t, 39.4, 40.8, 8.4); write(Y5, t, 40.8, 42.2, 8.4); write(Y6, t, 42.7, 43.6, 6.4, 0.95); } }
}

const Y1 = words("All its life, it danced.", CX, 975, 0.7), Y2 = words("No one knew it was speaking.", CX, 975, 0.7);
const shade = (ctx, a) => { if (a <= 0) return; ctx.setTransform(1, 0, 0, 1, 0, 0); const g = ctx.createLinearGradient(0, 780, 0, H); g.addColorStop(0, "rgba(16,26,6,0)"); g.addColorStop(1, `rgba(16,26,6,${0.72 * a})`); ctx.fillStyle = g; ctx.fillRect(0, 780, W, 300); };
window.renderFrame = (t, opts = {}) => {
  const text = opts.text !== false; out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = 1; out.globalCompositeOperation = "source-over"; out.filter = "none";
  if (t < 15.2) {
    realB(out, t); const s = shotB(t), v = viewB(s), w = beeShape(v, t, { phi: 0.9 + 0.25 * Math.sin(t * 34), wag: s.wag }), ex = w.shine[0], ey = w.shine[1];
    if (text) { const a1 = ramp(t, 2, 2.6) * (1 - ramp(t, 4.1, 4.5)), a2 = ramp(t, 8.4, 9) * (1 - ramp(t, 11.2, 11.9)); shade(out, Math.max(a1, a2)); type(out, Y1, t, 2.1, 3.3, 1 - ramp(t, 4.1, 4.5)); type(out, Y2, t, 8.6, 10, 1 - ramp(t, 11.2, 11.9)); }
    if (t > SEEN) {
      const r1 = 2300 * Math.pow(clamp((t - SEEN) / 2.1), 1.7), r2 = 2300 * Math.pow(clamp((t - SEEN - 1.1) / 1.9), 1.8), w2 = t > 13.9 ? beeShape(blend(v, meadowView(t), ramp(t, 13.9, 15.8)), t, { phi: 0.9 + 0.25 * Math.sin(t * 34) }) : w;
      out.save(); out.beginPath(); out.arc(ex, ey, r1, 0, TAU); out.clip(); out.fillStyle = "rgba(24,52,44,.84)"; out.fillRect(0, 0, W, H); out.strokeStyle = "rgba(238,243,239,.09)"; out.lineWidth = 1; out.beginPath(); for (let x = 0; x < W; x += 60) { out.moveTo(x, 0); out.lineTo(x, H); } for (let y = 0; y < H; y += 60) { out.moveTo(0, y); out.lineTo(W, y); } out.stroke(); beeVec(out, w2, ramp(t, SEEN + 0.05, SEEN + 1.6), 0, 1); out.restore();
      if (r2 > 0) { vectorB(tmp, t); out.save(); out.beginPath(); out.arc(ex, ey, r2, 0, TAU); out.clip(); out.drawImage(tmp.canvas, 0, 0); out.restore(); wave(out, ex, ey, r2, YELLOW, 0.95, 5); }
      wave(out, ex, ey, r1, YELLOW, 1, 4); wave(out, ex, ey, r1 * 0.9, YELLOW, 0.35, 2);
    }
    const c = ramp(t, 10.4, 11.95), lx = mix(1990, ex, c), ly = mix(180, ey, c) + Math.sin(t * 2.6) * 20 * (1 - c), la = ramp(t, 10.4, 10.9) * (1 - ramp(t, 12, 12.6)); if (la > 0) { out.globalCompositeOperation = "lighter"; const g = out.createRadialGradient(lx, ly, 0, lx, ly, 120); g.addColorStop(0, `rgba(255,220,110,${0.85 * la})`); g.addColorStop(1, "rgba(242,201,76,0)"); out.fillStyle = g; out.fillRect(lx - 120, ly - 120, 240, 240); out.globalCompositeOperation = "source-over"; out.globalAlpha = la; out.fillStyle = "#fffbe6"; out.beginPath(); out.arc(lx, ly, 9, 0, TAU); out.fill(); out.globalAlpha = 1; }
    const cut = Math.max(1 - ramp(t, 0.1, 1.5), 0.8 * (1 - Math.abs(clamp((t - 4.6) / 0.1, -1, 1))), 0.8 * (1 - Math.abs(clamp((t - 8) / 0.1, -1, 1)))); if (cut > 0) { out.fillStyle = `rgba(8,12,2,${cut})`; out.fillRect(0, 0, W, H); }
  } else {
    if (t < 26.2) vectorB(out, Math.min(t, 24.6));
    if (t > CH0) { const r = 2300 * Math.pow(clamp((t - CH0) / 2.1), 1.7), dst = t < 26.2 ? tmp : out; chalkOn(dst, () => chalkB(t, text), keys(t, [[24, 0.45], [37.95, 0.5], [38.05, 1], [39.4, 0.35]]), 1.05); dst.setTransform(1, 0, 0, 1, 0, 0); const g = dst.createRadialGradient(CX, CY, 500, CX, CY, 1300); g.addColorStop(0, "rgba(6,14,12,0)"); g.addColorStop(1, "rgba(6,14,12,.55)"); dst.fillStyle = g; dst.fillRect(0, 0, W, H); if (dst === tmp) { out.setTransform(1, 0, 0, 1, 0, 0); out.save(); out.beginPath(); out.arc(...SUN, r, 0, TAU); out.clip(); out.drawImage(tmp.canvas, 0, 0); out.restore(); wave(out, ...SUN, r, CHALK, 0.9, 9); } }
    const b = ramp(t, 46.7, 47.9); if (b > 0) { out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = `rgba(0,0,0,${b})`; out.fillRect(0, 0, W, H); }
  }
};
