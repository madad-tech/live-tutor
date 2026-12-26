// 10b. Her home for real: bees on a honeycomb, one dancing for the others. The real shot is ai/10b-dance.mp4; the drawn scene is made after it (5-home.js),
// so each drawn cell can turn real, and back, where it stands. Here is only the way in and out, laid over the real shot.
{
  // how much of the drawing is gone at distance d from the middle: it opens from her outwards, and closes from the edge back to her
  const hole = (t, d) => ease(clamp((seg(t, 50.72, 51.42) * 1.75 - d / 1150) / 0.75)) * (1 - ease(clamp((seg(t, 52.6, 53.24) * 1.75 - (1 - Math.min(1, d / 1150))) / 0.75)));
  SC["10b-dance"] = {
    pic(ctx, t) { SC["10c-map"].pic(ctx, t); },
    over(ctx, t) { if (hole(t, 0) >= 1 && hole(t, 1150) >= 1) return; SC["10c-map"].pic(tmpA, t); reset(tmpA); tmpA.globalCompositeOperation = "destination-out"; tmpA.fillStyle = "#000"; for (const [x, y, d] of CELLS.l) { const q = hole(t, d * REALZ); if (q <= 0) continue; const p = new Path2D(); hexP(p, x * REALZ + CX, y * REALZ + 540, CELLS.R * REALZ * (q > 0.995 ? 1.05 : 1.01)); tmpA.globalAlpha = q; tmpA.fill(p); } reset(tmpA); reset(ctx); ctx.drawImage(tmpA.canvas, 0, 0); },
  };
}
