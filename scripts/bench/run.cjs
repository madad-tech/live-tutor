// The drawing benchmark, step 1: real lessons on fixed topics, in the real app, with the real AI.
//
//   node scripts/bench/run.cjs --port 3200 --out dir [--set dev|held] [--only moon,lens] [--runs 1] [--parallel 3]
//                              [--device laptop|phone] [--model deepseek-flash] [--character] [--password adminpw]
//
// Needs the dev server on that port with ADMIN_PASSWORD (the costs are read back from /api/admin). For each lesson it
// keeps the final pages as the student sees them (<topic>-<run>-p<n>.png and .html) and writes lessons.json: speed,
// cost, tokens, what the app's own checks still find, what was said. Then judge.mjs compares two such folders.
//
// The voice is a pretend one that takes as long as real speech (about 62 ms per character), so silences, "explain
// now" reminders and fixes come at the same moments as for a student. A lesson is over when the tutor's work is done,
// not when everything was spoken. The character's own requests are left out (it stands on a layer over the page).
const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const PORT = opt("--port", "3200"), OUT = opt("--out", "bench-out"), PASSWORD = opt("--password", "adminpw");
const RUNS = +opt("--runs", 1), PARALLEL = +opt("--parallel", 3), FROM = +opt("--from", 0), MODEL = opt("--model", null);
const DEVICE = opt("--device", "laptop");
const all = JSON.parse(fs.readFileSync(opt("--topics", path.join(__dirname, "topics.json")), "utf8"))[opt("--set", "dev")];
const only = opt("--only", null)?.split(",");
const topics = Object.entries(all).filter(([k]) => !only || only.includes(k));
fs.mkdirSync(OUT, { recursive: true });
const base = `http://localhost:${PORT}`;

// Speech that takes its time but makes no sound (the sandbox has no voices).
function pretendVoice(msPerChar) {
  if (window !== window.top) return;
  let now = null;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.rate = 1; this.pitch = 1; } };
  const end = () => { const u = now; now = null; if (u) { clearTimeout(u.timer); u.onend?.({}); } };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { now = u; setTimeout(() => u.onstart?.({}), 40); u.timer = setTimeout(end, 40 + u.text.length * msPerChar); },
    cancel: end, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false,
  } });
}

