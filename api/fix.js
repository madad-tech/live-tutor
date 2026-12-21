// POST /api/fix — the layout fixer (LIV-40): a separate DeepSeek request, given one page, a
// picture of it and the problems the automatic layout check found, that answers small edits which
// fix them (moves, sizes, wrapping). It runs in the background while the tutor keeps teaching: the
// tutor used to spend many requests moving labels back and forth.
// Thinking is off by default (FIX_EFFORT=low|high|max turns it on): measured on real broken pages,
// off fixed as many problems in 1.3-3 s for $0.0001-0.0012 a call; low took 7-50 s, $0.002-0.008,
// and on a page with 6 problems it spent all 12k output tokens thinking and answered nothing.
// The browser applies the edits to the page as it is then, checks it again and keeps the result only
// if the check got better (public/app.js, "the layout fixer").

import { tokenCost, recordStep, overLimit, accessOk, validSession } from "./_lib.js";
import { tutorPrefix } from "./chat.js";

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.FIX_MODEL || "deepseek-flash"; // must accept images
const EFFORT = ["low", "high", "max"].includes(process.env.FIX_EFFORT) ? process.env.FIX_EFFORT : "off";
const MOCK = process.env.MOCK === "1" || process.env.FIX_MOCK === "1"; // FIX_MOCK: the fixer changes nothing (to collect pages for tests)
const IMAGE_URL = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

// Kept first and unchanged, so it is billed at the cached price after the first call.
export const FIX_SYSTEM = `You fix the layout of one page of a teaching board. The page is an HTML file shown in a frame the size of the board (it can't scroll). A tutor wrote it and is explaining it to a student right now. An automatic check found layout problems; they are listed with positions in board pixels (x to the right, y down, from the top left of the board). A picture of the page as it is now is attached.

Fix every listed problem by moving, resizing or rewrapping things:
- Keep the content and the teaching: the same ids, words, drawing, colours and scripts. Don't add or remove parts. Shorten a label only if nothing else works.
- Look at the whole page first: where each block is (a layout comment near the top may list the planned boxes), where there is free space, what each label belongs to. Then move things so every listed problem is gone and nothing new overlaps or leaves the board. A label goes in clear space next to what it names, never on a line, a shape or other text.
- Inside an <svg>, positions are in its own units (its viewBox): convert from board pixels using where the svg is on the board and its scale.
- Things placed by a script: change the numbers or the placement code in the script.
- LT.label(target, text, {id, prefer, at}) places a label by itself next to its target; its only position options are prefer: "right", "left", "top", "bottom", "top-right", "top-left", "bottom-right", "bottom-left" (the side to try first) and, instead of a target, {at: [x, y]} (a fixed point in svg units). Other options (dx, dy, x, y, offset) don't exist and change nothing.
- Text that doesn't fit its box: give the box more room or reduce the text size a little (not below 14px).
- A page bigger than the board: make its parts smaller or tighter so it fits.
- Two states of the same thing drawn in the same place (a step and the next one): put data-lt-replaces="#old-id" on the spot of the newer state, which hides the old one when the new one appears.
- Make the fewest changes that fix everything; leave everything else exactly as it is.

Answer only with edits, each one like this:
<<<<<<< SEARCH
lines copied exactly from the file (without the line numbers), enough to be found only once
=======
the same lines, changed
>>>>>>> REPLACE
No explanations. If nothing can be fixed without changing the content, answer NONE.`;

const withLineNumbers = (text) => text.split("\n").map((l, i) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");

// tried: an earlier answer for the same file that wasn't kept ({ answer, left }): the fixer sees it and
// what the check found after it, and tries again from the same file.
export function fixMessages({ content, problems, image, board, path, tried }) {
  const text = [
    `Board: ${board.w} x ${board.h} pixels. Page: ${path}.`,
    "",
    "Problems the check found:",
    problems,
    "",
    "The file:",
    withLineNumbers(content),
  ].join("\n");
  return [
    { role: "system", content: FIX_SYSTEM },
    { role: "user", content: [...(image ? [{ type: "image_url", image_url: { url: image } }] : []), { type: "text", text }] },
    ...(tried ? [
      { role: "assistant", content: tried.answer },
      { role: "user", content: `Those edits were undone: after them the check found these problems, no fewer than before:\n${tried.left || "(new script errors)"}\n\nTry again on the same file (as numbered above). Fix the original problems without causing these: move things to clear space, not onto other parts.` },
    ] : []),
  ];
}

// (No tool_choice "none": DeepSeek then leaves the tools out of the prompt, which breaks the cache right
// after the system prompt. The message says not to call tools; a tool call counts as no edits.)
// Branch mode: the tutor's own conversation (same system prompt, tools and lesson, so DeepSeek bills it
// at the cached price) followed by one message that turns it into the fixer for a moment. It knows
// what the page is for and what comes next; the fresh mode only sees the page.
export function branchMessages(prefix, { content, problems, image, board, path, tried }) {
  const rules = FIX_SYSTEM.slice(FIX_SYSTEM.indexOf("Fix every listed problem"));
  const text = [
    `[Layout fixer] Pause the lesson: for this one answer you are the layout fixer of ${path}, the page you wrote (the student doesn't see this answer). An automatic check found layout problems on it; positions are in board pixels (board ${board.w} x ${board.h}, x to the right, y down from the top left). A picture of the page as it is now is attached. Don't call tools and don't talk to the student.`,
    "",
    rules,
    "",
    "Problems the check found:",
    problems,
    "",
    "The file as it is now:",
    withLineNumbers(content),
  ].join("\n");
  return [
    ...prefix,
    { role: "user", content: [...(image ? [{ type: "image_url", image_url: { url: image } }] : []), { type: "text", text }] },
    ...(tried ? [
      { role: "assistant", content: tried.answer },
      { role: "user", content: `[Layout fixer] Those edits were undone: after them the check found these problems, no fewer than before:\n${tried.left || "(new script errors)"}\n\nTry again on the same file (as numbered above). Fix the original problems without causing these: move things to clear space, not onto other parts. Answer only with edits.` },
    ] : []),
  ];
}

// The SEARCH/REPLACE blocks of an answer.
export function parseEdits(text) {
  const edits = [];
  const re = /<{5,9} ?SEARCH[^\n]*\n([\s\S]*?)\n?={5,9}[^\n]*\n([\s\S]*?)\n?>{5,9} ?REPLACE/g;
  let m;
  while ((m = re.exec(text))) if (m[1].trim() && m[1] !== m[2]) edits.push({ old: m[1], new: m[2] });
  return edits;
}

const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);

