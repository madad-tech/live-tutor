// POST /api/choreo — the choreographer: a second, small DeepSeek request that draws the character on
// the board and moves it. It has two jobs:
// - draw (body.mode "draw"): the character for a lesson, a new version of it (a feeling or a look the
//   tutor's directions ask for: confused, delighted, a pirate...) or an object for it to hold. Answers
//   one SVG that follows the parts contract in public/character.js, so the app can animate it.
// - plan (default): turns the tutor's plain-language stage directions into an action script (paths,
//   timing, poses, which version to show, what to hold, and what still needs drawing). It sees what the
//   student sees: the board picture, the boxes of the page's elements, the sentences the directions go
//   with, and where the character and the student are.
// The browser cleans every drawing and checks every plan (public/character.js) and falls back to
// simple moves and its own default character.

import { tokenCost, recordStep, overLimit, validSession } from "./_lib.js";
import { requireUserOrGuest } from "./_auth.js";
import { allowance, canContinue, charge, rateLimit, tooMany } from "./_usage.js";

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.CHOREO_MODEL || process.env.MODEL || "deepseek-flash"; // must accept images
const MOCK = process.env.MOCK === "1";
const IMAGE_URL = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

// Kept first and unchanged, so it is billed at the cached price after the first call.
const SYSTEM = `You are the choreographer of a small animated character on a teaching board. Each request gives the board's size in units (x to the right, y down); it takes the shape of the student's screen. The character is about 90 wide and 105 tall; its position is its centre. A tutor is explaining what is drawn on the board, one sentence after another, and gives you short stage directions in plain words, like a director to an actor. Turn them into an action script.

Answer with JSON only: {"steps": [...], "draw": [...]}
Each step: {"sentence": n, "at": 0 to 1 (the moment within that sentence), and any of:
  "path": an SVG path in board units that the character's centre follows (M x y, then L, Q or C), starting where the character is at that moment,
  "duration": seconds for the path (0.4 to 6),
  "pose": idle | walk | point | wave | think | write | cheer | shrug | present | listen (how the arms move),
  "look": "#element-id" or [x, y] (where it looks),
  "as": the version of the character to show from then on, for the rest of that sentence: a feeling or a look, e.g. "confused", "delighted", "angry", "worried", "sleepy", "pirate"; "base" is the normal one,
  "gesture": nod | jump | shake | wave,
  "prop": the name of an object to hold (null puts it away), "propOn": "hand" or "head"}
"draw": every version ("kind": "look") or object ("kind": "prop") the steps use that isn't drawn yet: {"name": "confused", "kind": "look", "what": "scratching its head, two question marks above it, eyebrows tilted"}. "what" says in a few words how it looks; it is drawn for you from the character in about 4 seconds.

Rules:
- Do what the directions ask, nothing more. Calm by default: a short direction gives one to three steps. The character supports the explanation and never distracts from it; no wandering.
- When a direction names a feeling or a look, show it with "as" (draw it first if it isn't drawn yet). Reuse versions and objects already drawn when they fit. Draw only what the directions ask for.
- Use the element boxes for exact positions; the picture shows the shapes. Lines and curves also list points along them ("along x,y x,y ..."), in order: to walk along one, write a smooth path through those points (stay about 50 units beside it if it should stay visible).
- Stand beside what a sentence is about, not on top of it or on text: the centre at least 60 units from the element's edge, unless the direction asks to walk along or over it.
- Keep the centre inside x 45 to 955 and y 60 to 550. Keep out of the student's area when one is given.
- Time it to the sentences: a sentence lasts about 0.065 s per character. A move should arrive while its sentence is spoken; start at 0 and finish within the sentence.
- If a direction can't be done, skip it.`;

