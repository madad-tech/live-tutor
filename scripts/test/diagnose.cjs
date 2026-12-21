// Run real tutoring sessions in a headless browser and report what happened in each step.
// Needs the dev server running with ADMIN_PASSWORD set (the report is read from /api/admin).
//
//   node scripts/test/diagnose.cjs [sessions.json] [--port 3200] [--password adminpw] [--voice] [--out dir] [--device laptop|phone|phone-land|tablet] [--model deepseek-v4-pro:low]
//
// sessions.json: { "name": ["first message", "follow-up", ...], ... }. Without it, a default set runs.
// Writes results.json and board screenshots (<name>-t<turn>-end.png, -p<n>.png while pointing) to --out.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const PORT = opt("--port", "3200");
const PASSWORD = opt("--password", "adminpw");
const OUT = opt("--out", ".");
// --voice: speak with the voice chosen in the app; --voice gpt-coral (or stella, browser...) picks one.
const VOICE = args.includes("--voice") ? (args[args.indexOf("--voice") + 1]?.startsWith("--") || !args[args.indexOf("--voice") + 1] || args[args.indexOf("--voice") + 1].endsWith(".json") ? "app" : args[args.indexOf("--voice") + 1]) : null;
// --device: the screen to test on (the board takes its shape). Names are Playwright devices except laptop.
const DEVICE = opt("--device", "laptop");
// --model: the AI model picked in the app's dropdown ("model" or "model:effort").
const MODEL = opt("--model", null);
// --fixer off|fresh|branch: off = layout problems go back to the tutor (as before the fixer); fresh = the fixer sees only the page; branch (default) = it continues the tutor's conversation.
const FIXER = opt("--fixer", "on");
const DEVICES = { laptop: { viewport: { width: 1400, height: 800 } }, phone: "iPhone 13", "phone-land": "iPhone 13 landscape", tablet: "iPad (gen 7)" };
const file = args.find((a) => a.endsWith(".json"));
const SESSIONS = file ? JSON.parse(fs.readFileSync(file, "utf8")) : {
  math: ["explain how to solve 2x + 3 = 11 step by step", "now try 5x - 4 = 2x + 8"],
  cell: ["explain the parts of a plant cell", "why is the mitochondria called the powerhouse?", "what's different in an animal cell?"],
  french: ["explique-moi le théorème de Pythagore"],
  chat: ["what's the difference between weather and climate?"],
  quiz: ["quiz me on fractions, one question at a time", "3/4", "I don't know, can you show me?"],
};
fs.mkdirSync(OUT, { recursive: true });
const shot = (name) => path.join(OUT, name);

