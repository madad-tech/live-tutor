// What every scene shares: easings, the question box, the facts, and two layers. A scene is { pic, over }:
// pic is the picture (a real video may replace it), over is what is drawn on top of it: words, marks, the way in and out.
const SC = {}, GOLD = "#f2c94c", HONEY = "#e0a63a", NIGHT = "#122b26";
const backOut = (x) => { x = clamp(x) - 1; return 1 + 2.4 * x * x * x + 1.4 * x * x; }, outC = (x) => 1 - Math.pow(1 - clamp(x), 3), inC = (x) => Math.pow(clamp(x), 3);
const pop = (t, a, d = 0.45) => (t <= a ? 0 : backOut((t - a) / d)), inout = (t, a, b, i = 0.3, o = 0.25) => outC((t - a) / i) * (1 - ramp(t, b - o, b));
const disc = (ctx, x, y, r, c, a = 1) => { if (r <= 0 || a <= 0) return; ctx.globalAlpha = a; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; };
const shape = (ctx, ps, c, line, lw = 4) => { paintPath(ctx, ps); if (c) { ctx.fillStyle = c; ctx.fill(); } if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.stroke(); } };
const soft = (ps) => toPath(ctl(ps, true), true);
const circleIn = (ctx, x, y, r, draw, ring = GOLD, lw = 6) => { if (r <= 0) return; draw(tmpA); ctx.save(); reset(ctx); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip(); ctx.drawImage(tmpA.canvas, 0, 0); ctx.restore(); wave(ctx, x, y, r, ring, 0.95, lw); };
const tmpA = layer(), tmpB = layer(), tmpC = layer(), tmpM = layer();
// one picture becoming another with no edge: what "draw" paints shows inside a circle whose border is a wide, soft fade
const softIn = (ctx, x, y, r, feather, draw) => { if (r <= 0) return; const c = tmpC; reset(c); c.clearRect(0, 0, W, H); draw(c); reset(c); const g = c.createRadialGradient(x, y, Math.max(0, r - feather), x, y, r); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `rgba(0,0,0,${1 - ease(i / 6)})`); c.globalCompositeOperation = "destination-in"; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalCompositeOperation = "source-over"; reset(ctx); ctx.drawImage(c.canvas, 0, 0); };
const fadeIn = (ctx, a, draw) => { if (a <= 0) return; if (a >= 1) return draw(ctx); const c = tmpC; reset(c); c.clearRect(0, 0, W, H); draw(c); reset(ctx); ctx.globalAlpha = a; ctx.drawImage(c.canvas, 0, 0); ctx.globalAlpha = 1; };
const goldDot = (ctx, x, y, r, a = 1, glowK = 1) => { if (a <= 0 || r <= 0) return; if (glowK) { ctx.save(); ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(x, y, 0, x, y, r * 6); g.addColorStop(0, `rgba(255,214,92,${0.6 * a * glowK})`); g.addColorStop(1, "rgba(242,201,76,0)"); ctx.fillStyle = g; ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12); ctx.restore(); } else disc(ctx, x, y, r * 1.22, "#b9801d", a * 0.55); disc(ctx, x, y, r, "#ffdc6b", a); disc(ctx, x - r * 0.25, y - r * 0.25, r * 0.4, "#fff6d2", a); };

