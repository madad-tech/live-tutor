// 6. The same flower through her eyes: thousands of six-sided lenses, and ultraviolet. 7. She lands (a real shot), and pollen jumps on.
{
  const FC6 = [CX, 500], R6 = 205, UV0 = 26.15, C8 = [CX, 490]; window.FC6 = FC6; window.R6 = R6;
  // The real bee on the screen (printed by takes/fit.py): second, then her back, head and tail. The drawn bee waits where the real one starts and flies with her, so one becomes the other in the air.
  const REAL = [[31.5, 1580, 162, 1511, 166, 1752, 198], [31.867, 1580, 162, 1511, 166, 1752, 198], [31.933, 1574, 166, 1503, 170, 1745, 202], [32.0, 1557, 179, 1484, 182, 1729, 215], [32.067, 1527, 193, 1455, 195, 1701, 236], [32.133, 1485, 211, 1416, 211, 1662, 263], [32.2, 1433, 233, 1367, 230, 1613, 298], [32.267, 1382, 258, 1313, 257, 1562, 328], [32.333, 1324, 284, 1251, 283, 1501, 359], [32.4, 1257, 289, 1199, 274, 1407, 376], [32.467, 1192, 313, 1143, 289, 1310, 431], [32.533, 1151, 356, 1112, 319, 1252, 532], [32.7, 1141, 387, 1107, 341, 1216, 632], [33.0, 1136, 378, 1092, 352, 1214, 624], [33.3, 1127, 368, 1073, 355, 1217, 617], [33.6, 1094, 360, 1034, 350, 1215, 600], [33.9, 1072, 356, 1011, 346, 1218, 586], [34.2, 1093, 343, 1044, 321, 1223, 590], [34.5, 1110, 311, 1081, 274, 1218, 578], [34.6, 1089, 294, 1065, 259, 1209, 555], [34.7, 1083, 226, 1060, 187, 1187, 409], [34.8, 1058, 135, 1043, 94, 1119, 248], [34.9, 1061, 36, 1054, -10, 1085, 123], [35.0, 1145, -39, 1142, -84, 1155, 38]];
  const real = (t) => { let i = 0; while (i < REAL.length - 2 && t > REAL[i + 1][0]) i++; const a = REAL[i], b = REAL[i + 1], k = clamp((t - a[0]) / (b[0] - a[0])), v = a.map((x, j) => mix(x, b[j], k)); return { back: v.slice(1, 3), head: v.slice(3, 5), tail: v.slice(5, 7) }; };
  const LANDS = 32.47, drawn = (t) => {
    const k = outC(seg(t, 25.5, 30.6)), r = real(t), [j, l] = buzz(t, 5), air = 7 * (1 - ease(seg(t, 31.2, 31.8))), p = aim({ fov: 0.3, x: 0, y: 0, z: -66, yaw: Math.PI - 0.12, roll: mix(0.05, -Math.PI / 2, ease(seg(t, 32.25, LANDS + 0.05))), pitch: Math.atan2(r.tail[1] - r.head[1], r.tail[0] - r.head[0]) }, r.back[0] + 560 * (1 - k) + j * air, r.back[1] - 60 * (1 - k) + l * air);
    return beeShape(viewB(p), t, { phi: flap(t) });
  };
  // after she has landed the real picture comes a little closer
  const near = (t) => ease(seg(t, 32.7, 35.6)), onFlower = (t, x, y) => { const k = near(t); return [mix(FC6[0], C8[0], k) + x * (1 + 0.16 * k), mix(FC6[1], C8[1], k) + y * (1 + 0.16 * k)]; };
  const onBee = (t, u, v) => { const { back: b, head: h, tail: q } = real(t), l = Math.hypot(q[0] - h[0], q[1] - h[1]), n = [-(q[1] - h[1]) / l, (q[0] - h[0]) / l], c = u < 0.3 ? [mix(h[0], b[0], u / 0.3), mix(h[1], b[1], u / 0.3)] : [mix(b[0], q[0], (u - 0.3) / 0.7), mix(b[1], q[1], (u - 0.3) / 0.7)]; return [c[0] + n[0] * v, c[1] + n[1] * v]; }; // u: 0 head, 0.3 back, 1 tail; v: pixels to the side
  // o.flower / o.bee false: without them
  window.scene6 = (ctx, t, P, o = {}) => {
    const bee = P === BEE, [fx, fy] = FC6; reset(ctx); ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
    FI.forEach((e) => { ctx.setTransform(1, 0, 0, 1, 430 + (e.drift ? (t - 26) * e.drift : 0), fy - 520 + (o.sink ?? 0)); ctx.globalAlpha = 1; ctx.fillStyle = P[e.f[0]][e.f[1]] && e.f.length > 1 ? P[e.f[0]][e.f[1]] : P[e.f[0]]; ctx.fill(e.path); });
    const hd = o.head ?? FC6; ctx.setTransform(1, 0, 0, 1, hd[0] - fx, o.sink ?? 0); ctx.lineCap = "round"; ctx.strokeStyle = P.stem; ctx.lineWidth = 34; ctx.beginPath(); ctx.moveTo(fx, hd[1] + 100 - (o.sink ?? 0)); ctx.bezierCurveTo(fx - 16, fy + 300, fx - 2, fy + 520, fx - 6, fy + 760); ctx.stroke(); ctx.fillStyle = P.leaf;
    for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(fx, fy + 700); ctx.bezierCurveTo(fx + s * 170, fy + 560, fx + s * 330, fy + 465, fx + s * 555, fy + 437); ctx.bezierCurveTo(fx + s * 430, fy + 555, fx + s * 250, fy + 680, fx, fy + 700); ctx.fill(); } // where the real leaves are
    reset(ctx);
    if (bee) { const g = ctx.createRadialGradient(fx, fy, 80, fx, fy, 620); g.addColorStop(0, "rgba(200,180,255,.6)"); g.addColorStop(1, "rgba(200,180,255,0)"); ctx.fillStyle = g; ctx.fillRect(fx - 700, fy - 700, 1400, 1400); }
    if (o.flower !== false) sunflower(ctx, fx, fy, R6, { uv: bee, count: 620 });
    if (bee) for (let i = 0; i < 4; i++) { const k = ((t - UV0) * 0.7 + i / 4) % 1; ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9 * ramp(t, UV0 + 1.2, UV0 + 2) * (1 - ramp(t, 31.2, 31.9)); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(fx, fy, 560 * (1 - k) + 6, 0, TAU); ctx.stroke(); } ctx.globalAlpha = 1;
    if (o.bee !== false) beeVec(ctx, drawn(t), 0, 1, 0, 0.5);
  };
  const hexIn = (ctx, cx, cy, k, img) => { const p = new Path2D(); for (const [x, y] of HEX.l) { const d = Math.hypot(x - cx, y - cy) / 1500, q = clamp((k * 1.45 - d) / 0.35); if (q > 0) hexP(p, x, y, HEX.R * ease(q) * 1.03); } ctx.save(); ctx.clip(p); ctx.drawImage(img, 0, 0); ctx.restore(); };
  const lens = (ctx, a) => { reset(ctx); const p = new Path2D(); for (const [x, y] of HEX.l) hexP(p, x, y, HEX.R); ctx.globalAlpha = a; ctx.strokeStyle = "#0f0826"; ctx.lineWidth = 3; ctx.stroke(p); ctx.globalAlpha = 1; };
  const pic6 = (ctx, t) => { const k = seg(t, UV0, UV0 + 0.95); if (k < 1) scene6(ctx, t, HUMAN); if (k > 0) { if (k < 1) { scene6(tmpB, t, BEE); reset(ctx); hexIn(ctx, ...FC6, k, tmpB.canvas); } else scene6(ctx, t, BEE); lens(ctx, 0.2 * ease(k * 1.5)); } };
  SC["06-see"] = { pic: pic6 };

  // ---- the landing: nothing moves, the violet picture lets the real one through, lens by lens, from the flower outwards ----
  const T7 = [31.5, 32.9], violet = (ctx, t) => {
    const k = seg(t, ...T7); if (k >= 1) return; pic6(tmpB, t); reset(tmpB); tmpB.globalCompositeOperation = "destination-out"; tmpB.fillStyle = "#000"; for (const [x, y] of HEX.l) { const q = ease(clamp((k * 1.75 - Math.hypot(x - FC6[0], y - FC6[1]) / 1400) / 0.75)); if (q <= 0) continue; const p = new Path2D(); hexP(p, x, y, HEX.R * (q > 0.995 ? 1.05 : 1.01)); tmpB.globalAlpha = q; tmpB.fill(p); } reset(tmpB); reset(ctx); ctx.drawImage(tmpB.canvas, 0, 0);
  };
  const JUMP = (() => { const r = rnd(31); return Array.from({ length: 64 }, (_, i) => { const a = 1.2 + r() * 3.6, q = 60 + r() * 115; return { from: [Math.cos(a) * q, Math.sin(a) * q], u: 0.02 + r() * 0.62, v: (r() - 0.5) * 74, at: 32.95 + r() * 1.4, d: 0.3 + r() * 0.2, up: 60 + r() * 90, r: 3 + r() * 3 }; }); })();
  SC["07-land"] = {
    pic(ctx, t) { scene6(ctx, t, HUMAN); },
    over(ctx, t) {
      violet(ctx, t);
      ctx.lineCap = "round"; for (const j of JUMP) { const g = clamp((t - j.at) / j.d); if (g <= 0) continue; const a = onFlower(t, ...j.from), b = onBee(t, j.u, j.v), e = g * g, x = mix(a[0], b[0], e), y = mix(a[1], b[1], e) - Math.sin(g * Math.PI) * j.up * 0.5; if (g < 1) { ctx.globalAlpha = 0.5; ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(mix(a[0], b[0], 0.3), Math.min(a[1], b[1]) - j.up * 0.6, x, y); ctx.stroke(); ctx.globalAlpha = 1; } disc(ctx, x, y, j.r, "#ffd84f"); disc(ctx, x - j.r * 0.3, y - j.r * 0.3, j.r * 0.35, "#fff6d2"); }
      const pa = inout(t, 33.6, 35.2, 0.3, 0.2); if (pa > 0) { ctx.lineWidth = 6; ctx.globalAlpha = pa; ctx.strokeStyle = "#ffffff"; for (let i = 0; i < 9; i++) { const b = onBee(t, 0.02 + (i / 9) * 0.86, (i % 2 ? 1 : -1) * (70 + (i % 3) * 9)), s = 12 * pop(t, 33.6 + i * 0.04, 0.3); ctx.beginPath(); ctx.moveTo(b[0] - s, b[1]); ctx.lineTo(b[0] + s, b[1]); ctx.moveTo(b[0], b[1] - s); ctx.lineTo(b[0], b[1] + s); ctx.stroke(); } ctx.strokeStyle = "#1f3a33"; for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.3, p = onFlower(t, Math.cos(a) * 268, Math.sin(a) * 268), s = 12 * pop(t, 33.8 + i * 0.03, 0.3) * ramp(Math.min(...[0, 0.5, 1].map((u) => Math.hypot(p[0] - onBee(t, u, 0)[0], p[1] - onBee(t, u, 0)[1]))), 85, 130); ctx.beginPath(); ctx.moveTo(p[0] - s, p[1]); ctx.lineTo(p[0] + s, p[1]); ctx.stroke(); } ctx.globalAlpha = 1; }
      if (t > 34.55) SC["08-fruit"].arrive(ctx, t); // the blossom opens over the flower, same middle, same size; then the meadow fades
    },
  };
}