async function run(browser, name, turns) {
  const vp = opt("--viewport", null)?.split("x").map(Number); // e.g. --viewport 992x849
  const dev = vp ? { viewport: { width: vp[0], height: vp[1] } } : DEVICES[DEVICE] ?? DEVICES.laptop;
  const p = await browser.newPage(typeof dev === "string" ? require("playwright").devices[dev] : dev);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message + " @ " + String(e.stack ?? "").split("\n").slice(1, 3).map((l) => l.trim()).join(" < ")));
  // Top page only: the papers' sandboxed frames have no localStorage (it would throw a page error there).
  if (MODEL) await p.addInitScript((m) => { if (window === window.top) localStorage.setItem("lt-model", m); }, MODEL);
  if (FIXER !== "on") await p.addInitScript((v) => { if (window === window.top) localStorage.setItem("lt-fixer", v); }, FIXER);
  await p.goto(`http://localhost:${PORT}/`);
  if (!VOICE) await p.uncheck("#voiceOut");
  else if (VOICE !== "app") await p.selectOption("#voice", VOICE);
  const out = [];
  for (const [ti, q] of turns.entries()) {
    const nCost = (await p.$$(".msg.cost")).length, nTutor = (await p.$$(".msg.tutor")).length;
    const t0 = Date.now();
    let firstText = null, workDone = null, shots = 0, lastShot = 0, idle = 0;
    const traceFrom = await p.evaluate(() => window.ltTrace.length);
    await p.fill("#text", q);
    await p.press("#text", "Enter");
    while (Date.now() - t0 < 240000) {
      await p.waitForTimeout(250);
      if (!firstText && (await p.$$(".msg.tutor")).length > nTutor) firstText = Date.now() - t0;
      if (!workDone && (await p.$$(".msg.cost")).length > nCost) workDone = Date.now() - t0;
      if (shots < 3 && Date.now() - lastShot > 3000) {
        for (const f of p.frames()) {
          try {
            if (await f.evaluate(() => !!document.querySelector('div[style*="2147483647"]'))) {
              await p.locator("#paperArea").screenshot({ path: shot(`${name}-t${ti}-p${shots++}.png`) });
              lastShot = Date.now();
              break;
            }
          } catch {}
        }
      }
      const st = await p.getAttribute("#avatarBox", "data-state");
      if (workDone && st === "idle") { if (++idle > 8) break; } else idle = 0;
    }
    await p.locator("#boardWrap").screenshot({ path: shot(`${name}-t${ti}-end.png`) });
    // What the student heard and saw: silences once the tutor has started talking, and board changes.
    const tr = await p.evaluate((n) => window.ltTrace.slice(n), traceFrom);
    const t0t = tr.find((e) => e.ev === "ask")?.t ?? 0, doneT = tr.find((e) => e.ev === "done")?.t;
    const gaps = [];
    let firstSay = null, lastHush = null, talking = false;
    for (const e of tr) {
      if (e.ev === "say") { firstSay ??= e.t; if (lastHush != null && !talking && e.t - lastHush > 1200) gaps.push([(lastHush - t0t) / 1000, (e.t - lastHush) / 1000]); talking = true; }
      if (e.ev === "hush") { lastHush = e.t; talking = false; }
    }
    if (doneT && lastHush && doneT - lastHush > 1200 && !tr.some((e) => e.ev === "say" && e.t > lastHush)) gaps.push([(lastHush - t0t) / 1000, (doneT - lastHush) / 1000]);
    const boards = tr.filter((e) => e.ev === "board");
    const heard = tr.filter((e) => e.ev === "item" && e.text).map((e) => e.text);
    out.push({ firstSay: firstSay && (firstSay - t0t) / 1000, silence: gaps.reduce((a, g) => a + g[1], 0), gaps, boardSwaps: boards.filter((b) => !b.live).length, liveFrames: boards.filter((b) => b.live).length, q, firstText, workDone, total: Date.now() - t0 - 2000, cost: await p.$$eval(".msg.cost", (e) => e.at(-1)?.textContent), said: (await p.$$eval(".msg.tutor", (e) => e.at(-1).textContent)).slice(0, 300), heard, repeats: repeatsIn(heard) });
  }
  // The layout fixer works in the background, after the reply: wait for it (2 minutes at most).
  const fixT0 = Date.now();
  while (Date.now() - fixT0 < 120000 && (await p.evaluate(() => { const tr = window.ltTrace; return tr.filter((e) => e.ev === "fix").length > tr.filter((e) => e.ev === "fixed").length + tr.filter((e) => e.ev === "fixfail").length; }))) await p.waitForTimeout(500);
  const fixes = await p.evaluate(() => window.ltTrace.filter((e) => e.ev === "fixed" || e.ev === "fixfail"));
  const id = await p.evaluate(() => JSON.parse(localStorage.getItem("lt-lesson")).id);
  // What the automatic checks still find in the final papers (script errors, overlaps, cut-off text).
  const left = await p.evaluate(async () => { const m = await import("/papers.js"); const o = {}; for (const f of m.listFiles()) o[f] = await m.checkPaper(f); return o; });
  // The final papers, to look at or to try the layout fixer on again (scripts/test/fixer.cjs).
  const papers = await p.evaluate(async () => { const m = await import("/papers.js"); return m.listFiles().map((f) => ({ path: f, size: m.paperSize(f), content: m.getFile(f) })); });
  for (const x of papers) fs.writeFileSync(path.join(OUT, `${name}-${x.path.replace(/[^\w.-]/g, "_")}.json`), JSON.stringify(x));
  const board = await p.evaluate(async () => { const m = await import("/papers.js"); return m.listFiles().map((f) => f + " " + m.paperSize(f).w + "x" + m.paperSize(f).h).join(", "); });
  await p.close();
  return { name, id, turns: out, errs, left, board, fixes };
}

