// 10b. Her home for real: bees on a honeycomb, one dancing for the others. The real shot is ai/10b-dance.mp4. We come in through the door of her hive (4-fruit.js);
// then the same picture is drawn over the real one, one thing after the other: first the dancer, then cell by cell outwards, each bee when the cells reach it (5-home.js has their places).
{
  const S0 = 1.85, S1 = 3.35, BEEAT = (d) => S0 + (S1 - S0) * Math.pow(clamp(d / 900), 0.72) - 0.22; // seconds of the real shot
  const ORDER = CELLS.l.filter(([x, y]) => Math.abs(x) * REALZ < CX + 90 && Math.abs(y) * REALZ < 540 + 90).map((c) => ({ c, d: Math.hypot(c[0] - 60, c[1] + 40) * REALZ + ((c[3] * 7.7) % 1) * 46 })).sort((a, b) => a.d - b.d);
  ORDER.forEach((o, i) => { o.at = S0 + 0.12 + (S1 - S0) * Math.pow(i / ORDER.length, 0.6); o.p = new Path2D(); hexP(o.p, o.c[0] * REALZ + CX, o.c[1] * REALZ + 540, CELLS.R * REALZ * 1.012); const q = new Path2D(); hexP(q, o.c[0] * REALZ + CX, o.c[1] * REALZ + 540, CELLS.R * REALZ * 0.95); o.line = q; o.pts = Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * TAU + Math.PI / 6; return [o.c[0] * REALZ + CX + Math.cos(a) * CELLS.R * REALZ * 0.95, o.c[1] * REALZ + 540 + Math.sin(a) * CELLS.R * REALZ * 0.95]; }); });
  const PER = CELLS.R * REALZ * 0.95 * 6;
  function over(ctx, s, t) {
    const o = hive10(t); hive(tmpA, st10(t), { ...o, others: [], dancer: 0 }); reset(ctx);
    if (s >= S1 + 0.62) ctx.drawImage(tmpA.canvas, 0, 0);
    else {
      const full = new Path2D(); for (const h of ORDER) if (s - h.at >= 0.34) full.addPath(h.p); ctx.save(); ctx.clip(full); ctx.drawImage(tmpA.canvas, 0, 0); ctx.restore();
      for (const h of ORDER) { const k = (s - h.at) / 0.34; if (k <= 0 || k >= 1) continue; ctx.save(); ctx.clip(h.p); ctx.globalAlpha = ease((k - 0.45) / 0.55); ctx.drawImage(tmpA.canvas, 0, 0); ctx.restore(); }
      ctx.lineJoin = "round"; for (const h of ORDER) { const k = (s - h.at) / 0.34; if (k <= 0 || k > 1.9) continue; const a = 1 - ramp(k, 1, 1.9), w = ease(k / 0.7); ctx.globalAlpha = a; ctx.strokeStyle = "#fff3cf"; ctx.lineWidth = 5; ctx.setLineDash([PER * w, PER * 2]); ctx.stroke(h.line); ctx.setLineDash([]); for (let i = 0; i < Math.ceil(6 * w); i++) { const [x, y] = h.pts[i]; ctx.fillStyle = "#fffdf8"; ctx.strokeStyle = "#8f6638"; ctx.lineWidth = 2; ctx.beginPath(); ctx.rect(x - 5.5, y - 5.5, 11, 11); ctx.fill(); ctx.stroke(); } } ctx.globalAlpha = 1;
    }
    // the bees: outline with its points, then colour
    const T = st10(t), z = o.view, draw = (shape, at, on, sc) => { const k = (s - at) / 0.5; if (k <= 0) return; ctx.setTransform(z, 0, 0, z, CX, 540); beeVec(ctx, shape, ease(k / 0.6), on * ease((k - 0.45) / 0.55), 1 - ramp(k, 1, 1.5), sc); reset(ctx); };
    for (const [x, y, a, size, on, back] of o.others) draw(beeShape(topBee(x, y, size, a), T, { phi: 0.12, back }), BEEAT(Math.hypot(x - 60, y + 40) * z - 150), on, 0.6);
    const f = o.path(o.step, runL(T)), [bx, by, bh, bs, back] = o.lead(f.p, TH - Math.PI / 2 + f.h), sh = f.run * Math.sin(o.dance * TAU * 11) * 0.34; draw(beeShape(topBee(bx, by, bs, bh + sh * 0.35), T, { phi: 0.16 + f.run * 0.12 * Math.sin(T * 50), wag: sh, back }), S0 - 0.35, 1, 0.95);
  }
  SC["10b-dance"] = {
    pic(ctx, t) { SC["10c-map"].pic(ctx, t); },
    over(ctx, t) { // the way in: the real comb appears behind the door as it opens around us
      if (t < 50.45) { way9(tmpB, t); reset(tmpB); tmpB.globalCompositeOperation = "destination-out"; tmpB.globalAlpha = ease(seg(t, 50, 50.3)); tmpB.fillStyle = "#000"; tmpB.fill(doorPath(t, 0.985)); reset(tmpB); ctx.drawImage(tmpB.canvas, 0, 0); }
      const s = shotT(t); if (s > S0 - 0.4) over(ctx, s, t);
    },
  };
}
