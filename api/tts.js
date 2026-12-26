// POST /api/tts — one sentence of the tutor's voice, from DeepSeek, OpenAI, ElevenLabs or Qwen text-to-speech.
// Body: { text, voice }. Returns raw 16-bit mono PCM at 24 kHz, streamed as it is made.
// The API key stays on the server.

import { voiceCost, recordVoice, overLimit, validSession } from "./_lib.js";
import { requireUserOrGuest } from "./_auth.js";
import { planOf } from "./_plans.js";
import { getSettings, isAdminUser } from "./_settings.js";
import { allowance, canContinue, charge, rateLimit, tooMany } from "./_usage.js";

const TTS_URL = process.env.DEEPSEEK_TTS_URL || "https://api.deepseek.com/v1/tools/tts";
const VOICES = ["stella", "tide"]; // DeepSeek
// OpenAI (gpt-4o-mini-tts), chosen as "gpt-<voice>". Needs OPENAI_API_KEY.
const OPENAI_URL = "https://api.openai.com/v1/audio/speech";
const OPENAI_MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const OPENAI_VOICES = ["coral", "nova", "sage", "ash", "verse", "alloy"];
const OPENAI_STYLE = "A warm, clear, encouraging tutor speaking to a student. Natural pace, friendly.";
// ElevenLabs, needs ELEVENLABS_API_KEY. "el-<name>": Eleven v3, which acts voice tags such as
// "[excited]" (first audio ~0.6 s, $0.08/1k characters); "elf-<name>": Flash v2.5, fast and half the
// price, which would read tags aloud, so they are removed. Both speak French/Spanish/German.
// Default (premade) voices only: a free account can't use library voices.
const ELEVEN_URL = "https://api.elevenlabs.io/v1/text-to-speech";
const ELEVEN_V3 = process.env.ELEVENLABS_V3_MODEL || "eleven_v3";
const ELEVEN_FAST = process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5";
// Alibaba Qwen Audio 3.0 TTS Plus, chosen as "qw-<name>". Needs ALIBABA_API_KEY (the Token Plan key that
// the Qwen AI models use). Acts the same voice tags as Eleven v3 ("[laughs]" comes out as a real laugh),
// speaks English and French. Answers as server-sent events with base64 PCM, turned into a plain PCM stream.
// $0.20 per 10k characters pay-as-you-go; on the Token Plan possibly covered by the plan (QWEN_VOICE_PRICE).
const QWEN_URL = (process.env.ALIBABA_TTS_BASE_URL || "https://token-plan.ap-southeast-1.maas.aliyuncs.com") + "/api/v1/services/audio/tts/SpeechSynthesizer";
const QWEN_MODEL = process.env.QWEN_TTS_MODEL || "qwen-audio-3.0-tts-plus";
const QWEN_VOICES = { lingxin: "longanlingxin" };
// Same list as VOICE_TAG in public/app.js.
const VOICE_TAG = /\[(excited|curious|warm|whispers|laughs|chuckles|thoughtful|encouraging|surprised|happy|playful|gentle|serious|sighs)\]\s*/gi;
const ELEVEN_VOICES = {
  sarah: "EXAVITQu4vr4xnSDxMaL", jessica: "cgSgspJ2msm6clMCkdW9", alice: "Xb7hH8MSUJpSbSDYk0k2",
  lily: "pFZP5JQG7iQjIQuC4Bku", brian: "nPczCjzI2devNBz1zQrb", will: "bIHbv24MWmeRgasZH58o",
};
// ElevenLabs limits requests running at once (4 on the free plan, more on paid ones); the app fetches
// up to 3 sentences ahead per student. A 429 is retried twice after a short wait, so one sentence
// doesn't switch to the browser's voice.
async function elevenFetch(voiceId, text, model, signal) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${ELEVEN_URL}/${voiceId}/stream?output_format=pcm_24000`, {
      method: "POST",
      headers: { "content-type": "application/json", "xi-api-key": process.env.ELEVENLABS_API_KEY },
      body: JSON.stringify({ text, model_id: model }),
      signal,
    });
    if (res.status !== 429 || attempt >= 2) return res;
    await res.body?.cancel().catch(() => {});
    await new Promise((r) => setTimeout(r, 400 + attempt * 600));
  }
}
async function qwenFetch(voice, text, signal) {
  let res;
  // Alibaba limits requests per second ("Throttling.RateQuota", 429): wait and try again, twice.
  for (let attempt = 0; ; attempt++) {
    res = await fetch(QWEN_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.ALIBABA_API_KEY}`, "X-DashScope-SSE": "enable" },
      body: JSON.stringify({ model: QWEN_MODEL, input: { text, voice, format: "pcm", sample_rate: 24000 } }),
      signal,
    });
    if (res.status !== 429) break;
    // A used-up monthly quota ("Throttling.AllocationQuota") won't pass by waiting: 402 at once, so the app
    // switches to the device voice for the rest of the session instead of retrying every sentence.
    const detail = await res.text().catch(() => "");
    if (/AllocationQuota|quota has been exhausted/i.test(detail)) return new Response(detail, { status: 402 });
    if (attempt >= 2) return new Response(detail, { status: 429 });
    await new Promise((r) => setTimeout(r, 500 + attempt * 800));
  }
  if (!res.ok || !res.body) return res;
  // "data:{...output.audio.data: base64 PCM...}" lines -> raw PCM bytes, passed on as they come.
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  const body = new ReadableStream({
    async pull(ctl) {
      for (;;) {
        const nl = buf.indexOf("\n");
        if (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          let d;
          try { d = JSON.parse(line.slice(5)); } catch { continue; }
          if (d.code) console.error("TTS qwen", d.code, String(d.message).slice(0, 200));
          const b64 = d.output?.audio?.data;
          if (b64) { ctl.enqueue(new Uint8Array(Buffer.from(b64, "base64"))); return; }
          continue;
        }
        const { value, done } = await reader.read();
        if (done) { ctl.close(); return; }
        buf += value;
      }
    },
    cancel() { reader.cancel().catch(() => {}); },
  });
  return new Response(body, { status: 200 });
}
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
  const asked = typeof body?.voice === "string" ? body.voice : "";
  // Only the voices the admin offers (admins may try any). 402 makes the app use the device voice.
  if (!isAdminUser(user) && process.env.LT_DEV !== "1" && !(await getSettings()).voices.includes(asked)) return new Response("this voice is not offered", { status: 402 });
  const qwen = asked.startsWith("qw-") && Object.hasOwn(QWEN_VOICES, asked.slice(3));
  const v3 = asked.startsWith("el-") && Object.hasOwn(ELEVEN_VOICES, asked.slice(3));
  // Only Eleven v3 and Qwen act voice tags: the others would read them out.
  let text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!v3 && !qwen) text = text.replace(VOICE_TAG, "").trim();
  if (!text || text.length > MAX_TEXT) return new Response("text must be 1 to 1000 characters", { status: 400 });
  const openai = asked.startsWith("gpt-") && OPENAI_VOICES.includes(asked.slice(4));
  const elName = asked.replace(/^elf?-/, "");
  const eleven = /^elf?-/.test(asked) && Object.hasOwn(ELEVEN_VOICES, elName);
  if (openai && !process.env.OPENAI_API_KEY) return new Response("no OpenAI key on the server", { status: 501 });
  if (eleven && !process.env.ELEVENLABS_API_KEY) return new Response("no ElevenLabs key on the server", { status: 501 });
  if (qwen && !process.env.ALIBABA_API_KEY) return new Response("no Alibaba key on the server", { status: 501 });
  const provider = openai ? "openai" : qwen ? "qwen" : eleven ? (v3 ? "elevenlabs-v3" : "elevenlabs") : "deepseek";
  const voice = openai ? asked.slice(4) : qwen ? QWEN_VOICES[asked.slice(3)] : eleven ? ELEVEN_VOICES[elName] : VOICES.includes(asked) ? asked : "stella";
  // Over the daily limit, the app falls back to the browser's free voice.
  if (await overLimit()) return new Response("daily limit reached", { status: 429 });
  // The user's allowance (voice is part of a reply, so the same small overdraft applies as for its steps).
  if (!canContinue(await allowance(user))) return new Response("allowance used up", { status: 402 });

  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());
  let res;
  try {
    // All give raw 16-bit mono PCM at 24 kHz.
    res = qwen
      ? await qwenFetch(voice, text, upstream.signal)
      : eleven
      ? await elevenFetch(voice, text, v3 ? ELEVEN_V3 : ELEVEN_FAST, upstream.signal)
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
    // Qwen 401/402/403: bad key, used-up Token Plan quota or a model the plan doesn't include: the same.
    if (eleven && (res.status === 401 || res.status === 402)) return new Response(`ElevenLabs said ${res.status}`, { status: 501 });
    if (qwen && [401, 402, 403].includes(res.status)) return new Response(`Qwen said ${res.status}`, { status: 501 });
    return new Response(`voice service said ${res.status}`, { status: res.status === 429 ? 429 : 502 });
  }
  const cost = voiceCost(text, provider);
  await Promise.all([
    recordVoice(validSession(body.session), cost.chars, cost.usd, provider).catch((e) => console.error("record:", e.message)),
    charge(user, cost.usd).catch((e) => console.error("charge:", e.message)),
  ]);
  return new Response(res.body, { headers: { "content-type": "audio/pcm", "cache-control": "no-store", "x-audio-rate": "24000", "x-cost": String(cost.usd) } });
}
