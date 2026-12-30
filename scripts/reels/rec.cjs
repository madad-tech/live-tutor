// node rec.cjs <name> <take> : one real lesson; saves everything the server answered, to replay later.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const [name, take] = process.argv.slice(2), Q = JSON.parse(fs.readFileSync(__dirname + "/questions.json"))[name];
const out = `${__dirname}/takes/${name}-${take}`; fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 1 });
  p.on("pageerror", (e) => console.log("ERR", e.message));
  await p.request.post("http://localhost:3200/api/login", { data: { dev: `reel-${name}-${take}@localhost` } });
  await p.addInitScript(([MODEL, CAST]) => {
    if (window !== window.top) return;
    localStorage.setItem("lt-voice2", "gpt-coral");if (MODEL) localStorage.setItem("lt-model", MODEL);
    const real = window.fetch, rec = (window.__rec = []);
    window.fetch = async (url, o = {}) => {
      const u = String(url instanceof Request ? url.url : url);
      if (!u.includes("/api/")) return real(url, o);
      const e = { url: u.replace(location.origin, ""), method: o.method ?? "GET", body: typeof o.body === "string" ? o.body : null, t: performance.now(), chunks: [] }; rec.push(e);
      if (u.includes("/api/tts")) { const n = Math.round((JSON.parse(o.body).text.replace(/\[\w+\]\s*/g, "").length * 0.062 + 0.5) * 24000); return new Response(new Uint8Array(n * 2), { status: 200 }); } // silence, as long as the sentence takes: the real voice comes at the end
      if (CAST && u.includes("/api/choreo") && JSON.parse(o.body).kind === "character") { Object.assign(e, { head: CAST.head, status: CAST.status, headers: CAST.headers, chunks: CAST.chunks, end: CAST.end }); return new Response(new Blob(CAST.chunks.map((c) => Uint8Array.from(atob(c[1]), (x) => x.charCodeAt(0)))), { status: CAST.status, headers: CAST.headers }); }
      const r = await real(url, o); e.head = performance.now() - e.t; e.status = r.status; e.headers = Object.fromEntries(r.headers);
      if (!r.body) return r;
      const rd = r.body.getReader();
      const s = new ReadableStream({ async pull(c) { try { const { value, done } = await rd.read(); if (done) { e.end = performance.now() - e.t; return c.close(); } let x = ""; for (let i = 0; i < value.length; i += 8192) x += String.fromCharCode(...value.subarray(i, i + 8192)); e.chunks.push([performance.now() - e.t, btoa(x)]); c.enqueue(value); } catch (err) { e.cut = performance.now() - e.t; c.error(err); } }, cancel(x) { e.cut = performance.now() - e.t; return rd.cancel(x); } });
      return new Response(s, { status: r.status, headers: r.headers });
    };
  }, [process.env.MODEL || "", process.env.CAST ? JSON.parse(fs.readFileSync(process.env.CAST)) : null]);
  await p.goto("http://localhost:3200/app"); await p.waitForTimeout(1200);
  await p.addStyleTag({ path: __dirname + "/page.css" });
  await p.evaluate(() => { const s = document.getElementById("voice"); if (![...s.options].some((o) => o.value === "gpt-coral")) s.append(new Option("c", "gpt-coral")); s.value = "gpt-coral"; s.dispatchEvent(new Event("change")); });
  await p.waitForTimeout(500);
  const t0 = await p.evaluate((q) => { window.__ask = performance.now(); const t = document.getElementById("text"); t.value = q; t.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("composer").requestSubmit(); return window.__ask; }, Q.ask);
  let seen = 0, idle = 0, n = 0; const start = Date.now();
  while (Date.now() - start < 330000) {
    await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({ items: ltTrace.filter((e) => e.ev === "item").length, done: ltTrace.some((e) => e.ev === "done"), st: document.getElementById("avatarBox").dataset.state }));
    if (s.items > seen) { seen = s.items; p.waitForTimeout(1600).then(() => p.screenshot({ path: `${out}/s${String(++n).padStart(2, "0")}.png`, clip: { x: 10, y: 155, width: 520, height: 650 } })).catch(() => {}); }
    if (s.done && s.st === "idle") { if (++idle > 7) break; } else idle = 0;
  }
  await p.screenshot({ path: `${out}/end.png`, clip: { x: 10, y: 155, width: 520, height: 650 } });
  const r = await p.evaluate(async () => { const m = await import("/papers.js"); return { rec: window.__rec, trace: ltTrace, ask: window.__ask, papers: m.listFiles().map((f) => ({ f, size: m.paperSize(f), html: m.getFile(f) })) }; });
  fs.writeFileSync(out + "/rec.json", JSON.stringify(r)); fs.writeFileSync(out + "/ask.json", JSON.stringify(Q.ask)); r.papers.forEach((x) => fs.writeFileSync(`${out}/${x.f}`, x.html));
  const says = r.trace.filter((e) => e.ev === "say"), hush = r.trace.filter((e) => e.ev === "hush").at(-1);
  const voice = says.reduce((a, e) => a + (e.ms || 0), 0) / 1000;
  console.log(`\n== ${name}-${take}: first voice ${((says[0]?.t - t0) / 1000).toFixed(1)}s, voice ${voice.toFixed(1)}s, whole ${((hush?.t - t0) / 1000).toFixed(1)}s, papers ${r.papers.map((x) => x.size.w + "x" + x.size.h)}, chat ${r.rec.filter((e) => e.url.includes("chat")).length}`);
  console.log(r.trace.filter((e) => e.ev === "item").map((e) => " - " + e.text).join("\n"));
  await b.close();
})();
