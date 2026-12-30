// The drawing benchmark, step 2: a blind judge looks at the pages of two benchmark folders (run.cjs).
//
//   node scripts/bench/judge.mjs pair <folder A> <folder B> [--set dev|held] [--model gpt-6.1-terra:low] [--cross] [--once] [--only moon,lens]
//   node scripts/bench/judge.mjs score <folder> [--set dev|held] [--model ...]
//
// pair: for each topic, which page is better: correct, clear, beautiful, overall. Each pair is judged twice, with
// the two pages swapped, so that a liking for the first or the second place cancels out. The judge is never told
// which version is which. --cross compares every run of A with every run of B (else run 0 with run 0, ...);
// --once looks at each pair in one order only, half of the pairs swapped (the judge gave the same answer in both
// orders 12 times out of 14: more lessons say more than more looks at the same one).
// score: each lesson alone: the topic's facts (yes / no / absent) and 1-10 for clear and beautiful.
// Answers are kept in <folder B>/judge-<...>.json and not asked for again. Needs OPENAI_API_KEY (or GEMINI_API_KEY
// for a gemini-... judge, which is free but slow). The judge is never the model that draws.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [mode, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : d);
const dirs = rest.filter((a, i) => !a.startsWith("--") && !(rest[i - 1]?.startsWith("--") && !["--cross", "--once", "--quiet"].includes(rest[i - 1])));
const [MODEL, EFFORT = "low"] = opt("--model", "gpt-6.1-terra:low").split(":");
const TOPICS = JSON.parse(fs.readFileSync(opt("--topics", path.join(path.dirname(fileURLToPath(import.meta.url)), "topics.json")), "utf8"))[opt("--set", "dev")];
const only = opt("--only", null)?.split(",");
const PARALLEL = +opt("--parallel", 6);
// US$ per 1M tokens (developers.openai.com/api/docs/pricing, 2026-12-30): input, cached input, output.
const PRICE = { "gpt-6-luna": [0.1, 0.01, 0.5], "gpt-6.1-terra": [1, 0.05, 5], "gpt-6.2-sol": [2, 0.1, 10], "deepseek-chat": [0.3, 0.006, 1.2] }; // DeepSeek: half of this off-peak

const LOOK = `The pages were drawn live by an AI tutor while it talked, to answer the question of a curious person who is not an expert. You are an expert in the subject and a demanding art director. You see each page as that person sees it at the end.`;
const PAIR = `You compare two versions, A and B, of the page (or pages) made for the same question. ${LOOK}

First look closely at each version and write down what it really shows, above all what is wrong with it: wrong facts, parts in the wrong place, names on the wrong thing, things on top of each other, text that is cut off, tiny or unreadable, pieces that hang loose, large empty areas. Then go through the facts: "yes" = drawn right, "no" = drawn wrong or contradicted, "absent" = not shown.
Then say which version is better, "A", "B" or "tie" (only when you really can't separate them):
- correct: fewer wrong or misleading things in the drawing, names and numbers.
- clear: the drawing itself explains the answer at a glance; everything can be read, is named, and has room.
- beautiful: closer to the work of a professional illustrator or designer: composition, shapes, colors, light and depth, finish.
- overall: the one you would show to the person who asked. Something wrong that misleads weighs more than beauty; between two pages that are right, the clearer and more beautiful drawing wins. More text is not better.
Answer with JSON only: {"A": "what it shows and what is wrong", "B": "the same for B", "facts": [{"A": "yes|no|absent", "B": "yes|no|absent"}, one per fact], "correct": "A|B|tie", "clear": "A|B|tie", "beautiful": "A|B|tie", "overall": "A|B|tie", "why": "one sentence"}`;
const SCORE = `You grade the page (or pages) made for a question. ${LOOK}

First look closely and write down what it really shows, above all what is wrong with it: wrong facts, parts in the wrong place, names on the wrong thing, things on top of each other, text that is cut off, tiny or unreadable, pieces that hang loose, large empty areas. Then go through the facts: "yes" = drawn right, "no" = drawn wrong or contradicted, "absent" = not shown.
Then give whole marks from 1 to 10:
- correct: 10 = nothing wrong or misleading; 7 = a small slip; 4 = one thing that misleads; 1 = mostly wrong.
- clear: 10 = the drawing explains the answer at a glance, everything named, readable and with room; 7 = small flaws; 4 = hard to follow or crowded, some text unreadable; 1 = can't be understood.
- beautiful: 10 = a professional illustrator's finished work; 7 = good, pleasant, some depth; 5 = plain shapes, like a quick slide; 3 = clumsy; 1 = broken.
Use the whole range and be strict. Answer with JSON only: {"shows": "what it shows and what is wrong", "facts": ["yes|no|absent", one per fact], "correct": n, "clear": n, "beautiful": n}`;

