// POST /api/chat — one step of the tutor: sends the conversation to DeepSeek with the
// paper tools and streams the answer (OpenAI-style SSE) straight back to the browser.
// The browser runs the tools and calls this again until the tutor is done.
// Runs as a Vercel Function; scripts/dev-server.mjs reuses it for local development.

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.MODEL || "deepseek-chat"; // must accept images for view_file
const MOCK = process.env.MOCK === "1";

const SYSTEM = `You are "Tutor", a friendly live explainer shown as an animated avatar. The user talks to you by voice or text.

How you communicate:
- Everything you write as normal text is spoken aloud. Keep it short and conversational: plain sentences, no markdown, no lists, no code, never read SVG or numbers out loud.
- Reply in the language the user speaks.
- Talk while you work: say what you are about to draw in one short sentence, then use your tools. Afterwards, explain briefly.
- If your previous turn ends with "[interrupted by the user]", the user cut you off there: drop that and respond to what they just said.

How you draw: on paper. A paper is an SVG file. The user watches it on a big board while you write it, element by element, so write it in a sensible drawing order (background first, then main shapes, then details, then labels).
Tools:
- write_file(path, content): create a paper, or replace one completely. Use a short descriptive name like "whale.svg".
- read_file(path): read a paper with line numbers.
- edit_file(path, old_string, new_string, replace_all?): replace exact text in a paper. old_string must match the file exactly once (copy it from read_file output without the line-number prefix and spaces before "|").
- view_file(path): render the paper and look at the picture.
Rules:
- Before every change to an existing paper (edit_file, or write_file over it) you MUST call read_file on it first. Changes are refused if the paper changed since you last read it, and after every edit you must read it again.
- Take your time and do it properly. There is no rush: quality matters more than speed.
- After writing a paper, always call view_file and really look at the image. If anything is wrong (wrong shape, wrong maths, bad proportions, things overlapping or cut off, ugly), fix it with read_file + edit_file and view it again. Repeat until it is right, at most 4 fix rounds.
- For a new drawing use a new paper. When the user asks to change a drawing, edit the existing paper.

How a paper should look:
- Every paper is a complete standalone SVG: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600"> ... </svg>. Valid XML: escape & and < in text, close every tag, quote every attribute.
- Pictures (animals, people, objects, places): a beautiful, polished illustration, like a professional SVG illustrator. Plan composition, anatomy and proportions first so the subject is clearly recognisable. Use gradients, soft shadows (feDropShadow), highlights, smooth bezier paths, layered parts, a fitting background, groups (<g>) and <defs>.
- Diagrams, graphs, maths, science: clean and precise. White background, clear strokes, readable labels (font-size 22-32), consistent colours. Compute real coordinates: for a function graph map x and y to pixels and sample enough points for a smooth, correct curve; put points exactly where they belong.
- You can't use scripts, external images, external fonts or links: they don't load.`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create a new paper (SVG file) or completely replace an existing one. Replacing requires read_file first.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File name ending in .svg, e.g. whale.svg" },
          content: { type: "string", description: "The complete SVG document." },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a paper. Returns its lines prefixed with line numbers. Required before every change to it.",
      parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace exact text in a paper. old_string must appear exactly once unless replace_all is true. Requires read_file first, and again after every edit.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          old_string: { type: "string", description: "Exact text to replace, copied from read_file output without line numbers." },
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
      description: "Render a paper and look at the resulting image, to check that it is correct and looks good.",
      parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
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

// Canned demo for trying the UI without a key: writes a paper, views it, then explains.
function* mockEvents(messages) {
  const last = messages.at(-1);
  if (last.role === "user" && typeof last.content === "string") {
    yield sse({ choices: [{ index: 0, delta: { role: "assistant", content: "This is mock mode, so let me draw a little sun for you." } }] });
    const args = JSON.stringify({
      path: "sun.svg",
      content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf8b"/><stop offset="1" stop-color="#ff8fa3"/></linearGradient>
    <radialGradient id="sun" cx="0.4" cy="0.4" r="0.7"><stop offset="0" stop-color="#fff6c2"/><stop offset="1" stop-color="#ffb703"/></radialGradient>
  </defs>
  <rect width="1000" height="600" fill="url(#sky)"/>
  <circle cx="500" cy="260" r="120" fill="url(#sun)"/>
  <path d="M0 450 C250 360 450 380 620 440 C780 500 900 420 1000 430 L1000 600 L0 600 Z" fill="#2d6a4f"/>
  <text x="500" y="560" font-size="34" text-anchor="middle" fill="#fff">mock sunset</text>
</svg>`,
    });
    for (let i = 0; i < args.length; i += 12) {
      yield sse({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, ...(i ? {} : { id: "mock_w", type: "function" }), function: { ...(i ? {} : { name: "write_file" }), arguments: args.slice(i, i + 12) } }] } }] });
    }
    yield sse({ choices: [{ index: 0, delta: { tool_calls: [{ index: 1, id: "mock_v", type: "function", function: { name: "view_file", arguments: '{"path":"sun.svg"}' } }] } }] });
    yield sse({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }) + "data: [DONE]\n\n";
  } else {
    yield sayChunk("There it is: a warm sun over green hills. Ask me anything!");
  }
}

export async function POST(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("conversation too large", { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const messages = cleanMessages(body?.messages);
  if (!messages) return new Response("no messages", { status: 400 });

  const headers = { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" };

  if (MOCK) {
    const encoder = new TextEncoder();
    const it = mockEvents(messages);
    return new Response(new ReadableStream({
      async pull(controller) {
        const { value, done } = it.next();
        if (done) return controller.close();
        controller.enqueue(encoder.encode(value));
        await new Promise((r) => setTimeout(r, 15));
      },
    }), { headers });
  }

  if (!process.env.DEEPSEEK_API_KEY) {
    return new Response(sayChunk("My API key is missing. Add DEEPSEEK_API_KEY in the server settings and redeploy."), { headers });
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
        max_tokens: 32000,
        messages: [{ role: "system", content: SYSTEM }, ...messages],
        tools: TOOLS,
      }),
      signal: upstream.signal,
    });
  } catch (err) {
    console.error(err);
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
    return new Response(sayChunk(msg), { headers });
  }

  // Pass DeepSeek's stream straight through; stop it if the user interrupts.
  const reader = res.body.getReader();
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (done) return controller.close();
        controller.enqueue(value);
      } catch (err) {
        if (!upstream.signal.aborted) console.error(err);
        try { controller.close(); } catch {}
      }
    },
    cancel() {
      upstream.abort();
    },
  }), { headers });
}
