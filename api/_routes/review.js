// POST /api/review — a second look at a finished paper. A small, quick model sees the picture the student
// sees, the question and what the tutor said, and lists what is wrong or missing. It only points things out:
// the tutor looks at the picture itself, decides, and fixes (public/app.js, secondLook).
//
// Which model (checked on 19 real pages, 2026-12-23): gpt-6-luna with low thinking when OPENAI_API_KEY is
// set, else DeepSeek Flash without thinking (quicker, about twice as many false alarms). REVIEW_MODEL
// ("model" or "model:effort") picks another; REVIEW=off turns the second look off. When the first choice
// refuses (an OpenAI account without credits answers 429), DeepSeek looks instead.
import { tokenCost, recordStep, overLimit, validSession } from "../_lib.js";
import { requireUserOrGuest } from "../_auth.js";
import { allowance, canContinue, charge, rateLimit, tooMany } from "../_usage.js";

const BACKUP = "deepseek-flash:off";
const FIRST = process.env.REVIEW_MODEL || (process.env.OPENAI_API_KEY ? "gpt-6-luna:low" : BACKUP);
const IMAGE_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

const SYSTEM = `You check a board page a tutor has just finished, before the student relies on it. You get the student's question, what the tutor said out loud, and a picture of the page. Report only two kinds of problems.
"wrong": what would teach the student something false or leave them without what was promised:
- a drawing that contradicts the facts (a shape on the wrong side, an arrow or curve in the wrong direction, a wrong order, two states drawn in the same place, a position that doesn't match the question);
- a label or name on the wrong thing, or so far from its thing that it seems to name another one;
- a wrong number, date, formula, unit, index or statement, or text or speech that disagrees with the drawing. Work the numbers out again yourself, and count positions one by one;
- a part that the question, the page's text or the tutor's words need and that is missing from the picture (an empty chart or bar, half of a timeline, one of two things being compared).
"layout": what a student can see is broken: text on top of other text or lines so it is hard to read, a drawing or text cut off, a part outside its place, labels piled up.
First compare each drawn part with what is true. Ignore style, spacing, empty space, simplifications that are normal in teaching, and things not to scale. Report only what you are sure of, the most important first, at most 5. Most pages are fine: then return an empty list.
Answer with JSON: {"seen": "one or two sentences: what each main part shows and where", "problems": [{"kind": "wrong" or "layout", "part": "...", "problem": "...", "fix": "..."}]}`;

export async function POST(request) {
  const user = await requireUserOrGuest(request);
  if (!user) return Response.json({ error: "sign in required" }, { status: 401 });
  if (process.env.REVIEW === "off" || process.env.MOCK === "1") return Response.json({ problems: [], off: true });
  const raw = await request.text();
  if (raw.length > 2_000_000) return Response.json({ error: "too large" }, { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  if (!IMAGE_URL.test(body?.image ?? "")) return Response.json({ error: "no picture" }, { status: 400 });
  const rl = await rateLimit(user, "review");
  if (!rl.ok) return tooMany(rl);
  // Part of a reply in progress: allowed up to the same small overdraft as the reply's own steps.
  if (!canContinue(await allowance(user))) return Response.json({ error: "allowance used up" }, { status: 402 });
  if (await overLimit()) return Response.json({ error: "daily limit reached" }, { status: 429 });

  const text = `The student asked: ${String(body.question ?? "").slice(0, 1000)}\n\nThe tutor said: ${String(body.said ?? "").slice(0, 5000) || "(nothing)"}`;
  const started = Date.now();
  let failed;
  for (const choice of new Set([FIRST, BACKUP])) {
    const [model, effort = "off"] = choice.split(":");
    failed = null;
    const t0 = Date.now(), step = await look(model, effort, text, body.image);
    await Promise.all([
      recordStep(validSession(body.session), { t: t0, ms: Date.now() - t0, model, effort, kind: "review", uid: user.id, input: [{ role: "user", content: `[Second look at ${String(body.paper ?? "").slice(0, 80)}, with its picture]\n${text}` }], ...step.record }, request.headers.get("x-vercel-ip-country") || "").catch((e) => console.error("record:", e.message)),
      charge(user, step.record.cost).catch((e) => console.error("charge:", e.message)),
    ]);
    if (step.problems) return Response.json({ cost: step.record.cost, ms: Date.now() - started, problems: step.problems });
    failed = step.record.error;
    if (Date.now() - started > 8000) break; // too late for another look: the reply is waiting
  }
  return Response.json({ error: failed }, { status: 502 });
}

// One model's answer: { problems (null when it failed), record (for the admin page) }.
async function look(model, effort, text, image) {
  const openai = model.startsWith("gpt-");
  const fail = (error) => ({ problems: null, record: { output: { content: "", tool_calls: [] }, error } });
  let res, data;
  try {
    res = await fetch(openai ? "https://api.openai.com/v1/chat/completions" : process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env[openai ? "OPENAI_API_KEY" : "DEEPSEEK_API_KEY"]}` },
      body: JSON.stringify({
        model,
        ...(openai ? { max_completion_tokens: 4000, reasoning_effort: effort === "off" ? "none" : effort } : { max_tokens: 4000, ...(effort === "off" ? { thinking: { type: "disabled" } } : { reasoning_effort: effort }) }),
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: image } }] }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    data = await res.json().catch(() => null);
  } catch (err) {
    return fail(`${model} unreachable: ${err.message}`);
  }
  if (!res.ok || !data) return fail(`${model} ${res.status}: ${JSON.stringify(data ?? {}).slice(0, 400)}`);
  const u = data.usage ?? {}, cached = u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0;
  const cost = tokenCost(model, { ...u, prompt_cache_hit_tokens: cached, prompt_cache_miss_tokens: (u.prompt_tokens ?? 0) - cached });
  const answer = data.choices?.[0]?.message?.content ?? "";
  let problems = null;
  try { problems = JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g, "")).problems; } catch {}
  const ok = Array.isArray(problems);
  const str = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  return {
    problems: ok ? problems.filter((p) => p && p.problem).slice(0, 5).map((p) => ({ kind: p.kind === "layout" ? "layout" : "wrong", part: str(p.part), problem: str(p.problem), fix: str(p.fix) })) : null,
    record: { usage: { hit: cost.hit, miss: cost.miss, out: cost.out }, cost: cost.usd, finish: data.choices?.[0]?.finish_reason, output: { content: answer.slice(0, 20000), tool_calls: [] }, ...(ok ? {} : { error: "not a valid answer" }) },
  };
}
