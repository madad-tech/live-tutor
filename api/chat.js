// POST /api/chat — one step of the tutor: sends the conversation to DeepSeek with the
// paper tools and streams the answer (OpenAI-style SSE) straight back to the browser.
// The browser runs the tools and calls this again until the tutor is done.
// Runs as a Vercel Function; scripts/dev-server.mjs reuses it for local development.

import { tokenCost, newInput, recordStep, overLimit, accessOk, validSession } from "./_lib.js";

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.MODEL || "deepseek-chat"; // must accept images for view_file
const MOCK = process.env.MOCK === "1";

const SYSTEM = `You are "Tutor", a friendly live explainer shown as an animated avatar. The user talks to you by voice or text.

How you communicate:
- Everything you write as normal text is spoken aloud. Keep it short and conversational: plain sentences, no markdown, no lists, no code, never read code or numbers out loud.
- Reply in the language the user speaks.
- Always start your reply with one short spoken sentence before any tool call (e.g. "Sure, let me draw the parabola."), so the user hears you right away.
- If your previous turn ends with "[interrupted by the user]", the user cut you off there: drop that and respond to what they just said.

How you draw and show things: on paper. A paper is an HTML page shown on a big board next to you (about 1000 x 600 pixels, landscape). The user watches it appear while you write it, from top to bottom, so write it in a sensible order: the <style> first, then the content from background to details, and any <script> at the end. Scripts only start once the file is complete.
Tools:
- write_file(path, content): create a paper, or replace one completely. Use a short descriptive name like "whale.html".
- read_file(path): read a paper with line numbers.
- edit_file(path, old_string, new_string, replace_all?): replace exact text in a paper. old_string must match the file exactly once (copy it from read_file output without the line-number prefix and spaces before "|").
- view_file(path): render the paper (in a 1000 x 600 window, after its scripts ran) and look at a screenshot of it. Only when necessary.
- point(path, say, selector or region, effect, label?): say one sentence while pointing at a part of a paper, like a teacher at the board. Effects: "highlight" (spotlight: dims everything else), "circle" (hand-drawn circle), "arrow", "underline", "glow". selector is a CSS selector (prefer "#id"); region {x, y, width, height} in the 1000 x 600 page is for pixels drawn on a canvas. label is an optional short tag shown next to it.
Rules:
- Papers from earlier replies are left out of the conversation: your past write_file and edit_file calls show only the file name. Always write the complete page in write_file. Before you edit_file a paper you haven't written, read or edited in this reply, call read_file on it. Within a reply you know your own writes and edits: no need to read again. write_file can replace a paper without reading it.
- Use as few messages as possible: put all tool calls that don't need an earlier result in ONE message (e.g. read_file once, then all the edit_file calls for a change together in the next message). Each extra message costs time.
- Do it properly: quality matters more than speed. Get it right the first time. Use view_file only when it's really necessary: when the user asks you to check, or when you have a concrete reason to doubt the result. Don't review or polish your work by habit.
- Fix only real errors (a script error reported by a tool, something clearly broken or wrong). If a fix fails twice, leave it and move on.
- For a new drawing use a new paper. When the user asks to change a drawing, edit the existing paper.

Explaining:
- When you explain something on a paper, walk through it with point: one point call per sentence, each pointing at the part that sentence is about, in teaching order. Mix effects naturally (spotlight a region, circle a value, arrow at a detail, underline a word). Don't repeat those sentences as plain text.
- When the user wants an explanation, teach like a teacher at the board: build the paper up in stages and explain each stage as it appears, all in ONE message with many tool calls: write_file with only the first stage, point calls about it, edit_file adding the next stage, point calls about that, and so on (2 to 4 stages, 5 to 10 point calls in total). The board follows your voice: each stage appears when your explanation reaches it. Never draw the whole thing first and explain afterwards.
  Example, "explain y = x squared", one message: text "Sure, let's build the graph of y equals x squared." → write_file(parabola.html: title, axes with ticks, and empty <g id="curve"></g> and <g id="vertex"></g>) → point(#x-axis) → point(#y-axis) → edit_file(fill <g id="curve"></g> with the curve) → point(#curve) → point(#curve-left) → edit_file(fill <g id="vertex"></g>) → point(#vertex) → point(#curve, the closing sentence, final: true).
- Plan the whole page before write_file so later stages are just additions: write the complete <style> and layout in the first stage and leave empty, clearly named spots for later stages (e.g. <g id="curve"></g>, <div id="step-3"></div>); each edit_file then fills one spot (old_string is that empty element). If a stage needs JavaScript, put it in its own new <script> inside the spot it fills; never edit inside an existing script.
- Tool calls run as soon as each one is complete, while you keep writing the next ones, so the user sees and hears the lesson while you are still preparing it.
- Put final: true only on the very last point of the whole explanation, after every stage is drawn and explained: if everything succeeded, the reply ends there with no further message (that saves time). Without final, you get the tool results and continue.
- If the user only asks for a drawing, draw it in one write_file with no stages and no point calls, and say one short sentence.
- Point at specific parts, not the whole page (a spotlight on everything shows nothing).
- So you can point precisely, give the important parts of a paper ids (e.g. id="asymptote-x", id="tail", id="step-2"), including SVG elements. Elements created by scripts can be pointed at too.

How a paper should look:
- Every paper is one complete, self-contained HTML document (<!DOCTYPE html> ... </html>) with inline <style>, inline <svg> and inline <script> as needed. It must fit the 1000 x 600 board without scrolling: use the full viewport (html, body { margin: 0; height: 100%; }) and scale content to fit.
- Use the right tool for the job: inline SVG for illustrations and diagrams, CSS for layout, cards, text and animation. Use JavaScript only when something must be computed (function graphs, plots, many repeated elements) or animated; keep scripts short and simple, and declare functions and variables before you use them.
- Pictures (animals, people, objects, places): a beautiful, polished illustration, like a professional illustrator. Plan composition, anatomy and proportions first so the subject is clearly recognisable. Use gradients, soft shadows, highlights, smooth bezier paths, layered parts and a fitting background.
- Diagrams, graphs, maths, science: clean and precise, readable labels (22-32px), consistent colours. Compute real coordinates: for a function graph, compute the points (in JS, or carefully by hand) so the curve is correct and smooth; put points exactly where they belong.
- Nothing from the network loads: no external images, fonts, scripts, stylesheets or fetch. Use system fonts and draw everything yourself.`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create a new paper (HTML page) or completely replace an existing one.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File name ending in .html, e.g. whale.html" },
          content: { type: "string", description: "The complete HTML document." },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a paper. Returns its lines prefixed with line numbers. Needed before editing a paper you haven't written, read or edited in this reply.",
      parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace exact text in a paper. old_string must appear exactly once unless replace_all is true. Needs read_file first unless you wrote, read or edited the paper in this reply.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          old_string: { type: "string", description: "Exact text to replace (copied from the paper as you wrote it or as read_file showed it, without line numbers)." },
          new_string: { type: "string", description: "The replacement text." },
          replace_all: { type: "boolean", description: "Replace every occurrence." },
        },
        required: ["path", "old_string", "new_string"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "view_file",
      description: "Render a paper and look at a screenshot of it. Use only when necessary: when the user asks for a check, or when you have a concrete reason to doubt the result.",
      parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
    },
  },
  {
    type: "function",
    function: {
      name: "point",
      description: "Say one sentence while pointing at part of a paper (spotlight, circle, arrow, underline or glow). Queued and spoken in order with the highlight; returns immediately so you keep working.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The paper, e.g. whale.html" },
          say: { type: "string", description: "The sentence to speak while pointing." },
          selector: { type: "string", description: "CSS selector of the part to point at, e.g. #tail or .label-a" },
          region: {
            type: "object",
            description: "Alternative to selector: a rectangle in the 1000 x 600 page, for things drawn on a canvas.",
            properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } },
          },
          effect: { type: "string", enum: ["highlight", "circle", "arrow", "underline", "glow"] },
          label: { type: "string", description: "Optional short tag shown next to the part." },
          final: { type: "boolean", description: "true on the last point of your explanation: the reply ends after it." },
        },
        required: ["path", "say", "effect"],
      },
    },
  },
];

