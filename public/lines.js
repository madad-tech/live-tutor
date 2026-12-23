// Finds the lines of text in a picture (a photo of a letter, a screenshot...), with no OCR: only where
// they are, not what they say. The AI is shown a copy of the picture with a number beside each line and
// points at a line by its number: asked for coordinates, it finds objects well but misses lines of text
// on a full page (measured: 1 of 8 on a contract).

const SIDE = 1100; // the picture is examined at this size (its long side)
const MAX_LINES = 90;

// canvas -> [{ x, y, w, h }] in thousandths of the picture, in reading order.
export function findLines(source) {
  const k = Math.min(1, SIDE / Math.max(source.width, source.height));
  const W = Math.max(1, Math.round(source.width * k)), H = Math.max(1, Math.round(source.height * k));
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(source, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;

  // Ink: pixels clearly darker or lighter than their surroundings (uneven light in photos doesn't matter).
  const g = new Float32Array(W * H), sum = new Float64Array((W + 1) * (H + 1));
  for (let i = 0; i < W * H; i++) g[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += g[y * W + x];
      sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row;
    }
  }
  // Dark text and light text are looked for one after the other. Around dark letters the paper itself stands
  // out as "lighter than its surroundings": such false lines are dropped by comparing the ink with the paper.
  const R = 16, dark = new Uint8Array(W * H), light = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1);
      const mean = (sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      const d = g[y * W + x] - mean;
      if (d < -22) dark[y * W + x] = 1;
      else if (d > 22) light[y * W + x] = 1;
    }
  }
  const out = [];
  for (const ink of [dark, light]) {
    for (const l of linesOf(ink, W, H)) {
      const inkV = [], all = [];
      for (let y = l.y; y < l.y + l.h; y++) for (let x = l.x; x < l.x + l.w; x++) { const i = y * W + x; all.push(g[i]); if (ink[i]) inkV.push(g[i]); }
      const mid = (v) => v.sort((p, q) => p - q)[v.length >> 1];
      const diff = mid(all) - mid(inkV);
      if (ink === dark ? diff < 25 : diff > -25) continue;
      if (out.some((o) => overlap(o, l) > 0.4)) continue;
      out.push(l);
    }
  }
  // Reading order: rows first, then left to right within a row.
  out.sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const rows = [];
  for (const b of out) {
    const row = rows.at(-1), mid = b.y + b.h / 2;
    if (row && Math.abs(row.mid - mid) < Math.min(row.h, b.h) * 0.5) row.items.push(b);
    else rows.push({ mid, h: b.h, items: [b] });
  }
  const sorted = rows.flatMap((r) => r.items.sort((a, b) => a.x - b.x));
  if (sorted.length > MAX_LINES) return []; // a texture (grass, a carpet), or far too much to number
  return sorted.map((b) => ({ x: (b.x / W) * 1000, y: (b.y / H) * 1000, w: (b.w / W) * 1000, h: (b.h / H) * 1000 }));
}

const overlap = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
};

function linesOf(ink, W, H) {
  // The pieces of ink (letters, joined letters). Rules, frames and big shapes are left out.
  const letters = components(ink, W, H).filter((b) => b.h <= 70 && b.w <= 220 && b.n >= 3 && !(b.h <= 3 && b.w >= 6) && !(b.w <= 3 && b.h > 40));
  const tall = letters.filter((b) => b.h >= 5);
  if (tall.length < 2) return [];
  // Letters side by side make a line: joined when they are close and at the same height.
  const mask = new Uint8Array(W * H);
  for (const b of tall) {
    const gap = Math.round(Math.min(b.h, 45) * 1.3) + 3, mid = b.y + b.h / 2, half = Math.max(1, b.h * 0.2);
    for (let y = Math.max(0, Math.round(mid - half)); y <= Math.min(H - 1, Math.round(mid + half)); y++)
      for (let x = Math.max(0, b.x - (gap >> 1)); x < Math.min(W, b.x + b.w + (gap >> 1) + 1); x++) mask[y * W + x] = 1;
  }
  const lines = components(mask, W, H).map(() => []);
  const at = components.label;
  for (const b of tall) {
    const id = at[Math.min(H - 1, Math.round(b.y + b.h / 2)) * W + Math.min(W - 1, b.x + (b.w >> 1))];
    if (id) lines[id - 1].push(b);
  }
  const out = [];
  for (const l of lines) {
    if (!l.length) continue;
    const x = Math.min(...l.map((b) => b.x)), y = Math.min(...l.map((b) => b.y));
    const w = Math.max(...l.map((b) => b.x + b.w)) - x, h = Math.max(...l.map((b) => b.y + b.h)) - y;
    if (h < 6 || w < 10 || w < h * 0.9 || (l.length < 2 && w < h * 1.8)) continue;
    out.push({ x, y, w, h });
  }
  return out;
}

// Connected pieces of a mask: [{ x, y, w, h, n }]; components.label holds each pixel's piece number.
function components(mask, W, H) {
  const label = new Int32Array(W * H), out = [], stack = [];
  for (let s = 0; s < W * H; s++) {
    if (!mask[s] || label[s]) continue;
    const id = out.length + 1;
    let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p / W) | 0;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (mask[q] && !label[q]) { label[q] = id; stack.push(q); }
      }
    }
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n });
  }
  components.label = label;
  return out;
}

// The copy the AI sees: the picture with each line's number just left of it. Returns a canvas.
export function numberLines(source, lines, side) {
  const k = Math.min(1, side / Math.max(source.width, source.height));
  const w = Math.round(source.width * k), h = Math.round(source.height * k);
  const fs = Math.max(11, Math.min(17, Math.round(Math.max(w, h) / 85)));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  ctx.font = `700 ${fs}px Arial, sans-serif`;
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => {
    const t = String(i + 1), tw = ctx.measureText(t).width + 4;
    const x = Math.max(0, (l.x / 1000) * w - tw - 3), y = ((l.y + l.h / 2) / 1000) * h;
    ctx.fillStyle = "#d6006c";
    ctx.fillRect(x, y - fs / 2 - 1, tw, fs + 2);
    ctx.fillStyle = "#fff";
    ctx.fillText(t, x + 2, y + 0.5);
  });
  return c;
}
