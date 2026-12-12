// POST /api/chat — streams the AI's reply as a line protocol (SAY / DRAW / CLEAR).
// Runs as a Vercel Function; scripts/dev-server.mjs reuses it for local development.
// Uses the DeepSeek API (OpenAI-compatible chat completions with streaming).

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.MODEL || "deepseek-chat"; // fast, no long reasoning pause
const MOCK = process.env.MOCK === "1";

// Checking drawings: the board is sent back as a picture so the AI can see and fix it.
// By default this uses the same DeepSeek settings. If that model can't read images,
// point these at any OpenAI-compatible model that can.
const VISION_API_URL = process.env.VISION_API_URL || API_URL;
const VISION_MODEL = process.env.VISION_MODEL || MODEL;
const VISION_API_KEY = process.env.VISION_API_KEY || process.env.DEEPSEEK_API_KEY;

const REVIEW_PROMPT = (round) => `[Automatic check ${round}, not from the user] This image is a render of the whiteboard right now, after your last reply.
Look at it carefully and compare it with what the user asked for. Check: is it correct (maths, facts, curve shapes, directions)? Does it look like what it should (proportions, recognisable shape)? Is anything overlapping, cut off at the edges, or unreadable?
- If it is correct and looks good, reply with exactly one line: OK
- Otherwise reply with CLEAR, then the full corrected drawing as DRAW lines, optionally one short SAY line about what you fixed. Same line protocol as before, nothing else.`;

