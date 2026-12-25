// 10. The lit windows of our city turn into hers. The dance is a map. 11. Why six sides.
{
  const S3 = Math.sqrt(3), A24 = Array.from({ length: 24 }, (_, i) => (i / 24) * TAU);
  // radius of a shape at angle a: k = 0 one shape, 1 the other. flat: a hexagon standing on a side; else on a corner
  const hexR = (a, R, flat) => { const s = TAU / 6, b = a + (flat ? s / 2 : 0); return (R * S3) / 2 / Math.cos(b - Math.round(b / s) * s); }, sqR = (a, h) => 1 / Math.max(Math.abs(Math.cos(a)) / h, Math.abs(Math.sin(a)) / (h * 1.42));
  const blob = (x, y, f) => { const p = new Path2D(); A24.forEach((a, i) => { const r = f(a); i ? p.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : p.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }); p.closePath(); return p; };
  const st10 = curve([[50, 31.2], [50.8, 31.4], [52, 32.0], [53.2, 33.05], [54.3, 34.0], [55.2, 35.7], [57, 38.2], [58, 38.9]]);
  const danceT = curve([[50.25, 30.95], [50.5, 31.3], [52, 33.8], [53.5, 35.3], [57.5, 39.2]]), hive10 = (t) => ({ dance: danceT(t), crowd: 225 }); window.st10 = st10; window.danceT = danceT; // the dance keeps its pace while the rest waits
  window.comb10 = (ctx, t, ground = true) => { // night: the windows light up one by one, then they turn into cells
    reset(ctx); const K = ramp(t, 49.6, 50.6); if (ground) { ctx.fillStyle = mixColor(INK, "#2b1c10", K); ctx.fillRect(0, 0, W, H); } ctx.setTransform(1, 0, 0, 1, CX, 540);
    for (const [x, y, d, q] of CELLS.l) { const on = ease(seg(t, 48.45 + 0.75 * clamp((540 - y) / 1080) + ((q * 7.31) % 1) * 0.45, 48.8 + 0.75 * clamp((540 - y) / 1080) + ((q * 7.31) % 1) * 0.45)); if (on <= 0) continue; const k = backOut(seg(t, 49.55 + d * 0.0005, 50.05 + d * 0.0005)), odd = Math.round(y / 93) & 1, x0 = x - (odd ? 53.7 : 0) * (1 - k) - 26.8 * (1 - k); const c = q < 0.2 ? "#e0a63a" : q < 0.42 ? "#c9861f" : q < 0.55 ? "#efc766" : "#5d3d1c", y0 = y * mix(1.5, 1, k), p = blob(x0, y0, (a) => mix(sqR(a, 29), hexR(a, 59, false), k) * on); ctx.globalAlpha = on; ctx.fillStyle = mixColor(YELLOW, c, clamp(k)); ctx.fill(p); ctx.globalAlpha = 1; if (k > 0) { ctx.globalAlpha = Math.min(1, k); ctx.strokeStyle = "#f0c56a"; ctx.lineWidth = 5; ctx.stroke(p); if (q < 0.55) { ctx.globalAlpha *= 0.35; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(x0 - 18, y0 - 24, 13, 7, -0.5, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; } }
  };
  // one cell: the hive on the map comes to the middle and becomes the first circle; later it goes to its place in the row, then back, in chalk
  const cell = (ctx, x, y, f, lw, hi) => { const p = blob(x, y, f); ctx.lineJoin = "round"; ctx.fillStyle = "#f6cf63"; ctx.fill(p); ctx.strokeStyle = "#b9801d"; ctx.lineWidth = lw; ctx.stroke(p); if (hi > 0) { ctx.globalAlpha = 0.6 * hi; ctx.fillStyle = "#fff6d8"; ctx.beginPath(); ctx.ellipse(x - 48, y - 62, 30, 15, -0.5, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; } };
  SC["10a-home"] = SC["10c-map"] = {
    pic(ctx, t) { if (t < 50.8) comb10(ctx, t); const a = ramp(t, 50.25, 50.8); if (a <= 0) return; if (a < 1) { hive(tmpB, st10(t), hive10(t)); reset(ctx); ctx.globalAlpha = a; ctx.drawImage(tmpB.canvas, 0, 0); ctx.globalAlpha = 1; } else hive(ctx, st10(t), hive10(t));
      const k = ease(seg(t, 56.5, 57.5)); if (k > 0) { fadeIn(ctx, ease(seg(t, 56.6, 57.4)), (c) => { c.fillStyle = BG; c.fillRect(0, 0, W, H); }); reset(ctx); cell(ctx, mix(MAPO[0], C[0], k), mix(MAPO[1], C[1], k) - Math.sin(k * Math.PI) * 70, (q) => mix(hexR(q, 46, false), AP - 3, k), mix(5, 7, k), ease(seg(k, 0.6, 1))); } },
  };

  // ---- why six sides ----
  const C = [CX, 500], R = 150, AP = (R * S3) / 2, LAT = []; for (let i = -5; i <= 5; i++) for (let j = -4; j <= 4; j++) { const x = i * R * 1.5, y = (j + (Math.abs(i) % 2) / 2) * AP * 2; if (Math.abs(y) < 660) LAT.push([x, y, Math.hypot(x, y)]); }
  window.LAT = LAT; const BG = "#fbeecb";
  SC["11-why"] = {
    pic(ctx, t) {
      const k = seg(t, 62.5, 63.5), dark = ease(k * 1.5), sq = ease(seg(t, 59.4, 59.9)), jig = Math.sin(seg(t, 59.4, 60) * Math.PI * 3) * (1 - seg(t, 59.4, 60)) * 7, gap = inout(t, 58.3, 59.5, 0.25, 0.2) * (0.7 + 0.3 * Math.cos((t - 58.5) * TAU * 2));
      reset(ctx); if (k > 0) SC["12-divide"].pic(ctx, t); reset(ctx); ctx.globalAlpha = 1 - dark; ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H); if (gap > 0) { ctx.globalAlpha = gap; ctx.fillStyle = CLAY; ctx.fillRect(0, 0, W, H); } ctx.globalAlpha = 1; ctx.lineJoin = "round";
      for (const [x, y, d] of LAT) { // the honey leaves each cell, the farthest first; its walls are already there, in chalk
        const on = d < 1 ? 1 : pop(t, 57.4 + d * 0.0009, 0.4), a = 1 - ease(clamp(k * 1.7 - (1 - d / 1200) * 0.7)); if (on <= 0.01 || a <= 0) continue; const p = blob(C[0] + x, C[1] + y, (q) => mix(AP - 3, hexR(q, R - 5, true) + jig * Math.cos(q * 6), sq) * on);
        ctx.globalAlpha = a; ctx.fillStyle = "#f6cf63"; ctx.fill(p); ctx.strokeStyle = "#b9801d"; ctx.lineWidth = mix(7, 10, sq); ctx.stroke(p); ctx.globalAlpha = 0.6 * a; ctx.fillStyle = "#fff6d8"; ctx.beginPath(); ctx.ellipse(C[0] + x - 48 * on, C[1] + y - 62 * on, 30 * on, 15 * on, -0.5, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    },
  };
}