async function lesson(browser, name, run) {
  const { q } = all[name], id = `${name}-${run}`;
  const ctx = await browser.newContext(DEVICE === "phone" ? devices["iPhone 13"] : { viewport: { width: 1400, height: 800 } });
  const p = await ctx.newPage();
  const out = { topic: name, run, q, pageErrors: [] };
  p.on("pageerror", (e) => out.pageErrors.push(e.message.slice(0, 200)));
  try {
    await p.addInitScript(pretendVoice, 62);
    if (MODEL) await p.addInitScript((m) => { if (window === window.top) localStorage.setItem("lt-model", m); }, MODEL);
    if (!args.includes("--character")) await p.route("**/api/choreo", (r) => r.fulfill({ status: 503, body: "off in the benchmark" }));
    await p.route("**/api/memory", (r) => r.fulfill({ status: 503, body: "off in the benchmark" }));
    // A new account each time: nothing is remembered from another lesson.
    const login = await p.request.post(`${base}/api/login`, { data: { dev: `bench-${id}-${Math.random().toString(36).slice(2, 8)}@localhost` } });
    if (!login.ok()) throw new Error("sign-in failed: " + (await login.text()));
    await p.goto(`${base}/app`);
    await p.evaluate(() => {
      const v = document.getElementById("voice"), c = document.getElementById("voiceOut");
      v.value = "browser"; v.dispatchEvent(new Event("change"));
      c.checked = true; c.dispatchEvent(new Event("change"));
    });
    await p.fill("#text", q);
    await p.press("#text", "Enter");
    await p.waitForFunction(() => window.ltTrace.some((e) => e.ev === "done"), null, { timeout: 300000, polling: 200 });
    const tr = await p.evaluate(() => window.ltTrace);
    const t0 = tr.find((e) => e.ev === "ask").t, at = (e) => (e ? (e.t - t0) / 1000 : null);
    out.firstHeard = at(tr.find((e) => e.ev === "say"));
    out.firstLive = at(tr.find((e) => e.ev === "board" && e.live));
    out.firstPage = at(tr.find((e) => e.ev === "board" && !e.live));
    out.done = at(tr.find((e) => e.ev === "done"));
    // Silences of more than 1.2 s while the tutor was still working: gaps between two sentences, and the tail from
    // its last sentence to the end of its work (nobody waits then, but the page can still change).
    out.gaps = 0; out.tail = 0;
    let hush = null;
    for (const e of tr) {
      const quiet = hush != null && e.t - hush > 1200 ? (e.t - hush) / 1000 : 0;
      if (e.ev === "say") { out.gaps += quiet; hush = null; }
      if (e.ev === "hush") hush = e.t;
      if (e.ev === "done") { out.tail = quiet; break; }
    }
    out.silence = out.gaps + out.tail;
    out.looks = tr.filter((e) => e.ev === "look").map((e) => e.rounds); // what the second look found and repaired, page by page
    out.corrected = tr.filter((e) => e.ev === "look" && e.spoken).map((e) => e.spoken); // what it asked the tutor to correct aloud
    out.boardChanges = tr.filter((e) => e.ev === "board" && !e.live).length;
    out.said = await p.evaluate(() => [...document.querySelectorAll(".msg.tutor:not(.note)")].map((e) => e.textContent).join(" "));
    const lessonId = await p.evaluate(() => { const k = Object.keys(localStorage).find((k) => k.startsWith("lt-lesson")); return k ? JSON.parse(localStorage.getItem(k)).id : null; });
    const papers = await p.evaluate(async () => {
      const m = await import("/papers.js"), list = [];
      for (const f of m.listFiles()) list.push({ file: f, size: m.paperSize(f), problems: (await m.checkPaper(f)) || "", empty: await m.emptySpots(f), html: m.getFile(f), doc: m.paperDoc(m.getFile(f), { size: m.paperSize(f) }) });
      return list;
    });
    out.pages = [];
    for (const [i, paper] of papers.entries()) {
      const shot = `${id}-p${i}.png`;
      const s = await browser.newPage({ viewport: { width: paper.size.w, height: paper.size.h } });
      const errors = [];
      s.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
      await s.setContent(paper.doc);
      await s.waitForTimeout(/setTimeout\(/.test(paper.html) ? 8000 : 3000); // a page may show its parts one after the other with timers
      await s.screenshot({ path: path.join(OUT, shot) });
      await s.close();
      fs.writeFileSync(path.join(OUT, `${id}-p${i}.html`), paper.html);
      out.pages.push({ file: paper.file, shot, size: paper.size, errors, empty: paper.empty, problems: paper.problems.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2)), chars: paper.html.length });
    }
    const res = lessonId && (await fetch(`${base}/api/admin?view=session&id=${lessonId}`, { headers: { authorization: "Bearer " + PASSWORD } }));
    const steps = res?.ok ? (await res.json()).steps : [];
    const sum = (list, f) => list.reduce((n, s) => n + (f(s) || 0), 0);
    const kinds = {};
    for (const s of steps) kinds[s.kind || "tutor"] = (kinds[s.kind || "tutor"] || 0) + (s.cost || 0);
    out.cost = sum(steps, (s) => s.cost);
    out.costs = kinds;
    out.requests = steps.filter((s) => !s.kind).length;
    out.tokens = { hit: sum(steps, (s) => s.usage?.hit), miss: sum(steps, (s) => s.usage?.miss), out: sum(steps, (s) => s.usage?.out) };
    out.stepErrors = steps.filter((s) => s.error).map((s) => String(s.error).slice(0, 200));
    fs.writeFileSync(path.join(OUT, `${id}-steps.json`), JSON.stringify(steps));
  } catch (e) {
    out.failed = e.message.split("\n")[0].slice(0, 300);
  }
  await ctx.close();
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const queue = [];
  for (let r = FROM; r < FROM + RUNS; r++) for (const [k] of topics) queue.push([k, r]);
  const file = path.join(OUT, "lessons.json"), done = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
  await Promise.all([...Array(PARALLEL)].map(async (_, w) => {
    await new Promise((r) => setTimeout(r, w * 1500));
    while (queue.length) {
      const [k, r] = queue.shift();
      const l = await lesson(browser, k, r);
      const old = done.findIndex((x) => x.topic === k && x.run === r);
      if (old >= 0) done.splice(old, 1);
      done.push(l);
      fs.writeFileSync(file, JSON.stringify(done, null, 1));
      console.log(`${path.basename(OUT)} ${k}-${r}: ${l.failed ? "FAILED " + l.failed : `${l.pages.length} page(s), ${l.done.toFixed(0)} s, heard ${l.firstHeard?.toFixed(1)} s, silent gaps ${l.gaps.toFixed(0)} s, after the last sentence ${l.tail.toFixed(0)} s, ${l.requests} requests, $${l.cost.toFixed(4)}, problems left ${l.pages.reduce((n, p) => n + p.problems.length, 0)}, repairs ${l.looks.map((rounds) => rounds.map((r) => (r.why ? "refused" : r.done)).join("+")).join(" and ") || "-"}${l.stepErrors.length ? ", STEP ERRORS " + l.stepErrors.join(" | ") : ""}`}`);
    }
  }));
  await browser.close();
})();
