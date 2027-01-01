// The recorded lesson instead of the server, and a loudspeaker that writes down what it plays.
(() => {
  if (window !== window.top) return;
  const { rec, voice, speed, hold } = window.__DATA, real = window.fetch.bind(window), used = new Set(), un = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  localStorage.setItem("lt-voice2", "gpt-coral"); window.__plays = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // videos with the finished drawing first: no point (a waiting point keeps the board as it is) before the whole drawing is on the board
  const ready = () => window.__open || window.ltTrace?.some((e) => e.ev === "board" && !e.live);
  window.fetch = async (url, o = {}) => {
    const u = String(url instanceof Request ? url.url : url).replace(location.origin, ""); if (!u.startsWith("/api/")) return real(url, o);
    if (u.startsWith("/api/tts")) { const t = JSON.parse(o.body).text, c = t.replace(/\[\w+\]\s*/g, "").trim(), v = voice[c]; if (hold && c === hold && !window.__open) { window.__held = true; await new Promise((r) => (window.__go = () => { window.__open = true; r(); })); } await wait(150); return new Response(v ? un(v) : new Uint8Array(2 * Math.round((t.length * 0.062 + 0.5) * 24000)), { status: 200 }); }
    const c = rec.map((e, i) => [e, i]).filter(([e, i]) => !used.has(i) && e.url.split("?")[0] === u.split("?")[0] && e.method === (o.method ?? "GET")); if (!c.length) return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    const slim = (b) => { try { const { session, image, picture, board, ...r } = JSON.parse(b); return JSON.stringify(r); } catch { return b ?? ""; } }, me = slim(o.body), same = (b) => { const x = slim(b); let n = 0; while (n < x.length && x[n] === me[n]) n++; return n / Math.max(1, x.length, me.length); };
    if (u.includes("/api/chat")) (window.__asks ??= []).push(o.body); const [e, i] = u.includes("choreo") ? c.reduce((a, b) => (same(b[0].body) > same(a[0].body) + 1e-9 ? b : a)) : c[0]; used.add(i);
    const chat = u.includes("/api/chat"), k = chat ? speed : 6; if (hold && chat && window.__asks.length > 1) while (!ready()) await wait(50); await wait((e.head || 0) / k);
    return new Response(new ReadableStream({ async start(s) { let at = e.head || 0; for (const [t, b] of e.chunks) { if (t - at > 60) { await wait((t - at) / k); at = t; } while (hold && window.__held && !window.__open) await wait(40); if (o.signal?.aborted) return; try { s.enqueue(un(b)); } catch { return; } /* the name of the next tool tells the app that the page is complete; its first point has to wait */ if (hold && chat && /"name":"(point|direct)"/.test(atob(b))) for (let n = 1; !ready(); n++) { await wait(50); if (n % 100 === 0) s.enqueue(new TextEncoder().encode(": \n")); }  } s.close(); } }), { status: e.status, headers: e.headers });
  };
  // A paper still being written has its scripts off (sandbox=""). A frame without scripts can't be given the clock: scripts on, but the paper's own taken out.
  const P = HTMLIFrameElement.prototype, sa = P.setAttribute, sd = Object.getOwnPropertyDescriptor(P, "srcdoc");
  P.setAttribute = function (k, v) { if (k === "sandbox") { this.live = v === ""; v = "allow-scripts"; } return sa.call(this, k, v); };
  Object.defineProperty(P, "srcdoc", { ...sd, set(v) { sd.set.call(this, this.live ? v.replace(/<script[\s\S]*?(<\/script>|$)/gi, "") : v); } });
  let playing = null;
  class AC { constructor() { this.state = "running"; this.destination = {}; this.sampleRate = 48000; } get currentTime() { return performance.now() / 1000; } resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { return Promise.resolve(); }
    createAnalyser() { return { fftSize: 512, connect() {}, getByteTimeDomainData(a) { const p = playing, i0 = p ? Math.floor(((performance.now() - p.t) / 1000) * 24000) : 0; for (let i = 0; i < a.length; i++) a[i] = 128 + 127 * (p ? p.d[i0 + i] || 0 : 0); } }; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    createBuffer(c, n, rate) { const d = new Float32Array(n); return { duration: n / rate, length: n, sampleRate: rate, numberOfChannels: 1, getChannelData: () => d }; }
    createBufferSource() { const s = { connect() {}, onended: null, start() { const d = s.buffer.getChannelData(0), me = (playing = { t: performance.now(), d }); let x = ""; const b = new Uint8Array(Int16Array.from(d, (v) => Math.max(-1, Math.min(1, v)) * 32767).buffer); for (let i = 0; i < b.length; i += 8192) x += String.fromCharCode(...b.subarray(i, i + 8192)); s.log = { t: performance.now(), pcm: btoa(x) }; window.__plays.push(s.log); s.end = () => { if (s.over) return; s.over = true; if (playing === me) playing = null; s.onended?.(); }; s.id = setTimeout(s.end, s.buffer.duration * 1000); }, stop() { if (s.log && !s.over) s.log.stop = performance.now(); clearTimeout(s.id); setTimeout(() => s.end?.(), 1); } }; return s; } }
  window.AudioContext = window.webkitAudioContext = AC;
})();
