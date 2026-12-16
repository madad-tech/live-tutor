// POST /api/choreo — the choreographer: a second, small DeepSeek request that turns the tutor's
// plain-language stage directions into an action script for the character on the board (paths,
// timing, poses, emotions, props). It sees what the student sees: the board picture, the boxes of the
// page's elements, the sentences the directions go with, and where the character and the student are.
// The browser checks the plan (public/character.js, checkPlan) and falls back to simple moves.

import { tokenCost, recordStep, overLimit, accessOk, validSession } from "./_lib.js";

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.CHOREO_MODEL || process.env.MODEL || "deepseek-flash"; // must accept images
const MOCK = process.env.MOCK === "1";
const IMAGE_URL = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

// Kept first and unchanged, so it is billed at the cached price after the first call.
const SYSTEM = `You are the choreographer of a small animated character on a teaching board. The board is 1000 x 600 units (x to the right, y down). The character is a round friendly mascot about 70 wide and 90 tall; its position is its centre. A tutor is explaining what is drawn on the board, one sentence after another, and gives you short stage directions in plain words, like a director to an actor. Turn them into an action script.

Answer with JSON only: {"steps": [...], "props": [...]}
Each step: {"sentence": n, "at": 0 to 1 (the moment within that sentence), and any of:
  "path": an SVG path in board units that the character's centre follows (M x y, then L, Q or C), starting where the character is at that moment,
  "duration": seconds for the path (0.4 to 6),
  "pose": idle | walk | point | wave | think | write | cheer | shrug | present | listen,
  "look": "#element-id" or [x, y],
  "emote": neutral | happy | surprised | thinking | curious | confused | encouraging | proud | concerned,
  "gesture": nod | jump | shake | wave,
  "prop": the name of a prop to hold (null puts it away), "propOn": "hand" or "head"}

Rules:
- Do what the directions ask, nothing more. Calm by default: a short direction gives one to three steps. The character supports the explanation and never distracts from it; no wandering.
- Use the element boxes for exact positions; the picture shows the shapes. Lines and curves also list points along them ("along x,y x,y ..."), in order: to walk along one, write a smooth path through those points (stay about 45 units beside it if it should stay visible).
- Stand beside what a sentence is about, not on top of it or on text: the centre at least 55 units from the element's edge, unless the direction asks to walk along or over it.
- Keep the centre inside x 45 to 955 and y 60 to 550. Keep out of the student's area when one is given.
- Time it to the sentences: a sentence lasts about 0.065 s per character. A move should arrive while its sentence is spoken; start at 0 and finish within the sentence.
- Props available: pen, pointer, magnifier, and any listed as drawn. For another object, also add it to "props": {"name": "thermometer", "svg": "<svg viewBox='0 0 40 40'>...</svg>"}: one small, simple drawing (shapes only, 100 to 300 tokens, bold #1d3557 outlines, flat friendly colours), held at its centre. Only draw a prop when a direction asks for an object.
- If a direction can't be done, skip it.`;

const fmtBox = (b) => `#${String(b.id).slice(0, 50)} ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)}${b.t ? ` "${String(b.t).slice(0, 40)}"` : ""}${b.p ? ` along ${b.p.map((q) => q.join(",")).join(" ")}` : ""}`;
const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);

function clean(body) {
  const sentences = Array.isArray(body?.sentences) ? body.sentences.slice(0, 16).map((s) => String(s ?? "").slice(0, 400)) : [];
  const directions = Array.isArray(body?.directions)
    ? body.directions.slice(0, 8).map((d) => ({ text: String(d?.text ?? "").slice(0, 300), from: Math.max(1, Math.min(sentences.length || 1, num(d?.from) || 1)) })).filter((d) => d.text.trim())
    : [];
  const els = Array.isArray(body?.elements) ? body.elements.slice(0, 120).filter((b) => b && typeof b.id === "string").map((b) => ({ id: b.id, x: num(b.x), y: num(b.y), w: num(b.w), h: num(b.h), t: typeof b.t === "string" ? b.t : "", p: Array.isArray(b.p) && b.p.length <= 12 && b.p.every((q) => Array.isArray(q) && q.length === 2) ? b.p.map((q) => [num(q[0]), num(q[1])]) : null })) : [];
  const image = typeof body?.image === "string" && body.image.length < 1_500_000 && IMAGE_URL.test(body.image) ? body.image : null;
  const pos = { x: num(body?.pos?.x), y: num(body?.pos?.y) };
  const a = body?.avoid;
  const avoid = a && [a.x, a.y, a.w, a.h].every((v) => Number.isFinite(Number(v))) ? { x: num(a.x), y: num(a.y), w: num(a.w), h: num(a.h) } : null;
  const props = Array.isArray(body?.props) ? body.props.slice(0, 20).map((p) => String(p).slice(0, 40)) : [];
  return { sentences, directions, els, image, pos, avoid, props, paper: String(body?.paper ?? "").slice(0, 80) };
}

function userText(c) {
  return [
    `Paper on the board: ${c.paper || "(none)"}. Elements (id x,y width x height "text", and points along lines and curves):`,
    c.els.length ? c.els.map(fmtBox).join("\n") : "(none)",
    "",
    "Sentences the tutor will say now, in order:",
    ...c.sentences.map((s, i) => `${i + 1}. ${s}`),
    "",
    "Stage directions:",
    ...c.directions.map((d) => `- from sentence ${d.from}: ${d.text}`),
    "",
    `The character is at ${c.pos.x},${c.pos.y}.`,
    c.avoid ? `The student is working at ${c.avoid.x},${c.avoid.y} ${c.avoid.w}x${c.avoid.h}: keep out of it.` : "",
    `Props drawn earlier in this lesson: ${c.props.filter((p) => !["pen", "pointer", "magnifier"].includes(p)).join(", ") || "none"}.`,
  ].filter((l) => l !== null).join("\n");
}