// Drawing the character and its versions and objects. The lesson's first request and the base
// drawing stay at the start of every drawing request, so they are billed at the cached price.
const DRAW_SYSTEM = `You draw a small animated character for a teaching board, as one SVG. The app animates it like a puppet (moves it, blinks the eyes, opens the mouth when it talks, swings the arms), so these parts must be separate, with these ids:
- <svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -60 100 110" data-head="x y">: the character's centre is 0,0; keep everything inside x -45..45, y -58..48; it stands on y 45. data-head is the top of its head (where a hat would sit).
- id="eye-l" and id="eye-r": each eye (the app squashes it to blink). Optional id="pupil-l" and id="pupil-r" inside (moved a little to look around).
- id="mouth": the mouth at rest. id="mouth-open": the same mouth wide open (shown while it talks, hidden otherwise).
- id="arm-l" and id="arm-r": each arm hanging beside the body, with data-pivot="x y" at the shoulder; on arm-r also data-hand="x y" at the hand, where it holds objects.
Style: a friendly mascot that suits the lesson, flat colours, bold dark outlines (#1d3557, 2 to 3 wide), readable on white and on dark boards, simple shapes. Keep the face clean and professional: eyes, mouth and eyebrows only, never blush, rosy cheeks or cheek dots. Only svg, g, path, circle, ellipse, rect, line, polyline, polygon, defs, linearGradient, radialGradient, stop, text. No style attributes or elements, no scripts, images or links. Answer with the SVG only, no explanation.`;

const drawAsk = (c) =>
  c.kind === "page"
    ? `The current character was made for: "${c.made || c.about}". The lesson now has a new page: "${c.what}". Each page may have its own character. If this page is about another subject than the character was made for, draw a new character that suits this page, following all the rules above. If the page continues the same subject, answer only KEEP.`
    : c.kind === "prop"
    ? `Draw an object for this character to hold: ${c.name}: ${c.what}. Same style as the character. Answer one <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" data-grip="x y">, the object filling the box, data-grip where the hand holds it. Simple: about 10 shapes.`
    : `Draw the same character again, ${c.name}: ${c.what}. Same size, position, ids and data attributes; change only what this needs (face, eyebrows, colours, arms, small extras around it like question marks, sweat drops, steam or a hat).`;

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
  const names = (v) => (Array.isArray(v) ? v.slice(0, 20).map((p) => String(p).slice(0, 40)) : []);
  const bw = num(body?.board?.w), bh = num(body?.board?.h);
  const board = bw >= 300 && bw <= 2000 && bh >= 300 && bh <= 2000 ? { w: bw, h: bh } : { w: 1000, h: 600 };
  return { board, sentences, directions, els, image, pos, avoid, props: names(body?.props), looks: names(body?.looks), paper: String(body?.paper ?? "").slice(0, 80) };
}

function userText(c) {
  return [
    `Board: ${c.board.w} x ${c.board.h} units.`,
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
    `Versions of the character drawn so far: base${c.looks.map((l) => ", " + l).join("")}.`,
    `Objects it can hold: ${c.props.join(", ") || "none"}.`,
  ].filter((l) => l !== null).join("\n");
}

// Mock mode: a simple plan from the words of each direction, so the character moves without a key.
function mockPlan(c) {
  const steps = [], draw = [];
  let at = [c.pos.x, c.pos.y];
  const inB = ([x, y]) => [Math.max(45, Math.min(c.board.w - 45, x)), Math.max(60, Math.min(c.board.h - 50, y))];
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
    const emote = ["surprised", "delighted", "happy", "curious", "confused", "proud", "worried", "thinking"].find((e) => words.includes(e.slice(0, 6)));
    const gesture = ["nod", "jump", "wave", "shake"].find((g) => words.includes(g));
    const prop = ["magnifier", "pointer", "pen", "ruler"].find((p) => words.includes(p)) ?? (words.includes("magnifying") ? "magnifier" : null);
    if (prop && !c.props.includes(prop)) draw.push({ name: prop, kind: "prop", what: prop });
    const later = { sentence: Math.min(c.sentences.length || 1, d.from + (el ? 1 : 0)), at: el ? 0.3 : 0.2 };
    if (emote) later.as = emote;
    if (emote && !c.looks.includes(emote)) draw.push({ name: emote, kind: "look", what: emote });
    if (gesture) later.gesture = gesture;
    if (prop) later.prop = prop;
    if (el && !/\balong\b/.test(words)) later.pose = "point";
    if (Object.keys(later).length > 2) steps.push(later);
  }
  return { steps, draw };
}