const lessons = (dir) => JSON.parse(fs.readFileSync(path.join(dir, "lessons.json"), "utf8")).filter((l) => TOPICS[l.topic] && (!only || only.includes(l.topic)));
function picture(dir, shot) {
  const png = path.join(dir, shot), jpg = png.replace(/\.png$/, ".jpg");
  if (!fs.existsSync(jpg)) execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-q:v", "3", jpg]);
  return { type: "image_url", image_url: { url: "data:image/jpeg;base64," + fs.readFileSync(jpg).toString("base64") } };
}
// The last three pages at most (a lesson rarely has more).
const pages = (dir, l, name) => (l.pages?.length ? l.pages.slice(-3).flatMap((p, i, a) => [{ type: "text", text: `${name}${a.length > 1 ? `, page ${i + 1} of ${a.length}` : ""}:` }, picture(dir, p.shot)]) : [{ type: "text", text: `${name}: no page was drawn at all.` }]);
const question = (t) => ({ type: "text", text: `The question: "${t.q}"\nFacts a right drawing respects:\n${t.facts.map((f, i) => `${i + 1}. ${f}`).join("\n")}` });

let spent = 0;
// A free Gemini key allows 5 requests a minute: --every 12500 (milliseconds between two requests) keeps to that.
const EVERY = +opt("--every", MODEL.startsWith("gemini") ? 12500 : 0);
let next = 0;
async function turn() {
  const at = Math.max(Date.now(), next);
  next = at + EVERY;
  await new Promise((r) => setTimeout(r, at - Date.now()));
}
async function ask(system, content) {
  const [url, key, limit] = MODEL.startsWith("gemini") ? ["https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "GEMINI_API_KEY", { max_tokens: 6000 }]
    : MODEL.startsWith("deepseek") ? ["https://api.deepseek.com/chat/completions", "DEEPSEEK_API_KEY", { max_tokens: 16000 }]
    : ["https://api.openai.com/v1/chat/completions", "OPENAI_API_KEY", { max_completion_tokens: 6000 }];
  let last = "";
  for (let i = 0; i < 5; i++) {
    try {
      await turn();
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env[key] || "dummy"}` },
        body: JSON.stringify({ model: MODEL, reasoning_effort: EFFORT, ...limit, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content }] }),
        signal: AbortSignal.timeout(150000),
      });
      const text = await res.text();
      if (!res.ok) { last = `${res.status} ${text.slice(0, 200)}`; if (res.status === 400 || res.status === 401) break; await new Promise((r) => setTimeout(r, res.status === 429 ? 8000 * (i + 1) : 2000)); continue; }
      const data = JSON.parse(text), u = data.usage ?? {}, p = PRICE[MODEL] ?? [0, 0, 0], hit = u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0;
      const usd = ((u.prompt_tokens - hit) * p[0] + hit * p[1] + (u.completion_tokens ?? 0) * p[2]) / 1e6;
      spent += usd;
      return { ...JSON.parse(data.choices[0].message.content.replace(/^```(?:json)?\s*|\s*```$/g, "")), usd, tokens: [u.prompt_tokens, u.completion_tokens] };
    } catch (e) { last = e.message; await new Promise((r) => setTimeout(r, 1500)); }
  }
  return { error: last };
}
async function pool(jobs) {
  await Promise.all([...Array(PARALLEL)].map(async () => { while (jobs.length) await jobs.shift()(); }));
}
const saveTo = (file) => ({ data: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {}, save() { fs.writeFileSync(file, JSON.stringify(this.data, null, 1)); } });
const tag = MODEL + "-" + EFFORT;

if (mode === "pair") {
  const [a, b] = dirs, la = lessons(a), lb = lessons(b);
  const file = path.join(b, `judge-${path.basename(a)}-${tag}.json`), store = saveTo(file), jobs = [];
  const names = Object.keys(TOPICS);
  for (const y of lb) for (const x of la.filter((x) => x.topic === y.topic && (rest.includes("--cross") || x.run === y.run))) for (const swap of [false, true]) {
    if (rest.includes("--once") && swap !== !!((names.indexOf(y.topic) + x.run + y.run) % 2)) continue;
    const key = `${y.topic}|${x.run}|${y.run}|${swap ? "BA" : "AB"}`;
    if (store.data[key] && !store.data[key].error) continue;
    jobs.push(async () => {
      const first = swap ? pages(b, y, "Version A") : pages(a, x, "Version A"), second = swap ? pages(a, x, "Version B") : pages(b, y, "Version B");
      const r = await ask(PAIR, [question(TOPICS[y.topic]), ...first, ...second]);
      // From here on "a" and "b" are the folders, whatever place they had.
      const who = (v) => (v === "tie" ? "tie" : (v === "A") !== swap ? "a" : "b");
      store.data[key] = r.error ? r : { correct: who(r.correct), clear: who(r.clear), beautiful: who(r.beautiful), overall: who(r.overall), facts: (r.facts ?? []).map((f) => (swap ? { a: f.B, b: f.A } : { a: f.A, b: f.B })), a: swap ? r.B : r.A, b: swap ? r.A : r.B, why: r.why, swap, usd: r.usd, tokens: r.tokens };
      store.save();
    });
  }
  await pool(jobs);
  summary(store.data, path.basename(a), path.basename(b));
} else if (mode === "score") {
  const [d] = dirs, file = path.join(d, `score-${tag}.json`), store = saveTo(file), jobs = [];
  for (const l of lessons(d)) {
    const key = `${l.topic}|${l.run}`;
    if (store.data[key] && !store.data[key].error) continue;
    jobs.push(async () => { store.data[key] = await ask(SCORE, [question(TOPICS[l.topic]), ...pages(d, l, "The page")]); store.save(); });
  }
  await pool(jobs);
  const v = Object.values(store.data).filter((s) => !s.error), mean = (k) => (v.reduce((n, s) => n + s[k], 0) / v.length).toFixed(2), f = v.flatMap((s) => s.facts ?? []), share = (x) => `${Math.round((100 * f.filter((y) => y === x).length) / f.length)}%`;
  console.log(`${path.basename(d)} (${v.length} lessons): correct ${mean("correct")}, clear ${mean("clear")}, beautiful ${mean("beautiful")} | facts right ${share("yes")}, wrong ${share("no")}, absent ${share("absent")} | judge $${spent.toFixed(3)}${Object.values(store.data).some((s) => s.error) ? " | ERRORS " + Object.values(store.data).find((s) => s.error).error : ""}`);
}

// Share of wins of B, a tie counting half, per criterion; and by topic for "overall".
function summary(data, a, b) {
  const v = Object.entries(data).filter(([, r]) => !r.error);
  const share = (k, list = v) => list.reduce((n, [, r]) => n + (r[k] === "b" ? 1 : r[k] === "tie" ? 0.5 : 0), 0) / (list.length || 1);
  const pct = (x) => `${Math.round(100 * x)}%`;
  const topics = [...new Set(v.map(([k]) => k.split("|")[0]))];
  const by = topics.map((t) => [t, share("overall", v.filter(([k]) => k.startsWith(t + "|")))]);
  const fact = (s) => { const f = v.flatMap(([, r]) => r.facts.map((x) => x[s])); return ["yes", "no", "absent"].map((x) => pct(f.filter((y) => y === x).length / (f.length || 1))).join("/"); };
  // Both orders agree on the same page?
  const pairs = {}; for (const [k, r] of v) (pairs[k.slice(0, -3)] ??= []).push(r.overall);
  const same = Object.values(pairs).filter((p) => p.length === 2 && p[0] === p[1]).length, two = Object.values(pairs).filter((p) => p.length === 2).length;
  // How sure: resample the topics 2,000 times (topics differ much more than two looks at the same pair).
  const boot = [...Array(2000)].map(() => { let s = 0; for (let i = 0; i < by.length; i++) s += by[Math.floor(Math.random() * by.length)][1]; return s / by.length; }).sort((x, y) => x - y);
  console.log(`${b} against ${a} (${MODEL}, ${v.length} looks): overall ${pct(share("overall"))} [${pct(boot[50])}-${pct(boot[1949])}] | correct ${pct(share("correct"))} | clear ${pct(share("clear"))} | beautiful ${pct(share("beautiful"))} | facts right/wrong/absent ${a} ${fact("a")}, ${b} ${fact("b")} | same answer in both orders ${same}/${two} | $${spent.toFixed(3)}${Object.values(data).some((r) => r.error) ? " | ERRORS " + Object.values(data).filter((r) => r.error).length + ": " + Object.values(data).find((r) => r.error).error : ""}`);
  if (!rest.includes("--quiet")) console.log("  " + by.map(([t, s]) => `${t} ${pct(s)}`).join(", "));
}