// Sentences the student heard twice in one reply (same test as the app's saidBefore: all the meaning
// words of a short sentence, or 3/4 of a long one, were in one earlier sentence).
const STOP = new Set("a an the and or but so of to in on at by for with from into onto as is are was were be been being it its this that these those there here then than we you your our us they them their he she his her i me my will would can could do does did has have had just now let lets see look".split(" "));
const CONTRAST_WORD = /^(\d+|[a-z]|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|million|billion|half|quarter|first|second|third|fourth|fifth|last|left|right|up|down|top|bottom|north|south|east|west|plus|minus|positive|negative|january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter)$/;
const words = (s) => new Set((String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w)));
function repeatsIn(heard) {
  const out = [], seen = [];
  for (const h of heard) {
    const w = words(h);
    if (w.size >= 3 && seen.some((o) => {
      let n = 0, contrast = false;
      for (const x of w) if (o.has(x)) n++; else if (CONTRAST_WORD.test(x)) contrast = true;
      return !contrast && (w.size < 8 ? n === w.size : n / w.size >= 0.75);
    })) out.push(h);
    seen.push(w);
  }
  return out;
}

(async () => {
  const browser = await chromium.launch(VOICE ? { args: ["--autoplay-policy=no-user-gesture-required"] } : {});
  const results = await Promise.all(Object.entries(SESSIONS).map(([n, t]) => run(browser, n, t)));
  await browser.close();
  for (const r of results) {
    const res = await fetch(`http://localhost:${PORT}/api/admin?view=session&id=${r.id}`, { headers: { authorization: "Bearer " + PASSWORD } });
    r.steps = res.ok ? (await res.json()).steps : [];
  }
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 1));

  const s = (v) => (v ? (v / 1000).toFixed(1) + "s" : "-");
  for (const r of results) {
    console.log(`\n===== ${r.name} [${DEVICE}: ${r.board || "no papers"}]${r.errs.length ? "  PAGE ERRORS: " + r.errs.join(" | ") : ""}`);
    for (const [f, v] of Object.entries(r.left ?? {})) console.log(` final ${f}: ${v ? v.replace(/\n/g, " | ") : "no problems found"}`);
    for (const x of r.fixes ?? []) console.log(` fixer on ${x.path}: ${x.ev === "fixfail" ? "failed" : `${x.before} → ${x.after} problems, ${x.kept ? "kept" : "NOT kept"}`}, ${(x.ms / 1000).toFixed(1)}s`);
    const fixUsd = r.steps.filter((st) => st.kind === "fix").reduce((a, st) => a + (st.cost ?? 0), 0);
    if (fixUsd) console.log(` fixer cost: $${fixUsd.toFixed(4)} (${r.steps.filter((st) => st.kind === "fix").length} requests)`);
    for (const t of r.turns) console.log(` Q: ${t.q}\n   first text ${s(t.firstText)} | work done ${s(t.workDone)} | all spoken ${s(t.total)} | ${t.cost}\n   heard: first audio ${t.firstSay != null ? t.firstSay.toFixed(1) + "s" : "-"} | silent gaps ${t.silence.toFixed(1)}s${t.gaps.length ? " (" + t.gaps.map((g) => g[1].toFixed(1) + "s at " + g[0].toFixed(0) + "s").join(", ") + ")" : ""} | board: ${t.boardSwaps} changes, ${t.liveFrames} live frames\n   said: ${t.said.slice(0, 200)}${t.repeats?.length ? `\n   ⚠ heard twice: ${t.repeats.map((x) => `"${x.slice(0, 70)}"`).join(", ")}` : ""}`);
    const results = new Map();
    for (const st of r.steps) for (const m of st.input ?? []) if (m.role === "tool") results.set(m.id, m.content);
    r.steps.forEach((st, i) => {
      const u = st.usage ?? {};
      console.log(`  step ${i + 1}${st.kind ? ` [${st.kind}]` : ""}: in ${(u.hit ?? 0) + (u.miss ?? 0)} (cached ${u.hit ?? 0}) out ${u.out ?? 0} ${st.finish ?? ""}${st.interrupted ? " INTERRUPTED" : ""}${st.error ? " ERROR " + st.error : ""}`);
      for (const c of st.output?.tool_calls ?? []) {
        let a = {};
        try { a = JSON.parse(c.arguments); } catch {}
        const res = results.get(c.id) ?? "";
        const bad = /^Error|errors when it runs|Problem:|Not finished/.test(res);
        const tiny = c.name === "write_file" && String(a.content ?? "").length < 200 ? `  ⚠ content ${JSON.stringify(String(a.content ?? "").slice(0, 60))}` : "";
        console.log(`      ${c.name}${c.name === "point" ? `[${a.effect} ${a.selector ?? JSON.stringify(a.region)}${a.final ? " final" : ""}]` : `(${a.path ?? ""})`}${tiny}${bad ? "  ✗ " + res.slice(0, 120) : ""}`);
      }
    });
  }
})();