// ---- the question box: the one people type in ----
const boxW = (q) => { out.font = "500 54px Nunito"; return out.measureText(q.text).width + 192; };
function askBox(ctx, q, t) {
  if (t < q.a || t > q.send + 0.4) return; reset(ctx); ctx.font = "500 54px Nunito"; const tw = ctx.measureText(q.text).width, Y = 948, h = 112, full = tw + 60 + 40 + 92, k = pop(t, q.a, 0.4), end = clamp((t - q.send) / 0.34);
  const t0 = q.a + 0.28, t1 = q.send - 0.34, n = Math.round(clamp((t - t0) / (t1 - t0)) * q.text.length), done = n === q.text.length;
  // sent: the box draws together into a gold dot, and the answer spreads from it
  const shut = ease(seg(t, q.send - 0.14, q.send + 0.12)); if (end > 0) { const e = outC(end); wave(ctx, CX, Y, 60 + 330 * e, GOLD, (1 - e) * 0.9, 8 * (1 - e) + 1); } if (shut >= 1) { disc(ctx, CX, Y, 56 * (1 - ease(seg(t, q.send + 0.12, q.send + 0.4))), GOLD); reset(ctx); return; }
  const w = mix(mix(h, full, k), h, shut), press = 1 - 0.14 * Math.sin(clamp((t - q.send + 0.2) / 0.2) * Math.PI); ctx.globalAlpha = clamp(k * 1.6); ctx.shadowColor = "rgba(10,24,20,.38)"; ctx.shadowBlur = 44; ctx.shadowOffsetY = 12; ctx.fillStyle = mixColor("#fffdf8", GOLD, shut); ctx.beginPath(); ctx.roundRect(CX - w / 2, Y - h / 2, w, h, h / 2); ctx.fill(); ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; const vis = clamp(k * 1.6) * (1 - clamp(shut * 2.2)); if (vis <= 0) { reset(ctx); return; } ctx.globalAlpha = vis; ctx.save(); ctx.clip();
  const x = CX - w / 2 + 54; if (k > 0.5) { ctx.fillStyle = INK; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; const s = q.text.slice(0, n); ctx.fillText(s, x, Y + 18); if (!done || Math.floor((t - t1) / 0.3) % 2 === 0) { ctx.fillStyle = CLAY; ctx.beginPath(); ctx.roundRect(x + ctx.measureText(s).width + 5, Y - 30, 5, 60, 2.5); ctx.fill(); } }
  const bx = CX + w / 2 - h / 2, r = 40 * Math.min(1, k) * press; disc(ctx, bx, Y, r, mixColor("#dfe6e0", GOLD, ramp(t, t1 - 0.05, t1 + 0.1)), vis); ctx.globalAlpha = vis; ctx.strokeStyle = INK; ctx.lineWidth = 7 * press; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(bx, Y + 17 * press); ctx.lineTo(bx, Y - 16 * press); ctx.moveTo(bx - 15 * press, Y - 2 * press); ctx.lineTo(bx, Y - 17 * press); ctx.lineTo(bx + 15 * press, Y - 2 * press); ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1;
}
// ---- the facts ----
function factOn(ctx, f, t) {
  if (t < f.a || t > f.b) return; reset(ctx); const o = 1 - ramp(t, f.b - 0.22, f.b), size = f.size ?? 168, al = f.right ? "right" : f.mid ? "center" : "left"; ctx.textAlign = al; ctx.textBaseline = "alphabetic"; let y = f.y;
  const put = (txt, font, a, dy, w) => { const k = outC((t - a) / 0.34); if (k <= 0) return; ctx.font = font; const ww = ctx.measureText(txt).width, x0 = f.right ? f.x - ww : f.mid ? f.x - ww / 2 : f.x; ctx.globalAlpha = k * o; if (f.glow) { ctx.shadowColor = f.glow; ctx.shadowBlur = 34; } ctx.fillStyle = f.ink; for (let i = 0; i < (f.glow ? 3 : 1); i++) { if (i) ctx.globalAlpha = k * o * 0.5; ctx.fillText(txt, f.x, y + (1 - k) * 46 - (1 - o) * 20); } ctx.shadowBlur = 0; };
  if (f.plate) { ctx.font = `800 ${f.plate}px Nunito`; const k = pop(t, f.a, 0.32), w = (ctx.measureText(f.big).width + f.plate * 1.3) * mix(0.6, 1, k), h = f.plate * 1.75; ctx.globalAlpha = clamp(k * 1.5) * o; ctx.shadowColor = "rgba(20,20,8,.3)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8; ctx.fillStyle = "#fffdf8"; ctx.beginPath(); ctx.roundRect(f.x - w / 2, f.y - h / 2, w, h, h / 2); ctx.fill(); ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.save(); ctx.clip(); ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.fillText(f.big, f.x, f.y + f.plate * 0.35); ctx.restore(); ctx.globalAlpha = 1; ctx.textAlign = "left"; return; }
  let big = f.big; if (f.count) big = Math.round(f.count * outC((t - f.a) / 0.75)).toLocaleString("en-US"); if (f.days) big = "Day " + Math.max(1, Math.round(70 * clamp((t - f.days[0]) / (f.days[1] - f.days[0])))); if (f.clock) { const s = Math.round(500 * clamp((t - f.clock[0]) / (f.clock[1] - f.clock[0]))); big = `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`; }
  if (big) put(big, `800 ${size}px Nunito`, f.a); if (f.big2) { y += size * 1.08; put(f.big2, `800 ${size}px Nunito`, f.a + 0.12); } y += big ? 72 : 0; (f.sub ?? []).forEach((s, i) => { put(s, `500 ${f.small ? 34 : 52}px Nunito`, f.a + 0.18 + i * 0.08); y += 62; }); ctx.globalAlpha = 1; ctx.textAlign = "left"; ctx.shadowColor = "transparent";
}
const seg = (t, a, b) => clamp((t - a) / (b - a));
window.renderFrame = (film, o = {}) => {
  const t = story(film); up?.look(t);
  const id = SCENES.find((s) => t < s.to - 1e-6) ?? SCENES[SCENES.length - 1], s = SC[id.id]; reset(out); out.shadowBlur = 0;
  if (o.layer === "over") out.clearRect(0, 0, W, H); else if (o.text === false && s.real) s.real(out, t); else if (!up?.real(out)) s.pic(out, t);
  if (o.text !== false) { reset(out); s.over?.(out, t); if (SHOW_FACTS) for (const f of FACTS) factOn(out, f, t); for (const q of ASKS) up ? up.box(() => askBox(out, q, t), boxW(q)) : askBox(out, q, t); }
  const b = ramp(t, 74.1, 74.95); if (b > 0) { reset(out); out.fillStyle = `rgba(0,0,0,${b})`; out.fillRect(0, 0, W, H); } reset(out);
};