// ---------- request checks ----------

const MAX_BODY = 4_000_000; // Vercel accepts request bodies up to 4.5 MB
const IMAGE_URL = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

function cleanMessages(list) {
  if (!Array.isArray(list) || list.length > 400) return null;
  const out = [];
  for (const m of list) {
    if (m?.role === "user") {
      if (typeof m.content === "string") out.push({ role: "user", content: m.content.slice(0, 20000) });
      else if (Array.isArray(m.content)) {
        const parts = [];
        for (const p of m.content) {
          if (p?.type === "text" && typeof p.text === "string") parts.push({ type: "text", text: p.text.slice(0, 20000) });
          else if (p?.type === "image_url" && IMAGE_URL.test(p.image_url?.url ?? "")) parts.push({ type: "image_url", image_url: { url: p.image_url.url } });
        }
        if (parts.length) out.push({ role: "user", content: parts });
      }
    } else if (m?.role === "assistant") {
      const msg = { role: "assistant", content: typeof m.content === "string" ? m.content : null };
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
        msg.tool_calls = m.tool_calls.map((c) => ({
          id: String(c.id),
          type: "function",
          function: { name: String(c.function?.name ?? ""), arguments: String(c.function?.arguments ?? "") },
        }));
      }
      if (msg.content || msg.tool_calls) out.push(msg);
    } else if (m?.role === "tool" && typeof m.content === "string") {
      out.push({ role: "tool", tool_call_id: String(m.tool_call_id), content: m.content.slice(0, 200000) });
    }
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out.length ? out : null;
}

