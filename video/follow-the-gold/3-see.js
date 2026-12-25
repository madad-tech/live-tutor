// 6. The same flower through her eyes: thousands of six-sided lenses, and ultraviolet. 7. She lands (a real shot later), and pollen jumps on.
{
  const FC6 = [CX, 500], R6 = 205, UV0 = 26.15, C8 = [CX, 490]; window.FC6 = FC6; window.R6 = R6;
  // One camera for the drawn flower, the violet one and the real one: its face to us, its middle at FC6, 205 pixels wide from the middle to the edge of the disc.
  const FOV = 0.3, Z = -58, PX = 540 / Math.tan(FOV / 2) / -Z, at3 = (x, y, z = Z) => [((x - CX) * -z) / (PX * -Z), ((CY - y) * -z) / (PX * -Z), z];
  // The bee's way from the sky to the flower. The drawn bee and the real one both follow it, so one can become the other in the air.
  const LAND = 32.75, beePos = (t) => {
    const k = seg(t, 25.5, 30.6), d = ease(seg(t, 30.5, LAND)), [j, l] = buzz(t, 5), air = 1 - ease(seg(t, LAND - 0.7, LAND)), x = mix(mix(2060, FC6[0] + 470, outC(k)), FC6[0] + 86, d) + j * 5 * air, y = mix(mix(170, 255, outC(k)), 476, d) + l * 5 * air - Math.sin(d * Math.PI) * 46;
    const go = inC(seg(t, 34.25, 35.15)), up = ease(seg(t, 34.2, 34.7));
    if (go > 0 || up > 0) return { x: x - 330 * go + 14 * up, y: y - 1000 * go - 26 * up, h: 2.95 + 1.1 * up + 5 * go, yaw: Math.PI, roll: mix(-Math.PI / 2, -0.9, up), pitch: mix(0.5, 0.75, up) };
    return { x, y, h: mix(7, 2.95, d), yaw: Math.PI - 0.5 * (1 - d), roll: mix(0.05, -Math.PI / 2, ease(seg(t, 31.1, LAND - 0.1))), pitch: mix(0.12, 0.5, d) };
  };
  // after she has landed the camera goes gently around the flower and a little closer
  const rig = (t) => { const k = ease(seg(t, 32.7, 35.6)); return { yaw: -0.42 * k, s: 1 + 0.24 * k, x: mix(FC6[0], C8[0], k), y: mix(FC6[1], C8[1], k) }; };
  const shot7 = (t) => {
    const g = rig(t), b = beePos(t), z = Z / g.s, F = at3(g.x, g.y, z), rel = [(b.x - FC6[0]) / PX, (FC6[1] - b.y) / PX, b.h], q = rot(rel, g.yaw, 0, 0), c = [F[0] + q[0], F[1] + q[1], F[2] + q[2]];
    return { fov: FOV, x: c[0], y: c[1], z: c[2], yaw: b.yaw + g.yaw, roll: b.roll, pitch: b.pitch, key: 1.06, sun: [0.5, 0.72, 0.62], hair: 0.0095, flower: { x: F[0], y: F[1], z: F[2], yaw: g.yaw, roll: Math.PI / 2 }, shade: [rel[0] - 0.15, -rel[1] + 0.35, 2.6 + b.h * 0.7, 0.62 * ease(seg(b.h, 6.5, 2.9))], phi: t < LAND - 0.12 || t > 34.25 ? undefined : mix(0.62, 0.22, ramp(t, LAND - 0.12, LAND + 0.25)) };
  };
  const views = (t) => { const s = shot7(t); return [viewB(s), viewB({ ...s.flower, fov: s.fov })]; };
  // o.flower / o.bee false: without them
  window.scene6 = (ctx, t, P, o = {}) => {
    const bee = P === BEE, [fx, fy] = FC6; reset(ctx); ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
    FI.forEach((e) => { ctx.setTransform(1, 0, 0, 1, 430 + (e.drift ? (t - 26) * e.drift : 0), fy - 520 + (o.sink ?? 0)); ctx.globalAlpha = 1; ctx.fillStyle = P[e.f[0]][e.f[1]] && e.f.length > 1 ? P[e.f[0]][e.f[1]] : P[e.f[0]]; ctx.fill(e.path); });
    ctx.setTransform(1, 0, 0, 1, 0, o.sink ?? 0); ctx.lineCap = "round"; ctx.strokeStyle = P.stem; ctx.lineWidth = 34; ctx.beginPath(); ctx.moveTo((o.head ?? FC6)[0], (o.head ?? FC6)[1] + 100 - (o.sink ?? 0)); ctx.bezierCurveTo(fx - 20, fy + 300, fx + 34, fy + 520, fx + 16, fy + 760); ctx.stroke(); ctx.fillStyle = P.leaf;
    for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(fx + 8, fy + 520); ctx.bezierCurveTo(fx + s * 130, fy + 330, fx + s * 330, fy + 330, fx + s * 420, fy + 400); ctx.bezierCurveTo(fx + s * 340, fy + 520, fx + s * 160, fy + 560, fx + 8, fy + 520); ctx.fill(); } reset(ctx);
    if (bee) { const g = ctx.createRadialGradient(fx, fy, 80, fx, fy, 620); g.addColorStop(0, "rgba(200,180,255,.6)"); g.addColorStop(1, "rgba(200,180,255,0)"); ctx.fillStyle = g; ctx.fillRect(fx - 700, fy - 700, 1400, 1400); }
    if (o.flower !== false) sunflower(ctx, fx, fy, R6, { uv: bee, count: 620 });
    if (bee) for (let i = 0; i < 4; i++) { const k = ((t - UV0) * 0.7 + i / 4) % 1; ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9 * ramp(t, UV0 + 1.2, UV0 + 2) * (1 - ramp(t, 31.2, 31.9)); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(fx, fy, 560 * (1 - k) + 6, 0, TAU); ctx.stroke(); } ctx.globalAlpha = 1;
    if (o.bee !== false) { const s = shot7(Math.min(t, 32.7)); beeVec(ctx, beeShape(viewB(s), t, { phi: s.phi ?? flap(t) }), 0, 1, 0, 0.5); }
  };
  const hexIn = (ctx, cx, cy, k, img) => { const p = new Path2D(); for (const [x, y] of HEX.l) { const d = Math.hypot(x - cx, y - cy) / 1500, q = clamp((k * 1.45 - d) / 0.35); if (q > 0) hexP(p, x, y, HEX.R * ease(q) * 1.03); } ctx.save(); ctx.clip(p); ctx.drawImage(img, 0, 0); ctx.restore(); };
  const lens = (ctx, a) => { reset(ctx); const p = new Path2D(); for (const [x, y] of HEX.l) hexP(p, x, y, HEX.R); ctx.globalAlpha = a; ctx.strokeStyle = "#0f0826"; ctx.lineWidth = 3; ctx.stroke(p); ctx.globalAlpha = 1; };
  const pic6 = (ctx, t) => { const k = seg(t, UV0, UV0 + 0.95); if (k < 1) scene6(ctx, t, HUMAN); if (k > 0) { if (k < 1) { scene6(tmpB, t, BEE); reset(ctx); hexIn(ctx, ...FC6, k, tmpB.canvas); } else scene6(ctx, t, BEE); lens(ctx, 0.2 * ease(k * 1.5)); } };
  SC["06-see"] = { pic: pic6 };

  // ---- the landing: nothing moves, the violet picture lets the real one through, lens by lens, from the flower outwards ----
  const T7 = [31.5, 32.9], violet = (ctx, t) => {
    const k = seg(t, ...T7); if (k >= 1) return; pic6(tmpB, t); reset(tmpB); tmpB.globalCompositeOperation = "destination-out"; tmpB.fillStyle = "#000"; for (const [x, y] of HEX.l) { const q = ease(clamp((k * 1.75 - Math.hypot(x - FC6[0], y - FC6[1]) / 1400) / 0.75)); if (q <= 0) continue; const p = new Path2D(); hexP(p, x, y, HEX.R * (q > 0.995 ? 1.05 : 1.01)); tmpB.globalAlpha = q; tmpB.fill(p); } reset(tmpB); reset(ctx); ctx.drawImage(tmpB.canvas, 0, 0);
  };
  const HAIRS = (() => { const r = rnd(8); return Array.from({ length: 620 }, () => { const th = r() < 0.72, e = th ? BODY.thorax : BODY.head, z = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - z * z), d = [z, q * Math.cos(a), q * Math.sin(a)]; return { p: d.map((x, k) => e.c[k] + x * e.r[k]), q: d.map((x, k) => e.c[k] + x * (e.r[k] + (th ? 0.34 : 0.2))), at: r() }; }); })();
  const JUMP = (() => { const r = rnd(31); return Array.from({ length: 90 }, (_, i) => { const n = Math.floor(r() * 88), h = HAIRS[Math.floor(r() * 620)]; return { s: seed(n, 90), h, at: 33.2 + r() * 1.5, d: 0.3 + r() * 0.2, up: 60 + r() * 110, r: 4 + r() * 4.5 }; }); })();
  SC["07-land"] = {
    pic(ctx, t) { meadow(ctx, t, shot7(t), 2, (t - 33) * -14, 1.34, -60, false); },
    over(ctx, t) {
      violet(ctx, t);
      const [B, F] = views(t), front = (h) => B(h.q)[2] > B(BODY.thorax.c)[2] - 0.1; ctx.lineCap = "round"; const ha = inout(t, 32.8, 34, 0.2, 0.4); if (ha > 0) { ctx.strokeStyle = "#fff3cf"; ctx.lineWidth = 1.7; ctx.globalAlpha = 0.9 * ha; ctx.beginPath(); for (const h of HAIRS) { const g = clamp((t - 32.8 - h.at * 0.5) / 0.25); if (g <= 0 || !front(h)) continue; const a = B(h.p), b = B(h.q); ctx.moveTo(a[0], a[1]); ctx.lineTo(mix(a[0], b[0], g), mix(a[1], b[1], g)); } ctx.stroke(); ctx.globalAlpha = 1; }
      for (const j of JUMP) { const g = clamp((t - j.at) / j.d); if (g <= 0) continue; const a = F(j.s), b = B(j.h.q); if (!front(j.h)) continue; const e = g * g, x = mix(a[0], b[0], e), y = mix(a[1], b[1], e) - Math.sin(g * Math.PI) * j.up * 0.5; if (g < 1) { ctx.globalAlpha = 0.5; ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(mix(a[0], b[0], 0.3), Math.min(a[1], b[1]) - j.up * 0.6, x, y); ctx.stroke(); ctx.globalAlpha = 1; } disc(ctx, x, y, j.r, "#ffd84f"); disc(ctx, x - j.r * 0.3, y - j.r * 0.3, j.r * 0.35, "#fff6d2"); }
      const pa = inout(t, 33.8, 35.4, 0.3, 0.2); if (pa > 0) { ctx.lineCap = "round"; HAIRS.filter((h, i) => i % 38 === 0).forEach((h, i) => { if (!front(h)) return; const b = B(h.q.map((v, k) => v + (h.q[k] - h.p[k]) * 0.9)), s = 13 * pop(t, 33.8 + i * 0.03, 0.3); ctx.globalAlpha = pa; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(b[0] - s, b[1]); ctx.lineTo(b[0] + s, b[1]); ctx.moveTo(b[0], b[1] - s); ctx.lineTo(b[0], b[1] + s); ctx.stroke(); }); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.3, p = F([Math.cos(a) * 4.6, 0.6, Math.sin(a) * 4.6]), s = 13 * pop(t, 34 + i * 0.03, 0.3); ctx.globalAlpha = pa; ctx.strokeStyle = "#1f3a33"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(p[0] - s, p[1]); ctx.lineTo(p[0] + s, p[1]); ctx.stroke(); } ctx.globalAlpha = 1; }
      if (t > 34.55) SC["08-fruit"].arrive(ctx, t); // the blossom opens over the flower, same middle, same size; then the meadow fades
    },
  };
}
