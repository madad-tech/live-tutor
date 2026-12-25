// 4. The flower goes back to its seed and grows again: seventy days in five seconds. 5. The light that built it, on its way from the sun (chalk).
{
  const HY = -1400, HR = 178, SEED = [0, 118], PAL = { sky: PAPER, h: ["#dfebdf", "#b9d6c3", "#8fc0a6"], stem: "#4f8a74", stem2: "#3f7565", leaf: "#5a9480", leaf2: "#3f7565", soil: ["#6b4a32", "#5a3d29", "#4a3121"] };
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
      const tip = st[st.length - 1], b = seg(g, 0.05, 0.3) * (1 - ease(seg(g, 0.4, 0.54))), op = o.open ?? seg(g, 0.78, 1); if (g < 0.54) { for (const s of [-1, 1]) { ctx.save(); ctx.translate(tip[0], tip[1]); ctx.rotate(s * mix(0.25, 0.6, Math.sin(g * 40) * 0.5 + 0.5)); ctx.fillStyle = s > 0 ? PAL.leaf : "#6fa990"; ctx.strokeStyle = "#2f5a4c"; ctx.lineWidth = 3; ctx.beginPath(); const kb = mix(0.5, 1.3, b); ctx.ellipse(0, -44 * kb, 21 * kb, 50 * kb, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore(); } }
      const hd = seg(g, 0.5, 1); if (hd > 0) { const R = HR * outC(hd), young = clamp(op * 1.6); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; ctx.save(); ctx.translate(tip[0], tip[1]); ctx.rotate(a); ctx.fillStyle = i % 2 ? "#5a9480" : "#6fa990"; ctx.strokeStyle = "#2f5a4c"; ctx.lineWidth = 2.5; const p = new Path2D(`M${R * 0.7} ${-R * 0.22}L${R * 1.34} 0L${R * 0.7} ${R * 0.22}Z`); ctx.fill(p); ctx.stroke(p); ctx.restore(); } sunflower(ctx, tip[0], tip[1], R, { open: op, count: 620, base: mixColor("#86a653", "#5a3214", young) }); } // the bud is closed and green until the petals open
    }
    if (o.seed > 0) { ctx.save(); ctx.translate(...SEED); ctx.rotate(0.5); ctx.scale(o.seed, o.seed); ctx.fillStyle = "#2b2016"; ctx.strokeStyle = "#f4e7c8"; ctx.lineWidth = 3; const p = new Path2D("M0 -34C24 -14 24 22 0 32C-24 22 -24 -14 0 -34Z"); ctx.fill(p); ctx.stroke(p); ctx.beginPath(); for (const x of [-9, 0, 9]) { ctx.moveTo(x * 0.5, -22); ctx.quadraticCurveTo(x * 1.3, 0, x * 0.5, 24); } ctx.lineWidth = 2.4; ctx.stroke(); ctx.restore(); }
  };
  const grow = (t) => (t < 15.9 ? 1 - ramp(t, 14.65, 15.8) : outC(seg(t, 16.05, 20.6)) * 0.45 + ease(seg(t, 16.05, 20.6)) * 0.55);
  // The camera keeps the whole plant in the picture: the top never closer than 230 pixels to the edge, the ground low, the words' side free.
  const cam4 = (t) => {
    const down = ease(seg(t, 14.5, 15.85)), g = t < 15.9 ? 0 : grow(t), G = mix(470, 860, ease(clamp(g * 1.5))), want = (G - 250) / Math.max(1, 1400 * g), zg = Math.pow(Math.pow(1.5, -5) + Math.pow(want, -5), -0.2), yg = (CY - G) / zg;
    const z = Math.exp(mix(Math.log(300 / HR), Math.log(zg), down)); return { z, x: 0, y: mix(HY, yg, down), sx: mix(CX, 1130, ease(seg(t, 15.9, 18.4))), G };
  };
  // one sun, four days: it goes round behind the hills and stops high on the right; then it leads the way to the next picture
  const SUNC = [330, 600], DAYS = 3.3, roll = (k) => (k < 0.7 ? k / 0.85 : 1 - (1 - k) ** 2 / 0.51), dayN = (t) => -0.12 + (DAYS + 0.12) * roll(seg(t, 15.9, 20.6)); // an even pace, then slowing to a stop
  const up = (t) => ease(seg(t, 20.9, 22.35)), sunAt = (t, G) => { const a = Math.PI - dayN(t) * TAU, k = up(t), p = t < 20.5 ? [1470 + Math.cos(a) * 340, G + 30 - Math.sin(a) * (G - 180)] : SUN5; return [mix(p[0], SUNC[0], k), mix(p[1], SUNC[1], k) - Math.sin(k * Math.PI) * 60, mix(74, 170, k)]; };
  const SUN5 = (() => { const a = Math.PI - DAYS * TAU; return [1470 + Math.cos(a) * 340, 860 + 30 - Math.sin(a) * 680]; })();
  SC["04-plant"] = {
    pic(ctx, t) {
      const c = cam4(t), g = grow(t), lift = 1250 * up(t), X = (p = 1) => ctx.setTransform(c.z, 0, 0, c.z, c.sx - c.x * c.z * p, CY - c.y * c.z + lift); reset(ctx); ctx.fillStyle = PAL.sky; ctx.fillRect(0, 0, W, H);
      const sun = sunAt(t, c.G), low = ease((0.55 - Math.sin(Math.PI - dayN(t) * TAU)) / 1.5) * seg(t, 15.8, 16.5) * (1 - ease(seg(t, 19.4, 20.4))); if (low > 0) { ctx.globalAlpha = 0.15 * low; ctx.fillStyle = "#24506b"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      if (t > 15.9) miniSun(ctx, sun[0], sun[1], sun[2], 1);
      ctx.lineJoin = "round"; X(); for (const [y, a, i] of [[-150, 150, 0], [-70, 110, 1], [-14, 24, 2]]) { ctx.fillStyle = PAL.h[i]; ctx.beginPath(); ctx.moveTo(-2600, 300); ctx.lineTo(-2600, y); for (let x = -2600; x <= 2600; x += 40) ctx.lineTo(x, y - a * (0.5 + 0.5 * Math.sin(x * (0.0031 + i * 0.0009) + i * 2.1 + 0.6)) - a * 0.35 * Math.sin(x * 0.0013 + i)); ctx.lineTo(2600, 300); ctx.fill(); }
      for (const [i, y] of [[0, 0], [1, 210], [2, 420]]) { ctx.fillStyle = PAL.soil[i]; ctx.beginPath(); ctx.moveTo(-2600, 1600); ctx.lineTo(-2600, y); for (let x = -2600; x < 2600; x += 400) ctx.quadraticCurveTo(x + 200, y + 16 * Math.sin(x * 0.013 + i * 2), x + 400, y); ctx.lineTo(2600, 1600); ctx.fill(); }
      for (const [x, y, r, q] of STONES) { ctx.globalAlpha = 0.5; ctx.fillStyle = q < 0.5 ? "#8a6a4e" : "#3c2719"; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, q * 3, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; ctx.fillStyle = "#6fa990"; for (let x = -2500; x < 2500; x += 37) { const h = 16 + 14 * Math.sin(x * 1.7); ctx.beginPath(); ctx.moveTo(x - 6, 4); ctx.lineTo(x + 5 * Math.sin(x), -h); ctx.lineTo(x + 7, 4); ctx.fill(); }
      plant(ctx, t, g, { seed: ramp(t, 15.2, 15.7) * (1 - 0.35 * ramp(t, 16.4, 18)), roots: t < 15.9 ? g : seg(t, 16, 18.6) });
      if (t > 15.4 && t < 16.8) { X(); goldDot(ctx, ...SEED, 13 / c.z * 1.4, ramp(t, 15.4, 15.8) * (1 - ramp(t, 16.2, 16.7))); }
      // what it is made of: air into the leaves, water up the stem, light from above
      const mk = seg(t, 17.3, 17.8) * (1 - seg(t, 20.4, 20.9)); if (mk > 0) for (let i = 0; i < 78; i++) {
        const q = rnd(i * 17 + 3), kind = i % 3, u = (t * (0.55 + q() * 0.25) + q()) % 1, a = Math.sin(u * Math.PI) * mk; if (kind === 0) { const L = LEAVES[i % LEAVES.length], y = L[0] - 60, x0 = L[1] * (L[1] < 0 ? 300 + q() * 60 : 420 + q() * 260) / c.z, y0 = y - 260 + q() * 420; if (-L[0] > g * 1400) continue; disc(ctx, mix(x0, L[1] * 190 * L[2], ease(u)), mix(y0, y, ease(u)), 15, "#ffffff", a); ctx.globalAlpha = a; ctx.strokeStyle = "#5b9fc4"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(mix(x0, L[1] * 190 * L[2], ease(u)), mix(y0, y, ease(u)), 13, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
        else if (kind === 1) { const top = -1400 * g * 0.95, y = mix(330, top, u), x = y > 118 ? (q() - 0.5) * 260 * ((y - 118) / 212) : sway(y) + (q() - 0.5) * 10; disc(ctx, x, y, 11, "#8fd0f0", a); }
        else { const x = (q() - 0.5) * 700, y1 = -1400 * g * (0.4 + q() * 0.6); const sx = (sun[0] - c.sx) / c.z + (q() - 0.5) * 120, sy = (sun[1] - CY) / c.z + c.y; if (sun[1] > 620) continue; disc(ctx, mix(sx, x, u), mix(sy, y1, u), 11, GOLD, a); } }
    },
  };

  // ---- eight minutes of light, in chalk ----
  const RS = 170, FL5 = 0.4, LN5 = -0.1, orb = (R, a) => { const x = Math.cos(a) * R, y = Math.sin(a) * R * FL5; return [SUNC[0] + x * Math.cos(LN5) - y * Math.sin(LN5), SUNC[1] + x * Math.sin(LN5) + y * Math.cos(LN5)]; };
  const EA = 0.12, ER = 1180, EP = orb(ER, EA), PL = [[330, 11, 1.4, 5.4, 0], [560, 19, 0.75, 0.9, 1], [1490, 15, 0.26, 5.75, 3, GOLD], [2050, 60, 0.05, 5.62, 4], [2600, 40, 0.04, 5.9, 5]];
  // the light arrives, and the Earth it lands on opens into the flower: same middle, growing where it goes
  const earth = (t) => { const k = ease(seg(t, 24.95, 25.95)); return [mix(EP[0], FC6[0], k), mix(EP[1], FC6[1], k) - Math.sin(k * Math.PI) * 40, mix(36, R6 * 1.05, k)]; };
  function chalk5(t) {
    const sh = sunAt(t, 860), off = [sh[0] - SUNC[0], sh[1] - SUNC[1]], q = (p) => [p[0] + off[0], p[1] + off[1]], a5 = 1;
    for (const [x, y, r, p, yl, b] of STB) dot(x, y, r, yl ? YELLOW : CHALK, (0.5 + 0.4 * Math.sin(t * 2.4 + p)) * a5);
    const ringP = (R, i) => { const o = ramp(t, 21.7 + i * 0.07, 22.6 + i * 0.07); if (o > 0) stroke(part2(Array.from({ length: 221 }, (_, j) => q(orb(R, (j / 220) * TAU - 2.2))), o), 3.4, CHALK, 0.42 * a5); return o; };
    PL.forEach(([R, r, sp, ph, i, c], n) => { const o = ringP(R, n); if (o > 0) planet(q(orb(R, ph + (t - 22) * sp)), r * o * a5, i, c ?? CHALK, t); }); ringP(ER, 2);
    const [sx, sy] = q(SUNC), S = sh[2]; dot(sx, sy, S, YELLOW, a5); for (let i = 0; i < 20; i++) { const a = (i * TAU) / 20 + t * 0.12, l = (i % 2 ? 1.36 : 1.56) + 0.05 * Math.sin(t * 5 + i); stroke([[sx + Math.cos(a) * S * 1.18, sy + Math.sin(a) * S * 1.18], [sx + Math.cos(a) * S * l, sy + Math.sin(a) * S * l]], 7, YELLOW, a5); }
    const [ex, ey, er] = earth(t); planet(t < 24.95 ? q(EP) : [ex, ey], er * pop(t, 22, 0.5), 2, "#a9d3c0", t); const k = seg(t, 22.5, 24.9); if (k > 0 && a5 > 0) { const a = Math.atan2(EP[1] - SUNC[1], EP[0] - SUNC[0]), p0 = [SUNC[0] + Math.cos(a) * 280, SUNC[1] + Math.sin(a) * 280], d = Math.hypot(EP[0] - p0[0], EP[1] - p0[1]) - 44, n = Math.ceil(k * 260), ps = Array.from({ length: n + 1 }, (_, i) => { const s = (i / 260) * d, w = Math.sin(s / 13 - t * 18) * 11 * Math.min(1, s / 50); return q([p0[0] + Math.cos(a) * s - Math.sin(a) * w, p0[1] + Math.sin(a) * s + Math.cos(a) * w]); }); stroke(ps, 7, YELLOW, a5); const h = ps[ps.length - 1]; if (k < 1) dot(h[0], h[1], 17, YELLOW); else { const e = t - 24.9; for (let i = 0; i < 12; i++) { const b = (i / 12) * TAU, r = 60 + e * 190; if (e < 0.4) stroke([[h[0] + 30 + Math.cos(b) * r * 0.75, h[1] + Math.sin(b) * r * 0.75], [h[0] + 30 + Math.cos(b) * r, h[1] + Math.sin(b) * r]], 5, YELLOW, 1 - e / 0.4); } } }
  }
  const vign = (ctx, a = 0.55) => { reset(ctx); const g = ctx.createRadialGradient(CX, CY, 500, CX, CY, 1300); g.addColorStop(0, "rgba(6,14,12,0)"); g.addColorStop(1, `rgba(6,14,12,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }; window.vign = vign;
  const pic5 = (ctx, t) => { chalkOn(ctx, () => chalk5(t), 0.5, 1.05); vign(ctx); };
  const pic4 = SC["04-plant"].pic;
  SC["05-light"] = { pic(ctx, t) {
    if (t < 22.4) { pic4(ctx, t); fadeIn(ctx, ease(seg(t, 21.15, 22.35)), (c) => pic5(c, t)); } else pic5(ctx, t);
    const dawn = ease(seg(t, 25.2, 26)); if (dawn > 0) fadeIn(ctx, dawn, (c) => scene6(c, t, HUMAN, { flower: false, head: earth(t), sink: 260 * (1 - ease(seg(t, 25.2, 26))) }));
    if (t > 25) { const [x, y, r] = earth(t), k = seg(t, 25.05, 25.95); ctx.globalAlpha = 1; const a = ramp(t, 25.05, 25.45), c = tmpC; reset(c); c.clearRect(0, 0, W, H); sunflower(c, x, y, r / 1.05, { open: seg(t, 25.25, 25.98), count: 620, base: mixColor("#a9d3c0", "#5a3214", ease(k * 1.3)) }); reset(ctx); ctx.globalAlpha = a; ctx.drawImage(c.canvas, 0, 0); ctx.globalAlpha = 1; }
  } };
  SC["04-plant"].pic = (ctx, t) => { pic4(ctx, t); if (t > 21.15 && t < 21.5) fadeIn(ctx, ease(seg(t, 21.15, 22.35)), (c) => pic5(c, t)); };
}
