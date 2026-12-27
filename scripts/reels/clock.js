// Every page and paper gets a clock that only moves when the renderer says so: __step(ms).
(() => {
  if (window.__step) return;
  const RD = Date, rst = window.setTimeout.bind(window), BASE = 1798366990000; let T = 0, id = 1, q = [], raf = [];
  Performance.prototype.now = () => T;
  window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(BASE + T); } static now() { return BASE + T; } };
  const add = (f, ms, a, every) => { const e = { id: id++, at: T + Math.max(1, +ms || 0), f, a, every: every ? Math.max(1, +ms || 0) : 0 }; q.push(e); return e.id; }, del = (i) => { q = q.filter((e) => e.id !== i); };
  window.setTimeout = (f, ms, ...a) => add(f, ms, a); window.setInterval = (f, ms, ...a) => add(f, ms, a, true); window.clearTimeout = window.clearInterval = del;
  window.requestAnimationFrame = (f) => { raf.push([id, f]); return id++; }; window.cancelAnimationFrame = (i) => { raf = raf.filter((r) => r[0] !== i); };
  let s = 7; Math.random = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const call = (f, ...a) => { try { typeof f === "function" ? f(...a) : (0, eval)(f); } catch (e) { console.error("in page: " + e.message); } };
  const mine = new WeakSet(), breath = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  window.__step = async (dt) => {
    const end = T + dt;
    for (let n = 0; n < 400; n++) { let e = null; for (const x of q) if (x.at <= end && (!e || x.at < e.at || (x.at === e.at && x.id < e.id))) e = x; if (!e) break; T = Math.max(T, e.at); if (e.every) e.at = T + e.every; else del(e.id); call(e.f, ...e.a); await breath(); }
    T = end; const r = raf; raf = []; for (const [, f] of r) call(f, T); await breath();
    for (const a of document.getAnimations()) { try { if (!mine.has(a)) { if (a.playState !== "running") continue; mine.add(a); a.pause(); a.currentTime = 0; continue; } const L = a.effect?.getComputedTiming().endTime ?? Infinity, c = (+a.currentTime || 0) + dt * (a.playbackRate || 1); if (c >= L) { a.finish(); } else a.currentTime = c; } catch {} }
    for (const v of document.querySelectorAll("svg")) if (!v.ownerSVGElement) { try { v.pauseAnimations(); v.setCurrentTime(T / 1000); } catch {} }
    return T;
  };
  window.__now = () => T;
})();
