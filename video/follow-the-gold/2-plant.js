// 4. The flower goes back to its seed and grows again: seventy days in five seconds. 5. The light that built it, on its way from the sun (chalk).
{
  const HY = -1400, HR = 128, SEED = [0, 118], PAL = { sky: PAPER, h: ["#dfebdf", "#b9d6c3", "#8fc0a6"], stem: "#4f8a74", stem2: "#3f7565", leaf: "#5a9480", leaf2: "#3f7565", soil: ["#6b4a32", "#5a3d29", "#4a3121"] };
  const sway = (y) => Math.sin(y * 0.0021) * 46 * clamp(-y / 300), stemP = (g) => { const top = HY * g; return Array.from({ length: 25 }, (_, i) => { const y = (top * i) / 24; return [sway(y) + Math.sin(g * 20) * 6 * (i / 24), y]; }); };
  const LEAVES = [[-180, 1, 0.5], [-320, -1, 0.62], [-470, 1, 0.8], [-620, -1, 0.92], [-770, 1, 1], [-910, -1, 0.95], [-1030, 1, 0.8], [-1140, -1, 0.62], [-1235, 1, 0.45]];
  const ROOTS = (() => { const r = rnd(12), l = []; const go = (x, y, a, len, w, d, at) => { const ps = [[x, y]]; for (let i = 0; i < 6; i++) { a += (r() - 0.5) * 0.5; x += Math.cos(a) * len / 6; y += Math.sin(a) * len / 6; ps.push([x, y]); } l.push({ ps, w, at }); if (d < 3) for (let i = 0; i < 3; i++) { const p = ps[2 + Math.floor(r() * 4)]; go(p[0], p[1], a + (r() - 0.5) * 2.1, len * 0.62, w * 0.55, d + 1, at + 0.16); } }; for (const a of [1.57, 0.75, 2.35, 0.3, 2.85]) go(0, 118, a, a === 1.57 ? 330 : 250, 9, 0, 0); return l; })();
  const STONES = (() => { const r = rnd(5); return Array.from({ length: 60 }, () => [(r() - 0.5) * 3600, 70 + r() * 560, 8 + r() * 26, r()]); })();
  function leaf(ctx, x, y, side, s) { // side view of a big heart-shaped leaf
    if (s <= 0.02) return; ctx.save(); ctx.translate(x, y); ctx.scale(side * s, s); ctx.rotate(-0.1); const p = new Path2D("M0 0C40 -34 60 -40 84 -44C130 -130 270 -120 372 -18C300 34 170 70 84 -10C60 -16 40 -6 0 8Z"); ctx.fillStyle = side > 0 ? PAL.leaf : PAL.leaf2; ctx.fill(p); ctx.strokeStyle = "#2f5a4c"; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.stroke(p); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(84, -28); ctx.quadraticCurveTo(220, -50, 350, -19); for (const [a, b, c, d] of [[130, -38, 176, -92], [190, -42, 246, -82], [150, -36, 190, 16], [220, -38, 262, 6]]) { ctx.moveTo(a, b); ctx.lineTo(c, d); } ctx.stroke(); ctx.restore();
  }
  // g: how far it has grown (0 seed .. 1 in flower)
  window.plant = (ctx, t, g, o = {}) => {
    const st = stemP(Math.max(0.001, g)), ro = o.roots ?? g;
    ctx.lineCap = "round"; for (const r of ROOTS) { const k = clamp((ro * 1.5 - r.at) / 0.55); if (k > 0) dash(ctx, part2(resample(r.ps, 40), k), "#e9d9bd", r.w * Math.min(1, k * 1.5), 0, 0, 0.95); }
    if (g > 0.004) { // from the seed to the ground, then up
      const ps = [[0, 118], [2, 60], ...st], n = st.length + 2, w = mix(10, 27, g); ctx.strokeStyle = "#2f5a4c"; for (const [lw, c] of [[w + 6, "#2f5a4c"], [w, PAL.stem]]) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.stroke(toPath(ctl(ps, false))); }
      for (const [y, side, s] of LEAVES) { const k = clamp((g * 1400 + y) / 420); if (k > 0) leaf(ctx, sway(y) + side * 6, y, side, s * backOut(k) * 0.92); }
      const tip = st[st.length - 1], b = seg(g, 0.05, 0.3), op = o.open ?? seg(g, 0.84, 1); if (op <= 0) { for (const s of [-1, 1]) { ctx.save(); ctx.translate(tip[0], tip[1]); ctx.rotate(s * mix(0.25, 0.6, Math.sin(g * 40) * 0.5 + 0.5)); ctx.fillStyle = s > 0 ? PAL.leaf : "#6fa990"; ctx.strokeStyle = "#2f5a4c"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, -44 * mix(0.5, 1.3, b), 17 * mix(0.6, 1.4, b), 50 * mix(0.5, 1.3, b), 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore(); } }
      const hd = seg(g, 0.55, 1); if (hd > 0) { const R = HR * outC(hd); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; ctx.save(); ctx.translate(tip[0], tip[1]); ctx.rotate(a); ctx.fillStyle = i % 2 ? "#5a9480" : "#6fa990"; ctx.strokeStyle = "#2f5a4c"; ctx.lineWidth = 2.5; const p = new Path2D(`M${R * 0.7} ${-R * 0.22}L${R * 1.34} 0L${R * 0.7} ${R * 0.22}Z`); ctx.fill(p); ctx.stroke(p); ctx.restore(); } sunflower(ctx, tip[0], tip[1], R, { open: op, count: 620 }); }
    }
    if (o.seed > 0) { ctx.save(); ctx.translate(...SEED); ctx.rotate(0.5); ctx.scale(o.seed, o.seed); ctx.fillStyle = "#2b2016"; ctx.strokeStyle = "#f4e7c8"; ctx.lineWidth = 3; const p = new Path2D("M0 -34C24 -14 24 22 0 32C-24 22 -24 -14 0 -34Z"); ctx.fill(p); ctx.stroke(p); ctx.beginPath(); for (const x of [-9, 0, 9]) { ctx.moveTo(x * 0.5, -22); ctx.quadraticCurveTo(x * 1.3, 0, x * 0.5, 24); } ctx.lineWidth = 2.4; ctx.stroke(); ctx.restore(); }
  };
  const grow = (t) => (t < 15.7 ? 1 - ramp(t, 14.7, 15.6) : outC(seg(t, 16, 20.6)) * 0.55 + ease(seg(t, 16, 20.6)) * 0.45);
  const cam4 = (t) => { const down = ramp(t, 14.55, 15.65), g = t < 15.7 ? 0 : grow(t), z = mix(mix(300 / HR, 1.5, down), 0.5, ease(g)), y = mix(mix(HY, 60, down), -610, g); return { z, x: 0, y, sx: CX + 0 }; };
  const SUN4 = [1560, 200];
  SC["04-plant"] = {
    pic(ctx, t) {
      const c = cam4(t), g = grow(t), X = (p = 1) => ctx.setTransform(c.z, 0, 0, c.z, c.sx - c.x * c.z * p, CY - c.y * c.z), dn = t > 15.9 ? (t - 16) * 2 : 0, noon = 0.5 + 0.5 * Math.cos(dn * TAU); reset(ctx); ctx.fillStyle = PAL.sky; ctx.fillRect(0, 0, W, H);
      const day = seg(t, 15.9, 16.4) * (1 - seg(t, 20, 20.5)); if (day > 0) { ctx.globalAlpha = 0.16 * day * (1 - noon); ctx.fillStyle = "#24506b"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      // the sun goes over once a beat, then stays
      const hz4 = CY - c.y * c.z; if (t > 15.9) { for (let i = 5; i >= 0; i--) { const q = ((dn - i * 0.02) % 1 + 1) % 1, a = mix(Math.PI * 1.08, -0.08 * Math.PI, q); if (day > 0) disc(ctx, CX + Math.cos(a) * 860, Math.min(hz4 + 80, 900) - Math.sin(a) * 740, 62, GOLD, day * (i ? 0.13 : 0.95)); } } if (t > 20) miniSun(ctx, ...SUN4, 84, pop(t, 20.05, 0.5));
      ctx.lineJoin = "round"; X(); for (const [y, a, i] of [[-150, 150, 0], [-70, 110, 1], [-14, 24, 2]]) { ctx.fillStyle = PAL.h[i]; ctx.beginPath(); ctx.moveTo(-2600, 300); ctx.lineTo(-2600, y); for (let x = -2600; x < 2600; x += 650) ctx.bezierCurveTo(x + 210, y - a * (1 + Math.sin(x + i)), x + 440, y - a * (1 + Math.cos(x * 0.7 + i)), x + 650, y); ctx.lineTo(2600, 300); ctx.fill(); }
      for (const [i, y] of [[0, 0], [1, 210], [2, 420]]) { ctx.fillStyle = PAL.soil[i]; ctx.beginPath(); ctx.moveTo(-2600, 1600); ctx.lineTo(-2600, y); for (let x = -2600; x < 2600; x += 400) ctx.quadraticCurveTo(x + 200, y + 16 * Math.sin(x * 0.013 + i * 2), x + 400, y); ctx.lineTo(2600, 1600); ctx.fill(); }
      for (const [x, y, r, q] of STONES) { ctx.globalAlpha = 0.5; ctx.fillStyle = q < 0.5 ? "#8a6a4e" : "#3c2719"; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, q * 3, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; ctx.fillStyle = "#6fa990"; for (let x = -2500; x < 2500; x += 37) { const h = 16 + 14 * Math.sin(x * 1.7); ctx.beginPath(); ctx.moveTo(x - 6, 4); ctx.lineTo(x + 5 * Math.sin(x), -h); ctx.lineTo(x + 7, 4); ctx.fill(); }
      plant(ctx, t, g, { seed: ramp(t, 15.0, 15.5) * (1 - 0.35 * ramp(t, 16.4, 18)), roots: t < 15.7 ? g : seg(t, 15.95, 18.5) });
      if (t > 15.3 && t < 16.8) { X(); goldDot(ctx, ...SEED, 13 / c.z * 1.4, ramp(t, 15.3, 15.6) * (1 - ramp(t, 16.2, 16.7))); }
      // what it is made of: air into the leaves, water up the stem, light from above
      const mk = seg(t, 17.3, 17.8) * (1 - seg(t, 20.6, 21.2)); if (mk > 0) for (let i = 0; i < 78; i++) {
        const q = rnd(i * 17 + 3), kind = i % 3, u = (t * (0.55 + q() * 0.25) + q()) % 1, a = Math.sin(u * Math.PI) * mk; if (kind === 0) { const L = LEAVES[i % LEAVES.length], y = L[0] - 60, x0 = L[1] * (900 + q() * 500), y0 = y - 260 + q() * 420; if (-L[0] > g * 1400) continue; disc(ctx, mix(x0, L[1] * 190 * L[2], ease(u)), mix(y0, y, ease(u)), 15, "#ffffff", a); ctx.globalAlpha = a; ctx.strokeStyle = "#5b9fc4"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(mix(x0, L[1] * 190 * L[2], ease(u)), mix(y0, y, ease(u)), 13, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
        else if (kind === 1) { const top = -1400 * g * 0.95, y = mix(330, top, u), x = y > 118 ? (q() - 0.5) * 260 * ((y - 118) / 212) : sway(y) + (q() - 0.5) * 10; disc(ctx, x, y, 11, "#8fd0f0", a); }
        else { const x = (q() - 0.5) * 700, y1 = -1400 * g * (0.4 + q() * 0.6); const sx = (SUN4[0] - c.sx) / c.z + (q() - 0.5) * 120, sy = (SUN4[1] - CY) / c.z + c.y; disc(ctx, mix(sx, x, u), mix(sy, y1, u), 11, GOLD, a); } }
    },
  };

  // ---- eight minutes of light, in chalk ----
  const SUNC = [330, 600], RS = 170, FL5 = 0.4, LN5 = -0.1, orb = (R, a) => { const x = Math.cos(a) * R, y = Math.sin(a) * R * FL5; return [SUNC[0] + x * Math.cos(LN5) - y * Math.sin(LN5), SUNC[1] + x * Math.sin(LN5) + y * Math.cos(LN5)]; };
  const EA = 0.12, ER = 1180, EP = orb(ER, EA), PL = [[330, 11, 1.4, 5.4, 0], [560, 19, 0.75, 0.9, 1], [1490, 15, 0.26, 5.75, 3, GOLD], [2050, 60, 0.05, 5.62, 4], [2600, 40, 0.04, 5.9, 5]];
  function chalk5(t) {
    const zz = seg(t, 25.3, 26), Z = 1 + 26 * inC(zz) * zz, ez = ease(zz), q = (p) => [p[0] + (1130 - EP[0]) * ez + (p[0] - EP[0]) * (Z - 1), p[1] + (500 - EP[1]) * ez + (p[1] - EP[1]) * (Z - 1)], a5 = 1 - ramp(t, 25.4, 25.8);
    for (const [x, y, r, p, yl, b] of STB) dot(x, y, r, yl ? YELLOW : CHALK, (0.5 + 0.4 * Math.sin(t * 2.4 + p)) * a5);
    const ringP = (R, i) => { const o = ramp(t, 21.7 + i * 0.07, 22.6 + i * 0.07); if (o > 0) stroke(part2(Array.from({ length: 221 }, (_, j) => q(orb(R, (j / 220) * TAU - 2.2))), o), 3.4, CHALK, 0.42 * a5); return o; };
    PL.forEach(([R, r, sp, ph, i, c], n) => { const o = ringP(R, n); if (o > 0) planet(q(orb(R, ph + (t - 22) * sp)), r * o * a5, i, c ?? CHALK, t); }); ringP(ER, 2);
    const [sx, sy] = q(SUNC), S = RS * pop(t, 21.5, 0.5); dot(sx, sy, S, YELLOW, a5); for (let i = 0; i < 20; i++) { const a = (i * TAU) / 20 + t * 0.12, l = (i % 2 ? 1.36 : 1.56) + 0.05 * Math.sin(t * 5 + i); stroke([[sx + Math.cos(a) * S * 1.18, sy + Math.sin(a) * S * 1.18], [sx + Math.cos(a) * S * l, sy + Math.sin(a) * S * l]], 7, YELLOW, a5); }
    planet(q(EP), 36 * pop(t, 22, 0.5) * (1 + zz * 6), 2, "#a9d3c0", t); const k = seg(t, 22.5, 24.9); if (k > 0 && a5 > 0) { const a = Math.atan2(EP[1] - SUNC[1], EP[0] - SUNC[0]), p0 = [SUNC[0] + Math.cos(a) * 280, SUNC[1] + Math.sin(a) * 280], d = Math.hypot(EP[0] - p0[0], EP[1] - p0[1]) - 44, n = Math.ceil(k * 260), ps = Array.from({ length: n + 1 }, (_, i) => { const s = (i / 260) * d, w = Math.sin(s / 13 - t * 18) * 11 * Math.min(1, s / 50); return q([p0[0] + Math.cos(a) * s - Math.sin(a) * w, p0[1] + Math.sin(a) * s + Math.cos(a) * w]); }); stroke(ps, 7, YELLOW, a5); const h = ps[ps.length - 1]; if (k < 1) dot(h[0], h[1], 17, YELLOW); else { const e = t - 24.9; for (let i = 0; i < 12; i++) { const b = (i / 12) * TAU, r = 60 + e * 190; if (e < 0.4) stroke([[h[0] + 30 + Math.cos(b) * r * 0.75, h[1] + Math.sin(b) * r * 0.75], [h[0] + 30 + Math.cos(b) * r, h[1] + Math.sin(b) * r]], 5, YELLOW, 1 - e / 0.4); } } }
  }
  const vign = (ctx, a = 0.55) => { reset(ctx); const g = ctx.createRadialGradient(CX, CY, 500, CX, CY, 1300); g.addColorStop(0, "rgba(6,14,12,0)"); g.addColorStop(1, `rgba(6,14,12,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }; window.vign = vign;
  const pic5 = (ctx, t) => { chalkOn(ctx, () => chalk5(t), 0.5, 1.05); vign(ctx); };
  SC["05-light"] = { pic(ctx, t) { const k = seg(t, 21.35, 22.0); if (t < 22) { SC["04-plant"].pic(ctx, t); circleIn(ctx, ...SUN4, 2300 * Math.pow(k, 1.7), (c) => pic5(c, t), CHALK, 9); } else pic5(ctx, t); const e = seg(t, 25.55, 26); if (e > 0) circleIn(ctx, mix(EP[0], 1130, ease(seg(t, 25.3, 26))), mix(EP[1], 500, ease(seg(t, 25.3, 26))), 1450 * Math.pow(e, 2.2) + 30, (c) => SC["06-see"].pic(c, t), GOLD, 8); } };
}
