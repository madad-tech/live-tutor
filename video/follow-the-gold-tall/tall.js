// The tall film (1080 x 1920, for phones). The scenes are the same code as the wide one and keep its coordinates: here the canvas is tall, and a camera
// says which part of each scene it shows. Where a scene is laid out differently, its file asks window.TALL.
window.TALL = (() => {
  const TW = 1080, TH = 1920, P = CanvasRenderingContext2D.prototype, own = Object.fromEntries(["setTransform", "fillRect", "clearRect", "drawImage"].map((k) => [k, P[k]]));
  let V = [1, 0, 0]; // scale, and where the scene's 0, 0 is on the screen
  const full = (x, y, w, h) => (x === 0 && y === 0 && w === 1920 && h === 1080) || (x === -1920 && y === -1080 && w === 5760 && h === 3240);
  // the whole screen, in the coordinates the context has now
  const cover = (c) => { const m = c.getTransform().inverse(), q = [[0, 0], [TW, 0], [0, TH], [TW, TH]].map(([x, y]) => m.transformPoint({ x, y })), xs = q.map((p) => p.x), ys = q.map((p) => p.y); return [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) - Math.min(...xs) + 2, Math.max(...ys) - Math.min(...ys) + 2]; };
  const raw = (c, draw) => { c.save(); own.setTransform.call(c, 1, 0, 0, 1, 0, 0); draw(); c.restore(); };
  P.setTransform = function (...m) { if (this.tall !== "scene") return own.setTransform.apply(this, m); const [a, b, c, d, e, f] = m, [s, x, y] = V; return own.setTransform.call(this, a * s, b * s, c * s, d * s, e * s + x, f * s + y); };
  P.fillRect = function (...r) { return own.fillRect.apply(this, this.tall === "scene" && full(...r) ? cover(this) : r); };
  P.clearRect = function (...r) { if (this.tall === "small") r = [0, 0, TW / 8, TH / 8]; return own.clearRect.apply(this, this.tall === "scene" && full(...r) ? cover(this) : r); };
  P.drawImage = function (img, ...r) {
    const from = img.tall; if (!this.tall) return own.drawImage.call(this, img, ...r);
    if (from === "small") return raw(this, () => own.drawImage.call(this, img, 0, 0, TW, TH)); // the glow of the chalk
    if (from === "scene") return raw(this, () => own.drawImage.call(this, img, 0, 0, this.canvas.width, this.canvas.height));
    if (img.width === 2560 && img.height === 1440) return raw(this, () => { this.translate(TW / 2, TH / 2); this.rotate(Math.PI / 2); own.drawImage.call(this, img, -1280, -720); }); // the chalkboard, turned
    return own.drawImage.call(this, img, ...r);
  };
  const size = (w, h) => (w === 1920 && h === 1080 ? [TW, TH, "scene"] : w === 240 && h === 135 ? [TW / 8, TH / 8, "small"] : [w, h]), mark = (c, kind) => { if (kind) { c.tall = c.canvas.tall = kind; if (kind === "scene") c.setTransform(1, 0, 0, 1, 0, 0); } return c; };
  // ---- the camera: second of the pictures, scale, and the scene's point that stands in the middle of the screen, "at" from the top ----
  const CAM = [
    [0, 1.1, 491, 490, 870], [0.35, 1.1, 560, 490, 870], [0.8, 1.1, 800, 490, 870], [1.25, 1.1, 945, 490, 870], [1.8, 1.1, 1010, 490, 870], [2.6, 1.1, 1015, 490, 870], [4.9, 1.1, 1015, 490, 870], [6.2, 1.06, 1115, 460, 870],
    [10.1, 1.06, 1115, 460, 870], [12.4, 1.2, 960, 500, 870], [41.6, 1.2, 960, 500, 870], [44, 0.88, 960, 300, 870], [47.4, 0.88, 960, 300, 870], [49.8, 1.778, 960, 540, 960], [50.4, 1.778, 960, 540, 960], [51.6, 1.778, 1010, 540, 960], [52.7, 1.778, 1010, 540, 960], [54.3, 1.1, 960, 540, 960], [75, 1.1, 960, 540, 960],
  ];
  const cam = (t) => { let i = 1; while (i < CAM.length - 1 && t > CAM[i][0]) i++; const a = CAM[i - 1], b = CAM[i]; let k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))); if (t > 1.8) k = k * k * k * (k * (k * 6 - 15) + 10); return [1, 2, 3, 4].map((j) => (j === 1 ? Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * k) : a[j] + (b[j] - a[j]) * k)); };
  const put = ([s, x, y, at]) => { V = [s, TW / 2 - x * s, at - y * s]; };
  let real = null; // the picture of the real shot for this moment: 1920 wide, with room above and below (real.py)
  return {
    size, mark, look: (t) => put(cam(t)), box: (draw, w = 0) => { const keep = V; put([Math.min(1.1, 984 / w), 960, 948, 1440]); draw(); V = keep; }, // the question box has its own place on the screen
    setReal: async (src) => { if (!src) return (real = null); const i = new Image(); i.src = src; await i.decode(); real = i; }, real: (ctx) => { if (!real) return false; ctx.imageSmoothingQuality = "high"; const h = (real.height * 1920) / real.width; own.drawImage.call(ctx, real, 0, 540 - h / 2, 1920, h); return true; },
  };
})();
