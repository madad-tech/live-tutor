// 10. Her home, drawn cell by cell over the real one (5-hive.js). The dance is a map. 11. Why six sides.
{
  const S3 = Math.sqrt(3), A24 = Array.from({ length: 24 }, (_, i) => (i / 24) * TAU);
  // radius of a shape at angle a: k = 0 one shape, 1 the other. flat: a hexagon standing on a side; else on a corner
  const hexR = (a, R, flat) => { const s = TAU / 6, b = a + (flat ? s / 2 : 0); return (R * S3) / 2 / Math.cos(b - Math.round(b / s) * s); };
  const blob = (x, y, f) => { const p = new Path2D(); A24.forEach((a, i) => { const r = f(a); i ? p.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : p.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }); p.closePath(); return p; };
  const st10 = curve([[50, 31.7], [51, 31.8], [52, 32.0], [53.2, 33.05], [54.3, 34.0], [55.2, 35.7], [57, 38.2], [58, 38.9]]);
  // Her home is drawn after the real shot (ai/10b-dance.mp4): the same cells at the same size, the same ones closed with wax (w), shining (h) or empty (e), and the bees where the real ones stand.
  const REALZ = 1.27, KINDS = ["wwwwwwww", ".wwwwwwwweeeehhh", ".wwwwwwweheeeehh", ".wwewwweeheeeeee", ".wheewheeeeeeeee", "...ewwheheeeeehe", "..ehwheeeeeeeeeh", "...heehheheeheeh", "..hehheeeeeeehee", "...eeheeeheeeeee"];
  for (const c of CELLS.l) { const j = Math.round(c[1] / 93), i = Math.round((c[0] - (j & 1 ? 53.7 : 0)) / 107.4), k = KINDS[j + 5]?.[i + 9]; if (k === "w") c[3] = 0.5; else if (k === "h") c[3] = c[3] < 0.5 ? 0.1 : 0.3; else if (k === "e") c[3] = 0.9; }
  // head x, y and heading (degrees) at the seconds KT of the real shot (KH for her: she turns the most); then where the bee walks to, a few steps ahead of it, to watch her dance
  const HER = [[39, -12, -42], [130, -59, -37], [117, -113, -51], [112, -72, -43], [124, -36, -30], [131, -1, -15], [127, 20, -7], [112, 62, 8], [109, 97, 25], [131, 56, 7], [157, 8, -6], [161, -20, -23], [167, -98, -47], [206, -101, -36]], BEES = [
    [[[-402, -51, 35], [-345, -34, 28], [-306, -47, 23], [-290, -46, 20], [-275, -82, 10], [-274, -81, 10]], [-385, -120]],
    [[[-646, -4, -45], [-623, -9, -40], [-587, -4, -32], [-602, -117, -70], [-623, -152, -76], [-598, -191, -74]]],
    [[[-504, 67, -68], [-490, 66, -60], [-465, 91, -56], [-416, 98, -46], [-419, 85, -48], [-425, 83, -51]], [-460, 140]],
    [[[201, 295, -138], [105, 311, -150], [114, 272, -140], [83, 299, -148], [42, 314, -160], [22, 343, -164]], [50, 388]],
    [[[488, 134, -141], [438, 149, -150], [406, 120, -145], [437, 120, -143], [429, 110, -142], [421, 114, -143]], [450, 142]],
    [[[323, -197, 148], [263, -151, 148], [268, -185, 153], [319, -169, 135], [305, -186, 142], [307, -219, 151]], [378, -262]],
    [[[-63, -303, 106], [-24, -292, 93], [6, -280, 85], [-53, -287, 101], [-24, -294, 95], [-8, -303, 87]], [-12, -396]],
    [[[628, -134, 139], [641, -63, 132], [624, -57, 130], [602, -79, 142], [596, -82, 147], [587, -91, 149]]],
    [[[-762, -484, 220], [-833, -540, 220], [-900, -600, 220], [-900, -600, 220], [-900, -600, 220], [-900, -600, 220]]],
    [[[640, 600, -125], [640, 600, -125], [640, 600, -125], [640, 600, -125], [640, 600, -125], [640, 600, -125]], [372, 352]],
  ];
  const KT = [0.25, 0.79, 1.21, 3.13, 3.46, 3.75], KH = [0.25, 0.79, 1.21, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.13, 3.46, 3.75], shotT = (t) => (t < 52 ? (t - 50) * 1.5 : t - 49), near = (a, b) => a + Math.round((b - a) / TAU) * TAU, DEG = Math.PI / 180; // shotT: second of the real shot; near: the angle a, written so that it is the closest to b
  const stand = (k, t, size, T = KT) => { const s = clamp(shotT(t), T[0], T[T.length - 1]); let i = 0; while (i < T.length - 2 && s > T[i + 1]) i++; const q = (s - T[i]) / (T[i + 1] - T[i]), [x, y, a] = [0, 1, 2].map((n) => mix(k[i][n], k[i + 1][n], q)); return [x - Math.cos(a * DEG) * size * 0.4, y - Math.sin(a * DEG) * size * 0.4, a * DEG]; };
  const others = (t) => BEES.map(([k, to], i) => { const [x, y, a] = stand(k, t, 325), w = ease(seg(t, 53.3 + i * 0.03, 54.4 + i * 0.03)), on = 0.95, r = to ?? stand(k, 60, 325), tt = st10(t), b = near(Math.atan2(-r[1], -r[0]), a) + Math.sin(tt * 2.2 + i * 2) * 0.09; return [mix(x, r[0] + Math.sin(tt * 2 + i) * 5, w), mix(y, r[1] + Math.cos(tt * 1.7 + i) * 5, w), mix(a, b, w), mix(325, 225, w), mix(on, 0.72, w), mix(1.6, 0.42, w)]; });
  // Her dance: straight on, a turn, back to the start, straight on, the other turn. The corners of the drawn figure are rounded, and she always faces the way she walks.
  const round = (u, R) => { let x = 0, y = 0, n = 0; for (let j = -6; j <= 6; j++) { const k = 1 - Math.abs(j) / 7, q = figure(u + j * 0.0125, R).p; x += q[0] * k; y += q[1] * k; n += k; } return [x / n, y / n]; };
  const walk = (u, R) => { const a = round(u - 0.004, R), b = round(u + 0.004, R), v = ((((u % 1) + 1) % 1) % 0.5) * 2; return { p: round(u, R), h: Math.atan2(b[1] - a[1], b[0] - a[0]) - (TH - Math.PI / 2), run: ease(seg(v, 0.05, 0.14)) * (1 - ease(seg(v, 0.38, 0.46))) }; };
  const danceT = curve([[52, 33.8], [53.5, 35.3], [57.5, 39.2]]), step = (t) => 0.27 + DANCE(danceT(Math.max(t, 53.05))) - DANCE(danceT(53.05)); // the real one has just walked her straight line: the drawn one goes on with the turn
  const placed = (t) => { const [x, y] = stand(HER, t, 335, KH), w = ease(seg(t, 52.95, 53.6)), p = round(step(t), runL(st10(t))); return [mix(x, p[0], w), mix(y, p[1], w)]; };
  const lead = (t) => () => { const a = stand(HER, t, 335, KH)[2], w = ease(seg(t, 52.95, 53.6)), p = placed(t), q = placed(t - 0.02), n = placed(t + 0.02), h = Math.atan2(n[1] - q[1], n[0] - q[0]), k = ease(seg(t, 53, 53.2)); return [...p, mix(a, near(h, a), k), mix(335, 285, w), mix(1.3, 0.42, w)]; };
  const hive10 = (t) => ({ dance: danceT(t), view: mix(REALZ, 1, ease(seg(t, 53.3, 54.5))), others: others(t), lead: lead(t), path: walk, step: step(t), trail: ramp(t, 53.6, 54.3) }); window.st10 = st10; window.REALZ = REALZ; window.danceT = danceT; window.hive10 = hive10; window.shotT = shotT;
  // one cell: the hive on the map comes to the middle and becomes the first circle; later it goes to its place in the row, then back, in chalk
  const cell = (ctx, x, y, f, lw, hi) => { const p = blob(x, y, f); ctx.lineJoin = "round"; ctx.fillStyle = "#f6cf63"; ctx.fill(p); ctx.strokeStyle = "#b9801d"; ctx.lineWidth = lw; ctx.stroke(p); if (hi > 0) { ctx.globalAlpha = 0.6 * hi; ctx.fillStyle = "#fff6d8"; ctx.beginPath(); ctx.ellipse(x - 48, y - 62, 30, 15, -0.5, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; } };
  SC["10c-map"] = {
    pic(ctx, t) { hive(ctx, st10(t), hive10(t));
      const k = ease(seg(t, 56.5, 57.5)); if (k > 0) { fadeIn(ctx, ease(seg(t, 56.6, 57.4)), (c) => { c.fillStyle = BG; c.fillRect(0, 0, W, H); }); reset(ctx); cell(ctx, mix(MAPS[0], C[0], k), mix(MAPS[1], C[1], k) - Math.sin(k * Math.PI) * 70, (q) => mix(hexR(q, 46, false), AP - 3, k), mix(5, 7, k), ease(seg(k, 0.6, 1))); } },
  };

  // ---- why six sides ----
  const C = [CX, 500], R = 150, AP = (R * S3) / 2, LAT = []; for (let i = -5; i <= 5; i++) for (let j = up ? -5 : -4; j <= (up ? 5 : 4); j++) { const x = i * R * 1.5, y = (j + (Math.abs(i) % 2) / 2) * AP * 2; if (Math.abs(y) < (up ? 1080 : 660)) LAT.push([x, y, Math.hypot(x, y)]); }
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
