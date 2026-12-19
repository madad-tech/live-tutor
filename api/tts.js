// POST /api/tts — one sentence of the tutor's voice, from DeepSeek, OpenAI or ElevenLabs text-to-speech.
// Body: { text, voice }. Returns raw 16-bit mono PCM at 24 kHz, streamed as it is made.
// The API key stays on the server.

import { voiceCost, recordVoice, overLimit, accessOk, validSession } from "./_lib.js";

const TTS_URL = process.env.DEEPSEEK_TTS_URL || "https://api.deepseek.com/v1/tools/tts";
const VOICES = ["stella", "tide"]; // DeepSeek
// OpenAI (gpt-4o-mini-tts), chosen as "gpt-<voice>". Needs OPENAI_API_KEY.
const OPENAI_URL = "https://api.openai.com/v1/audio/speech";
const OPENAI_MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const OPENAI_VOICES = ["coral", "nova", "sage", "ash", "verse", "alloy"];
const OPENAI_STYLE = "A warm, clear, encouraging tutor speaking to a student. Natural pace, friendly.";
// ElevenLabs (Flash v2.5: first audio ~0.3 s, 32 languages incl. French/Spanish/German), chosen as
// "el-<name>". Needs ELEVENLABS_API_KEY. Default (premade) voices only: a free account can't use library voices.
const ELEVEN_URL = "https://api.elevenlabs.io/v1/text-to-speech";
const ELEVEN_MODEL = process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5";
const ELEVEN_VOICES = {
  sarah: "EXAVITQu4vr4xnSDxMaL", jessica: "cgSgspJ2msm6clMCkdW9", alice: "Xb7hH8MSUJpSbSDYk0k2",
  lily: "pFZP5JQG7iQjIQuC4Bku", brian: "nPczCjzI2devNBz1zQrb", will: "bIHbv24MWmeRgasZH58o",
};
// ElevenLabs limits requests running at once (4 on the free plan, more on paid ones); the app fetches
// up to 3 sentences ahead per student. A 429 is retried twice after a short wait, so one sentence
// doesn't switch to the browser's voice.
async function elevenFetch(voiceId, text, signal) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${ELEVEN_URL}/${voiceId}/stream?output_format=pcm_24000`, {
      method: "POST",
      headers: { "content-type": "application/json", "xi-api-key": process.env.ELEVENLABS_API_KEY },
      body: JSON.stringify({ text, model_id: ELEVEN_MODEL }),
      signal,
    });
    if (res.status !== 429 || attempt >= 2) return res;
    await res.body?.cancel().catch(() => {});
    await new Promise((r) => setTimeout(r, 400 + attempt * 600));
  }
}
const MAX_TEXT = 1000; // one sentence or so; DeepSeek bills per character

export async function POST(request) {
  if (!accessOk(request)) return new Response("access code required", { status: 401 });
  if (process.env.MOCK === "1") return new Response("no voice in mock mode", { status: 501 });
  let body;
  try { body = JSON.parse(await request.text()); } catch { return new Response("bad json", { status: 400 }); }
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_TEXT) return new Response("text must be 1 to 1000 characters", { status: 400 });
  const asked = typeof body.voice === "string" ? body.voice : "";
  const openai = asked.startsWith("gpt-") && OPENAI_VOICES.includes(asked.slice(4));
  const eleven = asked.startsWith("el-") && Object.hasOwn(ELEVEN_VOICES, asked.slice(3));
  if (openai && !process.env.OPENAI_API_KEY) return new Response("no OpenAI key on the server", { status: 501 });
  if (eleven && !process.env.ELEVENLABS_API_KEY) return new Response("no ElevenLabs key on the server", { status: 501 });
  const provider = openai ? "openai" : eleven ? "elevenlabs" : "deepseek";
  const voice = openai ? asked.slice(4) : eleven ? ELEVEN_VOICES[asked.slice(3)] : VOICES.includes(asked) ? asked : "stella";
  // Over the daily limit, the app falls back to the browser's free voice.
  if (await overLimit()) return new Response("daily limit reached", { status: 429 });

  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());
  let res;
  try {
    // All give raw 16-bit mono PCM at 24 kHz.
    res = eleven
      ? await elevenFetch(voice, text, upstream.signal)
      : openai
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
    console.error("TTS", provider, res.status, detail.slice(0, 300));
    // ElevenLabs 401/402: bad key, used-up credits or a voice the plan doesn't allow. 501 makes the app
    // stop asking for this voice for the session (the browser voice reads instead).
    if (eleven && (res.status === 401 || res.status === 402)) return new Response(`ElevenLabs said ${res.status}`, { status: 501 });
    return new Response(`voice service said ${res.status}`, { status: res.status === 429 ? 429 : 502 });
  }
  const cost = voiceCost(text, provider);
  await recordVoice(validSession(body.session), cost.chars, cost.usd).catch((e) => console.error("record:", e.message));
  return new Response(res.body, { headers: { "content-type": "audio/pcm", "cache-control": "no-store", "x-audio-rate": "24000", "x-cost": String(cost.usd) } });
}
