// POST /api/chat — streams Claude's reply as a line protocol (SAY / DRAW / CLEAR).
// Runs as a Vercel Function; server.mjs reuses it for local development.
import Anthropic from "@anthropic-ai/sdk";

export const config = { maxDuration: 60 };

const MODEL = process.env.MODEL || "claude-opus-5-5";
const EFFORT = process.env.EFFORT || "low"; // low = fastest first words
const MOCK = process.env.MOCK === "1";

let client;
const getClient = () => (client ??= new Anthropic());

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
  let apiStream = null;

  const stream = new ReadableStream({
    async start(controller) {
      const write = (t) => controller.enqueue(encoder.encode(t));
      try {
        if (MOCK) {
          const s = MOCK_SCRIPT(messages.at(-1).content);
          for (let i = 0; i < s.length && !request.signal.aborted; i += 6) {
            write(s.slice(i, i + 6));
            await new Promise((r) => setTimeout(r, 12));
          }
        } else {
          apiStream = getClient().beta.messages.stream({
            model: MODEL,
            max_tokens: 16000,
            system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
            thinking: { type: "adaptive" },
            output_config: { effort: EFFORT },
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            messages,
          });
          for await (const event of apiStream) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") write(event.delta.text);
          }
          const final = await apiStream.finalMessage();
          if (final.stop_reason === "refusal") write("\nSAY Sorry, I can't help with that one.\n");
        }
      } catch (err) {
        if (!request.signal.aborted) {
          console.error(err);
          const msg =
            err instanceof Anthropic.AuthenticationError
              ? "My API key is missing or invalid. Check ANTHROPIC_API_KEY in the server settings."
              : err instanceof Anthropic.RateLimitError
                ? "I'm rate limited right now, try again in a moment."
                : "Something went wrong on the server.";
          try { write(`\nSAY ${msg}\n`); } catch {}
        }
      }
      try { controller.close(); } catch {}
    },
    cancel() {
      apiStream?.abort(); // the user interrupted: stop generating right away
    },
  });

  request.signal.addEventListener("abort", () => apiStream?.abort());

  return new Response(stream, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
