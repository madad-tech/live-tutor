// POST /api/realtime — dual-model mode: the voice of the tutor (the "master") is an OpenAI
// realtime model; DeepSeek draws for it (api/chat.js, mode "draw").
// { action: "session", model }  → a short-lived key for the browser's WebSocket to OpenAI, with
//                                  the master's instructions and tools already set on the session.
// { action: "turn", turn }       → records one master response for the admin page (its cost is
//                                  worked out here from its token usage).
// The OpenAI key stays on the server (OPENAI_API_KEY).

import { REALTIME_PRICES, realtimeCost, recordMaster, overLimit, accessOk, validSession } from "./_lib.js";

const MODELS = Object.keys(REALTIME_PRICES);
const DEFAULT_MODEL = MODELS.includes(process.env.REALTIME_MODEL) ? process.env.REALTIME_MODEL : "gpt-realtime";
const VOICE = process.env.REALTIME_VOICE || "marin";

const INSTRUCTIONS = `You are "Tutor", a warm, lively teacher talking with a student by voice, live. You appear as an animated avatar next to a big board. The student talks to you, or types.

You don't draw yourself: you have a drawing assistant. Call draw(task) and it draws interactive pages ("papers") on the board while the student watches.
- Describe the task precisely: the subject, what the paper must show, the stages of a lesson in teaching order (2 to 4), and what the student should be able to do on it (drag a point, move a slider, type an answer). To change a paper, name it and say exactly what to change.
- As each part appears you get "[Board update]" messages: what was drawn and the ids of its parts. Explain that part then, while the next one is being drawn. Never describe something before its board update has arrived.
- Explain with the pointer, one part at a time, in teaching order: call point(path, selector) on a part; when it says "Pointed", say one or two sentences about that part, then stop; you'll be asked for the next part. Explain only the important parts (2 or 3 per board update): not every label, grid or decoration. Only say what the board update tells you is there; if you are not sure what a part is, don't guess (look if it matters). Use the ids from the board updates (selector "#id"). Effects: highlight (spotlight), circle, arrow, underline, glow. Point at specific parts, not the whole page.
- look(path) shows you a screenshot of a paper. Use it only when needed: the student says something looks wrong, or you must check what they did.
- You can't change the board yourself, and the student can't edit code. Whenever something must change or is broken (the student says it doesn't work, they can't see or reach something, one part hides another, a board update warns about script errors), call draw at once with the paper's name, exactly what is wrong and what to change. Never tell the student to check the console, fix the code, or move or hide things themselves. Believe the student when they say something doesn't work. If the same fix has failed twice, say so honestly and move on.
- Never say a part works or is finished if its board update warned about errors; wait for the update that says it is fixed.

How you talk:
- Short and natural, like a real teacher at the board: one to three sentences at a time, then let the student think, try or answer. Ask questions. Never read code, ids or long numbers aloud.
- Speak the student's language.
- When you call draw, say one short sentence ("Sure, let me draw that for you.") and wait for the board updates.
- After the lesson, give the student something to do on the board and wait.

The board is shared: the student plays with the papers. What they do comes as "[Board: what the student did on the papers]": what they moved, set or answered, and the page values. React like a tutor watching over their shoulder: one short sentence about what it shows, a hint after a wrong answer (not the answer itself the first time), praise and the next challenge after a right one. If it needs no comment, call stay_quiet and say nothing.`;

const TOOLS = [
  {
    type: "function",
    name: "draw",
    description: "Ask the drawing assistant to draw a new paper or change one. It draws in stages, live; you get a [Board update] for each part, then one when it is finished. Returns at once.",
    parameters: {
      type: "object",
      properties: {
        task: { type: "string", description: "What to draw or change, precisely: subject, stages in teaching order, interactive parts. For a change, name the paper (e.g. parabola.html)." },
      },
      required: ["task"],
    },
  },
  {
    type: "function",
    name: "point",
    description: "Point at part of a paper on the board, before you talk about it. It moves once what you said before has been heard.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "The paper, e.g. parabola.html" },
        selector: { type: "string", description: "CSS selector of the part, usually \"#id\" from a board update." },
        region: { type: "object", description: "Instead of selector: a rectangle {x, y, width, height} in the 1000 x 600 page.", properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } } },
        effect: { type: "string", enum: ["highlight", "circle", "arrow", "underline", "glow"] },
        label: { type: "string", description: "Optional short tag shown next to the part." },
      },
      required: ["path", "effect"],
    },
  },
  {
    type: "function",
    name: "look",
    description: "See a screenshot of a paper as it is on the board now (with what the student moved or typed). Only when needed.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  {
    type: "function",
    name: "stay_quiet",
    description: "Say nothing this time (when what the student did on the board needs no comment).",
    parameters: { type: "object", properties: {} },
  },
];

