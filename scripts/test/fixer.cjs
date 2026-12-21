// Tries the layout fixer (api/fix.js) on saved papers and reports what it fixed, with the app's own checks.
//   node scripts/test/fixer.cjs <page.json ...> [--port 3200] [--effort off|low|high] [--max 8] [--repeat 1] [--retry]
// The files are what diagnose.cjs saves next to its screenshots ({path, size, content}), or requests
// the dev server kept with FIX_DUMP=dir (they also hold the picture, the problems and the tutor's
// history). --mode fresh|branch|both: the fixer alone, or continuing the tutor's conversation (needs a
// FIX_DUMP file; run with TAVILY_API_KEY set like the server so the prompt, and the cache, match).
// Needs the dev server running (for the checks, which run in the browser); calls DeepSeek directly
// (NODE_USE_ENV_PROXY=1 in this sandbox). Prints, per page: problems before → after, time, tokens, cost.
const { chromium } = require("playwright");
const fs = require("fs");

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const PORT = opt("--port", "3200");
const EFFORT = opt("--effort", "off");
const MAX = Number(opt("--max", "8"));
const REPEAT = Number(opt("--repeat", "1"));
const MODES = opt("--mode", "fresh") === "both" ? ["fresh", "branch"] : [opt("--mode", "fresh")];
const files = args.filter((a, i) => !a.startsWith("-") && !/^--(port|effort|max|repeat|mode|jobs)$/.test(args[i - 1] ?? ""));

(async () => {
  const { fixMessages, branchMessages, parseEdits } = await import("../../api/fix.js");
  const { tutorPrefix } = await import("../../api/chat.js");
  const stats = {};
  const { tokenCost } = await import("../../api/_lib.js");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${PORT}/`);
  const report = (content, size) => page.evaluate(async ([c, z]) => (await import("/papers.js")).layoutReport(c, z), [content, size]);
  let total = 0;
  const jobs = files.flatMap((f) => MODES.flatMap((mode) => Array.from({ length: REPEAT }, () => [f, mode])));
  // At most 8 at once (108 at once got "upstream request failed" from DeepSeek).
  const pool = (list, n, fn) => { let i = 0; return Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); })); };
  await pool(jobs, Number(opt("--jobs", "8")), (async ([f, mode]) => {
    const saved = JSON.parse(fs.readFileSync(f, "utf8"));
    const { path, size, content } = saved;
    const before = await report(content, size);
    if (!before.layout.length) return console.log(`${f}: no layout problems`);
    const prefix = mode === "branch" ? saved.history && tutorPrefix(saved.history) : null;
    if (mode === "branch" && !prefix) return console.log(`${f}: no history, can't branch`);
    const image = saved.image ?? await page.evaluate(async ([c, z]) => (await import("/papers.js")).pagePicture(c, z), [content, size]);
    const problems = saved.problems ?? "- " + before.layout.slice(0, MAX).join("\n- ");
    const st = (stats[mode] ??= { pages: 0, kept: 0, keptFirst: 0, before: 0, after: 0, calls: 0, usd: 0, ms: 0, inTok: 0, hit: 0, toolCalls: 0 });
    st.pages++; st.before += before.layout.length;
    let best = before.layout.length;
    let tried = null;
    for (let attempt = 0; attempt < (args.includes("--retry") ? 2 : 1); attempt++) {
      const t0 = Date.now();
      const ask = () => fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY || "dummy"}` },
        body: JSON.stringify({ model: "deepseek-flash", max_tokens: EFFORT === "off" ? 4000 : 12000, ...(EFFORT === "off" ? { thinking: { type: "disabled" } } : { reasoning_effort: EFFORT }),
          ...(prefix ? { messages: branchMessages(prefix.messages, { content, problems, image, board: size, path, tried }), tools: prefix.tools } : { messages: fixMessages({ content, problems, image, board: size, path, tried }) }) }),
      }).then((r) => r.json());
      let d = null;
      for (let k = 0; k < 3 && !d?.usage; k++) d = await ask().catch(() => null); // transient 5xx / cut answers
      if (!d?.usage) { console.log(`[${mode}] ${f.split("/").pop()}: DeepSeek failed 3 times`); break; }
      const ms = Date.now() - t0;
      const cost = tokenCost("deepseek-flash", d.usage);
      total += cost.usd;
      const edits = parseEdits(d.choices?.[0]?.message?.content ?? "");
      const applied = await page.evaluate(([c, e]) => import("/papers.js").then((m) => m.applyEdits(c, e)), [content, edits]);
      const after = applied.applied ? await report(applied.content, size) : before;
      const better = after.layout.length < before.layout.length && after.errors.length <= before.errors.length;
      st.calls++; st.usd += cost.usd; st.ms += ms; st.inTok += cost.hit + cost.miss; st.hit += cost.hit;
      if (d.choices?.[0]?.message?.tool_calls?.length) st.toolCalls++;
      if (better) { st.kept++; if (!attempt) st.keptFirst++; best = after.layout.length; }
      console.log(`[${mode}] ${f.split("/").pop()}${attempt ? " (retry)" : ""}: ${before.layout.length} → ${after.layout.length} problems${after.errors.length > before.errors.length ? " + NEW SCRIPT ERRORS" : ""} | ${edits.length} edits (${applied.applied} applied) | ${(ms / 1000).toFixed(1)}s | out ${cost.out} tokens | $${cost.usd.toFixed(4)} | ${d.choices?.[0]?.finish_reason}`);
      if (args.includes("-vv")) console.log(edits.map((e) => "  EDIT:\n" + e.old + "\n  =>\n" + e.new).join("\n"));
      if (args.includes("-v") || args.includes("-vv")) console.log("  before:\n  - " + before.layout.join("\n  - ") + "\n  after:\n  - " + after.layout.join("\n  - "));
      if (better || !applied.applied) break;
      tried = { answer: edits.map((e) => `<<<<<<< SEARCH\n${e.old}\n=======\n${e.new}\n>>>>>>> REPLACE`).join("\n\n"), left: "- " + after.layout.join("\n- ") };
    }
    st.after += best;
  }));
  for (const [mode, x] of Object.entries(stats))
    console.log(`${mode.padEnd(6)}: ${x.pages} pages, fixed better ${x.kept}/${x.pages} (first try ${x.keptFirst}), problems ${x.before} → ${x.after} | ${x.calls} calls, ${(x.ms / x.calls / 1000).toFixed(1)} s/call, $${(x.usd / x.calls).toFixed(5)}/call, cached ${Math.round((100 * x.hit) / x.inTok)}% of ${Math.round(x.inTok / x.calls)} in${x.toolCalls ? `, ${x.toolCalls} tool calls` : ""}`);
  console.log(`total $${total.toFixed(4)}`);
  await browser.close();
})();
