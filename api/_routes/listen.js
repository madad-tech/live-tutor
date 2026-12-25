// POST /api/listen — live speech to text for the mic, with the version the admin chose (ElevenLabs or Google).
// The browser talks to the provider directly (audio never passes through our server, and Vercel functions
// can't hold a WebSocket): this endpoint gives it a single-use address and counts the seconds it used.
// Body: { ticket?: true, seconds?, id?, problem? }
//   ticket: true   -> { id, url, setup?, pause? }: the WebSocket address of one session (setup: Google's first message). 501 / 402 / 429: use the browser's recognition.
//   seconds, id    -> audio sent since the last report with that version: recorded and charged to the user.
//   problem, id    -> why a session failed: shown on the admin page.
// The API key stays on the server. The seconds come from the browser, so someone cheating could report
// fewer: sessions are short (SESSION_SECONDS) and tickets are limited per minute and per day.
import { LISTEN, listenCost, listenProblem, recordListen, overLimit, validSession, redis, storeKind, today } from "../_lib.js";
import { requireUserOrGuest } from "../_auth.js";
import { getSettings, listenReady } from "../_settings.js";
import { allowance, canStart, charge, rateLimit, tooMany } from "../_usage.js";

const TOKEN_URL = "https://api.elevenlabs.io/v1/single-use-token/realtime_scribe";
const WS_URL = process.env.ELEVENLABS_LISTEN_WS || "wss://api.elevenlabs.io/v1/speech-to-text/realtime"; // another address: tests only
const GOOGLE_URL = process.env.GEMINI_LISTEN_URL || "https://generativelanguage.googleapis.com"; // another address: tests only
const SESSION_SECONDS = 180, START_SECONDS = 900; // how long a session lasts, and how long its address waits to be used
const TICKETS_PER_DAY = Number(process.env.LISTEN_TICKETS_PER_DAY) || 400; // one is used for each stretch of talking

// When a sentence is over. v3 judges from the words whether the speaker has finished (turn prediction),
// so a pause to think doesn't cut them off; v2 only hears silence. The language is detected.
const END = {
  "scribe-v2": { commit_strategy: "vad", vad_silence_threshold_secs: "0.9" },
  "scribe-v3": { commit_strategy: "turn_prediction", vad_silence_threshold_secs: "1.8", end_of_turn_silence_ms: "600" },
};

// Google hears the language and the start of speech; the end is ours (the browser says it after `pause` ms of
// silence), so a short pause doesn't cut a sentence. No SMART mode: there, "delete that" edits the text.
const googleSetup = (model) => ({ model: `models/${model}`, generationConfig: { responseModalities: ["TEXT"] }, inputAudioTranscription: { languageCodes: [] } });
const GOOGLE_PAUSE_MS = 1000;

// One session's address, from the provider. Throws an Error with .status when it is refused.
async function ask(url, headers, body) {
  const res = await fetch(url, { method: "POST", headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(8000) });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${data.error?.message ?? data.detail?.message ?? text}`), { status: res.status });
  return data;
}
const TICKET = {
  ElevenLabs: async (id, model, key) => {
    const { token } = await ask(`${TOKEN_URL}?max_session_duration_seconds=${SESSION_SECONDS}`, { "xi-api-key": key });
    return { url: `${WS_URL}?${new URLSearchParams({ model_id: model, audio_format: "pcm_16000", ...END[id], token })}` };
  },
  Google: async (id, model, key) => {
    const setup = googleSetup(model), at = (s) => new Date(Date.now() + s * 1000).toISOString();
    const { name } = await ask(`${GOOGLE_URL}/v1beta/auth_tokens`, { "x-goog-api-key": key }, { uses: 1, newSessionExpireTime: at(START_SECONDS), expireTime: at(START_SECONDS + SESSION_SECONDS), bidiGenerateContentSetup: setup });
    if (!name) throw new Error("no token in the answer");
    return { url: `${GOOGLE_URL.replace(/^http/, "ws")}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(name)}`, setup, pause: GOOGLE_PAUSE_MS };
  },
};

export async function POST(request) {
  const user = await requireUserOrGuest(request);
  if (!user) return new Response("sign in required", { status: 401 });
  if (user.guest) return new Response("guests use the browser's speech recognition", { status: 402 });
  const rl = await rateLimit(user, "listen");
  if (!rl.ok) return tooMany(rl);
  let body;
  try { body = JSON.parse(await request.text()); } catch { return new Response("bad json", { status: 400 }); }

  const seconds = Math.min(SESSION_SECONDS, Math.max(0, Number(body?.seconds) || 0));
  if (seconds > 0 && Object.hasOwn(LISTEN, body.id) && LISTEN[body.id].model) {
    await Promise.all([
      recordListen(validSession(body.session), body.id, seconds).catch((e) => console.error("record:", e.message)),
      charge(user, listenCost(body.id, seconds)).catch((e) => console.error("charge:", e.message)),
    ]);
  }
  if (typeof body?.problem === "string" && Object.hasOwn(LISTEN, body.id) && LISTEN[body.id].model) await Promise.resolve(listenProblem(body.id, body.problem)).catch((e) => console.error("record:", e.message));
  if (!body?.ticket) return Response.json({ ok: true });

  const id = (await getSettings()).listen;
  if (!LISTEN[id].model || !listenReady(id)) return new Response("live speech to text is off", { status: 501 });
  if (await overLimit()) return new Response("daily limit reached", { status: 429 });
  if (!canStart(await allowance(user))) return new Response("allowance used up", { status: 402 });
  if (storeKind()) {
    const key = `lt:listen:${user.id}:${today()}`;
    const [n] = await redis([["INCR", key], ["EXPIRE", key, 2 * 86400]]);
    if (n > TICKETS_PER_DAY) return new Response("too many mic sessions today", { status: 429 });
  }
  const { provider, model, key } = LISTEN[id];
  try {
    return Response.json({ id, ...(await TICKET[provider](id, model, process.env[key])) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("listen:", id, e.message.slice(0, 300));
    await Promise.resolve(listenProblem(id, `no session: ${e.message}`)).catch(() => {});
    return new Response("speech service refused", { status: e.status === 429 ? 429 : e.status ? 501 : 502 });
  }
}
