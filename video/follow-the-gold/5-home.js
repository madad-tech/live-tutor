// 10. The lit windows of our city turn into hers. The dance is a map. 11. Why six sides.
{
  const S3 = Math.sqrt(3), A24 = Array.from({ length: 24 }, (_, i) => (i / 24) * TAU);
  // radius of a shape at angle a: k = 0 one shape, 1 the other. flat: a hexagon standing on a side; else on a corner
  const hexR = (a, R, flat) => { const s = TAU / 6, b = a + (flat ? s / 2 : 0); return (R * S3) / 2 / Math.cos(b - Math.round(b / s) * s); }, sqR = (a, h) => 1 / Math.max(Math.abs(Math.cos(a)) / h, Math.abs(Math.sin(a)) / (h * 1.42));
  const blob = (x, y, f) => { const p = new Path2D(); A24.forEach((a, i) => { const r = f(a); i ? p.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : p.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }); p.closePath(); return p; };
  const st10 = curve([[50, 31.2], [50.8, 31.4], [52, 32.0], [53.4, 33.1], [55, 35.5], [57, 38.2], [58, 38.9]]);
  window.comb10 = (ctx, t, ground = true) => { // night: the windows light up one by one, then they turn into cells
    reset(ctx); const K = ramp(t, 49.6, 50.6); if (ground) { ctx.fillStyle = mixColor(INK, "#2b1c10", K); ctx.fillRect(0, 0, W, H); } ctx.setTransform(1, 0, 0, 1, CX, 540);
    for (const [x, y, d, q] of CELLS.l) { const on = pop(t, 48.85 + ((q * 7.31) % 1) * 0.6, 0.2); if (on <= 0) continue; const k = backOut(seg(t, 49.55 + d * 0.0005, 50.05 + d * 0.0005)), odd = Math.round(y / 93) & 1, x0 = x - (odd ? 53.7 : 0) * (1 - k) - 26.8 * (1 - k); const c = q < 0.2 ? "#e0a63a" : q < 0.42 ? "#c9861f" : q < 0.55 ? "#efc766" : "#5d3d1c", y0 = y * mix(1.5, 1, k), p = blob(x0, y0, (a) => mix(sqR(a, 29), hexR(a, 59, false), k) * on); ctx.fillStyle = mixColor(YELLOW, c, clamp(k)); ctx.fill(p); if (k > 0) { ctx.globalAlpha = Math.min(1, k); ctx.strokeStyle = "#f0c56a"; ctx.lineWidth = 5; ctx.stroke(p); if (q < 0.55) { ctx.globalAlpha *= 0.35; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(x0 - 18, y0 - 24, 13, 7, -0.5, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; } }
  };
  const HEXC = (t) => { const k = ease(seg(t, 56.85, 57.6)); return [mix(MAPO[0], CX, k * k * k), mix(MAPO[1], CY, k * k * k), k]; };
  SC["10-home"] = {
    pic(ctx, t) { if (t < 50.8) comb10(ctx, t); const a = ramp(t, 50.25, 50.8); if (a <= 0) return; if (a < 1) { hive(tmpB, st10(t)); reset(ctx); ctx.globalAlpha = a; ctx.drawImage(tmpB.canvas, 0, 0); ctx.globalAlpha = 1; } else hive(ctx, st10(t));
      const [x, y, k] = HEXC(t); if (t > 56.85) { reset(ctx); const r = mix(46, 2400, inC(k) * k), p = blob(x, y, (a) => hexR(a + (k * TAU) / 12, r, false)); ctx.fillStyle = mixColor(HONEY, "#fbeecb", seg(t, 57.0, 57.4)); ctx.fill(p); ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.stroke(p); } },
  };

  // ---- why six sides ----
  const C = [CX, 560], R = 150, AP = (R * S3) / 2, LAT = []; for (let i = -5; i <= 5; i++) for (let j = -4; j <= 4; j++) { const x = i * R * 1.5, y = (j + (Math.abs(i) % 2) / 2) * AP * 2; if (Math.abs(y) < 620) LAT.push([x, y, Math.hypot(x, y)]); }
  window.LAT = LAT; const BG = "#fbeecb", COMP = [["triangle", 3, 4.559, "#8fb8a6"], ["square", 4, 4, "#8fb8a6"], ["hexagon", 6, 3.722, GOLD]];
  SC["11-why"] = {
    pic(ctx, t) {
      reset(ctx); ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H); const gone = seg(t, 60.75, 61.25);
      if (gone < 1) {
        const sq = ease(seg(t, 59.4, 59.8)), jig = Math.sin(seg(t, 59.4, 59.9) * Math.PI * 3) * (1 - seg(t, 59.4, 59.9)) * 7; ctx.lineJoin = "round";
        const gapA = inout(t, 58.3, 59.5, 0.25, 0.2) * (0.7 + 0.3 * Math.cos((t - 58.5) * TAU * 2)); if (gapA > 0) { ctx.globalAlpha = gapA; ctx.fillStyle = CLAY; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
        for (const [x, y, d] of LAT) { const k = pop(t, 57.45 + d * 0.0007, 0.35) * (1 - inC(clamp(gone * 1.6 - (1 - d / 1300) * 0.6))); if (k <= 0.01) continue; const p = blob(C[0] + x, C[1] + y, (a) => mix(AP - 3, hexR(a, R - 5, true) + jig * Math.cos(a * 6), sq) * k); ctx.fillStyle = "#f6cf63"; ctx.fill(p); ctx.strokeStyle = "#b9801d"; ctx.lineWidth = mix(7, 10, sq); ctx.stroke(p); ctx.globalAlpha = 0.6; ctx.fillStyle = "#fff6d8"; ctx.beginPath(); ctx.ellipse(C[0] + x - 48 * k, C[1] + y - 62 * k, 30 * k, 15 * k, -0.5, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
      }
      if (t > 60.8) COMP.forEach(([, n, per, c], i) => { // the same area each time; its wall, unrolled
        const y = 440 + i * 175, x = 470, S = 104, k = pop(t, 60.9 + i * 0.1, 0.35); if (k <= 0) return; const rr = S * Math.sqrt(2 / (n * Math.sin(TAU / n))), rot0 = n === 4 ? Math.PI / 4 : n === 3 ? -Math.PI / 2 : 0, cy = n === 3 ? y + 16 : y, v = Array.from({ length: n + 1 }, (_, j) => [x + Math.cos(rot0 + (j / n) * TAU) * rr * k, cy + Math.sin(rot0 + (j / n) * TAU) * rr * k]); shape(ctx, v.slice(0, n), i === 2 ? "#f6cf63" : "#dcebdd", null);
        const u = ease(seg(t, 61.4 + i * 0.12, 62.1 + i * 0.12)), L = per * S * 1.95, src = resample(v, 160), dst = Array.from({ length: 160 }, (_, j) => [670 + (L * j) / 159, y]), ps = morph(src, dst, u); ctx.strokeStyle = i === 2 ? "#b9801d" : "#3f7565"; ctx.lineWidth = mix(9, 26, u); ctx.lineCap = "round"; ctx.lineJoin = "round"; paintPath(ctx, ps, false); ctx.stroke(); if (u > 0) { ctx.globalAlpha = u; shape(ctx, v.slice(0, n), null, i === 2 ? "#b9801d" : "#3f7565", 6); ctx.globalAlpha = 1; }
        if (i === 2 && u >= 1) { const w = pop(t, 62.35, 0.35), bx = 670 + L + 90; disc(ctx, bx, y, 40 * w, "#3f7565"); ctx.strokeStyle = "#fff"; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(bx - 17 * w, y + 1); ctx.lineTo(bx - 4 * w, y + 14 * w); ctx.lineTo(bx + 18 * w, y - 14 * w); ctx.stroke(); } });
      const e = seg(t, 62.95, 63.5); if (e > 0) circleIn(ctx, CX, 500, 1300 * Math.pow(e, 2) + 2, (c) => SC["12-divide"].pic(c, t), CHALK, 8);
    },
  };
}
