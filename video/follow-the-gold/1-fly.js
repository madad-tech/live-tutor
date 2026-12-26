// 1. She flies (a real shot), and is drawn over it: her outline, her colours, then the air around her. 2. The air she moves, computed (air.py).
{
  // The real shot (ai/01-fly.mp4) ends with her back at REAL, tilted a little more and 1.364 times as large as the drawn bee: the drawing starts like that, then moves back.
  const POSE = { fov: 0.5, x: 1.16, y: 0.72, z: -18.1, yaw: -0.16, roll: 0.06, pitch: 0.04 }, BACK = [1210, 438.7], REAL = { at: [1060, 480], z: 1.364, tilt: 0.15 };
  // the same pose, moved so that her back is at x, y on the screen
  window.SHE = { pose: POSE, at: BACK }; window.aim = (p, x, y) => { for (let i = 0; i < 4; i++) { const q = viewB(p)(BODY.thorax.c), u = 540 / Math.tan(p.fov / 2) / -q[2]; p = { ...p, x: p.x + (x - q[0]) / u, y: p.y - (y - q[1]) / u }; } return p; };
  const asReal = (t) => 1 - ease(seg(t, 4.9, 6.9)), pose = (t) => aim({ ...POSE, pitch: POSE.pitch + REAL.tilt * asReal(t) }, ...BACK);
  // ---- she is drawn over herself ----
  // the real legs, feelers and wings on the screen, measured on the shot; the drawn ones start there, and take their own way when the air is drawn
  const toB = ([x, y]) => [(x - REAL.at[0]) / REAL.z + BACK[0], (y - REAL.at[1]) / REAL.z + BACK[1]], smooth = (ps, n, close) => resample(segPts(ctl(close ? ps : ps, close)).concat([close ? ps[0] : ps[ps.length - 1]]), close ? n + 1 : n).slice(0, n).map(toB);
  // front, middle and hind leg, then the two feelers, second by second; the shot goes back the same way after 3.97 (takes/fit.py)
  const LIMBS = [
    [3.4, [[[1190, 570], [1250, 605], [1273, 660], [1280, 710], [1290, 760]], [[1035, 595], [1060, 635], [1105, 700], [1130, 755], [1155, 795], [1180, 855]], [[965, 625], [910, 622], [855, 612], [838, 690], [840, 785], [855, 890], [855, 930], [832, 985]], [[1298, 498], [1360, 458], [1420, 480], [1490, 525]], [[1298, 500], [1350, 466], [1410, 495], [1480, 545]]]],
    [3.55, [[[1190, 570], [1250, 605], [1273, 660], [1280, 710], [1290, 760]], [[1035, 595], [1065, 645], [1105, 710], [1135, 770], [1160, 800], [1182, 855]], [[965, 625], [910, 622], [855, 612], [838, 690], [840, 785], [855, 890], [855, 930], [832, 985]], [[1296, 498], [1357, 454], [1430, 470], [1494, 503]], [[1296, 500], [1350, 462], [1412, 485], [1476, 520]]]],
    [3.7, [[[1160, 505], [1190, 525], [1230, 590], [1265, 635], [1280, 700]], [[1020, 565], [1040, 615], [1065, 685], [1090, 750], [1115, 795], [1142, 835]], [[960, 626], [905, 615], [850, 600], [830, 690], [835, 785], [845, 890], [838, 925], [805, 985]], [[1296, 498], [1350, 445], [1420, 445], [1486, 465]], [[1296, 500], [1346, 452], [1410, 462], [1480, 488]]]],
    [3.8, [[[1150, 570], [1220, 580], [1270, 650], [1330, 710], [1375, 715]], [[1005, 545], [1030, 605], [1055, 670], [1085, 750], [1105, 785], [1112, 830]], [[960, 628], [907, 616], [855, 600], [830, 700], [825, 785], [835, 890], [822, 930], [785, 985]], [[1300, 495], [1355, 442], [1430, 443], [1500, 470]], [[1300, 497], [1350, 448], [1420, 450], [1472, 480]]]],
    [3.9, [[[1135, 570], [1195, 580], [1220, 660], [1250, 735], [1295, 785]], [[995, 540], [1012, 595], [1032, 655], [1060, 745], [1075, 775], [1080, 835]], [[955, 625], [905, 612], [855, 592], [820, 690], [815, 770], [815, 885], [795, 930], [762, 970]], [[1300, 495], [1350, 443], [1420, 440], [1502, 465]], [[1300, 497], [1348, 450], [1420, 446], [1498, 468]]]],
    [3.97, [[[1135, 570], [1190, 575], [1215, 665], [1235, 735], [1270, 785]], [[990, 540], [1010, 600], [1032, 660], [1062, 745], [1072, 785], [1070, 835]], [[950, 625], [905, 610], [858, 590], [825, 690], [818, 770], [815, 885], [795, 930], [755, 968]], [[1300, 495], [1350, 445], [1420, 446], [1502, 474]], [[1300, 497], [1348, 451], [1420, 452], [1498, 478]]]],
  ], limbs = (t) => { const u = clamp(t > 3.97 ? 7.94 - t : t, 3.4, 3.969), i = LIMBS.findIndex((l, n) => n && u < l[0]), [a, A] = LIMBS[i - 1], [b, B] = LIMBS[i], k = (u - a) / (b - a); return A.map((l, m) => l.map(([x, y], n) => [mix(x, B[m][n][0], k), mix(y, B[m][n][1], k)])); };
  const FORE = [[962, 388], [892, 318], [776, 241], [661, 202], [584, 215], [591, 267], [642, 343], [720, 392], [840, 402], [930, 402]], HIND = [[962, 402], [840, 396], [735, 372], [676, 384], [699, 420], [757, 452], [853, 428], [930, 414]], FARF = [[965, 380], [905, 290], [810, 200], [705, 152], [640, 165], [668, 232], [760, 306], [880, 368]], FARH = [[962, 392], [870, 340], [760, 290], [700, 300], [745, 350], [850, 392]];
  const likeReal = (t) => 1 - ease(seg(t, 4.25, 4.8)), to = (A, B, k) => A.map((p, i) => [mix(p[0], B[i][0], k), mix(p[1], B[i][1], k)]); // from A to B
  const turned = (ps, like) => { const n = ps.length, d = (q) => q.reduce((m, p, i) => m + Math.hypot(p[0] - like[i][0], p[1] - like[i][1]), 0); let best = null; for (const q of [ps, [...ps].reverse()]) for (let i = 0; i < n; i++) { const c = [...q.slice(i), ...q.slice(0, i)], e = d(c); if (!best || e < best[0]) best = [e, c]; } return best[1]; }; // the same shape, starting where the other one starts
  let WINGS = null; window.she1 = (t) => {
    const w = beeShape(viewB(pose(t)), t, { phi: 0.9 }), k = likeReal(t); w.wings = wings(t); if (k <= 0) return w; WINGS ??= [FARH, FARF, HIND, FORE].map((q, i) => turned(smooth(q, 12, true), wings(4.6)[i]));
    w.wings = w.wings.map((q, i) => to(q, WINGS[i], k)); const real = limbs(t), near = (l) => l.map((q) => q[0][0]), order = near(w.legs).map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]); order.forEach(([, i], j) => { w.legs[i] = to(w.legs[i], smooth(real[j], w.legs[i].length, false), k); w.farLegs[i] = to(w.farLegs[i], smooth(real[j], w.farLegs[i].length, false).map(([x, y]) => [x + 8, y - 10]), k); }); w.ants = w.ants.map((q, i) => to(q, smooth(real[3 + i], q.length, false), k)); return w;
  };
  // one part after the other: outline with its points, then colour. Ends as beeVec draws her with all her lines
  const A1 = 2.95, PARTS = { abdomen: 0, stripes: 0.26, thorax: 0.3, head: 0.5, eye: 0.62, ants: 0.68, legs: 0.42, wings: 0.72 };
  function drawHer(ctx, w, t, sc) {
    const cl = (q) => ctl(q, true), pa = (q) => toPath(cl(q), true), K = (n, i = 0, step = 0) => seg(t, A1 + PARTS[n] + i * step, A1 + PARTS[n] + i * step + 0.62), col = (k) => ease((k - 0.52) / 0.48), out = (k) => ease(k / 0.62);
    const paint = (k, path, c, a = 1) => { if (col(k) <= 0) return; ctx.globalAlpha = col(k) * a; ctx.fillStyle = c; ctx.fill(path); }, line = (k, path, c, lw) => { if (col(k) <= 0) return; ctx.globalAlpha = col(k); ctx.strokeStyle = c; ctx.lineWidth = lw * sc; ctx.stroke(path); }, wing = (i, k, a) => { const p = pa(w.wings[i]); paint(k, p, "#ffffff", a); line(k, p, "#5a9480", 3); };
    ctx.lineCap = ctx.lineJoin = "round"; const kw = (i) => K("wings", 3 - i, 0.07), kl = (i) => K("legs", i, 0.1);
    w.farLegs.forEach((l, i) => line(kl(i), toPath(ctl(l, false)), "#3d2c17", 8)); wing(0, kw(0), 0.55); wing(1, kw(1), 0.55); const ab = pa(w.abdomen); paint(K("abdomen"), ab, YELLOW); ctx.save(); ctx.clip(ab); w.stripes.forEach((s, i) => { const p = new Path2D(); s.forEach((q, j) => (j ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); paint(K("stripes", i, 0.1), p, INK); }); ctx.restore();
    w.legs.forEach((l, i) => line(kl(i), toPath(ctl(l, false)), INK, 9.5)); paint(K("thorax"), pa(w.thorax), CLAY); w.ants.forEach((l) => line(K("ants"), toPath(ctl(l, false)), INK, 6.5)); paint(K("head"), pa(w.head), INK); paint(K("eye"), pa(w.eye), "#3f7565"); if (w.eye2) paint(K("eye"), pa(w.eye2), "#3f7565"); else { ctx.globalAlpha = col(K("eye")); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(w.shine[0], w.shine[1], 7.5 * sc, 0, TAU); ctx.fill(); } wing(2, kw(2), 0.72); wing(3, kw(3), 0.72);
    const pen = (k, sg, c, lw, close) => { const o = out(k); if (o <= 0) return; const L = plen(segPts(sg)) * 1.03; ctx.globalAlpha = 0.95; ctx.strokeStyle = c; ctx.lineWidth = lw * sc; ctx.setLineDash([L * o, L]); ctx.stroke(toPath(sg, close)); ctx.setLineDash([]); }, pts = (k, sg) => { if (k > 0) anchors(ctx, sg, 0.95, out(k), sc); };
    const M = mix(1.7, 1, ease(seg(t, 4, 4.6))); w.wings.forEach((q, i) => pen(kw(i), cl(q), "#eef7f1", 2.2 * M, true)); for (const n of ["abdomen", "thorax", "head", "eye"]) pen(K(n), cl(w[n]), PAPER, 3 * M, true); w.stripes.forEach((q, i) => pen(K("stripes", i, 0.1), q.slice(0, 13).map((p, j, a) => [p, p, a[Math.min(12, j + 1)], a[Math.min(12, j + 1)]]), "#cfe6da", 2 * M, false)); w.legs.forEach((q, i) => pen(kl(i), ctl(q, false), PAPER, 2.6 * M, false)); w.ants.forEach((q) => pen(K("ants"), ctl(q, false), PAPER, 2.6 * M, false));
    for (const n of ["abdomen", "thorax", "head"]) pts(K(n), cl(w[n])); pts(kw(3), cl(w.wings[3])); ctx.globalAlpha = 1;
  }
  // the air is painted in behind her in broad strokes, each after its own thin line, the way the air goes past her
  const BANDS = Array.from({ length: 10 }, (_, i) => ({ y: 28 + i * 114, at: 4.0 + Math.abs(i - 4.1) * 0.045 + (i % 2) * 0.05, s: i * 1.9 })), bandPts = (b, k, dy = 0, n = Math.max(2, Math.ceil(44 * k))) => Array.from({ length: n }, (_, i) => { const x = 2060 - 2200 * k * (i / (n - 1)); return [x, b.y + dy + Math.sin(x * 0.0024 + b.s) * 24 + Math.sin(x * 0.0061 + b.s) * 7]; });
  SC["01-fly"] = {
    pic(ctx, t) { airPic(ctx, t); },
    over(ctx, t) {
      const c = 1 - ramp(t, 0, 0.5); if (c > 0) { ctx.fillStyle = `rgba(8,12,2,${c})`; ctx.fillRect(0, 0, W, H); } if (t < A1) return;
      if (t > 3.8) {
        ctx.lineCap = "round"; BANDS.forEach((b) => { for (const [j, dy] of [[0, -30], [1, 8], [2, 42]]) { const k = ease(seg(t, b.at - 0.2 + j * 0.03, b.at + 0.4 + j * 0.03)); if (k > 0.01) { ctx.strokeStyle = CHALK; ctx.globalAlpha = 0.8; ctx.lineWidth = 3; ctx.stroke(toPath(ctl(bandPts(b, k, dy), false))); } } }); ctx.globalAlpha = 1;
        const m = tmpM; reset(m); m.clearRect(0, 0, W, H); m.lineCap = "round"; m.lineJoin = "round"; m.strokeStyle = "#000"; m.lineWidth = 158; m.filter = "blur(3px)"; for (const b of BANDS) { const k = ease(seg(t, b.at, b.at + 0.66)); if (k > 0.005) m.stroke(toPath(ctl(bandPts(b, k), false))); } m.filter = "none";
        airPic(tmpB, t, { bee: false }); reset(tmpB); tmpB.globalCompositeOperation = "destination-in"; tmpB.drawImage(m.canvas, 0, 0); reset(tmpB); reset(ctx); ctx.drawImage(tmpB.canvas, 0, 0);
      }
      const q = camA(t); ctx.setTransform(q.z, 0, 0, q.z, CX - q.x * q.z, CY - q.y * q.z); drawHer(ctx, she1(t), t, 0.55); reset(ctx);
    },
  };

  // ---- the air ----
  const raw = (s, T) => { const r = atob(s), u = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return new T(u.buffer); };
  const LN = raw(AIR.lines, Int16Array), MO = raw(AIR.motes, Int16Array), AT = [0]; AIR.parts.forEach((p) => AT.push(AT[AT.length - 1] + p.reduce((a, b) => a + b, 0))); AIR.lines = AIR.motes = null;
  const SPIN = AIR.spin.map((s) => { const i = new Image(); i.src = "data:image/webp;base64," + s; return i; }); window.ready = Promise.all(SPIN.map((i) => i.decode()));
  const SMOKE = ["#6f978a", "#a3c6b9", "#dcebe4", "#ffe6a0"], T0 = 3.9;
  window.airWings = wings; function wings(t) { // two on each side, from the shoulder to the section the simulation moved
    const k = clamp((t - T0) * 30, 0, AIR.n - 1.001), i = Math.floor(k), f = k - i, a = AIR.wing[i], b = AIR.wing[i + 1], [x, y, q] = [0, 1, 2].map((j) => mix(a[j], b[j], f)), one = (R, dx, dy, s, c) => {
      const C = [x + dx, y + dy], D = [C[0] - R[0], C[1] - R[1]], E = [Math.cos(q) * 73 * c, Math.sin(q) * 73 * c], P = (u, v) => [R[0] + D[0] * u * s + E[0] * v, R[1] + D[1] * u * s + E[1] * v];
      return [P(0, 0.06), P(0.35, 0.42), P(0.8, 0.86), P(1.15, 0.92), P(1.42, 0.6), P(1.52, 0.1), P(1.45, -0.4), P(1.2, -0.85), P(0.85, -0.98), P(0.45, -0.6), P(0.12, -0.2), P(0, -0.06)]; };
    const N1 = [1208, 392], N2 = [1176, 398]; return [one([1182, 398], -34, 16, 0.8, 0.62), one([1200, 392], -14, -14, 0.96, 0.9), one(N2, -30, 26, 0.84, 0.7), one(N1, 0, 0, 1, 1)];
  }
  const camA = (t) => { const r = asReal(t); return { z: mix(1, REAL.z, r), x: mix(CX, BACK[0] - (REAL.at[0] - CX) / REAL.z, r), y: mix(CY, BACK[1] - (REAL.at[1] - CY) / REAL.z, r) }; };
  // o.bee false: without her; o.bare: only the lines, without the dark ground; o.dx: moved to the side
  window.airPic = (ctx, t, o = {}) => {
    const c = camA(t), k = clamp(Math.round((t - T0) * 30), 0, AIR.n - 1); reset(ctx); if (!o.bare) { ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, W, H); } ctx.setTransform(c.z, 0, 0, c.z, CX - c.x * c.z + (o.dx ?? 0), CY - c.y * c.z); ctx.imageSmoothingQuality = "high"; ctx.globalAlpha = 0.85; ctx.drawImage(SPIN[k], 0, 0, W, H); ctx.globalAlpha = 1; ctx.lineCap = ctx.lineJoin = "round";
    const P = SMOKE.map(() => new Path2D()); let at = AT[k]; for (const n of AIR.parts[k]) { let pen = -1; for (let i = 0; i < n - 1; i++) { const a = (at + i) * 3, q = Math.min(3, LN[a + 2] >> 5); if (q !== pen) P[q].moveTo(LN[a] / 8, LN[a + 1] / 8); P[q].lineTo(LN[a + 3] / 8, LN[a + 4] / 8); pen = q; } at += n; }
    P.forEach((p, i) => { ctx.strokeStyle = SMOKE[i]; ctx.lineWidth = [1.5, 1.7, 1.9, 2.1][i] / Math.sqrt(c.z); ctx.stroke(p); }); ctx.fillStyle = GOLD; ctx.beginPath(); for (let i = 0; i < AIR.nm; i++) { const a = (k * AIR.nm + i) * 2, x = MO[a] / 4, y = MO[a + 1] / 4, r = 2 + (i % 5) * 0.55; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); } ctx.fill();
    if (o.bee !== false) beeVec(ctx, she1(t), 1, 1, mix(0.95, 0.4, ramp(t, 5, 6.2)), 0.55);
  };
  SC["02-air"] = { pic: airPic };

  // ---- a flower's seeds: each one is turned 137.5 degrees from the last ----
  const NS = 620, GA = 2.399963;
  window.floret = (i, count, R) => { const age = count - i, r = R * Math.sqrt(age / NS), a = i * GA; return [Math.cos(a) * r, Math.sin(a) * r, age]; };
  // the flower of the whole film, seen from the front
  const HUM = { p1: GOLD, p2: "#dfa52c", vein: "#cf9320", disc: "#5a3214", in: ["#a5b04a", "#d9a23a", "#8f5a22", "#b97b2a"], sep: "#5a9480" }, UV = { p1: "#e9e2ff", p2: "#b7a4f5", vein: "#9f8be8", disc: "#12071f", in: ["#2a1150", "#3a1a6b", "#24103f", "#4a2687"], sep: "#4a5578", core: "#2d0f52" };
  // o.draw: it is being drawn: { petal: (how far round, 0 to 1) => 0 to 2, seeds: 0 to 1, disc: 0 to 2 }: first the outline with its points, then the colour
  window.sunflower = (ctx, x, y, R, o = {}) => {
    const P = o.uv ? UV : HUM, D = o.draw, open = o.open ?? 1, count = o.count ?? NS, z = R / 250; ctx.save(); ctx.translate(x, y); ctx.rotate(o.spin ?? 0); ctx.lineJoin = ctx.lineCap = "round";
    if (open > 0) for (const [n, L, wd, c, off, late] of [[21, 1.5, 0.21, P.p2, 0.5, 0], [21, 1.38, 0.23, P.p1, 0, 0.25]]) for (let i = 0; i < n; i++) {
      const k = backOut(seg(open, late * 0.6 + (i / n) * 0.35, late * 0.6 + (i / n) * 0.35 + 0.45)); if (k <= 0.01) continue; const a = ((i + off) / n) * TAU + Math.sin(i * 5.3) * 0.04, l = R * (0.86 + (L - 0.86 + 0.05 * Math.sin(i * 3.7)) * k * 1.28), w = R * wd * Math.min(1, k); ctx.save(); ctx.rotate(a);
      const p = new Path2D(`M${R * 0.8} ${-w * 0.35}C${R * 1.05} ${-w} ${l * 0.86} ${-w * 0.95} ${l} 0C${l * 0.86} ${w * 0.95} ${R * 1.05} ${w} ${R * 0.8} ${w * 0.35}Z`); const dk = D ? D.petal(((i + off) / n) % 1) : 2; if (dk <= 0) { ctx.restore(); continue; } const da = D ? ease((dk - 0.4) / 0.6) : 1; ctx.globalAlpha = da; ctx.fillStyle = c; ctx.fill(p); if (P.core) { ctx.save(); ctx.clip(p); disc(ctx, 0, 0, R * 1.32, P.core); ctx.restore(); } ctx.strokeStyle = P.vein; ctx.lineWidth = 2.2 * z; ctx.stroke(p); if (dk < 2) { const e = 1 - ramp(dk, 1.3, 2), g = ease(dk / 0.7), Lp = (l - R * 0.8) * 2.3; ctx.globalAlpha = e; ctx.strokeStyle = o.pen ?? "#fffdf8"; ctx.lineWidth = 3.4 * z; ctx.setLineDash([Lp * g, Lp * 2]); ctx.stroke(p); ctx.setLineDash([]); [[R * 0.8, -w * 0.35], [mix(R, l, 0.45), -w * 0.8], [l, 0], [mix(R, l, 0.45), w * 0.8]].forEach(([nx, ny], j) => { if (g * 4 < j + 0.4) return; const s = 4 * Math.max(0.7, z); ctx.fillStyle = "#fffdf8"; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.rect(nx - s, ny - s, s * 2, s * 2); ctx.fill(); ctx.stroke(); }); ctx.strokeStyle = P.vein; ctx.lineWidth = 2.2 * z; } ctx.globalAlpha = 0.55 * da; for (const v of [-0.3, 0.05, 0.38]) { ctx.beginPath(); ctx.moveTo(R * 1.02, w * v); ctx.quadraticCurveTo(l * 0.8, w * v * 1.5, l * 0.93, w * v * 0.5); ctx.stroke(); } ctx.globalAlpha = 1; ctx.restore(); }
    const r1 = R * Math.sqrt(count / NS); if (o.disc !== false && (open > 0 || o.base)) disc(ctx, 0, 0, r1 * 1.05, o.base ?? P.disc, D ? ease((D.disc - 0.4) / 0.6) : o.base ? 1 : Math.min(1, open * 4)); if (D && D.disc > 0 && D.disc < 2) { ctx.globalAlpha = 1 - ramp(D.disc, 1.3, 2); ctx.strokeStyle = o.pen ?? "#fffdf8"; ctx.lineWidth = 4 * z; ctx.beginPath(); ctx.arc(0, 0, r1 * 1.05, -Math.PI / 2, -Math.PI / 2 + TAU * ease(D.disc / 0.8)); ctx.stroke(); ctx.globalAlpha = 1; } const paths = P.in.map(() => new Path2D());
    const step = R < 60 ? 5 : R < 110 ? 2 : 1; for (let i = Math.ceil(count) - 1; i >= 0; i -= step) { const [fx, fy, age] = floret(i, count, R), q = age / NS; if (D && q > D.seeds) break; const s = R * mix(0.021, 0.034, Math.min(1, q * 1.3)) * Math.min(1, age / 3) * (step > 1 ? Math.sqrt(step) : 1), a = i * GA; const j = q < 0.1 ? 0 : q < 0.28 ? 1 : (i % 3 ? 2 : 3), c = Math.cos(a), e = Math.sin(a), p = paths[open > 0 ? j : i % 2 ? 1 : 3]; p.moveTo(fx + c * s * 1.35, fy + e * s * 1.35); p.quadraticCurveTo(fx - e * s * 1.2, fy + c * s * 1.2, fx - c * s * 1.2, fy - e * s * 1.2); p.quadraticCurveTo(fx + e * s * 1.2, fy - c * s * 1.2, fx + c * s * 1.35, fy + e * s * 1.35); } paths.forEach((p, j) => { ctx.fillStyle = P.in[j]; ctx.fill(p); });
    for (const [al, m, col, lw] of [[o.a34 ?? 0, 34, "#fff3c4", 5], [o.a55 ?? 0, 55, CLAY, 4]]) if (al > 0) { ctx.strokeStyle = col; ctx.lineWidth = lw * z; ctx.globalAlpha = Math.min(1, al); for (let s = 0; s < m; s++) { const ps = []; for (let age = 60 + s; age < NS; age += m) { const i = count - age; if (i < 0) break; const a = i * GA, r = R * Math.sqrt(age / NS); ps.push([Math.cos(a) * r, Math.sin(a) * r]); } const n = Math.max(2, Math.ceil(ps.length * al)); if (ps.length > 1) ctx.stroke(toPath(ctl(ps.slice(0, n), false))); } ctx.globalAlpha = 1; }
    ctx.restore();
  };
}
