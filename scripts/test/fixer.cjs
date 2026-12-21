// Tries the layout fixer (api/fix.js) on saved papers and reports what it fixed, with the app's own checks.
//   node scripts/test/fixer.cjs <page.json ...> [--port 3200] [--effort off|low|high] [--max 8] [--repeat 1] [--retry]
// The files are what diagnose.cjs saves next to its screenshots ({path, size, content}).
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
const files = args.filter((a, i) => !a.startsWith("-") && !/^--(port|effort|max|repeat)$/.test(args[i - 1] ?? ""));

(async () => {
  const { fixMessages, parseEdits } = await import("../../api/fix.js");
  const { tokenCost } = await import("../../api/_lib.js");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${PORT}/`);
  const report = (content, size) => page.evaluate(async ([c, z]) => (await import("/papers.js")).layoutReport(c, z), [content, size]);
  let total = 0;
  const jobs = files.flatMap((f) => Array.from({ length: REPEAT }, () => f));
  await Promise.all(jobs.map(async (f) => {
    const { path, size, content } = JSON.parse(fs.readFileSync(f, "utf8"));
    const before = await report(content, size);
    if (!before.layout.length) return console.log(`${f}: no layout problems`);
    const image = await page.evaluate(async ([c, z]) => (await import("/papers.js")).pagePicture(c, z), [content, size]);
    const problems = "- " + before.layout.slice(0, MAX).join("\n- ");
    let tried = null;
    for (let attempt = 0; attempt < (args.includes("--retry") ? 2 : 1); attempt++) {
      const t0 = Date.now();
      const res = await fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY || "sk-x"}` },
        body: JSON.stringify({ model: "deepseek-flash", max_tokens: EFFORT === "off" ? 4000 : 12000, ...(EFFORT === "off" ? { thinking: { type: "disabled" } } : { reasoning_effort: EFFORT }), messages: fixMessages({ content, problems, image, board: size, path, tried }) }),
      });
      const d = await res.json();
      const ms = Date.now() - t0;
      const cost = tokenCost("deepseek-flash", d.usage);
      total += cost.usd;
      const edits = parseEdits(d.choices?.[0]?.message?.content ?? "");
      const applied = await page.evaluate(([c, e]) => import("/papers.js").then((m) => m.applyEdits(c, e)), [content, edits]);
      const after = applied.applied ? await report(applied.content, size) : before;
      const better = after.layout.length < before.layout.length && after.errors.length <= before.errors.length;
      console.log(`${f.split("/").pop()}${attempt ? " (retry)" : ""}: ${before.layout.length} → ${after.layout.length} problems${after.errors.length > before.errors.length ? " + NEW SCRIPT ERRORS" : ""} | ${edits.length} edits (${applied.applied} applied) | ${(ms / 1000).toFixed(1)}s | out ${cost.out} tokens | $${cost.usd.toFixed(4)} | ${d.choices?.[0]?.finish_reason}`);
      if (args.includes("-vv")) console.log(edits.map((e) => "  EDIT:\n" + e.old + "\n  =>\n" + e.new).join("\n"));
      if (args.includes("-v") || args.includes("-vv")) console.log("  before:\n  - " + before.layout.join("\n  - ") + "\n  after:\n  - " + after.layout.join("\n  - "));
      if (better || !applied.applied) break;
      tried = { answer: edits.map((e) => `<<<<<<< SEARCH\n${e.old}\n=======\n${e.new}\n>>>>>>> REPLACE`).join("\n\n"), left: "- " + after.layout.join("\n- ") };
    }
  }));
  console.log(`total $${total.toFixed(4)}`);
  await browser.close();
})();
