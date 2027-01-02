// 2b. Why she stays up: the forces on her, drawn while she flies. Her weight pulls her down and she sinks; every stroke of her wings pushes air down, and the air pushes back: the lift grows until it
// is as long as the weight, and she stays up. Then she leans forward: the same push now also carries her ahead (thrust), until the drag of the air is as large. The arrows keep the lengths that follow from each other:
// lift = weight, thrust = lift x tan(LEAN) = drag. The lift beats with the wings as in the computed air (AIR.force, air.py). All times here are seconds of the film (filmAt), not of the pictures.
{
  const FORCE_NAMES = false; // true writes one word at each arrow (Weight, Air, Lift, Thrust, Drag); the owner had them removed (2027-01-02)
  const UP = GOLD, DOWN = "#f58b6c", AIRY = "#8fdcc6", L = 235, LEAN = (25 * Math.PI) / 180, PUSH = L * Math.tan(LEAN), X0 = 1190, WINGY = 285, TOP = [X0, WINGY], BELLY = [X0, 520], NOSE = [1402, 452], TAIL = [792, 482];
  const T = { weight: 5.25, falls: 5.7, air: 6.55, lift: 6.9, same: 8.75, lean: 9.3, split: 9.95, front: 10.55, drag: 11.1, away: 13.35 };
  const gone = (f) => ease(seg(f, T.away, T.away + 0.55)), leaning = (f) => ease(seg(f, T.lean, T.lean + 0.7));
  window.sink = (t) => { const f = filmAt(t), low = 46 * (1 - ease(seg(f, 13, 14))); return f < T.falls ? 0 : f < 7.05 ? 118 * seg(f, T.falls, 7.05) ** 2 : mix(118, low, ease(seg(f, 7.05, 8.6))); }; // she falls, faster and faster, until the wings carry her
  window.leanOf = (t) => { const f = filmAt(t); return 0.21 * leaning(f) - 0.11 * ease(seg(f, 13, 14)); }; // then she goes on like that to the flower (2-meadow.js)
  window.calmAir = (t) => { const f = filmAt(t); return ease(seg(f, T.weight - 0.2, T.weight + 0.7)) * (1 - ease(seg(f, 13.2, 14.1))); }; // the whirls step back behind the arrows
  // how large the lift is now, 1 = as large as her weight
  const BEAT = 20 / 30, FO = window.AIR?.force?.map((p) => -p[1]) ?? [], mean = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += FO[Math.min(FO.length - 1, Math.max(0, i))] ?? 0; return s / (b - a); }, beatOf = (f) => { if (!FO.length) return 0; const k = (f - 3.9) * 30, i = Math.floor(k), sm = (i) => mean(i - 2, i + 3), all = mean(i - 20, i + 21); return clamp((mix(sm(i), sm(i + 1), k - i) - all) / (Math.abs(all) + 1e-6), -1, 1); };
  const lift = (f) => { const g = ease(seg(f, T.lift, T.lift + 0.95)), over = 0.17 * ease(seg(f, 7.5, 7.95)) * (1 - ease(seg(f, 8.15, T.same - 0.1))), p = 0.14 * (1 - 0.8 * ease(seg(f, 8.2, T.same))); return Math.max(0, g + over + g * p * beatOf(f)); };

  // an arrow from A, "len" long: first its outline with its points, then its colour
  function arrow(ctx, A, a, len, c, k, { w = 13, head = 35, hl = 56, alpha = 1, pts = 1 } = {}) {
    alpha *= ramp(len, 14, 44); if (k <= 0 || alpha <= 0) return; const h0 = hl; hl = Math.min(hl, len * 0.6); head = Math.max(w * 1.5, (head * hl) / h0); const P = [[0, 0], [0, w], [len - hl, w], [len - hl, head], [len, 0]], both = [...P, ...P.slice(1, 4).reverse().map(([x, y]) => [x, -y])], path = (q) => { const p = new Path2D(); q.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); return p; };
    ctx.save(); ctx.translate(...A); ctx.rotate(a); ctx.lineJoin = ctx.lineCap = "round"; const full = path(both), col = ease((k - 0.45) / 0.55), pen = ease(k / 0.62); full.closePath();
    ctx.globalAlpha = alpha * col * 0.75; ctx.strokeStyle = NIGHT; ctx.lineWidth = 19; ctx.stroke(full); ctx.globalAlpha = alpha * col; ctx.fillStyle = ctx.strokeStyle = c; ctx.lineWidth = 5; ctx.fill(full); ctx.stroke(full);
    const D = plen(P) * 1.02, show = alpha * (1 - ramp(k, 0.85, 1)); if (show > 0) { ctx.globalAlpha = show; ctx.strokeStyle = PAPER; ctx.lineWidth = 3; ctx.setLineDash([D * pen, D * 2]); ctx.stroke(path(P)); ctx.stroke(path(P.map(([x, y]) => [x, -y]))); ctx.setLineDash([]); }
    ctx.globalAlpha = alpha * mix(1, 0.75, ramp(k, 0.85, 1)) * pts; ctx.fillStyle = "#fffdf8"; ctx.strokeStyle = INK; ctx.lineWidth = 1.6; const n = pen * 5; both.forEach(([x, y], i) => { const j = i < 5 ? i : 8 - i; if (n < j + 0.3 || j === 1 || j === 2) return; ctx.beginPath(); ctx.rect(x - 4, y - 4, 8, 8); ctx.fill(); ctx.stroke(); }); ctx.restore(); ctx.globalAlpha = 1;
  }
  function name(ctx, s, x, y, c, k, al = "left") { // written from left to right
    if (!FORCE_NAMES || k <= 0.03) return; ctx.save(); ctx.font = "800 50px Nunito"; ctx.textBaseline = "middle"; ctx.textAlign = "left"; const w = ctx.measureText(s).width, x0 = al === "left" ? x : al === "right" ? x - w : x - w / 2; ctx.beginPath(); ctx.rect(x0 - 12, y - 50, (w + 24) * k, 100); ctx.clip(); ctx.lineJoin = "round"; ctx.strokeStyle = NIGHT; ctx.lineWidth = 12; ctx.globalAlpha = 0.8; ctx.strokeText(s, x0, y); ctx.globalAlpha = 1; ctx.fillStyle = c; ctx.fillText(s, x0, y); ctx.restore();
  }
  const line = (ctx, a, b, k, al) => { if (k > 0 && al > 0) dash(ctx, [a, [mix(a[0], b[0], k), mix(a[1], b[1], k)]], PAPER, 3.5, 3, 13, al); };
  const same = (ctx, x, y, a, n, k) => { if (k <= 0) return; ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.strokeStyle = PAPER; ctx.lineWidth = 6; ctx.lineCap = "round"; for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 17; ctx.beginPath(); ctx.moveTo(u, -27 * k); ctx.lineTo(u, 27 * k); ctx.strokeStyle = NIGHT; ctx.lineWidth = 13; ctx.stroke(); ctx.strokeStyle = PAPER; ctx.lineWidth = 6; ctx.stroke(); } ctx.restore(); }; // the marks geometry uses for two equal lengths

  // behind her: at every stroke the wings push the air down, and backward too when she leans
  window.forcesUnder = (ctx, t) => {
    const f = filmAt(t); if (f < T.air || f > 14) return; const go = 1 - gone(f), first = Math.ceil((T.air - 3.9 - 0.5 * BEAT) / (BEAT / 2)), quiet = 1 - 0.45 * ease(seg(f, T.same, T.lean)); // the wing is in the middle of its way at every half beat
    for (let m = first; ; m++) { const born = 3.9 + 0.5 * BEAT + m * (BEAT / 2); if (born > f) break; const u = (f - born) / 1.05; if (u >= 1 || born > T.away) continue; const lean = LEAN * leaning(born), a = Math.PI / 2 + lean, far = 60 + 390 * (1 - (1 - u) ** 1.7), al = Math.min(1, u * 5) * (1 - ramp(u, 0.5, 1)) * go * quiet; [-225, -125, 125, 225].forEach((x, i) => { const s = X0 + x * (1 + 0.16 * u), p = [s + Math.cos(a) * far, WINGY + 20 + Math.sin(a) * far + Math.abs(x) * 0.06]; arrow(ctx, p, a - (x / 225) * 0.13, 88, AIRY, 1, { w: 8, head: 24, hl: 38, alpha: al, pts: 0 }); }); }
  };
  // in front of her: the four forces
  window.forcesOver = (ctx, t) => {
    const f = filmAt(t); if (f < T.weight || f > 14) return; const g = 1 - gone(f), K = (a, d = 0.6) => seg(f, a, a + d) * 1, N = (a) => ease(seg(f, a, a + 0.35)) * g, th = LEAN * leaning(f), split = ease(seg(f, T.split, T.split + 0.5)), up = L * lift(f), move = ease(seg(f, T.front, T.front + 0.6));
    // faster: the air rushes past
    const rush = ease(seg(f, T.split, T.front + 0.7)) * (1 - ease(seg(f, 13.2, 14))); if (rush > 0) { const r = rnd(8); ctx.strokeStyle = CHALK; ctx.lineCap = "round"; ctx.lineWidth = 3; for (let i = 0; i < 26; i++) { const y = -420 + ((i + r()) / 26) * 1900, v = 900 + r() * 900, l = 90 + r() * 200, x = 2150 - ((r() * 2700 + (f - T.split) * v) % 2700), far = Math.abs(y - 440) < 170 ? 0.35 : 1; ctx.globalAlpha = 0.5 * rush * far * (0.4 + 0.6 * r()); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y); ctx.stroke(); } ctx.globalAlpha = 1; }
    // her weight
    arrow(ctx, BELLY, Math.PI / 2, L * (0.35 + 0.65 * ease(seg(f, T.weight, T.weight + 0.45))) * g, DOWN, K(T.weight, 0.7)); name(ctx, "Weight", X0, BELLY[1] + L + 42, DOWN, N(T.weight + 0.35), "mid"); name(ctx, "Air", X0 - 305, BELLY[1] + 118, AIRY, ease(seg(f, T.air + 0.45, T.air + 0.75)) * (1 - ease(seg(f, T.lean - 0.35, T.lean))), "right");
    // the lift; leaning, it is a slanted push made of two
    if (f > T.lift) { const tip = [X0 + up * Math.tan(th), WINGY - up], ghost = (1 - split) + split * 0.4 * (1 - move); if (th > 0) arrow(ctx, TOP, th - Math.PI / 2, (up / Math.cos(th)) * g, UP, 1, { alpha: ghost }); if (th === 0 || split > 0) arrow(ctx, TOP, -Math.PI / 2, up * g, UP, th === 0 ? K(T.lift, 0.7) : split);
      const la = split * (1 - move); line(ctx, [X0, WINGY - up], tip, split, la); line(ctx, [X0 + PUSH, WINGY], tip, split, la); name(ctx, "Lift", mix(X0 + 52, X0 - 52, ease(seg(f, T.lean - 0.05, T.lean + 0.5))) - 92 * ease(seg(f, T.lean - 0.05, T.lean + 0.5)), WINGY - L + 26, UP, N(T.lift + 0.4)); }
    if (f > T.split) { const b = 1 + 0.05 * Math.sin((f / BEAT) * TAU); arrow(ctx, [mix(X0, NOSE[0], move), mix(WINGY, NOSE[1], move)], 0, PUSH * g * mix(1, b, move), UP, K(T.split, 0.6)); name(ctx, "Thrust", NOSE[0] + PUSH / 2 + 16, NOSE[1] + 72, UP, N(T.front + 0.35), "mid"); }
    if (f > T.drag) { arrow(ctx, TAIL, Math.PI, PUSH * ease(seg(f, T.drag, T.drag + 0.5)) * g, DOWN, K(T.drag, 0.7)); name(ctx, "Drag", TAIL[0] - PUSH / 2, TAIL[1] + 72, DOWN, N(T.drag + 0.35), "mid"); }
    const eq = (f < T.lean + 0.6 ? pop(f, T.same, 0.35) * (1 - ease(seg(f, T.lean - 0.15, T.lean + 0.1))) : pop(f, T.front + 0.35, 0.35)) * (1 - ease(seg(f, T.away - 0.15, T.away + 0.1))); same(ctx, X0, WINGY - L * 0.4, -Math.PI / 2, 2, eq); same(ctx, X0, BELLY[1] + L * 0.4, Math.PI / 2, 2, eq);
  };
}