// Mock mode: a simple plan from the words of each direction, so the character moves without a key.
function mockPlan(c) {
  const steps = [];
  let at = [c.pos.x, c.pos.y];
  const inB = ([x, y]) => [Math.max(45, Math.min(955, x)), Math.max(60, Math.min(550, y))];
  for (const d of c.directions) {
    const words = d.text.toLowerCase();
    const el = c.els.find((e) => words.includes("#" + e.id.toLowerCase()) || new RegExp(`\\b${e.id.toLowerCase().replace(/[-_]/g, "[ -_]?")}\\b`).test(words)) ?? c.els.find((e) => e.t && words.includes(e.t.toLowerCase()));
    const step = { sentence: d.from, at: 0 };
    if (el) {
      if (/\balong\b|\bfollow/.test(words)) {
        const a = inB([el.x + 50, el.y - 10]), b = inB([el.x + el.w + 50, el.y + el.h - 10]);
        step.path = `M ${at[0]} ${at[1]} L ${a[0]} ${a[1]} L ${b[0]} ${b[1]}`;
        at = b;
      } else {
        const b = inB([el.x + el.w + 60, el.y + el.h / 2]);
        step.path = `M ${at[0]} ${at[1]} L ${b[0]} ${b[1]}`;
        at = b;
      }
      step.duration = 2;
      step.pose = "walk";
      step.look = "#" + el.id;
    }
    steps.push(step);
    const emote = ["surprised", "happy", "curious", "confused", "proud", "concerned", "thinking"].find((e) => words.includes(e.slice(0, 6)));
    const gesture = ["nod", "jump", "wave", "shake"].find((g) => words.includes(g));
    const prop = ["magnifier", "pointer", "pen"].find((p) => words.includes(p)) ?? (words.includes("magnifying") ? "magnifier" : null);
    const later = { sentence: Math.min(c.sentences.length || 1, d.from + (el ? 1 : 0)), at: el ? 0.3 : 0.2 };
    if (emote) later.emote = emote;
    if (gesture) later.gesture = gesture;
    if (prop) later.prop = prop;
    if (el && !/\balong\b/.test(words)) later.pose = "point";
    if (Object.keys(later).length > 2) steps.push(later);
  }
  return { steps, props: [] };
}

export async function POST(request) {
  if (!accessOk(request)) return Response.json({ error: "access code required" }, { status: 401 });
  const raw = await request.text();
  if (raw.length > 2_000_000) return Response.json({ error: "too large" }, { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const c = clean(body);
  if (!c.directions.length || !c.sentences.length) return Response.json({ error: "no directions" }, { status: 400 });
  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  // Recorded as a note ("[...]"), so the admin page doesn't show it as the student's words.
  const input = [{ role: "user", content: `[Choreographer request${c.image ? ", with the board image" : ""}]\n` + userText(c) }];
  const record = (step) => recordStep(session, { t: started, ms: Date.now() - started, model: MODEL, kind: "choreo", input, ...step }, country).catch((e) => console.error("record:", e.message));

  if (await overLimit()) {
    await record({ output: { content: "", tool_calls: [] }, error: "daily limit reached" });
    return Response.json({ error: "daily limit reached" }, { status: 429 });
  }
  if (MOCK) {
    const plan = mockPlan(c);
    const usage = { prompt_tokens: 1400, completion_tokens: 120, prompt_cache_hit_tokens: 900, prompt_cache_miss_tokens: 500 };
    const cost = tokenCost("deepseek-flash", usage);
    await record({ model: "deepseek-flash", usage: { hit: cost.hit, miss: cost.miss, out: cost.out }, cost: cost.usd, output: { content: JSON.stringify(plan), tool_calls: [] } });
    return Response.json({ plan, cost: cost.usd, ms: Date.now() - started });
  }

  let res, data;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1200,
        temperature: 0.4,
        thinking: { type: "disabled" },
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          // The picture first: the same page gives the same start, billed at the cached price.
          { role: "user", content: [...(c.image ? [{ type: "image_url", image_url: { url: c.image } }] : []), { type: "text", text: userText(c) }] },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
    data = await res.json().catch(() => null);
  } catch (err) {
    await record({ output: { content: "", tool_calls: [] }, error: `unreachable: ${err.message}` });
    return Response.json({ error: "unreachable" }, { status: 502 });
  }
  if (!res.ok || !data) {
    const detail = JSON.stringify(data ?? {}).slice(0, 400);
    await record({ output: { content: "", tool_calls: [] }, error: `DeepSeek ${res.status}: ${detail}` });
    return Response.json({ error: `DeepSeek ${res.status}` }, { status: 502 });
  }
  const model = data.model || MODEL;
  const cost = tokenCost(model, data.usage);
  const text = data.choices?.[0]?.message?.content ?? "";
  let plan = null;
  try { plan = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch {}
  await record({ model, usage: { hit: cost.hit, miss: cost.miss, out: cost.out }, cost: cost.usd, finish: data.choices?.[0]?.finish_reason, output: { content: text.slice(0, 20000), tool_calls: [] }, ...(plan ? {} : { error: "plan is not valid JSON" }) });
  return Response.json({ plan, cost: cost.usd, ms: Date.now() - started, usage: { hit: cost.hit, miss: cost.miss, out: cost.out } });
}
