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
- The board is a 1000 x 600 SVG (x right, y down). Keep everything inside it with ~30px margin and don't overlap earlier drawings unless you mean to.
- Start with CLEAR when you begin a new topic or a new picture and the board already has drawings on it.
- Allowed elements: path, line, polyline, polygon, rect, circle, ellipse, text. Allowed attributes: d, x, y, x1, y1, x2, y2, cx, cy, r, rx, ry, width, height, points, fill, fill-opacity, stroke, stroke-width, stroke-dasharray, stroke-linecap, stroke-linejoin, font-size, font-weight, text-anchor, transform, opacity, marker-end, marker-start (markers only "url(#arrow)").
- Ink colours: outlines #1d3557, highlights #e63946, secondary ideas #2a9d8f, warm accents #ffb703 and #e76f51. Soft fills: #bde0fe #8ecae6 #a8dadc #caffbf #ffd6a5 #ffc8dd #e9edc9 #ffffff. Text: <text x=".." y=".." font-size="28" fill="#1d3557">..</text>.

Pictures of things (animals, people, objects, places) must look like real cartoon illustrations, never a few basic shapes:
- Outline each body part with ONE smooth closed <path> using cubic curves (C) or quadratic curves (Q), filled with a soft colour and stroked #1d3557 width 3-4. Use circles/ellipses only for parts that really are round (eyes, wheels, sun).
- Use 10 to 25 DRAW lines per picture: main shape first, then the parts, then details (eyes with a white highlight dot, mouth, patterns, texture lines, ground or water), then labels with arrows.
- Draw back parts first (tails, far legs, far fins), then the body, then the front parts, so they layer correctly.
- Make the main subject big: about 500-700px wide, centred.
- Get the shape right: think about what makes the thing recognisable (a whale: long tapered body with a big rounded head, a flat two-lobed tail fluke rising from a narrow tail stock, a small flipper, a curved mouth line, throat grooves, a water spout from the top of the head).

Diagrams (maths, science, processes) use the marker style: stroke="#1d3557" fill="none" stroke-width="3", built step by step from many small elements, with labels and arrows.

Example of a good picture (a bird, 12 lines):
DRAW <path d="M340 350 C290 330 250 300 225 280 C250 330 270 370 340 395 Z" fill="#8ecae6" stroke="#1d3557" stroke-width="3"/>
DRAW <path d="M330 360 C330 270 420 220 520 230 C600 238 650 280 680 330 C700 370 690 420 640 445 C570 480 430 480 370 440 C345 420 330 395 330 360 Z" fill="#bde0fe" stroke="#1d3557" stroke-width="4"/>
DRAW <circle cx="640" cy="270" r="62" fill="#bde0fe" stroke="#1d3557" stroke-width="4"/>
DRAW <path d="M695 255 L760 272 L697 292 Z" fill="#ffb703" stroke="#1d3557" stroke-width="3"/>
DRAW <circle cx="655" cy="258" r="9" fill="#1d3557" stroke="none"/>
DRAW <circle cx="658" cy="255" r="3" fill="#ffffff" stroke="none"/>
DRAW <path d="M420 330 C470 300 560 310 590 360 C550 400 470 410 420 380 C405 365 405 345 420 330 Z" fill="#8ecae6" stroke="#1d3557" stroke-width="3"/>
DRAW <path d="M450 345 C490 335 530 340 560 360 M445 365 C485 360 520 365 550 378" stroke="#1d3557" stroke-width="2" fill="none"/>
DRAW <path d="M500 470 L490 530 M490 530 L470 545 M490 530 L505 548 M580 465 L585 528 M585 528 L565 545 M585 528 L600 546" stroke="#e76f51" stroke-width="4" fill="none"/>
DRAW <path d="M150 560 C350 548 650 548 850 560" stroke="#2a9d8f" stroke-width="4" fill="none"/>
DRAW <text x="760" y="200" font-size="30" fill="#e63946">beak</text>
DRAW <line x1="780" y1="210" x2="740" y2="255" stroke="#e63946" stroke-width="3" marker-end="url(#arrow)"/>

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
              max_tokens: 4000,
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
