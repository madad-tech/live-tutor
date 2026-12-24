// Vector drawing shared by the films: smooth paths from points, their nodes and handles, simple shapes, type, planets.
const INK = "#1f3a33", PAPER = "#f7f3ea", CLAY = "#d9774f";
const film = (() => { const r = rnd(5), x = layer(512, 512), im = x.createImageData(512, 512); for (let i = 0; i < 512 * 512; i++) { const v = r() * 255; im.data.set([v, v, v, 17], i * 4); } x.putImageData(im, 0, 0); return x.canvas; })();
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
const circle = (x, y, r) => { const c = r * 0.5523; return `M${x - r} ${y}C${x - r} ${y - c} ${x - c} ${y - r} ${x} ${y - r}C${x + c} ${y - r} ${x + r} ${y - c} ${x + r} ${y}C${x + r} ${y + c} ${x + c} ${y + r} ${x} ${y + r}C${x - c} ${y + r} ${x - r} ${y + c} ${x - r} ${y}Z`; };
const poly = (...p) => "M" + p.map((q) => q.join(" ")).join("L") + "Z";
const box4 = (x, y, w, h) => poly([x, y], [x + w, y], [x + w, y + h], [x, y + h]);
const part2 = (ps, r) => part(ps, 0, r);
const resample = (ps, n = N) => { const L = [0]; for (let i = 1; i < ps.length; i++) L.push(L[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1])); const T = L[L.length - 1]; let j = 0; return Array.from({ length: n }, (_, i) => { const d = (T * i) / (n - 1); while (j < ps.length - 2 && L[j + 1] < d) j++; const k = clamp((d - L[j]) / (L[j + 1] - L[j] || 1)); return [mix(ps[j][0], ps[j + 1][0], k), mix(ps[j][1], ps[j + 1][1], k)]; }); };
const nearest = (ps, q) => { let b = 0, m = 1e9; ps.forEach((p, i) => { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < m) { m = d; b = i; } }); return b; };
const area = (ps) => ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
const turnTo = (a, b) => { let q = b.slice(0, -1); if (area(a) * area(q) < 0) q.reverse(); const c = (l) => l.reduce((s, p) => [s[0] + p[0] / l.length, s[1] + p[1] / l.length], [0, 0]), ca = c(a), cb = c(q), k = nearest(q, [cb[0] + (a[0][0] - ca[0]), cb[1] + (a[0][1] - ca[1])]); q = [...q.slice(k), ...q.slice(0, k)]; return resample([...q, q[0]]); };
function planet(q, r, i, c, t) {
  if (r < 1) return; const [x, y] = q; for (const l of [edge, core]) { l.save(); l.globalCompositeOperation = "destination-out"; l.beginPath(); l.arc(x, y, r * 1.1, 0, TAU); l.fill(); l.restore(); }
  dot(x, y, r, c, i > 3 ? 0.62 : 1);
  if (i === 4) for (let k = -2; k <= 2; k++) { const w = Math.sqrt(1 - (k / 3) ** 2) * r; stroke([[x - w, y + (k * r) / 3], [x, y + (k * r) / 3 + r * 0.09], [x + w, y + (k * r) / 3]], 3.4, CHALK, 1); }
  if (i === 5) for (const m of [1.65, 1.95]) { const e = Array.from({ length: 50 }, (_, j) => { const a = -0.42 + (j / 49) * (Math.PI + 0.84), X = Math.cos(a) * r * m, Y = Math.sin(a) * r * m * 0.34; return [x + X * 0.97 + Y * 0.24, y - X * 0.24 + Y * 0.97]; }); stroke(e, 4, CHALK, 0.95); }
  if (i === 2) { const a = t * 1.9; dot(x + Math.cos(a) * r * 1.9, y + Math.sin(a) * r * 0.9, r * 0.27, CHALK, 0.9); }
}
const tmp = layer();
const type = (ctx, txt, t, a, b, alpha) => { if (alpha <= 0 || t < a) return; const L = txt.total * clamp((t - a) / (b - a)); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = alpha; ctx.strokeStyle = "#eaf4f1"; ctx.lineWidth = 3.4; ctx.lineCap = ctx.lineJoin = "round"; for (const k of txt.strokes) if (L > k.at) { const p = part(k.pts, 0, (L - k.at) / k.len); ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); } ctx.globalAlpha = 1; };
const wave = (ctx, x, y, r, c, a, w) => { if (r <= 0 || a <= 0) return; ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; };
