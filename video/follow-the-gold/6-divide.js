// 12. The ending, in chalk, the same on the left and on the right in every picture: her home, its middle cell filled with honey,
// then that cell divides in two. The halves are the brackets of the logo; they open, and the words are between them.
{
  const S3 = Math.sqrt(3), C = [CX, 500], R = 150, CELLS12 = LAT.map(([x, y]) => [x, y, Math.max(Math.abs(x) / (R * 1.5), (Math.abs(y) / (R * S3)) + Math.abs(x) / (R * 3))]).filter(([x, y]) => Math.abs(y) < 640);
  const side = (s, x, y, r) => { const h = (r * S3) / 2; return [[x, y - h], [x + (s * r) / 2, y - h], [x + s * r, y], [x + (s * r) / 2, y + h], [x, y + h]]; }; // one half of a wall, from the middle of the top to the middle of the bottom
  const half = (s, x, y, r, nk) => [...side(s, x, y, r), [x + s * nk * r, y]]; // a bracket: nk is how deep the cut goes
  const gold = (x, y) => ({ "1:0": 0.95, "2:0": 0.8, "0:2": 0.8, "3:1": 0.85, "4:0": 0.8 })[`${Math.round(Math.abs(x) / 225)}:${Math.floor(Math.abs(y) / 129.9 / (Math.round(Math.abs(x) / 225) % 2 ? 2 : 1))}`] ?? 0;
  const SPLIT = 67.5, OPEN = 67.9, KEEP = words(SLOGAN_TEXT, 0, 0, 1.72), KW = wid(SLOGAN_TEXT) * 1.72, NAME = words(NAME_TEXT, CX, 852, 1.12), LEFT = CX - (KW + 52) / 2, STOPX = LEFT + KW + 38, BASE = 562;
  KEEP.strokes.forEach((k) => (k.pts = k.pts.map(([x, y]) => [x + LEFT + KW / 2, y + BASE])));
  const STARS = (() => { const r = rnd(77), l = []; for (let i = 0; i < 90; i++) { const x = r() * CX, y = r() * H, a = 1.4 + Math.pow(r(), 6) * 6, p = r() * TAU; l.push([CX - x, y, a, p], [CX + x, y, a, p]); } return l; })(), DUST = (() => { const r = rnd(3), l = []; for (let i = 0; i < 150; i++) { const y = (r() - 0.5) * 2, v = 90 + r() * 520, u = (r() - 0.5) * 380, s = 1.4 + r() * 3.4, q = 1 + r() * 1.6; for (const m of [-1, 1]) l.push([y, m * v, u, s, q]); } return l; })();
  function chalk12(t, text) {
    const open = outC(seg(t, OPEN, 69.1)), out1 = seg(t, 66.6, 67.35); for (const [x, y, r, p] of STARS) dot(x, y, r, CHALK, (0.45 + 0.35 * Math.sin(t * 2 + p)) * ramp(t, 66.8, 68.2) * 0.8);
    for (const [x, y, n] of CELLS12) { if (!x && !y) continue; const k = ramp(t, 62.8 + n * 0.12, 63.5 + n * 0.12), fade = (1 - ramp(Math.abs(y), 170, 330) * 0.9) * (1 - ramp(Math.abs(x), 500, 1150) * 0.55) * (1 - ease(clamp(out1 * 1.9 - (1 - Math.min(1, n / 5)) * 0.9))); if (k <= 0 || fade <= 0) continue; const X = C[0] + x, Y = C[1] + y, g = gold(x, y); if (g) { const q = ease(seg(t, 63.9 + n * 0.14, 64.5 + n * 0.14)); if (q > 0) fill([...side(-1, X, Y, (R - 14) * q), ...side(1, X, Y, (R - 14) * q).reverse()], "#dfa52c", g * fade); } for (const s of [-1, 1]) stroke(part2(resample(side(s, X, Y, R - 5), 60), k), 5, CHALK, 0.75 * fade); }
    // the middle cell: a drop falls in, it fills, it glows
    const beat = 0.05 * Math.sin(seg(t, 66.5, 66.8) * Math.PI) + 0.07 * Math.sin(seg(t, 67, 67.3) * Math.PI), r = mix(R - 5, 236, ease(seg(t, 66.6, 67.45))) * (1 + beat) * (1 - 0.3 * open), lev = ease(seg(t, 65.45, 66.5)), hot = seg(t, SPLIT, SPLIT + 0.35), nk = 0.42 * backOut(hot), off = (KW / 2 + 150) * open;
    if (t < SPLIT) { const k = ramp(t, 62.8, 63.5); if (lev > 0) { const h = (r * S3) / 2, ly = C[1] + h - 2 * h * lev, wv = 9 * Math.cos((t - 65.4) * 9) * (1 - lev), wAt = (y) => r - Math.abs(y - C[1]) / S3, l = [], n = 14; for (let i = 0; i <= n; i++) { const y = mix(ly, C[1] + h, i / n); l.push([wAt(y), y]); } const m = 16, top = Array.from({ length: m + 1 }, (_, i) => { const u = (i / m) * 2 - 1; return [C[0] + u * l[0][0], ly + wv * Math.cos(u * Math.PI * 1.5) * (1 - u * u)]; }); fill([...top, ...l.map(([w, y]) => [C[0] + w, y]), ...l.map(([w, y]) => [C[0] - w, y]).reverse()], YELLOW, 1); } for (const s of [-1, 1]) stroke(part2(resample(side(s, ...C, r), 60), k), 8, lev > 0.98 ? YELLOW : CHALK, 1); }
    else { const cool = seg(t, 68, 69.2), c = mixColor(YELLOW, CHALK, cool); for (const s of [-1, 1]) { const h = half(s, C[0] + s * off, C[1] + 26 * open, r, nk); fill(h, c, 1); stroke([...h, h[0]], 7, c); }
      const age = t - SPLIT; for (const [y, vx, vy, s, life] of DUST) { const q = age / life; if (q < 1) { const d = (1 - Math.exp(-age * 2.4)) / 2.4; dot(C[0] + vx * d * 1.5, C[1] + y * 200 * (1 - 0.5 * Math.min(1, Math.abs(vx) / 600)) + vy * d + 20 * age * age, s, YELLOW, (1 - q) * 0.9); } } }
    if (t > OPEN && text) { const L = Math.max(0, off + r * -0.05 - 40); for (const x of [edge, core]) { x.save(); x.beginPath(); x.rect(C[0] - L, 0, L * 2, H); x.clip(); } for (const k of KEEP.strokes) stroke(k.pts, 12.5, CHALK); for (const x of [edge, core]) x.restore(); }
    if (text) write(NAME, t, 70.6, 71.5, 8.6);
  }
  SC["12-divide"] = {
    pic(ctx, t, text = true) {
      chalkOn(ctx, () => chalk12(t, text), keys(t, [[63, 0.4], [66.5, 0.5], [SPLIT - 0.02, 0.55], [SPLIT + 0.03, 0.75], [SPLIT + 1, 0.42]]), 1); vign(ctx, 0.5); reset(ctx);
      const fl = Math.max(0, 1 - Math.abs(t - SPLIT) / (t < SPLIT ? 0.5 : 0.8)); if (fl > 0) { ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(...C, 0, ...C, 900); g.addColorStop(0, `rgba(255,150,50,${0.7 * fl * fl})`); g.addColorStop(1, "rgba(255,140,40,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over"; }
      const d = seg(t, 64.7, 65.45); if (d > 0 && d < 1) { const y = mix(-40, C[1] + 60, d * d); goldDot(ctx, CX, y, 17); }
      if (t > SPLIT) { const k = seg(t, 68.7, 69.5), e = ease(k), p = 1 + 0.12 * Math.sin((t - 69.5) * TAU / 2) * ramp(t, 69.5, 70.5); goldDot(ctx, mix(CX, STOPX, e), mix(C[1], BASE - 8, e) - Math.sin(k * Math.PI) * 170, mix(24 * outC((t - SPLIT) / 0.3), 16, e) * p, 1, mix(1, 0.55, e)); }
    },
  };
}