// Mock mode drawings: a fixed character, versions marked with their name, a plain object.
const MOCK_CHARACTER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -60 100 110" data-head="0 -44"><g id="arm-l" data-pivot="-26 0"><path d="M-26 0 L-36 24" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/></g><g id="arm-r" data-pivot="26 0" data-hand="36 25"><path d="M26 0 L36 24" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/></g><rect x="-30" y="-42" width="60" height="80" rx="24" fill="#b388eb" stroke="#1d3557" stroke-width="3"/><g id="eye-l"><circle cx="-11" cy="-12" r="6" fill="#fff" stroke="#1d3557" stroke-width="2"/><circle id="pupil-l" cx="-11" cy="-12" r="3" fill="#1d3557"/></g><g id="eye-r"><circle cx="11" cy="-12" r="6" fill="#fff" stroke="#1d3557" stroke-width="2"/><circle id="pupil-r" cx="11" cy="-12" r="3" fill="#1d3557"/></g><path id="mouth" d="M-8 8 Q0 14 8 8" stroke="#1d3557" stroke-width="2.5" fill="none" stroke-linecap="round"/><path id="mouth-open" d="M-7 7 Q0 8 7 7 Q0 20 -7 7 Z" fill="#7a2e3a" stroke="#1d3557" stroke-width="1.5"/><line x1="-10" y1="45" x2="-10" y2="38" stroke="#1d3557" stroke-width="5"/><line x1="10" y1="45" x2="10" y2="38" stroke="#1d3557" stroke-width="5"/></svg>`;
function mockDrawing(d) {
  if (d.kind === "character") return MOCK_CHARACTER;
  if (d.kind === "page") return MOCK_CHARACTER.replace("#b388eb", "#ffb703"); // a new character for each page, to see the switch
  if (d.kind === "prop") return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" data-grip="20 34"><rect x="12" y="4" width="16" height="30" rx="4" fill="#ffd166" stroke="#1d3557" stroke-width="2.5"/><text x="20" y="24" font-size="12" text-anchor="middle" fill="#1d3557">${d.name.slice(0, 2).replace(/[<&]/g, "")}</text></svg>`;
  return (d.base || MOCK_CHARACTER).replace(/<\/svg>\s*$/, `<text x="30" y="-40" font-size="20" font-weight="bold" fill="#e63946">?!</text><text x="0" y="56" font-size="9" text-anchor="middle" fill="#e63946">${d.name.replace(/[<&]/g, "")}</text></svg>`);
}

function cleanDraw(body) {
  const kind = ["character", "look", "prop", "page"].includes(body?.kind) ? body.kind : null;
  const base = typeof body?.base === "string" && body.base.length < 20000 && /^<svg\b/.test(body.base.trim()) ? body.base.trim() : null;
  const name = String(body?.name ?? "").trim().slice(0, 80);
  return { kind, base, name, about: String(body?.about ?? "").trim().slice(0, 300), made: String(body?.made ?? "").trim().slice(0, 300), what: String(body?.what ?? "").trim().slice(0, 200) || name };
}