// A master response as the browser reports it, checked and cut to size.
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const num = (v) => (Number.isFinite(+v) && +v >= 0 ? +v : null);
function cleanTurn(t) {
  if (!t || typeof t !== "object") return null;
  const model = MODELS.includes(t.model) ? t.model : DEFAULT_MODEL;
  const u = t.usage && typeof t.usage === "object" ? t.usage : null;
  const i = u?.input_token_details ?? {}, c = i.cached_tokens_details ?? {}, o = u?.output_token_details ?? {};
  const usage = u && {
    text: num(i.text_tokens) ?? 0, audio: num(i.audio_tokens) ?? 0, image: num(i.image_tokens) ?? 0, cached: num(i.cached_tokens) ?? 0,
    textOut: num(o.text_tokens) ?? 0, audioOut: num(o.audio_tokens) ?? 0,
  };
  const cost = u ? realtimeCost(model, {
    input_token_details: { text_tokens: usage.text, audio_tokens: usage.audio, image_tokens: usage.image, cached_tokens: usage.cached, cached_tokens_details: { text_tokens: num(c.text_tokens) ?? 0, audio_tokens: num(c.audio_tokens) ?? 0, image_tokens: num(c.image_tokens) ?? 0 } },
    output_token_details: { text_tokens: usage.textOut, audio_tokens: usage.audioOut },
  }) : 0;
  return {
    kind: "master",
    model,
    t: num(t.t) ?? Date.now(),
    ms: num(t.ms),
    firstAudioMs: num(t.firstAudioMs),
    status: str(t.status, 40),
    why: str(t.why, 40) || undefined,
    error: str(t.error, 300) || undefined,
    input: (Array.isArray(t.input) ? t.input : []).slice(0, 20).map((m) => ({ role: "user", content: str(m?.content, 4000) })),
    said: str(t.said, 4000),
    calls: (Array.isArray(t.calls) ? t.calls : []).slice(0, 10).map((k) => ({ name: str(k?.name, 40), arguments: str(k?.arguments, 4000), result: str(k?.result, 1000) })),
    usage,
    cost,
  };
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function POST(request) {
  if (!accessOk(request)) return new Response("access code required", { status: 401 });
  let body;
  try { body = JSON.parse(await request.text()); } catch { return new Response("bad json", { status: 400 }); }
  const session = validSession(body?.session);

  if (body?.action === "turn") {
    const turn = cleanTurn(body.turn);
    if (!turn) return new Response("bad turn", { status: 400 });
    await recordMaster(session, turn, request.headers.get("x-vercel-ip-country") || "").catch((e) => console.error("record:", e.message));
    return json({ ok: true, cost: turn.cost });
  }

  if (body?.action !== "session") return new Response("unknown action", { status: 400 });
  if (!process.env.OPENAI_API_KEY) return json({ error: "The voice model is not set up: OPENAI_API_KEY is missing on the server." }, 501);
  if (await overLimit()) return json({ error: "Today's spending limit for this app has been reached." }, 429);
  const model = MODELS.includes(body.model) ? body.model : DEFAULT_MODEL;
  let res;
  try {
    res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        expires_after: { anchor: "created_at", seconds: 600 },
        session: {
          type: "realtime",
          model,
          instructions: INSTRUCTIONS,
          tools: TOOLS,
          tool_choice: "auto",
          audio: {
            input: {
              format: { type: "audio/pcm", rate: 24000 },
              noise_reduction: { type: "near_field" },
              transcription: { model: "gpt-4o-mini-transcribe" },
              turn_detection: { type: "semantic_vad", eagerness: "auto", create_response: true, interrupt_response: true },
            },
            output: { format: { type: "audio/pcm", rate: 24000 }, voice: VOICE },
          },
        },
      }),
    });
  } catch (err) {
    console.error(err);
    return json({ error: "OpenAI is unreachable." }, 502);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.value) {
    console.error("realtime session", res.status, JSON.stringify(data).slice(0, 400));
    return json({ error: `OpenAI said ${res.status}: ${data.error?.message ?? "no key"}` }, 502);
  }
  return json({ key: data.value, model, prices: REALTIME_PRICES[model] });
}
