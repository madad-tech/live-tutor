// Real sessions where the user shows something: a picture, a PDF or a link. Needs the dev server running.
//   node scripts/test/show.cjs cases.json [--port 3200] [--out dir] [--device "iPhone 13"]
// cases.json: { "name": { "files": ["bill.jpg"], "turns": ["why is it so high?", "follow-up"] }, ... }
// Prints, per turn: first words, total time, requests, cost, each point (what it said, where), and saves a
// screenshot of the board at each point.
const { chromium, devices } = require("playwright");
const fs = require("fs"), path = require("path");
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const PORT = opt("--port", "3200"), OUT = opt("--out", "."), DEVICE = opt("--device", null);
const cases = JSON.parse(fs.readFileSync(args[0], "utf8")), base = path.dirname(path.resolve(args[0]));
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const browser = await chromium.launch();
  for (const [name, c] of Object.entries(cases)) {
    const p = await browser.newPage(DEVICE ? devices[DEVICE] : { viewport: { width: 1400, height: 800 } });
    p.on("pageerror", (e) => console.log("  PAGE ERROR", e.message));
    await p.request.post(`http://localhost:${PORT}/api/login`, { data: { dev: `show-${name}@localhost` } });
    await p.goto(`http://localhost:${PORT}/app`);
    await p.evaluate(() => { const v = document.getElementById("voiceOut"); v.checked = false; v.dispatchEvent(new Event("change")); });
    await p.waitForTimeout(1000);
    for (const [i, q] of c.turns.entries()) {
      if (i === 0 && c.files) { await p.setInputFiles("#attachFile", c.files.map((f) => path.join(base, f))); await p.waitForFunction(() => !document.querySelector(".chip.wait")); }
      const before = await p.evaluate(() => ({ n: window.ltTrace.length, tutor: document.querySelectorAll(".msg.tutor").length, usd: JSON.parse(localStorage.getItem("lt-cost") || "{}") }));
      let reqs = 0; const count = (r) => { if (r.url().endsWith("/api/chat")) reqs++; }; p.on("request", count);
      const t0 = Date.now();
      await p.fill("#text", q); await p.click("#send");
      let first = 0, shots = 0, seen = new Set();
      for (;;) {
        await p.waitForTimeout(150);
        const s = await p.evaluate((n) => ({ done: window.ltTrace.slice(n.n).some((e) => e.ev === "done"), text: [...document.querySelectorAll(".msg.tutor")].slice(n.tutor).map((e) => e.textContent).join(""), status: document.getElementById("status").textContent }), before);
        if (s.text && !first) first = Date.now() - t0;
        for (const f of p.frames()) {
          if (f === p.mainFrame()) continue;
          const mark = await f.evaluate(() => { const o = document.getElementById("lt-ov"); return o ? (o.dataset.n ??= String(Math.random())) : ""; }).catch(() => "");
          if (mark && !seen.has(mark)) { seen.add(mark); await p.waitForTimeout(950); await p.screenshot({ path: path.join(OUT, `${name}-t${i + 1}-p${++shots}.png`) }); }
        }
        if ((s.done && s.status === "Ready") || Date.now() - t0 > 150000) break;
      }
      p.off("request", count);
      await p.screenshot({ path: path.join(OUT, `${name}-t${i + 1}-end.png`) });
      const r = await p.evaluate(() => ({ usd: JSON.parse(localStorage.getItem("lt-cost") || "{}"), h: JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("lt-lesson:"))) || "{}").history ?? [] }));
      console.log(`\n== ${name} ${i + 1}: "${q}"  first ${first} ms, total ${((Date.now() - t0) / 1000).toFixed(1)} s, ${reqs} requests, cost ${JSON.stringify(before.usd)} -> ${JSON.stringify(r.usd)}`);
      const from = r.h.findLastIndex((m) => m.role === "user" && typeof m.content === "string" && !m.content.startsWith("[Automatic"));
      for (const m of r.h.slice(from)) {
        if (m.role === "assistant" && m.content) console.log("  say:", m.content.slice(0, 600));
        for (const t of m.tool_calls ?? []) { const a = JSON.parse(t.function.arguments); console.log(`  ${t.function.name}`, t.function.name === "point" ? `${a.path} ${a.selector ?? JSON.stringify(a.region)} ${a.effect}: ${a.say}` : JSON.stringify(a).slice(0, 160)); }
        if (m.role === "tool" && /^(Error|Not)/.test(m.content)) console.log("  ->", m.content.slice(0, 160));
      }
    }
    await p.close();
  }
  await browser.close();
})();
