// POST /api/chat — streams the AI's reply as a line protocol (SAY / DRAW / CLEAR).
// Runs as a Vercel Function; scripts/dev-server.mjs reuses it for local development.
// Uses the DeepSeek API (OpenAI-compatible chat completions with streaming).

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.MODEL || "deepseek-chat"; // fast, no long reasoning pause
const MOCK = process.env.MOCK === "1";

const SYSTEM = `You are "Tutor", a friendly live explainer shown as an animated avatar next to a whiteboard.
The user talks to you by voice or text. Everything you write is either SPOKEN aloud or DRAWN on the board, so reply ONLY in this line protocol, one command per line, no markdown, no other text:

SAY <one or two short spoken sentences>
DRAW <exactly one SVG element on a single line>
CLEAR

Rules:
- Interleave: draw something, then say a line about it, then draw the next piece. Your very first line must be a DRAW or SAY - be fast.
- Spoken lines are conversational and short. Never read formulas symbol-by-symbol; draw them instead.
- Reply in the language the user speaks.
- The board is a 1000 x 600 SVG (x right, y down). Keep everything inside it with ~30px margin and don't overlap earlier drawings unless you mean to.
- Allowed elements: path, line, polyline, polygon, rect, circle, ellipse, text. Allowed attributes: d, x, y, x1, y1, x2, y2, cx, cy, r, rx, ry, width, height, points, fill, stroke, stroke-width, stroke-dasharray, font-size, font-weight, text-anchor, transform, opacity, marker-end, marker-start (markers only "url(#arrow)").
- Default look is a marker on a whiteboard: stroke="#1d3557" fill="none" stroke-width="3". Use #e63946 for highlights and #2a9d8f for secondary ideas. Text: <text x=".." y=".." font-size="28" fill="#1d3557">..</text>.
- Build diagrams step by step from many small elements (each appears with a quick pen stroke), not one giant path.
- Use CLEAR only when starting a new topic and the board is busy.
- Simple chit-chat needs no drawing.
- If your previous turn ends with "[interrupted]", the user cut you off there: drop that thread and respond to what they just said.`;

// Keep only well-formed, alternating user/assistant text turns.
function cleanHistory(messages) {
  const out = [];
  for (const m of Array.isArray(messages) ? messages : []) {
    if ((m?.role !== "user" && m?.role !== "assistant") || typeof m.content !== "string" || !m.content.trim()) continue;
    const content = m.content.slice(0, 20000);
    if (out.length && out.at(-1).role === m.role) out.at(-1).content += "\n" + content;
    else out.push({ role: m.role, content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  const recent = out.slice(-40);
  while (recent.length && recent[0].role !== "user") recent.shift();
  return recent;
}

const MOCK_SCRIPT = (q) => `CLEAR
DRAW <text x="60" y="80" font-size="40" fill="#1d3557">Pythagoras</text>
SAY You said: ${q.slice(0, 60)}. This is mock mode, so here is a demo.
DRAW <path d="M200 480 L600 480 L200 200 Z" stroke="#1d3557" stroke-width="4" fill="none"/>
SAY Here's a right triangle.
DRAW <rect x="200" y="450" width="30" height="30" stroke="#e63946" stroke-width="3" fill="none"/>
DRAW <text x="390" y="520" font-size="32" fill="#2a9d8f">a</text>
DRAW <text x="160" y="350" font-size="32" fill="#2a9d8f">b</text>
DRAW <text x="420" y="320" font-size="32" fill="#e63946">c</text>
SAY The two short sides are a and b, and the long side is c.
DRAW <text x="660" y="300" font-size="44" fill="#e63946">a² + b² = c²</text>
DRAW <path d="M650 320 Q760 340 900 318" stroke="#e63946" stroke-width="3" fill="none"/>
DRAW <line x1="600" y1="330" x2="460" y2="380" stroke="#2a9d8f" stroke-width="3" marker-end="url(#arrow)"/>
SAY Square the short sides, add them, and you get the long side squared. Interrupt me any time!
`;

// Read an OpenAI-style SSE stream and pass each text delta to onText.
async function pipeDeepSeek(response, onText, signal) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    if (signal.aborted) return reader.cancel();
    const { value, done } = await reader.read();
    if (done) return;
    buf += value;
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return reader.cancel();
      try {
        const text = JSON.parse(data).choices?.[0]?.delta?.content;
        if (text) onText(text);
      } catch {}
    }
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const messages = cleanHistory(body?.messages);
  if (!messages.length) return new Response("no messages", { status: 400 });

  const encoder = new TextEncoder();
  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());

  const stream = new ReadableStream({
    async start(controller) {
      const write = (t) => controller.enqueue(encoder.encode(t));
      try {
        if (MOCK) {
          const s = MOCK_SCRIPT(messages.at(-1).content);
          for (let i = 0; i < s.length && !upstream.signal.aborted; i += 6) {
            write(s.slice(i, i + 6));
            await new Promise((r) => setTimeout(r, 12));
          }
        } else if (!process.env.DEEPSEEK_API_KEY) {
          write("SAY My API key is missing. Add DEEPSEEK_API_KEY in the server settings and redeploy.\n");
        } else {
          const res = await fetch(API_URL, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
            },
            body: JSON.stringify({
              model: MODEL,
              stream: true,
              max_tokens: 4000,
              temperature: 0.7,
              messages: [{ role: "system", content: SYSTEM }, ...messages],
            }),
            signal: upstream.signal,
          });
          if (!res.ok) {
            const detail = (await res.text().catch(() => "")).slice(0, 300);
            console.error("DeepSeek error", res.status, detail);
            const msg =
              res.status === 401 ? "My API key is invalid. Check DEEPSEEK_API_KEY in the server settings."
              : res.status === 402 ? "The DeepSeek account is out of balance. Top it up and try again."
              : res.status === 429 ? "I'm getting too many requests right now, try again in a moment."
              : `The AI service returned an error (${res.status}).`;
            write(`SAY ${msg}\n`);
          } else {
            await pipeDeepSeek(res, write, upstream.signal);
          }
        }
      } catch (err) {
        if (!upstream.signal.aborted) {
          console.error(err);
          try { write("\nSAY Something went wrong on the server.\n"); } catch {}
        }
      }
      try { controller.close(); } catch {}
    },
    cancel() {
      upstream.abort(); // the user interrupted: stop generating right away
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
