// The drawing benchmark, without the tutor: takes the saved pages of a benchmark folder (run.cjs), gives them the app's
// second look (public/look.js and /api/review, as in a lesson), and saves them as a new folder for judge.mjs.
//
//   node scripts/bench/repair.cjs --port 3200 --from dir --out dir [--rounds 2] [--only moon-0,lens] [--parallel 3]
//
// The same page before and after is a far sharper comparison than two lessons, which differ a lot from one time to
// the next (two runs of the same version: 71% against 29%), and it costs about a third of a lesson. --rounds 0 only
// shows the pages again with the code of the server on that port (for changes in lt-draw.js or papers.js) and runs
// the app's checks on them.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const base = `http://localhost:${opt("--port", "3200")}`, FROM = opt("--from"), OUT = opt("--out"), ROUNDS = Number(opt("--rounds", 2)), PARALLEL = Number(opt("--parallel", 3));
const only = opt("--only", "").split(",").filter(Boolean);
const htmlOf = (x) => x.shot.replace(/\.png$/, ".html");
// A page may show its parts one after the other with timers: the picture has to wait for the last one.
const settled = (html) => (/setTimeout\(/.test(html) ? 8000 : 3000);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const lessons = JSON.parse(fs.readFileSync(path.join(FROM, "lessons.json"), "utf8")).filter((l) => l.pages?.length && (!only.length || only.includes(l.topic) || only.includes(`${l.topic}-${l.run}`)));
  const jobs = lessons.flatMap((l) => l.pages.map((x) => ({ l, x })));
  const browser = await chromium.launch();
  await Promise.all([...Array(PARALLEL)].map(async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 } }), p = await ctx.newPage();
    const signIn = () => p.request.post(`${base}/api/login`, { data: { dev: `bench-${Math.random().toString(36).slice(2, 10)}@localhost` } });
    await signIn();
    await p.goto(`${base}/app`);
    await p.waitForTimeout(2000);
    while (jobs.length) {
      const { l, x } = jobs.shift();
      await signIn(); // a new account for each page: no limit is reached
      const said = l.said.replace(/^Hi! Ask me anything.*?whenever you like\.\s*/, "");
      const r = await p.evaluate(async ([html, file, size, question, said, max]) => {
        const m = await import("/papers.js"), { lookAgain, toCorrect } = await import("/look.js");
        if (m.usesMath(html)) await m.loadMath();
        m.setBoardSize(size);
        m.putPaper(file, html, size);
        const t0 = performance.now(), look = { cost: 0 };
        try {
          look.rounds = await lookAgain(file, { question, said, max, ask: async (body) => {
            const res = await fetch("/api/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), d = await res.json();
            if (!res.ok) throw new Error(d.error);
            look.cost += d.cost ?? 0;
            (look.ms ??= []).push(d.ms);
            return d;
          } });
          look.spoken = toCorrect(look.rounds);
        } catch (e) { look.error = e.message; }
        look.took = Math.round(performance.now() - t0);
        const now = m.getFile(file);
        return { look, html: now, doc: m.paperDoc(now, { size }), problems: (await m.checkPaper(file)) || "", empty: await m.emptySpots(file) };
      }, [fs.readFileSync(path.join(FROM, htmlOf(x)), "utf8"), x.file, x.size, l.q, said, ROUNDS]);
      const s = await browser.newPage({ viewport: { width: x.size.w, height: x.size.h } }), errors = [];
      s.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
      await s.setContent(r.doc);
      await s.waitForTimeout(settled(r.html));
      await s.screenshot({ path: path.join(OUT, x.shot) });
      await s.close();
      fs.rmSync(path.join(OUT, x.shot.replace(/\.png$/, ".jpg")), { force: true }); // the judge's copy of an older picture
      fs.writeFileSync(path.join(OUT, htmlOf(x)), r.html);
      Object.assign(x, { errors, empty: r.empty, chars: r.html.length, problems: r.problems.split("\n").filter((t) => t.startsWith("- ")).map((t) => t.slice(2)), look: ROUNDS ? r.look : undefined });
    }
    await ctx.close();
  }));
  await browser.close();
  fs.writeFileSync(path.join(OUT, "lessons.json"), JSON.stringify(lessons, null, 1));
  const all = lessons.flatMap((l) => l.pages), sum = (f) => all.reduce((n, x) => n + (f(x) || 0), 0), mid = (list) => list.sort((a, b) => a - b)[list.length >> 1];
  console.log(`${path.basename(OUT)}: ${all.length} pages, ${sum((x) => x.problems.length)} problems on ${sum((x) => !!x.problems.length)} of them, ${sum((x) => !!x.errors.length)} with a script error, ${sum((x) => x.empty.length)} empty spots`);
  if (!ROUNDS) return;
  const rounds = all.flatMap((x) => x.look.rounds ?? []);
  console.log(`  second look: ${(rounds.length / all.length).toFixed(1)} rounds a page, ${sum((x) => x.look.rounds?.some((r) => r.done))} pages changed, ${(rounds.reduce((n, r) => n + r.done, 0) / all.length).toFixed(1)} repairs a page, ${rounds.filter((r) => r.why).length} rounds dropped, ${sum((x) => !!x.look.error)} failed; a round ${(mid(all.flatMap((x) => x.look.ms ?? [])) / 1000).toFixed(0)} s, all ${(mid(all.map((x) => x.look.took)) / 1000).toFixed(0)} s, $${(sum((x) => x.look.cost) / all.length).toFixed(5)} a page`);
  for (const x of all) for (const r of x.look.rounds ?? []) { if (r.why) console.log(`  dropped, ${x.shot}: ${r.why.slice(0, 200)}`); for (const s of r.aloud ?? []) console.log(`  said (${s.kind}), ${x.shot}: "${s.said}" -> ${s.true}`); }
})();
