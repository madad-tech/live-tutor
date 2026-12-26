// POST /api/tts — one sentence of the tutor's voice, from DeepSeek, OpenAI, ElevenLabs or Qwen text-to-speech.
// Body: { text, voice }: voice is a profile the admin set up (its first engine, then its fallback; admins may
// also name an engine). Returns raw 16-bit mono PCM at 24 kHz, streamed as it is made.
// The API key stays on the server.

import { voiceCost, recordVoice, overLimit, validSession, voiceProblem } from "./_lib.js";
import { requireUserOrGuest } from "./_auth.js";
import { planOf } from "./_plans.js";
import { getSettings, isAdminUser, profileEngines, VOICE_NAMES } from "./_settings.js";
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

const KEYS = { el: "ELEVENLABS_API_KEY", elf: "ELEVENLABS_API_KEY", gpt: "OPENAI_API_KEY", qw: "ALIBABA_API_KEY", ds: "DEEPSEEK_API_KEY" };
const family = (id) => (VOICES.includes(id) ? "ds" : id.split("-")[0]);

// An engine that can't speak for a while (no key, bad key, credits or quota used up) is skipped for 10 minutes,
// so its profile goes straight to the fallback instead of trying it before every sentence.
const DOWN_MS = 10 * 60_000;
const down = new Map(); // engine id -> until

// One sentence from one engine: { res } with the audio, or { fail, lasting } (lasting = not worth retrying soon).
async function speakWith(id, raw, signal) {
  const fam = family(id);
  const name = id.slice(fam.length + 1);
  const known = fam === "ds" || (fam === "gpt" && OPENAI_VOICES.includes(name)) || (fam === "qw" && Object.hasOwn(QWEN_VOICES, name)) || ((fam === "el" || fam === "elf") && Object.hasOwn(ELEVEN_VOICES, name));
  if (!known) return { fail: "unknown voice", lasting: true };
  if (!process.env[KEYS[fam]]) return { fail: `no ${KEYS[fam]} on the server`, lasting: true };
  // Only Eleven v3 and Qwen act voice tags: the others would read them out.
  const text = fam === "el" || fam === "qw" ? raw : raw.replace(VOICE_TAG, "").trim();
  if (!text) return { fail: "nothing to say", lasting: false };
  const provider = fam === "gpt" ? "openai" : fam === "qw" ? "qwen" : fam === "el" ? "elevenlabs-v3" : fam === "elf" ? "elevenlabs" : "deepseek";
  let res;
  try {
    // All give raw 16-bit mono PCM at 24 kHz.
    res = fam === "qw"
      ? await qwenFetch(QWEN_VOICES[name], text, signal)
      : fam === "el" || fam === "elf"
      ? await elevenFetch(ELEVEN_VOICES[name], text, fam === "el" ? ELEVEN_V3 : ELEVEN_FAST, signal)
      : fam === "gpt"
      ? await fetch(OPENAI_URL, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
          body: JSON.stringify({ model: OPENAI_MODEL, voice: name, input: text, response_format: "pcm", instructions: OPENAI_STYLE }),
          signal,
        })
      : await fetch(TTS_URL, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
          body: JSON.stringify({ text, voice_id: id, format: "pcm", filter_markdown: true }),
          signal,
        });
  } catch (err) {
    return { fail: `unreachable: ${err.message}`, lasting: false };
  }
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    // 401/402/403: bad key, used-up credits or quota (Qwen's AllocationQuota comes as 402), a voice the plan
    // doesn't allow. 429 and 5xx pass.
    return { fail: `${res.status} ${detail.slice(0, 160)}`, lasting: [401, 402, 403].includes(res.status) };
  }
  return { res, provider, text };
}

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
  const raw = typeof body?.text === "string" ? body.text.trim() : "";
  if (!raw || raw.length > MAX_TEXT) return new Response("text must be 1 to 1000 characters", { status: 400 });
  // A profile the admin offers: its engines in order. Admins (and the dev server) may also name one engine.
  const profile = (await getSettings()).profiles.find((p) => p.id === asked);
  const engines = profile ? profileEngines(profile) : (isAdminUser(user) || process.env.LT_DEV === "1") && asked !== "browser" && Object.hasOwn(VOICE_NAMES, asked) ? [asked] : null;
  // 402 makes the app use the device voice.
  if (!engines) return new Response("this voice is not offered", { status: 402 });
  // Over the daily limit, the app falls back to the browser's free voice.
  if (await overLimit()) return new Response("daily limit reached", { status: 429 });
  // The user's allowance (voice is part of a reply, so the same small overdraft applies as for its steps).
  if (!canContinue(await allowance(user))) return new Response("allowance used up", { status: 402 });

  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());
  let allLasting = true;
  for (const id of engines) {
    if ((down.get(id) ?? 0) > Date.now()) continue;
    const r = await speakWith(id, raw, upstream.signal);
    if (upstream.signal.aborted) return new Response("cancelled", { status: 499 });
    if (r.fail) {
      console.error("TTS", id, r.fail);
      if (r.lasting) { down.set(id, Date.now() + DOWN_MS); voiceProblem(id, r.fail)?.catch?.(() => {}); }
      else allLasting = false;
      continue;
    }
    const cost = voiceCost(r.text, r.provider);
    await Promise.all([
      recordVoice(validSession(body.session), cost.chars, cost.usd, r.provider).catch((e) => console.error("record:", e.message)),
      charge(user, cost.usd).catch((e) => console.error("charge:", e.message)),
    ]);
    return new Response(r.res.body, { headers: { "content-type": "audio/pcm", "cache-control": "no-store", "x-audio-rate": "24000", "x-cost": String(cost.usd), "x-engine": engines.indexOf(id) ? "fallback" : "first" } });
  }
  // No engine could speak. 501 when none will soon (the app uses the device voice for the rest of the session),
  // else 502 (the device voice reads this sentence only).
  return new Response("no voice engine could speak", { status: allLasting ? 501 : 502 });
}