async function draw(request, body, user) {
  const d = cleanDraw(body);
  if (!d.kind || (d.kind !== "character" && (!d.base || !d.name))) return Response.json({ error: "bad drawing request" }, { status: 400 });
  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  const first = `Draw the character for this lesson. The student asked: "${d.about || "(nothing yet)"}"`;
  const label = d.kind === "character" ? "the character" : d.kind === "page" ? `a new page (keep or change the character): ${d.name}: ${d.what}` : `${d.kind === "prop" ? "an object" : "a version"}: ${d.name}: ${d.what}`;
  const input = [{ role: "user", content: `[Character drawing request: ${label}]` }];
  const record = (step) => Promise.all([
    recordStep(session, { t: started, ms: Date.now() - started, model: MODEL, kind: "choreo", uid: user.id, input, ...step }, country).catch((e) => console.error("record:", e.message)),
    charge(user, step.cost).catch((e) => console.error("charge:", e.message)),
  ]);
  if (await overLimit()) {
    await record({ output: { content: "", tool_calls: [] }, error: "daily limit reached" });
    return Response.json({ error: "daily limit reached" }, { status: 429 });
  }
  if (MOCK) {
    const svg = mockDrawing(d);
    const usage = { prompt_tokens: 1500, completion_tokens: 1200, prompt_cache_hit_tokens: 1200, prompt_cache_miss_tokens: 300 };
    const cost = tokenCost("deepseek-flash", usage);
    await record({ model: "deepseek-flash", usage: { hit: cost.hit, miss: cost.miss, out: cost.out }, cost: cost.usd, output: { content: svg, tool_calls: [] } });
    return Response.json({ svg, keep: false, cost: cost.usd, ms: Date.now() - started });
  }
  const messages = [{ role: "system", content: DRAW_SYSTEM }, { role: "user", content: first }];
  if (d.kind !== "character") messages.push({ role: "assistant", content: d.base }, { role: "user", content: drawAsk(d) });
  let res, data;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({ model: MODEL, max_tokens: 3500, temperature: d.kind === "character" ? 0.8 : 0.5, thinking: { type: "disabled" }, messages }),
      signal: AbortSignal.timeout(25000),
    });
    data = await res.json().catch(() => null);
  } catch (err) {
    await record({ output: { content: "", tool_calls: [] }, error: `unreachable: ${err.message}` });
    return Response.json({ error: "unreachable" }, { status: 502 });
  }
  if (!res.ok || !data) {
    await record({ output: { content: "", tool_calls: [] }, error: `DeepSeek ${res.status}: ${JSON.stringify(data ?? {}).slice(0, 400)}` });
    return Response.json({ error: `DeepSeek ${res.status}` }, { status: 502 });
  }
  const model = data.model || MODEL;
  const cost = tokenCost(model, data.usage);
  const text = data.choices?.[0]?.message?.content ?? "";
  const svg = /<svg\b[\s\S]*<\/svg>/i.exec(text)?.[0] ?? null;
  const keep = d.kind === "page" && !svg && /\bKEEP\b/i.test(text);
  await record({ model, usage: { hit: cost.hit, miss: cost.miss, out: cost.out }, cost: cost.usd, finish: data.choices?.[0]?.finish_reason, output: { content: text.slice(0, 20000), tool_calls: [] }, ...(svg || keep ? {} : { error: "no SVG in the answer" }) });
  return Response.json({ svg, keep, cost: cost.usd, ms: Date.now() - started, usage: { hit: cost.hit, miss: cost.miss, out: cost.out } });
}

export async function POST(request) {
  const user = await requireUserOrGuest(request);
  if (!user) return Response.json({ error: "sign in required" }, { status: 401 });
  const raw = await request.text();
  if (raw.length > 2_000_000) return Response.json({ error: "too large" }, { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const rl = await rateLimit(user, "choreo");
  if (!rl.ok) return tooMany(rl);
  // Part of a reply in progress: allowed up to the same small overdraft as the reply's own steps.
  if (!canContinue(await allowance(user))) return Response.json({ error: "allowance used up" }, { status: 402 });
  if (body?.mode === "draw") return draw(request, body, user);
  const c = clean(body);
  if (!c.directions.length || !c.sentences.length) return Response.json({ error: "no directions" }, { status: 400 });
  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  // Recorded as a note ("[...]"), so the admin page doesn't show it as the student's words.
  const input = [{ role: "user", content: `[Choreographer request${c.image ? ", with the board image" : ""}]\n` + userText(c) }];
  const record = (step) => Promise.all([
    recordStep(session, { t: started, ms: Date.now() - started, model: MODEL, kind: "choreo", uid: user.id, input, ...step }, country).catch((e) => console.error("record:", e.message)),
    charge(user, step.cost).catch((e) => console.error("charge:", e.message)),
  ]);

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