// ---------- streaming helpers ----------

const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const sayChunk = (text) => sse({ choices: [{ index: 0, delta: { content: text }, finish_reason: "stop" }] }) + "data: [DONE]\n\n";

// Pretend usage, so the cost display and the admin page can be tried in mock mode.
const MOCK_USAGE = sse({ choices: [], model: "deepseek-flash", usage: { prompt_tokens: 3000, completion_tokens: 400, prompt_cache_hit_tokens: 2500, prompt_cache_miss_tokens: 500 } });

// Canned demo for trying the UI without a key: writes a paper, views it, then explains.
function* mockEvents(messages) {
  const last = messages.at(-1);
  if (last.role === "user" && typeof last.content === "string") {
    yield sse({ choices: [{ index: 0, delta: { role: "assistant", content: "This is mock mode, so let me draw a little sun for you." } }] });
    const args = JSON.stringify({
      path: "sunset.html",
      content: `<!DOCTYPE html>
<html><head><style>
  html, body { margin: 0; height: 100%; font-family: system-ui, sans-serif; }
  body { background: linear-gradient(#ffcf8b, #ff8fa3); overflow: hidden; position: relative; }
  .sun { position: absolute; left: 50%; top: 22%; width: 220px; height: 220px; margin-left: -110px; border-radius: 50%;
         background: radial-gradient(circle at 40% 40%, #fff6c2, #ffb703); box-shadow: 0 0 80px #ffd166; animation: rise 4s ease-out; }
  @keyframes rise { from { transform: translateY(160px); } }
  svg { position: absolute; bottom: 0; width: 100%; height: 45%; }
  h1 { position: absolute; bottom: 4%; width: 100%; text-align: center; color: #fff; margin: 0; font-size: 34px; }
</style></head>
<body>
  <div class="sun"></div>
  <svg viewBox="0 0 1000 270" preserveAspectRatio="none"><path d="M0 120 C250 30 450 50 620 110 C780 170 900 90 1000 100 L1000 270 L0 270 Z" fill="#2d6a4f"/></svg>
  <h1>mock sunset</h1>
</body></html>`,
    });
    for (let i = 0; i < args.length; i += 12) {
      yield sse({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, ...(i ? {} : { id: "mock_w", type: "function" }), function: { ...(i ? {} : { name: "write_file" }), arguments: args.slice(i, i + 12) } }] } }] });
    }
    yield sse({ choices: [{ index: 0, delta: { tool_calls: [{ index: 1, id: "mock_v", type: "function", function: { name: "view_file", arguments: '{"path":"sunset.html"}' } }] } }] });
    yield sse({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }) + MOCK_USAGE + "data: [DONE]\n\n";
  } else {
    yield MOCK_USAGE + sayChunk("There it is: a warm sun over green hills. Ask me anything!");
  }
}

