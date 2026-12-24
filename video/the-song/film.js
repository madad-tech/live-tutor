// "The song": a real whale nobody understands, a listener that turns it (and the whole world) into clear
// vector drawing, then chalk: a solar system, an answer. One pure function of time, renderFrame(t).
const INK = "#1f3a33", PAPER = "#f7f3ea", CLAY = "#d9774f";
const PH = (t) => t * 0.95 + 1; // the whale's stroke, never cut
const HEARD = 18, CHALKT = 40;

// ---- 1. the real sea ----
function shot(t) {
  const base = { ph: PH(t), fog: 0.03, key: 1, light: [0.3, 1.3] };
  if (t < 9) { const k = t / 9; return { ...base, fov: 0.7, x: mix(-9.5, -0.4, k), y: mix(1.9, 0.4, k), z: mix(-42, -16.5, k), yaw: mix(-0.95, -0.62, k), pitch: 0.05, roll: 0.16, fog: 0.042, key: 0.25 + 0.75 * ramp(t, 0.5, 6), light: [-0.35, 1.3] }; }
  if (t < 13.2) { const k = (t - 9) / 4.2; return { ...base, fov: 0.56, x: mix(-6.5, -5.5, k), y: mix(0.5, 0.36, k), z: -6.5, yaw: mix(-0.2, -0.1, k), pitch: 0.02, roll: 0.05, fog: 0.04, light: [0.5, 1.35] }; }
  const k = ramp(t, 11, 19); return { ...base, fov: 0.72, x: mix(-4.6, 0, k), y: mix(-0.7, 0.1, k), z: mix(-21, -17.2, k), yaw: mix(-0.6, -0.36, k), pitch: 0.05, roll: 0.3, fog: 0.022, key: mix(0.72, 1, ramp(t, 17, 19)), light: [0.25, 1.3] };
}
const SNOW = (() => { const r = rnd(31); return Array.from({ length: 190 }, () => { const z = Math.pow(r(), 2.2); return [r() * W, r() * H, z, r() * TAU, r()]; }); })();
const film = (() => { const r = rnd(5), x = layer(512, 512), im = x.createImageData(512, 512); for (let i = 0; i < 512 * 512; i++) { const v = r() * 255; im.data.set([v, v, v, 17], i * 4); } x.putImageData(im, 0, 0); return x.canvas; })();
function real(ctx, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(sea(t, shot(t)), 0, 0);
  for (const [x, y, z, p, b] of SNOW) { const sp = 5 + z * 60, r = 0.7 + z * 7, px = (((x - t * sp * 1.4 + Math.sin(t * 0.5 + p) * 14) % (W + 60)) + W + 60) % (W + 60) - 30, py = (y + t * sp * 0.25 + Math.cos(t * 0.4 + p) * 10) % H, a = (z > 0.35 ? 0.05 : 0.22) * (0.5 + b * 0.5) * mix(0.35, 1, 1 - py / H), g = ctx.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(190,235,235,${a})`); g.addColorStop(0.6, `rgba(190,235,235,${a * 0.7})`); g.addColorStop(1, "rgba(190,235,235,0)"); ctx.fillStyle = g; ctx.fillRect(px - r, py - r, 2 * r, 2 * r); }
  const v = ctx.createRadialGradient(CX, CY * 0.8, 380, CX, CY, 1180); v.addColorStop(0, "rgba(0,4,8,0)"); v.addColorStop(1, "rgba(0,4,8,.72)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  const f = Math.floor(t * 24); ctx.save(); ctx.globalCompositeOperation = "overlay"; ctx.fillStyle = ctx.createPattern(film, "repeat"); ctx.translate((f * 137) % 512 - 512, (f * 211) % 512 - 512); ctx.fillRect(0, 0, W + 1024, H + 1024); ctx.restore();
}

// ---- 2. vector drawing: outline first, with its points and handles, then colour ----
const ctl = (ps, closed) => { const n = ps.length, at = (i) => (closed ? ps[(i + n) % n] : ps[clamp(i, 0, n - 1)]), out = []; for (let i = 0; i < (closed ? n : n - 1); i++) { const a = at(i - 1), b = at(i), c = at(i + 1), e = at(i + 2); out.push([b, [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6], c]); } return out; };
const toPath = (segs, close) => { const p = new Path2D(); segs.forEach(([a, b, c, d], i) => { if (!i) p.moveTo(a[0], a[1]); p.bezierCurveTo(b[0], b[1], c[0], c[1], d[0], d[1]); }); if (close) p.closePath(); return p; };
const segPts = (segs, k = 7) => segs.flatMap(([a, b, c, d]) => Array.from({ length: k }, (_, i) => { const t = i / k, u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]; }));
const plen = (ps) => ps.reduce((l, p, i) => (i ? l + Math.hypot(p[0] - ps[i - 1][0], p[1] - ps[i - 1][1]) : 0), 0);
function anchors(ctx, segs, a, reveal = 1, s = 1) {
  if (a <= 0.01) return; ctx.globalAlpha = a; const n = Math.ceil(segs.length * reveal);
  ctx.strokeStyle = YELLOW; ctx.lineWidth = 1.4 * s; ctx.beginPath();
  for (let i = 0; i < n; i += 2) { const [p, c1] = segs[i], pr = segs[(i - 1 + segs.length) % segs.length][2]; const dx = (c1[0] - p[0]) * 1.5, dy = (c1[1] - p[1]) * 1.5; ctx.moveTo(p[0] - dx, p[1] - dy); ctx.lineTo(p[0] + dx, p[1] + dy); } ctx.stroke();
  for (let i = 0; i < n; i++) { const [p, c1] = segs[i]; ctx.fillStyle = "#fffdf8"; ctx.strokeStyle = INK; ctx.lineWidth = 1.6 * s; const q = 4.6 * s; ctx.beginPath(); ctx.rect(p[0] - q, p[1] - q, q * 2, q * 2); ctx.fill(); ctx.stroke(); if (i % 2 === 0) { ctx.fillStyle = YELLOW; for (const e of [1.5, -1.5]) { ctx.beginPath(); ctx.arc(p[0] + (c1[0] - p[0]) * e, p[1] + (c1[1] - p[1]) * e, 3.6 * s, 0, TAU); ctx.fill(); } } }
  ctx.globalAlpha = 1;
}

// the whale from the same body: wire 0..1 outline drawn, col 0..1 colour, pts 0..1 points shown
function whaleVec(ctx, w, wire, col, pts, sc = 1) {
  const S = { farFin: "#2c5348", fluke: "#28493f", fluke2: "#28493f", dorsal: "#28493f", body: INK, nearFin: "#3d6e5f" }, segs = {};
  for (const k in S) segs[k] = ctl(w[k], k === "body" ? false : true);
  segs.body = ctl(w.body, true); const near = () => { ctx.fillStyle = S.nearFin; ctx.fill(toPath(segs.nearFin, true)); };
  if (col > 0) {
    ctx.globalAlpha = col; for (const k of ["farFin", "fluke", "fluke2", "dorsal", "body"]) { ctx.fillStyle = S[k]; ctx.fill(toPath(segs[k], true)); }
    ctx.save(); ctx.clip(toPath(segs.body, true)); ctx.fillStyle = PAPER; ctx.fill(toPath(ctl(w.belly, true), true)); ctx.lineCap = "round"; ctx.strokeStyle = "#a9c9b8"; ctx.lineWidth = 3.2 * sc; for (const p of w.pleats) ctx.stroke(toPath(ctl(p, false)));
    const hi = w.up.slice(1, -1).map((p, i) => [mix(p[0], w.lo[i + 1][0], 0.13), mix(p[1], w.lo[i + 1][1], 0.13)]); ctx.strokeStyle = "#4b7d6d"; ctx.lineWidth = 7 * sc; ctx.stroke(toPath(ctl(hi.slice(2, 9), false)));
    ctx.strokeStyle = "#7fae9c"; ctx.lineWidth = 3.6 * sc; ctx.stroke(toPath(ctl(w.mouth, false))); ctx.restore(); near();
    ctx.fillStyle = PAPER; ctx.beginPath(); ctx.arc(w.eye[0], w.eye[1], 8.5 * sc, 0, TAU); ctx.fill(); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(w.eye[0] + 1.5 * sc, w.eye[1], 5 * sc, 0, TAU); ctx.fill();
  }
  if (wire > 0 && pts > 0.01) {
    ctx.lineCap = ctx.lineJoin = "round";
    for (const [k, c, lw] of [["farFin", "#a9c9b8", 1.8], ["fluke", PAPER, 2.4], ["fluke2", PAPER, 2.4], ["dorsal", PAPER, 2.2], ["body", PAPER, 3], ["nearFin", PAPER, 2.6]]) { const L = plen(segPts(segs[k])) * 1.02; ctx.globalAlpha = pts; ctx.strokeStyle = c; ctx.lineWidth = lw * sc; ctx.setLineDash([L * wire, L]); ctx.stroke(toPath(segs[k], true)); }
    ctx.setLineDash([]); ctx.strokeStyle = "#a9c9b8"; ctx.lineWidth = 1.6 * sc; ctx.globalAlpha = pts * wire; for (const p of [...w.pleats, w.mouth]) ctx.stroke(toPath(ctl(p, false)));
    ctx.beginPath(); ctx.arc(w.eye[0], w.eye[1], 9 * sc, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    for (const k of ["fluke", "body", "nearFin"]) anchors(ctx, segs[k], pts, wire, sc);
  }
  ctx.globalAlpha = 1;
}

// ---- the world: every thing is a path with a colour, a moment it is born and a depth ----
const E = []; // {d, fill, at, par, z, sway}
const put = (z, par, at, items, extra = {}) => items.forEach(([d, fill], i) => E.push({ d, fill, at: at + i * 0.12, par, z, ...extra }));
const M = (s) => (x, y) => `${(x * s).toFixed(1)} ${(y * s).toFixed(1)}`;
const shift = (d, x, y) => { let k = 0; return d.replace(/-?\d+(\.\d+)?/g, (n) => (+n + (k++ % 2 ? y : x)).toFixed(1)); }; // absolute M L C Q Z only
const circle = (x, y, r) => { const c = r * 0.5523; return `M${x - r} ${y}C${x - r} ${y - c} ${x - c} ${y - r} ${x} ${y - r}C${x + c} ${y - r} ${x + r} ${y - c} ${x + r} ${y}C${x + r} ${y + c} ${x + c} ${y + r} ${x} ${y + r}C${x - c} ${y + r} ${x - r} ${y + c} ${x - r} ${y}Z`; };
const poly = (...p) => "M" + p.map((q) => q.join(" ")).join("L") + "Z";
const box4 = (x, y, w, h) => poly([x, y], [x + w, y], [x + w, y + h], [x, y + h]);
const atCam = (c, par, sx) => c * par + sx; // world x that sits at screen offset sx when the camera is at c
(() => {
  const r = rnd(64);
  // under the sea
  for (let i = 0; i < 5; i++) { const x = -900 + i * 420; put(1, 0.6, 20.6 + i * 0.15, [[poly([x, -10], [x + 120, -10], [x - 160, 1700], [x - 420, 1700]), "#ffffff18"]], { soft: true }); }
  const dune = (y, a, c, z, par, at, ph) => { let d = `M-2600 ${y}`; for (let x = -2600; x < 3000; x += 400) d += `C${x + 130} ${y - a * (1 + Math.sin(x + ph))} ${x + 270} ${y - a * (1 + Math.cos(x * 1.3 + ph))} ${x + 400} ${y}`; put(z, par, at, [[d + "L3000 2400L-2600 2400Z", c]]); };
  dune(1420, 70, "#2b6659", 2, 0.8, 20.8, 1); dune(1500, 50, "#1f4f45", 4, 1, 21.2, 2);
  const kelp = (x, h, c, at) => { let l = `M${x} 1560C${x - 30} ${1560 - h * 0.3} ${x + 46} ${1560 - h * 0.6} ${x + 6} ${1560 - h}C${x + 66} ${1560 - h * 0.6} ${x + 0} ${1560 - h * 0.3} ${x + 26} 1560Z`; put(3, 0.95, at, [[l, c]], { sway: x }); };
  for (let i = 0; i < 17; i++) { const s = i < 9 ? -1 : 1; kelp(s * (560 + (i % 9) * 52 + r() * 30), 190 + r() * 330, ["#3f7f6d", "#2f6b5b", "#5c9b86", "#d9b84a"][i % 4], 21.2 + r() * 1.4); }
  for (let i = 0; i < 6; i++) { const x = -380 + i * 150 + r() * 60, s = 0.7 + r() * 0.6; put(3, 0.95, 21.8 + r(), [[`M${x} 1520C${x - 10 * s} ${1520 - 60 * s} ${x - 70 * s} ${1520 - 60 * s} ${x - 64 * s} ${1520 - 120 * s}C${x - 20 * s} ${1520 - 130 * s} ${x - 20 * s} ${1520 - 90 * s} ${x} ${1520 - 84 * s}C${x - 6 * s} ${1520 - 170 * s} ${x + 40 * s} ${1520 - 170 * s} ${x + 26 * s} ${1520 - 80 * s}C${x + 60 * s} ${1520 - 80 * s} ${x + 40 * s} ${1520 - 130 * s} ${x + 76 * s} ${1520 - 110 * s}C${x + 80 * s} ${1520 - 50 * s} ${x + 24 * s} ${1520 - 50 * s} ${x + 22 * s} 1520Z`, [CLAY, YELLOW, "#e79c7a"][i % 3]]]); }
  // the sky
  put(10, 0.12, 28.4, [[circle(atCam(3000, 0.12, 380), -470, 150), YELLOW]]);
  const cloud = (x, y, s) => { const m = (a, b) => `${x + a * s} ${y + b * s}`; return `M${m(-120, 30)}C${m(-170, 30)} ${m(-170, -30)} ${m(-110, -30)}C${m(-100, -90)} ${m(-10, -100)} ${m(10, -50)}C${m(50, -90)} ${m(120, -60)} ${m(110, -20)}C${m(170, -20)} ${m(170, 30)} ${m(120, 30)}Z`; };
  for (let i = 0; i < 9; i++) put(11, 0.25, 28.6 + i * 0.7, [[cloud(-250 + i * 300 + r() * 80, -560 - r() * 260 + (i % 2) * 90, 0.7 + r() * 0.6), "#ffffff"]], { drift: 9 });
  // mountains with snow
  for (let i = 0; i < 9; i++) { const x = -350 + i * 330 + r() * 80, h = 330 + r() * 250, w = 260 + r() * 90, y = 10; put(12, 0.38, 28.7 + i * 0.62, [[poly([x - w, y], [x, y - h], [x + w, y]), i % 2 ? "#a9c9b8" : "#bcd6c8"], [poly([x - w * 0.24, y - h * 0.76], [x, y - h], [x + w * 0.24, y - h * 0.76], [x + w * 0.1, y - h * 0.7], [x, y - h * 0.79], [x - w * 0.11, y - h * 0.68]), "#ffffff"]]); }
  // hills
  for (const [par, y, a, c, z, at] of [[0.55, 10, 120, "#7fae9c", 13, 28.9], [0.75, 14, 70, "#5a9480", 15, 29.2]]) { let d = `M-1500 ${y}`; for (let x = -1500; x < 5400; x += 520) d += `C${x + 160} ${y - a * (1.3 + Math.sin(x))} ${x + 360} ${y - a * (1.3 + Math.cos(x * 0.7))} ${x + 520} ${y - 20}`; put(z, par, at, [[d + "L5400 60L-1500 60Z", c]]); }
  // forest, village, lighthouse, city: born as the camera reaches them
  const P = 0.88, when = (x) => 28.8 + clamp((x - 500) / 2500, 0, 1) * 7.4;
  const add = (x, items, e) => put(16, P, when(x) + r() * 0.35, items, e);
  const pine = (x, s, y = 2) => add(x, [[box4(x - 5 * s, y - 24 * s, 10 * s, 26 * s), "#7a5b43"], [poly([x - 40 * s, y - 20 * s], [x, y - 90 * s], [x + 40 * s, y - 20 * s]), INK], [poly([x - 32 * s, y - 62 * s], [x, y - 128 * s], [x + 32 * s, y - 62 * s]), "#2f5a4c"]]);
  const tree = (x, s) => add(x, [[box4(x - 6 * s, -50 * s, 12 * s, 54 * s), "#7a5b43"], [cloud(x, -80 * s, 0.42 * s), ["#3f7565", "#5f9f86", "#e0b63f"][Math.floor(r() * 3)]]]);
  const house = (x, s, c) => add(x, [[box4(x, -62 * s, 92 * s, 66 * s), c], [poly([x - 12 * s, -60 * s], [x + 46 * s, -112 * s], [x + 104 * s, -60 * s]), CLAY], [box4(x + 16 * s, -44 * s, 20 * s, 20 * s), YELLOW], [box4(x + 56 * s, -40 * s, 20 * s, 44 * s), INK]]);
  for (let i = 0; i < 13; i++) pine(330 + i * 62 + r() * 34, 0.8 + r() * 0.9);
  for (let i = 0; i < 7; i++) house(1230 + i * 122 + r() * 20, 0.8 + r() * 0.35, ["#fffdf8", "#efe6d2", "#e7d3b5"][i % 3]);
  for (let i = 0; i < 7; i++) tree(1180 + i * 134, 0.8 + r() * 0.4);
  { const x = 2150; add(x, [[poly([x - 80, 6], [x - 50, -40], [x + 60, -46], [x + 96, 6]), "#7a8f86"], [poly([x - 26, -44], [x - 17, -250], [x + 17, -250], [x + 26, -44]), "#fffdf8"], [poly([x - 23, -110], [x - 20, -165], [x + 20, -165], [x + 23, -110]), CLAY], [box4(x - 22, -290, 44, 40), YELLOW], [poly([x - 30, -290], [x, -326], [x + 30, -290]), INK]]); }
  for (let i = 0; i < 17; i++) { const x = 2350 + i * 72, h = 130 + Math.sin(i * 0.42) * 190 * (0.6 + r() * 0.6) + r() * 70, w = 56 + r() * 22, it = [[box4(x, -h, w, h + 4), [INK, "#2f5a4c", "#3f7565", "#6fa18f", "#efe6d2"][Math.floor(r() * 5)]]]; for (let k = 0; k < 5; k++) if (h > 60 + k * 46) it.push([box4(x + 10 + (k % 2) * 20, -h + 18 + k * 42, 14, 18), YELLOW]); add(x, it); }
  // balloon, boats
  { const x = atCam(2300, 0.5, 250), y = -640; put(17, 0.5, 31.4, [[`M${x} ${y + 120}C${x - 30} ${y + 80} ${x - 92} ${y + 50} ${x - 92} ${y - 20}C${x - 92} ${y - 130} ${x + 92} ${y - 130} ${x + 92} ${y - 20}C${x + 92} ${y + 50} ${x + 30} ${y + 80} ${x} ${y + 120}Z`, CLAY], [`M${x} ${y + 120}C${x - 14} ${y + 70} ${x - 36} ${y + 40} ${x - 36} ${y - 20}C${x - 36} ${y - 130} ${x + 36} ${y - 130} ${x + 36} ${y - 20}C${x + 36} ${y + 40} ${x + 14} ${y + 70} ${x} ${y + 120}Z`, YELLOW], [box4(x - 20, y + 140, 40, 30), "#7a5b43"]], { bob: 12 }); }
  for (const [c, sx] of [[1300, 620], [3300, -640]]) { const x = atCam(c, 1, sx); put(18, 1, sx > 0 ? 29.6 : 34.6, [[poly([x - 70, -26], [x + 74, -26], [x + 48, 14], [x - 46, 14]), "#7a5b43"], [poly([x - 4, -36], [x - 4, -170], [x + 66, -36]), "#fffdf8"], [poly([x - 14, -36], [x - 14, -140], [x - 58, -36]), YELLOW]], { bob: 5 }); }
  for (const e of E) { e.path = new Path2D(e.d); e.pts = sample(e.d, 90); e.len = plen(e.pts); e.nodes = (e.d.match(/-?[\d.]+ -?[\d.]+(?=[LCZ]|$)/g) ?? []).map((q) => q.split(" ").map(Number)).slice(0, 26); }
  for (const e of E) if (e.z >= 10) e.at -= e.at < 31 ? 1.1 : 0.5;
  E.sort((a, b) => a.z - b.z);
})();
const camX = curve([[24, 0], [27, 380], [30, 1250], [33, 2200], [36, 3080], [38.6, 3720], [41, 3950], [44, 4050], [60, 4050]]);
const rise = curve([[37, -260], [38.6, -262], [39.6, -390], [40.4, -690], [41.5, -1040], [42.7, -1330], [44, -1790], [45.2, -2380], [46.4, -2780], [47.6, -2895], [49, -2900], [80, -2900]]);
const camY = (t) => (t > 38.6 ? rise(t) : keys(t, [[25, 1000], [30.2, -230], [38.6, -262]]));
const place = (e, t) => { const dx = e.drift ? t * e.drift : 0, dy = e.bob ? Math.sin(t * 1.3 + e.len) * e.bob : 0; return [CX - camX(t) * e.par + dx, CY - camY(t) * (e.par < 0.5 ? mix(1, e.par * 2, 0) : 1) + dy]; };
function thing(ctx, e, t) {
  const k = (t - e.at) / 1.15; if (k <= 0) return; const [ox, oy] = place(e, t); if (ox + e.pts.reduce((m, p) => Math.max(m, p[0]), -1e9) < -40 || ox + e.pts.reduce((m, p) => Math.min(m, p[0]), 1e9) > W + 40) return;
  ctx.setTransform(1, 0, e.sway ? Math.sin(t * 0.9 + e.sway) * 0.05 : 0, 1, ox - (e.sway ? Math.sin(t * 0.9 + e.sway) * 0.05 * 1560 : 0), oy);
  const c = ease((k - 0.45) / 0.55); ctx.globalAlpha = c; ctx.fillStyle = e.fill; ctx.fill(e.path);
  if (e.soft) { ctx.globalAlpha = 1; return; }
  const o = 1 - ramp(k, 1.1, 2); if (o > 0) { ctx.globalAlpha = o; ctx.strokeStyle = oy > 700 || e.z > 12 ? INK : "#5a9480"; if (e.z < 10) ctx.strokeStyle = PAPER; ctx.lineWidth = 2.2; ctx.lineJoin = "round"; const r = ease(k / 0.75); ctx.setLineDash([e.len * r * 1.02, e.len * 2]); ctx.stroke(e.path); ctx.setLineDash([]); const n = Math.ceil(e.nodes.length * r); for (let i = 0; i < n; i++) { const [x, y] = e.nodes[i]; ctx.fillStyle = "#fffdf8"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.rect(x - 3.6, y - 3.6, 7.2, 7.2); ctx.fill(); ctx.stroke(); } }
  ctx.globalAlpha = 1;
}
const surf = (x, t, k) => Math.sin(x * 0.006 + t * 1.3 + k) * 9 + Math.sin(x * 0.013 - t * 0.9 + k * 2) * 5;
function seaBand(ctx, t, y, color, k) { ctx.setTransform(1, 0, 0, 1, 0, 0); const cy = CY - camY(t) + y, cx = camX(t); if (cy > H + 30) return; ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 16) ctx.lineTo(x, cy + surf(x + cx, t, k) * (y < 60 ? 1 : 2.4)); ctx.lineTo(W, H); ctx.fill(); }
const FISH = (() => { const r = rnd(88); return Array.from({ length: 46 }, (_, i) => ({ s: i % 3, x: r() * 520, y: (r() - 0.5) * 210, k: 0.7 + r() * 0.7, p: r() * TAU })); })();
function life(ctx, t) { // fish, jellyfish, bubbles, birds
  const o = [CX - camX(t), CY - camY(t)];
  const g = (t0) => ease((t - t0) / 0.9);
  if (t < 33) for (const f of FISH) { const a = g(21.3 + f.s * 0.5 + f.p * 0.12); if (a <= 0) continue; const dir = f.s === 1 ? -1 : 1, x = [-1000 + (t - 21) * 105, 980 - (t - 21) * 80, 260 + (t - 21) * 70][f.s] + f.x * dir, y = [650, 1290, 560][f.s] + f.y + Math.sin(t * 1.4 + f.p) * 14, w = Math.sin(t * 9 + f.p) * 0.35; ctx.setTransform(dir * f.k, 0, 0, f.k, o[0] + x, o[1] + y); ctx.globalAlpha = a; ctx.fillStyle = [YELLOW, CLAY, "#cfe6da"][f.s]; const b = new Path2D(`M22 0C10 -13 -12 -11 -22 0C-12 11 10 13 22 0Z`), tl = new Path2D(`M-19 0L-36 ${-12 + w * 10}L-31 0L-36 ${12 + w * 10}Z`); if (a < 0.98) { ctx.strokeStyle = PAPER; ctx.lineWidth = 2; ctx.stroke(b); ctx.stroke(tl); ctx.globalAlpha = a * a * a; } ctx.fill(b); ctx.fill(tl); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(12, -2, 2.3, 0, TAU); ctx.fill(); }
  if (t < 32) for (const [x, y, s, t0] of [[-690, 1010, 1, 21.6], [760, 760, 0.8, 22.1], [-420, 520, 0.55, 22.5]]) { const a = g(t0); if (a <= 0) continue; const p = Math.sin(t * 1.9 + x), yy = y - (t - 21) * 16; ctx.setTransform(s, 0, 0, s, o[0] + x, o[1] + yy); ctx.globalAlpha = a; ctx.lineCap = "round"; for (let i = -2; i <= 2; i++) { ctx.strokeStyle = i % 2 ? "#e9b9a4" : PAPER; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(i * 20, 8); ctx.bezierCurveTo(i * 24 + p * 12, 60, i * 16 - p * 16, 100, i * 24 + p * 10, 150 * a); ctx.stroke(); } ctx.fillStyle = "#e79c7a"; ctx.beginPath(); ctx.moveTo(-62 - p * 5, 14); ctx.bezierCurveTo(-60, -76 + p * 6, 60, -76 + p * 6, 62 + p * 5, 14); ctx.bezierCurveTo(30, 0, -30, 0, -62 - p * 5, 14); ctx.fill(); }
  ctx.globalAlpha = 1;
  if (t > 29.5) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.lineWidth = 5; for (let i = 0; i < 9; i++) { const a = g(29.7 + i * 0.12); if (a <= 0) continue; const x = 420 + (t - 30) * 62 + (i % 2 ? -1 : 1) * i * 34 - i * 20, y = CY - camY(t) - 700 + Math.abs(i - 4) * 22 + Math.sin(t + i) * 8, f = Math.sin(t * 6 + i) * 13; ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(x - 25, y - f); ctx.quadraticCurveTo(x - 10, y - 13, x, y); ctx.quadraticCurveTo(x + 10, y - 13, x + 25, y - f); ctx.stroke(); } ctx.globalAlpha = 1; }
}

// ---- where the whale swims after the sea opened ----
const wx = curve([[22, -120], [24, 0], [27, 420], [29.6, 1080], [31.5, 1720], [33.2, 2230], [36, 3080], [38.2, 3640], [39.6, 3850], [41.5, 4000], [44, 4120], [48, 4250]]);
const wy = curve([[22, 1010], [24, 1000], [27, 760], [29.6, 330], [30.7, -30], [31.7, -300], [32.7, -40], [33.6, 190], [36, 165], [37.8, 215], [38.7, -10], [40, -520], [41.5, -960], [44, -1690], [48, -3400]]);
const wsz = (t) => keys(t, [[24, 1250], [30, 760], [38, 780], [41, 980], [44, 900]]);
function worldView(t) { const a = Math.atan2(wy(t + 0.25) - wy(t - 0.25), wx(t + 0.25) - wx(t - 0.25)); return flat(CX - camX(t) + wx(t), CY - camY(t) + wy(t), wsz(t), { angle: a * 0.92, yaw: -0.36, roll: 0.3 }); }

// ---- 3. the chalk solar system, in real depth ----
const SYS = { tilt: 0.39, lean: -0.16 }, sunY = (t) => CY - 75 + (-2900 - camY(t));
const orbView = (t) => { const z = keys(t, [[44, 1.5], [48.5, 1], [57, 1.04]]); return ([x, y, z3]) => { const Y = y * Math.cos(SYS.tilt) - z3 * Math.sin(SYS.tilt), Z = y * Math.sin(SYS.tilt) + z3 * Math.cos(SYS.tilt), k = (z * 2600) / (2600 - Z); const X = x * Math.cos(SYS.lean) + -Y * -Math.sin(SYS.lean), Y2 = x * Math.sin(SYS.lean) - Y * Math.cos(SYS.lean); return [CX + X * k, sunY(t) + Y2 * k, Z, k]; }; };
const ORB = [[250, 9, 1.0, 0.4, CHALK], [350, 15, 0.72, 2.6, CHALK], [470, 17, 0.55, 5.0, CHALK], [600, 12, 0.42, 1.2, YELLOW], [1000, 40, 0.16, 4.0, CHALK], [1240, 33, 0.12, 0.75, YELLOW]];
const swimR = 745;
const th = (t, i) => (i ? Math.PI : 0) + Math.PI / 2 + 0.62 - (t - 45.5) * 0.125; // i = 1: the one that answers, across the sun
function orbitWhale(t, i) { const a = th(t, i), v = orbView(t), k = (i ? 590 : 500) / WL, yaw = Math.atan2(Math.cos(a), Math.sin(a)), px = Math.cos(a) * swimR, pz = Math.sin(a) * swimR; return (p) => { const q = rot(p, yaw, 0, i ? -0.1 : 0.25); return v([px + q[0] * k, q[1] * k, pz + q[2] * k]); }; }
const blend = (A, B, k) => (k <= 0 ? A : k >= 1 ? B : (p) => { const a = A(p), b = B(p); return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]; });
const part2 = (ps, r) => part(ps, 0, r);
function whaleChalk(w, color, a, r, sc, body) { // r: how much of each line is drawn
  if (r <= 0 || a <= 0) return; const c = (ps, cl = true) => { const q = segPts(ctl(ps, cl)); return cl ? [...q, q[0]] : q; };
  const erase = (ps) => { for (const x of [edge, core]) { x.save(); x.globalCompositeOperation = "destination-out"; x.globalAlpha = Math.min(1, r * a); x.beginPath(); ps.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.fill(); x.restore(); } };
  stroke(part2(c(w.farFin), r), 4 * sc, color, a * 0.6); for (const k of ["fluke", "fluke2", "dorsal"]) stroke(part2(c(w[k]), r), 5 * sc, color, a);
  const b = body ?? c(w.body); erase(b); fill(b, color, 0.07 * a * r); stroke(part2(b, r), 7 * sc, color, a);
  if (body) return; for (const p of w.pleats) stroke(part2(c(p, false), r), 3 * sc, color, a * 0.6); stroke(part2(c(w.mouth, false), r), 4 * sc, color, a);
  const f = c(w.nearFin); erase(f); fill(f, color, 0.1 * a * r); stroke(part2(f, r), 5.5 * sc, color, a); dot(w.eye[0], w.eye[1], 6 * sc * r, color, a);
}
const STARS2 = (() => { const r = rnd(41); return Array.from({ length: 640 }, () => [r() * W * 1.2 - W * 0.1, -4300 + r() * 3500, 1.9 + Math.pow(r(), 6) * 7.5, r() * TAU, r() < 0.14]); })();
const CON = [[[-820, -3270], [-720, -3330], [-640, -3280], [-540, -3310], [-520, -3230], [-620, -3205], [-640, -3280]], [[560, -3280], [650, -3340], [740, -3290], [840, -3330]], [[600, -2560], [690, -2500], [780, -2530], [830, -2450]]];
const LOGOT = 57.2, TAP = 60.6;
const lS = (t) => mix(4.9, 2.7, ramp(t, 61.6, 63)), lY = (t) => mix(CY, 330, ramp(t, 61.6, 63)), lA = (t) => 330 * (1 - ramp(t, 58.6, TAP));
const resample = (ps, n = N) => { const L = [0]; for (let i = 1; i < ps.length; i++) L.push(L[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1])); const T = L[L.length - 1]; let j = 0; return Array.from({ length: n }, (_, i) => { const d = (T * i) / (n - 1); while (j < ps.length - 2 && L[j + 1] < d) j++; const k = clamp((d - L[j]) / (L[j + 1] - L[j] || 1)); return [mix(ps[j][0], ps[j + 1][0], k), mix(ps[j][1], ps[j + 1][1], k)]; }); };
const nearest = (ps, q) => { let b = 0, m = 1e9; ps.forEach((p, i) => { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < m) { m = d; b = i; } }); return b; };
const area = (ps) => ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
const turnTo = (a, b) => { let q = b.slice(0, -1); if (area(a) * area(q) < 0) q.reverse(); const c = (l) => l.reduce((s, p) => [s[0] + p[0] / l.length, s[1] + p[1] / l.length], [0, 0]), ca = c(a), cb = c(q), k = nearest(q, [cb[0] + (a[0][0] - ca[0]), cb[1] + (a[0][1] - ca[1])]); q = [...q.slice(k), ...q.slice(0, k)]; return resample([...q, q[0]]); };
const GOLD = (() => { const r = rnd(500); return Array.from({ length: 260 }, (_, i) => { const p = logo([i % 2 ? [40.5, 23.35] : [59.5, 76.65]], CX, CY, 4.9)[0], a = r() * TAU, v = 20 + r() * r() * 330; return [p[0], p[1], Math.cos(a) * v, Math.sin(a) * v, 1 + r() * 2.6, 1.2 + r() * 2]; }); })();
const X3 = words("Until someone listened.", 440, 985, 0.68), X4 = words(L1s(), CX, 660, 1.02, 8, 23), X5 = words("so you can understand anything.", CX, 772, 1.02), X6 = words("Live Tutor", CX, 950, 0.78);
function L1s() { return "AI that understands you,"; }

function chalkWorld(t, text) {
  const oy = CY - camY(t), gone = ramp(t, 57, 58.6);
  for (const [x, y, r, p, yl] of STARS2) { const sy = oy + y; if (sy < -10 || sy > H + 10) continue; dot(x, sy, r, yl ? YELLOW : CHALK, (0.55 + 0.4 * Math.sin(t * 2.4 + p)) * ramp(t, 40.4, 42) * (1 - 0.72 * gone)); }
  // the drawn world, now only lines, stays below
  if (t < 46) for (const e of E) { if (e.z < 10 || e.soft || e.drift === undefined && e.fill === YELLOW && e.len < 90) continue; const [ox, oy2] = place(e, t), ps = e.pts; if (ox + ps[0][0] < -900 || ox + ps[0][0] > W + 900 || oy2 + ps[0][1] - 700 > H) continue; const q = ps.map((p) => [p[0] + ox, p[1] + oy2]); if (e.z > 12) for (const x of [edge, core]) { x.save(); x.globalCompositeOperation = "destination-out"; x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.fill(); x.restore(); } stroke([...q, q[0]], e.z < 14 ? 4 : 3.4, e.fill === YELLOW || e.fill === CLAY ? YELLOW : CHALK, e.z < 14 ? 0.55 : 0.85); }
  if (t < 44) for (let k = 0; k < 4; k++) { const cx = camX(t), y = oy + k * 46; if (y < H + 20) stroke(Array.from({ length: 80 }, (_, i) => [i * 25 - 20, y + surf(i * 25 + cx, t, k * 1.7) * (1 + k * 0.5)]), 5 - k * 0.8, CHALK, 0.8 - k * 0.17); }
  const splash = t - 38.75; if (splash > 0 && splash < 3) SPL.forEach(([vx, vy, r]) => { const x = CX - camX(t) + 3690 + vx * (splash + 0.32), y = oy + vy * splash + 420 * splash * splash; if (y < oy + 10) dot(x, y, r, CHALK, 1 - splash / 3); });
  CON.forEach((c, i) => { const o = ramp(t, 45.6 + i * 0.5, 47.6 + i * 0.5), q = c.map(([x, y]) => [CX + x, oy + y]); if (o > 0) { stroke(part2(resample(q, 90), o), 2.6, CHALK, 0.5 * (1 - gone)); q.forEach((p, j) => dot(p[0], p[1], 5.5 * clamp(o * q.length - j), CHALK, 1 - gone)); } });
  // sun and planets; what is behind the sun is drawn first
  const v = orbView(t), on = ramp(t, 43.4, 45.4), pl = [];
  if (on > 0 && gone < 1) {
    ORB.forEach(([R, r, sp, ph, c], i) => { const ps = Array.from({ length: 161 }, (_, j) => v([Math.cos(j / 160 * TAU + i) * R, 0, Math.sin(j / 160 * TAU + i) * R])), o = ramp(t, 43.6 + i * 0.32, 45.6 + i * 0.32); stroke(part2(ps, o), 3, CHALK, 0.42 * (1 - gone)); const a = ph + t * sp, q = v([Math.cos(a) * R, 0, Math.sin(a) * R]); pl.push({ z: q[2], draw: () => planet(q, r * q[3] * o * (1 - gone), i, c, t) }); });
    const s = v([0, 0, 0]), R = 74 * on * (1 - gone); pl.push({ z: 0, draw: () => { dot(s[0], s[1], R, YELLOW, 1); for (let i = 0; i < 18; i++) { const a = i * TAU / 18 + t * 0.1, l = i % 2 ? 1.42 : 1.68; stroke([[s[0] + Math.cos(a) * R * 1.24, s[1] + Math.sin(a) * R * 1.24], [s[0] + Math.cos(a) * R * l, s[1] + Math.sin(a) * R * l]], 5, YELLOW, on * (1 - gone)); } } });
  }
  // the whale, and the one that answers
  const k = ramp(t, 43.2, 46.4), wA = whaleShape(blend(worldView(t), orbitWhale(t, 0), k), PH(t));
  const A = { z: th(t, 0), draw: () => {} }, m = ramp(t, LOGOT, 59);
  const bodyOf = (w) => { const q = segPts(ctl(w.body, true)); return resample([...q, q[0]]); };
  if (t < 63 || true) {
    const second = ramp(t, 50.6, 53), flash = ramp(t, TAP, TAP + 1.4), col2 = flash > 0 ? mixColor(YELLOW, CHALK, flash) : YELLOW;
    if (m <= 0) {
      pl.push({ z: k < 1 ? 1e4 : Math.sin(th(t, 0)) * swimR, draw: () => { whaleChalk(wA, CHALK, 1, 1, 1); song(wA.nose, t, [46.6, 48.4, 54.6], CHALK, 1); } });
      if (second > 0) { const wB = whaleShape(orbitWhale(t, 1), PH(t) + 1.3); pl.push({ z: Math.sin(th(t, 1)) * swimR, draw: () => { whaleChalk(wB, YELLOW, 1, second, 0.85); song(wB.nose, t, [50.4, 53.2, 55.6], YELLOW, -1); } }); }
    }
    pl.sort((a, b) => a.z - b.z).forEach((p) => p.draw());
    if (m > 0) {
      const f = ramp(t, 58.8, 60.2), T0 = LOGOT; const sA = bodyOf(whaleShape(orbitWhale(T0, 0), PH(T0))), sB = bodyOf(whaleShape(orbitWhale(T0, 1), PH(T0) + 1.3)), d = lA(t), s = lS(t), y = lY(t);
      const swap = (h, x) => closed(logo(h, x, y, s)); // the white one came from the left half of the sign
      const a = morph(sA, turnTo(sA, swap(HALF_A, CX - d)), m), b = morph(sB, turnTo(sB, swap(HALF_B, CX + d)), m);
      const fade = 1 - ramp(t, LOGOT, LOGOT + 0.5); if (fade > 0) { const q = whaleShape(orbitWhale(T0, 0), PH(T0)), r = whaleShape(orbitWhale(T0, 1), PH(T0) + 1.3); for (const [w, c] of [[q, CHALK], [r, YELLOW]]) for (const p of [w.nearFin, w.fluke, w.fluke2, w.dorsal]) stroke(segPts(ctl(p, true)), 5, c, fade); }
      if (f > 0) { fill(a, CHALK, f); fill(b, col2, f); } stroke([...a, a[0]], 6.5, CHALK); stroke([...b, b[0]], 6.5, col2);
    }
  }
  const age = t - TAP; if (age > 0 && age < 3.4) for (const [x, y, vx, vy, r, life] of GOLD) { const q = age / life; if (q < 1) { const dr = ((1 - Math.exp(-age * 2.2)) / 2.2) * 1.6; dot(x + vx * dr, y + vy * dr + 16 * age * age, r, r > 1.8 ? YELLOW : CHALK, (1 - q) * 0.85); } }
  if (text) { write(X3, t, 51.8, 53.4, 6.4, 1 - ramp(t, 56.4, 57.2)); if (t > 62) { write(X4, t, 62.6, 64, 8.4); write(X5, t, 64, 65.4, 8.4); write(X6, t, 66, 67, 6.4, 0.95); } }
}
function planet(q, r, i, c, t) {
  if (r < 1) return; const [x, y] = q; for (const l of [edge, core]) { l.save(); l.globalCompositeOperation = "destination-out"; l.beginPath(); l.arc(x, y, r * 1.1, 0, TAU); l.fill(); l.restore(); }
  dot(x, y, r, c, i > 3 ? 0.62 : 1);
  if (i === 4) for (let k = -2; k <= 2; k++) { const w = Math.sqrt(1 - (k / 3) ** 2) * r; stroke([[x - w, y + (k * r) / 3], [x, y + (k * r) / 3 + r * 0.09], [x + w, y + (k * r) / 3]], 3.4, CHALK, 1); }
  if (i === 5) for (const m of [1.65, 1.95]) { const e = Array.from({ length: 50 }, (_, j) => { const a = -0.42 + (j / 49) * (Math.PI + 0.84), X = Math.cos(a) * r * m, Y = Math.sin(a) * r * m * 0.34; return [x + X * 0.97 + Y * 0.24, y - X * 0.24 + Y * 0.97]; }); stroke(e, 4, CHALK, 0.95); }
  if (i === 2) { const a = t * 1.9; dot(x + Math.cos(a) * r * 1.9, y + Math.sin(a) * r * 0.9, r * 0.27, CHALK, 0.9); }
}
function song(p, t, at, color, dir) { for (const s of at) for (let i = 0; i < 4; i++) { const k = (t - s - i * 0.28) / 2; if (k <= 0 || k >= 1) continue; const r = 20 + k * 250, m = dir > 0 ? -0.25 : Math.PI + 0.25; stroke(Array.from({ length: 24 }, (_, j) => { const a = m - 0.55 + (j / 23) * 1.1; return [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r]; }), 4.5, color, Math.sin(k * Math.PI) * 0.8); } }
const SPL = (() => { const r = rnd(71); return Array.from({ length: 150 }, () => { const a = -Math.PI / 2 + (r() - 0.5) * 1.5, v = 180 + r() * 620; return [Math.cos(a) * v, Math.sin(a) * v, 2 + r() * 7]; }); })();

// ---- the vector frame ----
function vector(ctx, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  for (const e of E) if (e.z >= 10 && t > 27) thing(ctx, e, t);
  seaBand(ctx, t, 0, "#8fc7b8", 0); seaBand(ctx, t, 150, "#62ab9b", 1); seaBand(ctx, t, 480, "#458f80", 2); seaBand(ctx, t, 860, "#357a6c", 3); seaBand(ctx, t, 1230, "#2b685b", 4);
  if (t < 33) for (const e of E) if (e.z < 3) thing(ctx, e, t);
  life(ctx, t); if (t < 33) for (const e of E) if (e.z >= 3 && e.z < 10) thing(ctx, e, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const k = ramp(t, 24.2, 27), v = blend(shotView(shot(Math.min(t, 27))), worldView(Math.max(t, 24)), k), w = whaleShape(v, PH(t));
  whaleVec(ctx, w, 1, 1, 1 - ramp(t, 22.6, 24.4), mix(1, 0.62, ramp(t, 24, 30)));
  if (t > 28) { // water in front of the whale
    ctx.globalAlpha = 0.5; seaBand(ctx, t, 34, "#7dbbab", 2.4); ctx.globalAlpha = 0.6; seaBand(ctx, t, 110, "#5da596", 4); ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const [s, x0] of [[30.75, 1440], [32.75, 2100], [38.75, 3690]]) { const a = t - s; if (a > 0 && a < 2) SPL.forEach(([vx, vy, r], i) => { const q = s > 38 ? 1 : 0.62, x = CX - camX(t) + x0 + vx * (a + 0.32) * q, y = CY - camY(t) + vy * a * q + 420 * a * a; if (y < CY - camY(t) + 20) { ctx.fillStyle = i % 3 ? "#ffffff" : "#8fc7b8"; ctx.beginPath(); ctx.arc(x, y, r * q * (1 - a / 2.4), 0, TAU); ctx.fill(); } }); }
  }
}
const tmp = layer();
const type = (ctx, txt, t, a, b, alpha) => { if (alpha <= 0 || t < a) return; const L = txt.total * clamp((t - a) / (b - a)); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = alpha; ctx.strokeStyle = "#eaf4f1"; ctx.lineWidth = 3.4; ctx.lineCap = ctx.lineJoin = "round"; for (const k of txt.strokes) if (L > k.at) { const p = part(k.pts, 0, (L - k.at) / k.len); ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); } ctx.globalAlpha = 1; };
const X1 = words("It sang its whole life.", CX, 940, 0.66), X2 = words("No one understood.", CX, 940, 0.66);
const wave = (ctx, x, y, r, c, a, w) => { if (r <= 0 || a <= 0) return; ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; };

window.renderFrame = (t, opts = {}) => {
  const text = opts.text !== false; out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = 1; out.globalCompositeOperation = "source-over";
  if (t < 22) {
    real(out, t);
    const v = shotView(shot(t)), w = whaleShape(v, PH(t)), [ex, ey] = w.eye;
    if (t > HEARD) {
      const r1 = 2300 * Math.pow(clamp((t - HEARD) / 2.6), 1.7), r2 = 2300 * Math.pow(clamp((t - HEARD - 1.5) / 2.4), 1.8);
      out.save(); out.beginPath(); out.arc(ex, ey, r1, 0, TAU); out.clip(); out.fillStyle = "rgba(20,46,40,.82)"; out.fillRect(0, 0, W, H); out.strokeStyle = "rgba(238,243,239,.09)"; out.lineWidth = 1; out.beginPath(); for (let x = CX % 60; x < W; x += 60) { out.moveTo(x, 0); out.lineTo(x, H); } for (let y = 0; y < H; y += 60) { out.moveTo(0, y); out.lineTo(W, y); } out.stroke(); whaleVec(out, w, ramp(t, HEARD + 0.1, HEARD + 2.1), 0, 1); out.restore();
      if (r2 > 0) { vector(tmp, t); out.save(); out.beginPath(); out.arc(ex, ey, r2, 0, TAU); out.clip(); out.drawImage(tmp.canvas, 0, 0); out.restore(); wave(out, ex, ey, r2, YELLOW, 0.9, 5); }
      wave(out, ex, ey, r1, YELLOW, 1, 4); wave(out, ex, ey, r1 * 0.9, YELLOW, 0.35, 2); wave(out, ex, ey, r1 * 1.05, YELLOW, 0.25, 2);
    }
    // the listener: one small warm point
    const c = ramp(t, 15.6, 17.9), lx = mix(1980, ex + 26, c), ly = mix(250, ey - 6, c) + Math.sin(t * 2.2) * 18 * (1 - c), la = ramp(t, 15.6, 16.4) * (1 - ramp(t, 18, 18.8));
    if (la > 0) { out.setTransform(1, 0, 0, 1, 0, 0); out.globalCompositeOperation = "lighter"; const g = out.createRadialGradient(lx, ly, 0, lx, ly, 90); g.addColorStop(0, `rgba(242,201,76,${0.6 * la})`); g.addColorStop(1, "rgba(242,201,76,0)"); out.fillStyle = g; out.fillRect(lx - 90, ly - 90, 180, 180); out.globalCompositeOperation = "source-over"; out.globalAlpha = la; out.fillStyle = "#ffe9a8"; out.beginPath(); out.arc(lx, ly, 6.5, 0, TAU); out.fill(); out.globalAlpha = 1; }
    if (text) { type(out, X1, t, 5, 6.8, 0.92 * (1 - ramp(t, 8.1, 8.8))); type(out, X2, t, 14, 15.4, 0.92 * (1 - ramp(t, 17, 17.8))); }
    const cut = Math.max(1 - ramp(t, 0.3, 3), 0.9 * (1 - Math.abs(clamp((t - 9) / 0.14, -1, 1))), 0.9 * (1 - Math.abs(clamp((t - 13.2) / 0.14, -1, 1)))); if (cut > 0) { out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = `rgba(0,3,6,${cut})`; out.fillRect(0, 0, W, H); }
  } else {
    if (t < 42.5) vector(out, t);
    if (t > CHALKT) {
      const r = 2500 * Math.pow(clamp((t - CHALKT) / 2.4), 1.7), dst = t < 42.5 ? tmp : out, px = CX - camX(t) + wx(t), py = CY - camY(t) + wy(t);
      chalkOn(dst, () => chalkWorld(t, text), keys(t, [[44, 0.35], [48, 0.6], [60.55, 0.45], [60.65, 1], [62, 0.35]]), 1.1, (camX(t) - 3950) * -0.1, clamp((-camY(t) - 640) * 0.04, 0, 140) - 70);
      dst.setTransform(1, 0, 0, 1, 0, 0); const g = dst.createRadialGradient(CX, CY, 500, CX, CY, 1300); g.addColorStop(0, "rgba(6,14,12,0)"); g.addColorStop(1, "rgba(6,14,12,.55)"); dst.fillStyle = g; dst.fillRect(0, 0, W, H);
      if (dst === tmp) { out.setTransform(1, 0, 0, 1, 0, 0); out.save(); out.beginPath(); out.arc(px, py, r, 0, TAU); out.clip(); out.drawImage(tmp.canvas, 0, 0); out.restore(); wave(out, px, py, r, CHALK, 0.9, 9); }
    }
    const b = ramp(t, 70.6, 71.9); if (b > 0) { out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = `rgba(0,0,0,${b})`; out.fillRect(0, 0, W, H); }
  }
};
