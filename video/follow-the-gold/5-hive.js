// 10b. Her home for real: a honeycomb in dim, warm light, and one bee dancing for the others. The third place for a real video.
// The real cells are the drawn ones (same grid), and the bees are where the drawn ones are, so each cell can turn real, and back, where it stands.
{
  const S3 = Math.sqrt(3), R = CELLS.R, AP = (R * S3) / 2, KIND = new Map(CELLS.l.map(([x, y, , q]) => [`${Math.round(x)}:${Math.round(y)}`, q]));
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const ns = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v); return mix(mix(hash(a, b), hash(a + 1, b), p), mix(hash(a, b + 1), hash(a + 1, b + 1), p), q); }, fbm = (x, y) => ns(x, y) * 0.55 + ns(x * 2.3 + 7, y * 2.3) * 0.3 + ns(x * 5.1, y * 5.1 + 3) * 0.15;
  let comb = null, crowd = null;
  function paintComb() { // every pixel: which cell it is in, how far from the wall, and what is in that cell
    const c = layer(W, H), im = c.createImageData(W, H), D = im.data, st = clamp, AX = [[1, 0], [0.5, S3 / 2], [-0.5, S3 / 2]], L = [-0.62, -0.78];
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const X = px - CX + (ns(px * 0.02, py * 0.02) - 0.5) * 3, Y = py - 540 + (ns(px * 0.02 + 50, py * 0.02) - 0.5) * 3; let bx = 0, by = 0, bd = 1e9; const j0 = Math.floor(Y / (R * 1.5));
      for (let j = j0; j <= j0 + 1; j++) { const o = j & 1 ? R * 0.866 : 0, i = Math.round((X - o) / (R * 1.732)), x = i * R * 1.732 + o, y = j * R * 1.5, d = (X - x) ** 2 + (Y - y) ** 2; if (d < bd) { bd = d; bx = x; by = y; } }
      const dx = X - bx, dy = Y - by; let e = -1e9, nx = 0, ny = 0; for (const [ax, ay] of AX) { const v = dx * ax + dy * ay, s = v < 0 ? -1 : 1; if (v * s > e) { e = v * s; nx = ax * s; ny = ay * s; } }
      const w = AP - e, q = KIND.get(`${Math.round(bx)}:${Math.round(by)}`) ?? 0.8, grain = fbm(px * 0.09, py * 0.09), fine = fbm(px * 0.35, py * 0.35), lit = nx * L[0] + ny * L[1]; let r, g, b;
      const rim = st((8.5 - w) / 3), dep = st((w - 7) / (AP - 7)), id = hash(bx, by); // rim: the wax wall seen from above
      if (q >= 0.55) { const wall = Math.pow(1 - dep, 1.5) * (0.42 - 0.5 * lit), floor = 0.05 + 0.05 * st(1 - Math.hypot(dx + 8, dy + 10) / 34), v = Math.max(0.02, wall * (0.75 + 0.5 * grain) + floor); r = 0.78 * v; g = 0.43 * v; b = 0.14 * v; } // empty: walls going down into the dark
      else if (q >= 0.42) { const h = 0.62 + 0.2 * (-(dx * -L[0] + dy * -L[1]) / AP) * st(dep * 3) + 0.24 * (fine - 0.5) + 0.2 * (grain - 0.5), sh = st((w - 8) / 7) * 0.25 + 0.75; r = 0.86 * h * sh; g = 0.6 * h * sh; b = 0.3 * h * sh; } // closed with wax
      else { const deep = q < 0.2 ? 1 : 0.72, m = st((w - 7) / 9), body = (0.3 + 0.34 * st(0.5 + (dx * 0.5 + dy * 0.7) / AP)) * (0.55 + 0.45 * m) * deep, hx = dx + 17 + 5 * id, hy = dy + 22, sp = Math.exp(-(hx * hx / 90 + hy * hy / 26)) * 0.95 + Math.exp(-((dx - 20) ** 2 / 260 + (dy - 27) ** 2 / 60)) * 0.22, ring = Math.exp(-((w - 11) ** 2) / 5) * Math.max(0, -lit) * 0.35; r = 0.98 * body + sp + ring; g = 0.5 * body * (0.9 + 0.2 * grain) + sp * 0.9 + ring * 0.75; b = 0.06 * body + sp * 0.68 + ring * 0.4; } // honey, wet and shining
      const wr = (0.5 + 0.22 * lit * st((7 - w) / 5) + 0.16 * st((3 - w) / 3)) * (0.72 + 0.56 * fine), sh2 = 1 - 0.45 * st((13 - w) / 5) * (1 - rim); r = mix(r * sh2, 0.93 * wr, rim); g = mix(g * sh2, 0.62 * wr, rim); b = mix(b * sh2, 0.26 * wr, rim);
      const o = (py * W + px) * 4; D[o] = 255 * Math.pow(st(r), 0.82); D[o + 1] = 255 * Math.pow(st(g), 0.86); D[o + 2] = 255 * Math.pow(st(b), 0.92); D[o + 3] = 255;
    }
    c.putImageData(im, 0, 0); const soft = layer(W, H); soft.filter = "blur(5px)"; soft.drawImage(c.canvas, 0, 0); soft.filter = "none"; soft.globalCompositeOperation = "destination-in"; const g = soft.createRadialGradient(CX, 540, 380, CX, 540, 820); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "#000"); soft.fillStyle = g; soft.fillRect(0, 0, W, H); c.drawImage(soft.canvas, 0, 0); return c.canvas; // sharp in the middle only
  }
  const S = 460, pose = (size, ang, o = {}) => ({ fov: 2 * Math.atan(540 / 40 / (size / BL)), x: 0, y: 0, z: -40, yaw: 0, roll: Math.PI / 2 - 0.02, pitch: -ang, sun: [-0.45, 0.62, 0.75], key: 0.95, hair: 0.0085, phi: 0.14, ...o });
  const shot = (t, size, ang, o, blur = 0) => { const a = layer(S, S), b = layer(S, S), src = meadowBee(t, pose(size, ang, o)); a.filter = blur ? `blur(${blur}px)` : "none"; a.drawImage(src, S / 2 - CX, S / 2 - 540); b.filter = "brightness(0) blur(9px)"; b.drawImage(src, S / 2 - CX, S / 2 - 540); return [a.canvas, b.canvas]; };
  const place = (ctx, [bee, shade], x, y, a = 0) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.globalAlpha = 0.62; ctx.drawImage(shade, -S / 2 + 9, -S / 2 + 13); ctx.globalAlpha = 1; ctx.drawImage(bee, -S / 2, -S / 2); ctx.restore(); };
  const MORE = [[-700, -330, 2.2], [-760, -40, -0.4], [-690, 260, 0.9], [-560, 480, -1.1], [-250, 500, 0.3], [160, 520, 2.9], [560, 480, -2.0], [720, 230, 0.7], [760, -90, 2.5], [650, -380, -2.6], [330, -480, 0.5], [-230, -480, -2.9], [-900, -480, 0.8], [-930, 160, 1.9], [930, 430, -0.6], [920, -260, 1.4]];
  function real(ctx, t0) {
    const t = st10(t0), td = danceT(t0); comb ??= paintComb(); crowd ??= [...CROWD.map((c) => [...c, 0]), ...MORE.map((c) => [...c, 2.2])].map(([x, y, a, bl], i) => [x, y, shot(i * 0.7, 225 + (i % 3) * 9, a, { phi: 0.1 + (i % 4) * 0.05 }, bl)]);
    reset(ctx); ctx.drawImage(comb, 0, 0); ctx.setTransform(1, 0, 0, 1, CX, 540); crowd.forEach(([x, y, s], i) => place(ctx, s, x + Math.sin(t * 2 + i) * 5, y + Math.cos(t * 1.7 + i) * 5, Math.sin(t * 2.2 + i * 2) * 0.09));
    const f = figure(DANCE(td), runL(t)), sh = f.run ? Math.sin(td * TAU * 11) * 0.34 : 0; place(ctx, shot(td, 285, TH - Math.PI / 2 + f.h + sh * 0.35, { phi: 0.16 + (f.run ? 0.12 * Math.sin(td * 50) : 0), wag: sh }), f.p[0], f.p[1]);
    reset(ctx); ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = "#ffe2b4"; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over"; const g = ctx.createRadialGradient(CX, 540, 180, CX, 540, 1050); g.addColorStop(0, "rgba(23,12,6,.06)"); g.addColorStop(1, "rgba(23,12,6,.9)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // how much of the drawing is gone at distance d from the middle: it opens from her outwards, and closes from the edge back to her
  const hole = (t, d) => ease(clamp((seg(t, 50.65, 51.25) * 1.75 - d / 1150) / 0.75)) * (1 - ease(clamp((seg(t, 52.6, 53.24) * 1.75 - (1 - Math.min(1, d / 1150))) / 0.75)));
  SC["10b-dance"] = {
    real, // the real picture alone, for the first and last picture given to a video model
    pic(ctx, t) { if (t > 50.65 && t < 53.24) real(ctx, t); else SC["10c-map"].pic(ctx, t); },
    over(ctx, t) { if (hole(t, 0) >= 1 && hole(t, 1150) >= 1) return; SC["10c-map"].pic(tmpA, t); reset(tmpA); tmpA.globalCompositeOperation = "destination-out"; tmpA.fillStyle = "#000"; for (const [x, y, d] of CELLS.l) { const q = hole(t, d); if (q <= 0) continue; const p = new Path2D(); hexP(p, x + CX, y + 540, R * (q > 0.995 ? 1.05 : 1.01)); tmpA.globalAlpha = q; tmpA.fill(p); } reset(tmpA); reset(ctx); ctx.drawImage(tmpA.canvas, 0, 0); },
  };
}