export async function POST(request) {
  if (!accessOk(request)) return Response.json({ error: "access code required" }, { status: 401 });
  const raw = await request.text();
  if (raw.length > 4_000_000) return Response.json({ error: "too large" }, { status: 413 }); // Vercel: 4.5 MB
  let body;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const content = typeof body?.content === "string" ? body.content : "";
  const problems = String(body?.problems ?? "").split("\n").slice(0, 8).join("\n").slice(0, 4000).trim();
  if (!content || content.length > 200_000 || !problems) return Response.json({ error: "no page or no problems" }, { status: 400 });
  const image = typeof body?.image === "string" && body.image.length < 1_500_000 && IMAGE_URL.test(body.image) ? body.image : null;
  const bw = num(body?.board?.w), bh = num(body?.board?.h);
  const board = bw >= 300 && bw <= 2000 && bh >= 300 && bh <= 2000 ? { w: bw, h: bh } : { w: 1000, h: 600 };
  const path = String(body?.path ?? "page.html").slice(0, 80);
  const tried = typeof body?.tried?.answer === "string" && body.tried.answer.trim()
    ? { answer: body.tried.answer.slice(0, 20000), left: String(body.tried.left ?? "").split("\n").slice(0, 8).join("\n").slice(0, 4000) } : null;
  const prefix = Array.isArray(body?.history) ? tutorPrefix(body.history) : null; // branch mode
  // FIX_DUMP=dir (local tests only): keep each request, to replay it in both modes (scripts/test/fixer.cjs).
  if (process.env.FIX_DUMP && !tried) {
    const fs = await import("node:fs");
    fs.mkdirSync(process.env.FIX_DUMP, { recursive: true });
    fs.writeFileSync(`${process.env.FIX_DUMP}/${Date.now()}-${path.replace(/[^\w.-]/g, "_")}.json`, JSON.stringify({ path: body.path, content, problems, image, size: board, history: body.history ?? null }));
  }
  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  // Recorded as a note ("[...]"), so the admin page doesn't show it as the student's words.
  const input = [{ role: "user", content: `[Layout fixer request for ${path}${image ? ", with its picture" : ""}${tried ? ", second try" : ""}${prefix ? ", branched from the tutor's conversation" : ""}]\nProblems:\n${problems}` }];
  const record = (step) => recordStep(session, { t: started, ms: Date.now() - started, model: MODEL, effort: EFFORT, kind: "fix", input, ...step }, country).catch((e) => console.error("record:", e.message));

  if (await overLimit()) {
    await record({ output: { content: "", tool_calls: [] }, error: "daily limit reached" });
    return Response.json({ error: "daily limit reached" }, { status: 429 });
  }
  if (MOCK) {
    // Mock mode: no change, so the rest of the app can be tried without a key.
    const usage = { prompt_tokens: 4000, completion_tokens: 600, prompt_cache_hit_tokens: 1000, prompt_cache_miss_tokens: 3000 };
    const cost = tokenCost("deepseek-flash", usage);
    await record({ model: "deepseek-flash", usage: { hit: cost.hit, miss: cost.miss, out: cost.out }, cost: cost.usd, output: { content: "NONE", tool_calls: [] } });
    return Response.json({ edits: [], cost: cost.usd, ms: Date.now() - started });
  }

  let res, data;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({ model: MODEL, max_tokens: EFFORT === "off" ? 4000 : 12000, ...(EFFORT === "off" ? { thinking: { type: "disabled" } } : { reasoning_effort: EFFORT }), ...(prefix ? { messages: branchMessages(prefix.messages, { content, problems, image, board, path, tried }), tools: prefix.tools } : { messages: fixMessages({ content, problems, image, board, path, tried }) }) }),
      signal: AbortSignal.timeout(EFFORT === "off" ? 40000 : 110000),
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
  const msg = data.choices?.[0]?.message ?? {};
  const text = msg.content ?? "";
  const edits = parseEdits(text);
  await record({
    model, usage: { hit: cost.hit, miss: cost.miss, out: cost.out }, cost: cost.usd, finish: data.choices?.[0]?.finish_reason,
    output: { reasoning: msg.reasoning_content ? String(msg.reasoning_content).slice(0, 20000) : undefined, content: text.slice(0, 20000), tool_calls: [] },
    ...(edits.length || /\bNONE\b/.test(text) ? {} : { error: msg.tool_calls?.length ? `called ${msg.tool_calls.map((c) => c.function?.name).join(", ")} instead of answering edits` : "no edits in the answer" }),
  });
  return Response.json({ edits, cost: cost.usd, ms: Date.now() - started, usage: { hit: cost.hit, miss: cost.miss, out: cost.out } });
}
