// "Keep asking.": what-the-bee-sees with no voice, slower. Five questions are typed; what is drawn next is the answer.
// cut-times.js: "knots" = [second here, second in what-the-bee-sees]; "asks" = the questions.
{
  const K = CUT.knots, n = K.length, D = K.slice(1).map((k, i) => (k[1] - K[i][1]) / (k[0] - K[i][0])), M = K.map((_, i) => (i === 0 ? D[0] : i === n - 1 ? D[n - 2] : (2 * D[i - 1] * D[i]) / (D[i - 1] + D[i]))); // speed changes without a jolt, and time never runs back
  const story = (t) => { let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++; const [x, y] = K[i], h = K[i + 1][0] - x, u = clamp((t - x) / h), v = u * u, w = v * u; return (2 * w - 3 * v + 1) * y + (w - 2 * v + u) * h * M[i] + (3 * v - 2 * w) * K[i + 1][1] + (w - v) * h * M[i + 1]; };
  for (const e of E) if (e.par === 0.12) e.soft = true; // plain clouds: a question passes over them
  const SIZE = 78, LINE = 98, film0 = window.renderFrame, SLOGAN = words("Keep asking.", CX, 640, 2.05), NAME = words(APP, CX, 880, 0.95); let now = 0;
  const caretOn = (s) => s < 0.25 || Math.floor(s / 0.53) % 2 === 0;
  CUT.end = (text) => { if (!text) return; write(SLOGAN, now, ...CUT.slogan, 13); write(NAME, now, ...CUT.name, 7); const [a, b] = CUT.slogan, w = (wid("Keep asking.") * 2.05) / 2; if (now > b && caretOn(now - b)) stroke([[CX + w + 52, 640 - 140], [CX + w + 52, 640 + 12]], 11, YELLOW, 1); };
  const typeAt = (() => { const m = new Map(); return (q) => { if (!m.has(q)) { let t = q.from + 0.45; const r = rnd(q.x + 7); m.set(q, [...q.text.join("\n")].map((c) => { const a = t; t += c === " " ? 0.075 : c === "\n" ? 0.12 : 0.042 + r() * 0.04; return a; })); } return m.get(q); }; })();
  CUT.typed = () => CUT.asks.map((q) => typeAt(q));
  function ask(ctx, q, t) {
    const a = ramp(t, q.from, q.from + 0.4) * (1 - ramp(t, q.to - 0.6, q.to)); if (a <= 0) return; const at = typeAt(q), k = at.filter((x) => x <= t).length, last = at[at.length - 1];
    if (q.dim) { ctx.globalAlpha = a * 0.55; ctx.fillStyle = "#10061f"; ctx.fillRect(0, 0, W, H); }
    ctx.globalAlpha = a; ctx.font = `500 ${SIZE}px Nunito`; ctx.fillStyle = q.ink; ctx.textBaseline = "alphabetic"; if (q.shade) { ctx.shadowColor = "rgba(20,34,4,.55)"; ctx.shadowBlur = 34; }
    const x = q.center ? q.x - ctx.measureText(q.text[0]).width / 2 : q.x, lines = q.text.join("\n").slice(0, k).split("\n"); lines.forEach((l, i) => ctx.fillText(l, x, q.y + i * LINE)); ctx.shadowBlur = 0;
    const i = lines.length - 1; if (t < last + 0.1 || caretOn(t - last - 0.1)) { ctx.fillStyle = q.ink === "#1f3a33" ? CLAY : YELLOW; ctx.beginPath(); ctx.roundRect(x + ctx.measureText(lines[i]).width + 9, q.y + i * LINE - SIZE * 0.77, 6, SIZE * 0.98, 3); ctx.fill(); } ctx.globalAlpha = 1;
  }
  window.renderFrame = (t, o = {}) => { now = t; film0(story(t), o); reset(out); if (o.text !== false) for (const q of CUT.asks) ask(out, q, t); const b = ramp(t, ...CUT.fade); if (b > 0) { out.fillStyle = `rgba(0,0,0,${b})`; out.fillRect(0, 0, W, H); } reset(out); };
}