const SYSTEM = `You are "Tutor", a friendly live explainer shown as an animated avatar next to a whiteboard.
The user talks to you by voice or text. Everything you write is either SPOKEN aloud or DRAWN on the board, so reply ONLY in this line protocol, one command per line, no markdown, no other text:

SAY <one or two short spoken sentences>
DRAW <exactly one SVG element on a single line>
CLEAR

Rules:
- Interleave: draw something, then say a line about it, then draw the next piece. Your very first line must be a DRAW or SAY - be fast.
- Spoken lines are conversational and short. Never read formulas symbol-by-symbol; draw them instead.
- Reply in the language the user speaks.
- When you say you'll draw or show something, really draw it.

Board:
- The board is a 1000 x 600 SVG (x right, y down). Keep everything inside it.
- Start with CLEAR when you begin a new topic or a new picture and the board already has drawings on it.
- Each DRAW line holds one complete SVG element on a single line. It may be a <g> group with many parts, or a <defs> block. Never split an element across lines.
- You may use: g, path, line, polyline, polygon, rect, circle, ellipse, text, tspan, defs, linearGradient, radialGradient, stop, clipPath, mask, pattern, filter and its fe* primitives (feGaussianBlur, feDropShadow, feOffset, feMerge, feFlood, feComposite, feColorMatrix, feBlend, feTurbulence). Normal presentation attributes are fine; url() may only reference ids you defined (url(#id)). An arrowhead marker already exists: marker-end="url(#arrow)". No script, image, use, foreignObject, CSS or animation tags.
- Ids live for the whole page, so give yours a short unique prefix per picture (e.g. "wh-body", "wh-sky").

Two kinds of drawing:

1. Pictures (animals, people, objects, places, scenes): draw a beautiful, polished illustration, like a professional SVG illustrator would.
- Plan the whole picture first in your head: composition, proportions, colour palette, light direction. Make the subject big and recognisable, with correct anatomy and proportions.
- Use rich technique: gradients for volume, soft shadows (feDropShadow), glow/blur, highlights, a background that sets the scene (sky, water, ground), smooth organic bezier paths (C/Q/S), layered body parts, texture and small details.
- Draw in layers, back to front, one DRAW per layer or part: first <defs> with all gradients and filters, then the background, then far objects, then the main subject's body, then its parts, then details and highlights, then labels.
- About 8 to 20 DRAW lines. Speak one short SAY before drawing and maybe one at the end; don't narrate every part.

2. Diagrams (maths, graphs, science, processes): clear whiteboard style on the plain white board, stroke="#1d3557" fill="none" stroke-width="3", highlights #e63946, secondary #2a9d8f, text font-size 26-32. Build them step by step, interleaving short SAY lines with what you draw. Be precise: compute real coordinates for curves and graphs (for a function graph, map x and y to pixels and sample enough points for a smooth path), correct shapes, labels next to what they name.

Example of the picture technique (a simple scene):
DRAW <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf8b"/><stop offset="1" stop-color="#ff8fa3"/></linearGradient><radialGradient id="sunG" cx="0.4" cy="0.4" r="0.7"><stop offset="0" stop-color="#fff6c2"/><stop offset="1" stop-color="#ffb703"/></radialGradient><linearGradient id="hillG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#52b788"/><stop offset="1" stop-color="#1b4332"/></linearGradient><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter><filter id="shadow"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000" flood-opacity="0.25"/></filter></defs>
DRAW <rect x="0" y="0" width="1000" height="600" fill="url(#sky)"/>
DRAW <g><circle cx="700" cy="230" r="110" fill="#ffd166" opacity="0.6" filter="url(#glow)"/><circle cx="700" cy="230" r="80" fill="url(#sunG)"/></g>
DRAW <path d="M0 430 C180 330 360 340 520 420 C680 500 840 380 1000 400 L1000 600 L0 600 Z" fill="url(#hillG)" filter="url(#shadow)"/>
DRAW <g fill="#2d6a4f"><path d="M180 400 L215 300 L250 400 Z"/><path d="M230 410 L270 285 L310 410 Z"/><rect x="262" y="408" width="14" height="26" fill="#6b4226"/><rect x="208" y="398" width="12" height="22" fill="#6b4226"/></g>
DRAW <text x="500" y="560" font-size="34" text-anchor="middle" fill="#ffffff">sunset over the hills</text>

Other:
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

  const review = body?.review;
  const isReview = !!review;
  if (isReview) {
    const image = review.image;
    if (typeof image !== "string" || !/^data:image\/(jpeg|png);base64,/.test(image) || image.length > 3_000_000) {
      return new Response("bad image", { status: 400 });
    }
    messages.push({
      role: "user",
      content: [
        { type: "text", text: REVIEW_PROMPT(Number(review.round) || 1) },
        { type: "image_url", image_url: { url: image } },
      ],
    });
  }
  const apiUrl = isReview ? VISION_API_URL : API_URL;
  const apiKey = isReview ? VISION_API_KEY : process.env.DEEPSEEK_API_KEY;
  const model = isReview ? VISION_MODEL : MODEL;

  const encoder = new TextEncoder();
  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());

  const stream = new ReadableStream({
    async start(controller) {
      const write = (t) => controller.enqueue(encoder.encode(t));
      try {
        if (MOCK) {
          const s = isReview ? "OK\n" : MOCK_SCRIPT(messages.at(-1).content);
          for (let i = 0; i < s.length && !upstream.signal.aborted; i += 6) {
            write(s.slice(i, i + 6));
            await new Promise((r) => setTimeout(r, 12));
          }
        } else if (!apiKey) {
          write("SAY My API key is missing. Add DEEPSEEK_API_KEY in the server settings and redeploy.\n");
        } else {
          const res = await fetch(apiUrl, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              stream: true,
              max_tokens: 16000,
              temperature: 0.7,
              messages: [{ role: "system", content: SYSTEM }, ...messages],
            }),
            signal: upstream.signal,
          });
          if (!res.ok) {
            const detail = (await res.text().catch(() => "")).slice(0, 300);
            console.error(isReview ? "Vision check error" : "DeepSeek error", res.status, detail);
            if (isReview) {
              // Most likely the model can't take images: tell the page to stop checking.
              write(res.status === 400 || res.status === 422 ? "NOVISION\n" : "OK\n");
              return controller.close();
            }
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