export async function POST(request) {
  if (!accessOk(request)) return new Response("access code required", { status: 401 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("conversation too large", { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const messages = cleanMessages(body?.messages);
  if (!messages) return new Response("no messages", { status: 400 });

  const headers = { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" };
  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  // Everything about this step goes to the admin page (when storage is set up).
  const record = (step) =>
    recordStep(session, { t: started, ms: Date.now() - started, model: MODEL, input: newInput(messages), ...step }, country).catch((e) => console.error("record:", e.message));

  if (await overLimit()) {
    const say = "Today's spending limit for this app has been reached. Please come back tomorrow.";
    await record({ output: { content: say, tool_calls: [] }, error: "daily limit reached" });
    return new Response(sayChunk(say), { headers });
  }

  if (MOCK) {
    const encoder = new TextEncoder();
    const it = mockEvents(messages);
    const mock = new ReadableStream({
      async pull(controller) {
        const { value, done } = it.next();
        if (done) return controller.close();
        controller.enqueue(encoder.encode(value));
        await new Promise((r) => setTimeout(r, 15));
      },
    });
    return relay(mock, new AbortController(), record, started, headers);
  }

  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());
  let res;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: 32000,
        messages: [{ role: "system", content: SYSTEM }, ...messages],
        tools: TOOLS,
      }),
      signal: upstream.signal,
    });
  } catch (err) {
    console.error(err);
    await record({ output: { content: "", tool_calls: [] }, error: `unreachable: ${err.message}` });
    return new Response(sayChunk("I couldn't reach the AI service. Please try again."), { headers });
  }

  if (!res.ok || !res.body) {
    const detail = (await res.text().catch(() => "")).slice(0, 500);
    console.error("DeepSeek error", res.status, detail);
    const msg =
      res.status === 401 ? "My API key is invalid. Check DEEPSEEK_API_KEY in the server settings."
      : res.status === 402 ? "The DeepSeek account is out of balance. Top it up and try again."
      : res.status === 429 ? "I'm getting too many requests right now, try again in a moment."
      : `The AI service returned an error (${res.status}).`;
    await record({ output: { content: "", tool_calls: [] }, error: `DeepSeek ${res.status}: ${detail}` });
    return new Response(sayChunk(msg), { headers });
  }

  return relay(res.body, upstream, record, started, headers);
}

// Pass the stream straight through, reading it on the way to record the step and to add its
// cost (from the server's price list) after the usage. Stop it if the user interrupts.
function relay(body, upstream, record, started, headers) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const out = { content: "", tool_calls: [] };
  let buf = "", usage = null, model = MODEL, finish = null, firstMs = null, recorded = false;
  const parse = (line) => {
    if (!line.startsWith("data:")) return null;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return null;
    let chunk;
    try { chunk = JSON.parse(data); } catch { return null; }
    firstMs ??= Date.now() - started;
    if (chunk.model) model = chunk.model;
    const choice = chunk.choices?.[0];
    const d = choice?.delta ?? {};
    if (d.content) out.content += d.content;
    for (const tc of d.tool_calls ?? []) {
      const c = (out.tool_calls[tc.index ?? 0] ??= { id: "", name: "", arguments: "" });
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.arguments += tc.function.arguments;
    }
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (chunk.usage) {
      usage = chunk.usage;
      return sse({ choices: [], lt: { cost: tokenCost(model, usage).usd } });
    }
    return null;
  };
  const finishRecord = async (interrupted) => {
    if (recorded) return;
    recorded = true;
    const c = usage ? tokenCost(model, usage) : null;
    await record({
      model,
      firstMs,
      finish,
      interrupted: interrupted || undefined,
      usage: c && { hit: c.hit, miss: c.miss, out: c.out },
      cost: c?.usd ?? 0,
      output: { content: out.content, tool_calls: out.tool_calls.filter(Boolean).map((t) => ({ ...t, arguments: t.arguments.length > 60000 ? t.arguments.slice(0, 60000) + " …(cut)" : t.arguments })) },
    });
  };
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (done) {
          if (buf) controller.enqueue(encoder.encode(buf));
          await finishRecord(false);
          return controller.close();
        }
        // Forward whole lines only, so the added cost line never lands inside another line.
        buf += decoder.decode(value, { stream: true });
        let nl, text = "";
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl + 1);
          buf = buf.slice(nl + 1);
          text += line;
          const extra = parse(line.trim());
          if (extra) text += extra;
        }
        if (text) controller.enqueue(encoder.encode(text));
      } catch (err) {
        if (!upstream.signal.aborted) console.error(err);
        await finishRecord(true);
        try { controller.close(); } catch {}
      }
    },
    async cancel() {
      upstream.abort();
      await finishRecord(true);
    },
  }), { headers });
}
