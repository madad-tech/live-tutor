// The bee in its three materials, the meadow behind the real one, and the honeycomb made of the logo's own shape.
const buzz = (t, k) => [Math.sin(t * 13.1 + k) * 0.6 + Math.sin(t * 7.7 + k * 2) * 0.4, Math.sin(t * 11.3 + k * 3) * 0.5 + Math.sin(t * 5.9 + k) * 0.5];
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
const flap = (t) => 0.75 + 0.5 * Math.sin(t * 34);
function beeVec(ctx, w, wire, col, pts, sc = 1, far = 0) {
  const cl = (ps) => ctl(ps, true), pa = (ps) => toPath(cl(ps), true), ln = (ps) => toPath(ctl(ps, false)); ctx.lineCap = ctx.lineJoin = "round";
  const wing = (q, a) => { ctx.globalAlpha = a * col; ctx.fillStyle = "#ffffff"; ctx.fill(pa(q)); ctx.globalAlpha = col; ctx.strokeStyle = "#5a9480"; ctx.lineWidth = 3 * sc; ctx.stroke(pa(q)); };
  if (col > 0) {
    ctx.globalAlpha = col; ctx.strokeStyle = "#3d2c17"; ctx.lineWidth = 8 * sc; for (const l of w.farLegs) ctx.stroke(ln(l)); wing(w.wings[0], 0.55); wing(w.wings[1], 0.55);
    ctx.globalAlpha = col; ctx.fillStyle = YELLOW; const ab = pa(w.abdomen); ctx.fill(ab); ctx.save(); ctx.clip(ab); ctx.fillStyle = INK; for (const s of w.stripes) { const p = new Path2D(); s.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); ctx.fill(p); } ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 9.5 * sc; for (const l of w.legs) ctx.stroke(ln(l)); ctx.fillStyle = CLAY; ctx.fill(pa(w.thorax)); ctx.lineWidth = 6.5 * sc; for (const l of w.ants) ctx.stroke(ln(l)); ctx.fillStyle = INK; ctx.fill(pa(w.head)); ctx.fillStyle = "#3f7565"; ctx.fill(pa(w.eye)); if (w.eye2) ctx.fill(pa(w.eye2)); else { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(w.shine[0], w.shine[1], 7.5 * sc, 0, TAU); ctx.fill(); } wing(w.wings[2], 0.72); wing(w.wings[3], 0.72);
  }
  if (wire > 0 && pts > 0.01) {
    const draw = (sg, c, lw, close) => { const L = plen(segPts(sg)) * 1.03; ctx.globalAlpha = pts; ctx.strokeStyle = c; ctx.lineWidth = lw * sc; ctx.setLineDash([L * wire, L]); ctx.stroke(toPath(sg, close)); };
    for (const q of [...w.wings]) draw(cl(q), "#cfe6da", 2.2, true); for (const q of [w.abdomen, w.thorax, w.head, w.eye]) draw(cl(q), PAPER, 3, true); for (const q of w.stripes) draw(q.slice(0, 13).map((p, i, a) => [p, p, a[Math.min(12, i + 1)], a[Math.min(12, i + 1)]]), "#cfe6da", 2, false); for (const q of [...w.legs, ...w.ants]) draw(ctl(q, false), PAPER, 2.6, false); ctx.setLineDash([]);
    for (const q of [w.abdomen, w.thorax, w.head, w.wings[3]]) anchors(ctx, cl(q), pts, wire, sc);
  }
  ctx.globalAlpha = 1;
}
const dash = (ctx, ps, c, w, on, off, a = 1) => { ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.setLineDash(on ? [on, off] : []); ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
const blend = (A, B, k) => (k <= 0 ? A : k >= 1 ? B : (p) => { const a = A(p), b = B(p); return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]; });
const beeSpan = (v) => { const a = v([-2.4, 0, 0]), b = v([2.4, 0, 0]); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
function beeChalk(w, color, sc, r = 1) {
  const c = (ps) => { const q = segPts(ctl(ps, true), 5); return [...q, q[0]]; }, l = (ps) => segPts(ctl(ps, false), 5), S = (ps, wd, a = 1) => stroke(part2(ps, r), wd * sc, color, a);
  const erase = (ps) => { for (const x of [edge, core]) { x.save(); x.globalCompositeOperation = "destination-out"; x.globalAlpha = r; x.beginPath(); ps.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.fill(); x.restore(); } };
  for (const q of w.farLegs) S(l(q), 4, 0.6); for (const q of w.wings.slice(0, 2)) S(c(q), 3.6, 0.6); const ab = c(w.abdomen); erase(ab); for (const q of w.stripes) { fill(q, color, 0.85 * r); } S(ab, 6); for (const q of w.legs) S(l(q), 5); const th = c(w.thorax); erase(th); fill(th, color, 0.14 * r); S(th, 6); for (const q of w.ants) S(l(q), 4.4); const hd = c(w.head); erase(hd); S(hd, 6); fill(c(w.eye), color, 0.9 * r); for (const q of w.wings.slice(2)) { const p = c(q); fill(p, color, 0.13 * r); S(p, 4.6); }
}
const CELL = [[12.1, 33.6], [69.2, 12.9], [93.9, 34.2], [87.9, 66.4], [30.8, 87.1], [6.1, 65.8]], TA = [81.8, 0.6], TB = [63.1, -52.9]; // the logo's own outline tiles the plane like a honeycomb
const COMB = (() => { const l = []; for (let a = -6; a <= 6; a++) for (let b = -5; b <= 5; b++) { const x = a * TA[0] + b * TB[0], y = a * TA[1] + b * TB[1]; if ((a || b) && Math.abs(x) < 235 && Math.abs(y) < 150) l.push([x, y, Math.hypot(x, y)]); } return l; })();
const shade = (ctx, a) => { if (a <= 0) return; ctx.setTransform(1, 0, 0, 1, 0, 0); const g = ctx.createLinearGradient(0, 780, 0, H); g.addColorStop(0, "rgba(16,26,6,0)"); g.addColorStop(1, `rgba(16,26,6,${0.72 * a})`); ctx.fillStyle = g; ctx.fillRect(0, 780, W, 300); };
