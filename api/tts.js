// POST /api/tts — one sentence of the tutor's voice, from DeepSeek or OpenAI text-to-speech.
// Body: { text, voice }. Returns raw 16-bit mono PCM at 24 kHz, streamed as it is made.
// The API key stays on the server.

import { voiceCost, recordVoice, overLimit, validSession } from "./_lib.js";
import { requireUserOrGuest } from "./_auth.js";
import { planOf } from "./_plans.js";
import { allowance, canContinue, charge, rateLimit, tooMany } from "./_usage.js";

const TTS_URL = process.env.DEEPSEEK_TTS_URL || "https://api.deepseek.com/v1/tools/tts";
const VOICES = ["stella", "tide"]; // DeepSeek
// OpenAI (gpt-4o-mini-tts), chosen as "gpt-<voice>". Needs OPENAI_API_KEY.
const OPENAI_URL = "https://api.openai.com/v1/audio/speech";
const OPENAI_MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const OPENAI_VOICES = ["coral", "nova", "sage", "ash", "verse", "alloy"];
const OPENAI_STYLE = "A warm, clear, encouraging tutor speaking to a student. Natural pace, friendly.";
const MAX_TEXT = 1000; // one sentence or so; DeepSeek bills per character

export async function POST(request) {
  const user = await requireUserOrGuest(request);
  if (!user) return new Response("sign in required", { status: 401 });
  // Natural voices are a paid feature: 402 makes the app use the browser's voice instead.
  if (planOf(user).voices !== "all") return new Response("natural voices need the Plus plan", { status: 402 });
  const rl = await rateLimit(user, "tts");
  if (!rl.ok) return tooMany(rl);
  if (process.env.MOCK === "1") return new Response("no voice in mock mode", { status: 501 });
  let body;
  try { body = JSON.parse(await request.text()); } catch { return new Response("bad json", { status: 400 }); }
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_TEXT) return new Response("text must be 1 to 1000 characters", { status: 400 });
  const openai = typeof body.voice === "string" && body.voice.startsWith("gpt-") && OPENAI_VOICES.includes(body.voice.slice(4));
  if (openai && !process.env.OPENAI_API_KEY) return new Response("no OpenAI key on the server", { status: 501 });
  const voice = openai ? body.voice.slice(4) : VOICES.includes(body.voice) ? body.voice : "stella";
  // Over the daily limit, the app falls back to the browser's free voice.
  if (await overLimit()) return new Response("daily limit reached", { status: 429 });
  // The user's allowance (voice is part of a reply, so the same small overdraft applies as for its steps).
  if (!canContinue(await allowance(user))) return new Response("allowance used up", { status: 402 });

  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());
  let res;
  try {
    // Both give raw 16-bit mono PCM at 24 kHz.
    res = openai
      ? await fetch(OPENAI_URL, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
          body: JSON.stringify({ model: OPENAI_MODEL, voice, input: text, response_format: "pcm", instructions: OPENAI_STYLE }),
          signal: upstream.signal,
        })
      : await fetch(TTS_URL, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
          body: JSON.stringify({ text, voice_id: voice, format: "pcm", filter_markdown: true }),
          signal: upstream.signal,
        });
  } catch (err) {
    console.error(err);
    return new Response("voice service unreachable", { status: 502 });
  }
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    console.error("TTS", res.status, detail.slice(0, 300));
    return new Response(`voice service said ${res.status}`, { status: res.status === 429 ? 429 : 502 });
  }
  const cost = voiceCost(text, openai ? "openai" : "deepseek");
  await Promise.all([
    recordVoice(validSession(body.session), cost.chars, cost.usd).catch((e) => console.error("record:", e.message)),
    charge(user, cost.usd).catch((e) => console.error("charge:", e.message)),
  ]);
  return new Response(res.body, { headers: { "content-type": "audio/pcm", "cache-control": "no-store", "x-audio-rate": "24000", "x-cost": String(cost.usd) } });
}
