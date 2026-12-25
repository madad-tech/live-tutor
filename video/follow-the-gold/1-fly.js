// 1. She flies (a real shot later). 2. The air she moves, computed (air.py). 3. The whirl becomes a flower's seeds.
{
  const HUB = [1210, 292];
  const POSE = { fov: 0.5, x: 1.16, y: 0.72, z: -18.1, yaw: -0.16, roll: 0.06, pitch: 0.04, sun: [0.35, 0.8, -0.35], key: 1.05, hair: 0.0066 };
  const wingPhase = (() => { const l = [0]; for (let i = 1; i < 400; i++) { const t = 2.6 + i / 120; l.push(l[i - 1] + mix(75, 9.4, ramp(t, 2.7, 4)) / 120); } return (t) => l[clamp(Math.round((t - 2.6) * 120), 0, 399)]; })();
  function shot(t) {
    const k = ease(t / 3.6), slow = 1 - ramp(t, 2.5, 3.8), [a, c] = buzz(t, 1), p = POSE;
    return { ...p, x: mix(-15, p.x, k) + a * 0.16 * slow, y: mix(4.4, p.y, k) + Math.sin(k * 8) * 0.5 * (1 - k) + c * 0.13 * slow, z: mix(-46, p.z, k), yaw: mix(-0.95, p.yaw, k), roll: p.roll + a * 0.05 * slow + 0.1 * (1 - k), pitch: p.pitch + c * 0.04 * slow, blur: 11 * (1 - ramp(t, 0.3, 2.2)), phi: t > 2.75 ? 0.42 + 0.72 * Math.cos(wingPhase(t)) : undefined };
  }
  // a stand-in for a real shot: the bee in light, a meadow out of focus
  window.meadow = (ctx, t, s, m, pan, sc, dy = 0, front = true) => {
    reset(ctx); ctx.imageSmoothingQuality = "high"; ctx.drawImage(BOKEH[m], CX - (W * sc) / 2 + pan, CY - (H * sc) / 2 + dy, W * sc, H * sc);
    ctx.globalCompositeOperation = "soft-light"; const g = ctx.createRadialGradient(1500, -80, 60, 1500, -80, 1500); g.addColorStop(0, "rgba(255,246,200,.95)"); g.addColorStop(1, "rgba(255,240,180,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
    if (s.blur > 0.4) ctx.filter = `blur(${s.blur.toFixed(1)}px)`; ctx.drawImage(meadowBee(t, s), 0, 0); ctx.filter = "none"; if (front) ctx.drawImage(FRONT, pan * 2 - 120, 20 + Math.sin(t * 0.9) * 8, W * 1.2, H * 1.134);
    for (const [x, y, r, p, b] of POLLEN) { const px = (x + t * (14 + r * 6) + Math.sin(t * 0.7 + p) * 22) % W, py = (y - t * (5 + r) + H * 3 + Math.cos(t * 0.6 + p) * 16) % H; disc(ctx, px, py, r, "#fff6cf", (0.12 + b * 0.35) * (r > 4 ? 0.35 : 1)); }
    const v = ctx.createRadialGradient(CX, CY, 520, CX, CY, 1200); v.addColorStop(0, "rgba(20,24,4,0)"); v.addColorStop(1, "rgba(20,24,4,.5)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    const f = Math.floor(t * 24); ctx.save(); ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.8; ctx.fillStyle = ctx.createPattern(film, "repeat"); ctx.translate((f * 137) % 512 - 512, (f * 211) % 512 - 512); ctx.fillRect(0, 0, W + 1024, H + 1024); ctx.restore();
  };
  SC["01-fly"] = {
    pic(ctx, t) { meadow(ctx, t, shot(t), 0, mix(170, -60, ease(t / 4.5)), 1.22); const c = 1 - ramp(t, 0, 0.5); if (c > 0) { ctx.fillStyle = `rgba(8,12,2,${c})`; ctx.fillRect(0, 0, W, H); } },
    over(ctx, t) { const k = seg(t, 3.55, 4.5); if (k > 0) softIn(ctx, ...HUB, 1830 * ease(k * 0.94 + 0.06), 380, (c) => airPic(c, t)); },
  };

  // ---- the air ----
  const raw = (s, T) => { const r = atob(s), u = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return new T(u.buffer); };
  const LN = raw(AIR.lines, Int16Array), MO = raw(AIR.motes, Int16Array), AT = [0]; AIR.parts.forEach((p) => AT.push(AT[AT.length - 1] + p.reduce((a, b) => a + b, 0))); AIR.lines = AIR.motes = null;
  const SPIN = AIR.spin.map((s) => { const i = new Image(); i.src = "data:image/webp;base64," + s; return i; }); window.ready = Promise.all(SPIN.map((i) => i.decode()));
  const SMOKE = ["#6f978a", "#a3c6b9", "#dcebe4", "#ffe6a0"], T0 = 3.9, EX = curve([[9.6, 1262], [9.8, 1163], [9.95, 1050], [10.1, 985], [10.3, 875], [10.5, 752], [10.7, 638], [10.9, 535]]), EYV = curve([[9.6, 205], [9.8, 240], [9.95, 318], [10.1, 380], [10.3, 414], [10.5, 432], [10.7, 446], [10.9, 450]]); // the whirl we follow, then dive into
  function wings(t) { // two on each side, from the shoulder to the section the simulation moved
    const k = clamp((t - T0) * 30, 0, AIR.n - 1.001), i = Math.floor(k), f = k - i, a = AIR.wing[i], b = AIR.wing[i + 1], [x, y, q] = [0, 1, 2].map((j) => mix(a[j], b[j], f)), one = (R, dx, dy, s, c) => {
      const C = [x + dx, y + dy], D = [C[0] - R[0], C[1] - R[1]], E = [Math.cos(q) * 73 * c, Math.sin(q) * 73 * c], P = (u, v) => [R[0] + D[0] * u * s + E[0] * v, R[1] + D[1] * u * s + E[1] * v];
      return [P(0, 0.06), P(0.35, 0.42), P(0.8, 0.86), P(1.15, 0.92), P(1.42, 0.6), P(1.52, 0.1), P(1.45, -0.4), P(1.2, -0.85), P(0.85, -0.98), P(0.45, -0.6), P(0.12, -0.2), P(0, -0.06)]; };
    const N1 = [1208, 392], N2 = [1176, 398]; return [one([1182, 398], -34, 16, 0.8, 0.62), one([1200, 392], -14, -14, 0.96, 0.9), one(N2, -30, 26, 0.84, 0.7), one(N1, 0, 0, 1, 1)];
  }
  const camA = (t) => { const k = ramp(t, 9.45, 10.85), z = mix(1, 4.6, k * k), q = ramp(t, 9.4, 10.35), u = Math.max(9.6, t); return { z, x: mix(CX, EX(u), q), y: mix(CY, EYV(u), q), k }; };
  window.airPic = (ctx, t) => {
    const c = camA(t), k = clamp(Math.round((t - T0) * 30), 0, AIR.n - 1); reset(ctx); ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, W, H); ctx.setTransform(c.z, 0, 0, c.z, CX - c.x * c.z, CY - c.y * c.z); ctx.imageSmoothingQuality = "high"; ctx.globalAlpha = 0.85; ctx.drawImage(SPIN[k], 0, 0, W, H); ctx.globalAlpha = 1; ctx.lineCap = ctx.lineJoin = "round";
    const P = SMOKE.map(() => new Path2D()); let o = AT[k]; for (const n of AIR.parts[k]) { let pen = -1; for (let i = 0; i < n - 1; i++) { const a = (o + i) * 3, q = Math.min(3, LN[a + 2] >> 5); if (q !== pen) P[q].moveTo(LN[a] / 8, LN[a + 1] / 8); P[q].lineTo(LN[a + 3] / 8, LN[a + 4] / 8); pen = q; } o += n; }
    P.forEach((p, i) => { ctx.strokeStyle = SMOKE[i]; ctx.lineWidth = [1.5, 1.7, 1.9, 2.1][i] / Math.sqrt(c.z); ctx.stroke(p); }); ctx.fillStyle = GOLD; ctx.beginPath(); for (let i = 0; i < AIR.nm; i++) { const a = (k * AIR.nm + i) * 2, x = MO[a] / 4, y = MO[a + 1] / 4, r = 2 + (i % 5) * 0.55; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); } ctx.fill();
    const go = inC(seg(t, 9.75, 10.5)); ctx.translate(2300 * go, -420 * go); const w = beeShape(viewB(POSE), t, { phi: 0.9 }); w.wings = wings(t); if (go < 1) beeVec(ctx, w, 1, 1, mix(0.95, 0.4, ramp(t, 4.4, 5.6)), 0.55);
    if (c.k > 0) { reset(ctx); ctx.fillStyle = NIGHT; ctx.globalAlpha = ramp(t, 10.35, 11.15); ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  };
  SC["02-air"] = { pic: airPic };

  // ---- the seeds: each new one appears in the middle, turned 137.5 degrees from the last, and pushes the others out ----
  const NS = 620, GA = 2.399963;
  window.floret = (i, count, R) => { const age = count - i, r = R * Math.sqrt(age / NS), a = i * GA; return [Math.cos(a) * r, Math.sin(a) * r, age]; };
  SC["03-seeds"] = {
    pic(ctx, t) {
      const day = ease(seg(t, 13.55, 14.45)); if (t < 11.2) airPic(ctx, t); else { reset(ctx); ctx.fillStyle = mixColor(NIGHT, PAPER, day); ctx.fillRect(0, 0, W, H); }
      const open = seg(t, 13.6, 14.5);
      sunflower(ctx, CX, CY, 300, { t, count: NS * mix(0.002, 1, Math.pow(seg(t, 10.45, 12.5), 1.15) * 0.4 + 0.6 * ease(seg(t, 10.45, 12.5))), open, spin: 1.6 * (1 - outC(seg(t, 10.45, 13))), a34: inout(t, 12.2, 14, 0.5, 0.45), a55: inout(t, 12.7, 14.1, 0.5, 0.45) });
    },
  };
  // the flower of the whole film, seen from the front
  const HUM = { p1: GOLD, p2: "#dfa52c", vein: "#cf9320", disc: "#5a3214", in: ["#a5b04a", "#d9a23a", "#8f5a22", "#b97b2a"], sep: "#5a9480" }, UV = { p1: "#e9e2ff", p2: "#b7a4f5", vein: "#9f8be8", disc: "#12071f", in: ["#2a1150", "#3a1a6b", "#24103f", "#4a2687"], sep: "#4a5578", core: "#2d0f52" };
  window.sunflower = (ctx, x, y, R, o = {}) => {
    const P = o.uv ? UV : HUM, open = o.open ?? 1, count = o.count ?? NS, z = R / 250; ctx.save(); ctx.translate(x, y); ctx.rotate(o.spin ?? 0); ctx.lineJoin = ctx.lineCap = "round";
    if (open > 0) for (const [n, L, wd, c, off, late] of [[21, 1.5, 0.21, P.p2, 0.5, 0], [21, 1.38, 0.23, P.p1, 0, 0.25]]) for (let i = 0; i < n; i++) {
      const k = backOut(seg(open, late * 0.6 + (i / n) * 0.35, late * 0.6 + (i / n) * 0.35 + 0.45)); if (k <= 0.01) continue; const a = ((i + off) / n) * TAU + Math.sin(i * 5.3) * 0.04, l = R * (0.86 + (L - 0.86 + 0.05 * Math.sin(i * 3.7)) * k * 1.28), w = R * wd * Math.min(1, k); ctx.save(); ctx.rotate(a);
      const p = new Path2D(`M${R * 0.8} ${-w * 0.35}C${R * 1.05} ${-w} ${l * 0.86} ${-w * 0.95} ${l} 0C${l * 0.86} ${w * 0.95} ${R * 1.05} ${w} ${R * 0.8} ${w * 0.35}Z`); ctx.fillStyle = c; ctx.fill(p); if (P.core) { ctx.save(); ctx.clip(p); disc(ctx, 0, 0, R * 1.32, P.core); ctx.restore(); } ctx.strokeStyle = P.vein; ctx.lineWidth = 2.2 * z; ctx.stroke(p); ctx.globalAlpha = 0.55; for (const v of [-0.3, 0.05, 0.38]) { ctx.beginPath(); ctx.moveTo(R * 1.02, w * v); ctx.quadraticCurveTo(l * 0.8, w * v * 1.5, l * 0.93, w * v * 0.5); ctx.stroke(); } ctx.globalAlpha = 1; ctx.restore(); }
    const r1 = R * Math.sqrt(count / NS); if (o.disc !== false && (open > 0 || o.base)) disc(ctx, 0, 0, r1 * 1.05, o.base ?? P.disc, o.base ? 1 : Math.min(1, open * 4)); const paths = P.in.map(() => new Path2D());
    const step = R < 60 ? 5 : R < 110 ? 2 : 1; for (let i = Math.ceil(count) - 1; i >= 0; i -= step) { const [fx, fy, age] = floret(i, count, R), q = age / NS, s = R * mix(0.021, 0.034, Math.min(1, q * 1.3)) * Math.min(1, age / 3) * (step > 1 ? Math.sqrt(step) : 1), a = i * GA; const j = q < 0.1 ? 0 : q < 0.28 ? 1 : (i % 3 ? 2 : 3), c = Math.cos(a), e = Math.sin(a), p = paths[open > 0 ? j : i % 2 ? 1 : 3]; p.moveTo(fx + c * s * 1.35, fy + e * s * 1.35); p.quadraticCurveTo(fx - e * s * 1.2, fy + c * s * 1.2, fx - c * s * 1.2, fy - e * s * 1.2); p.quadraticCurveTo(fx + e * s * 1.2, fy - c * s * 1.2, fx + c * s * 1.35, fy + e * s * 1.35); } paths.forEach((p, j) => { ctx.fillStyle = P.in[j]; ctx.fill(p); });
    for (const [al, m, col, lw] of [[o.a34 ?? 0, 34, "#fff3c4", 5], [o.a55 ?? 0, 55, CLAY, 4]]) if (al > 0) { ctx.strokeStyle = col; ctx.lineWidth = lw * z; ctx.globalAlpha = Math.min(1, al); for (let s = 0; s < m; s++) { const ps = []; for (let age = 60 + s; age < NS; age += m) { const i = count - age; if (i < 0) break; const a = i * GA, r = R * Math.sqrt(age / NS); ps.push([Math.cos(a) * r, Math.sin(a) * r]); } const n = Math.max(2, Math.ceil(ps.length * al)); if (ps.length > 1) ctx.stroke(toPath(ctl(ps.slice(0, n), false))); } ctx.globalAlpha = 1; }
    ctx.restore();
  };
}
