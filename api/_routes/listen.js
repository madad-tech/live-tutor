// POST /api/listen — live speech to text for the mic, with the ElevenLabs version the admin chose.
// The browser talks to ElevenLabs directly (audio never passes through our server, and Vercel functions
// can't hold a WebSocket): this endpoint gives it a single-use address and counts the seconds it used.
// Body: { ticket?: true, seconds?, id? }
//   ticket: true   -> { id, url }: the WebSocket address of one session. 501 / 402 / 429: use the browser's recognition.
//   seconds, id    -> audio sent since the last report with that version: recorded and charged to the user.
// The API key stays on the server. The seconds come from the browser, so someone cheating could report
// fewer: sessions are short (SESSION_SECONDS) and tickets are limited per minute and per day.
import { LISTEN, listenCost, recordListen, overLimit, validSession, redis, storeKind, today } from "../_lib.js";
import { requireUserOrGuest } from "../_auth.js";
import { getSettings, listenReady } from "../_settings.js";
import { allowance, canStart, charge, rateLimit, tooMany } from "../_usage.js";

const TOKEN_URL = "https://api.elevenlabs.io/v1/single-use-token/realtime_scribe";
const WS_URL = process.env.ELEVENLABS_LISTEN_WS || "wss://api.elevenlabs.io/v1/speech-to-text/realtime"; // another address: tests only
const SESSION_SECONDS = 180;
const TICKETS_PER_DAY = Number(process.env.LISTEN_TICKETS_PER_DAY) || 400; // one is used for each stretch of talking

// When a sentence is over. v3 judges from the words whether the speaker has finished (turn prediction),
// so a pause to think doesn't cut them off; v2 only hears silence. The language is detected.
const END = {
  "scribe-v2": { commit_strategy: "vad", vad_silence_threshold_secs: "0.9" },
  "scribe-v3": { commit_strategy: "turn_prediction", vad_silence_threshold_secs: "1.8", end_of_turn_silence_ms: "600" },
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
  if (!body?.ticket) return Response.json({ ok: true });

  const id = (await getSettings()).listen;
  if (!LISTEN[id].model || !listenReady()) return new Response("live speech to text is off", { status: 501 });
  if (await overLimit()) return new Response("daily limit reached", { status: 429 });
  if (!canStart(await allowance(user))) return new Response("allowance used up", { status: 402 });
  if (storeKind()) {
    const key = `lt:listen:${user.id}:${today()}`;
    const [n] = await redis([["INCR", key], ["EXPIRE", key, 2 * 86400]]);
    if (n > TICKETS_PER_DAY) return new Response("too many mic sessions today", { status: 429 });
  }
  let res;
  try {
    res = await fetch(`${TOKEN_URL}?max_session_duration_seconds=${SESSION_SECONDS}`, { method: "POST", headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(8000) });
  } catch (e) {
    console.error("listen:", e.message);
    return new Response("speech service unreachable", { status: 502 });
  }
  if (!res.ok) {
    console.error("listen", res.status, (await res.text().catch(() => "")).slice(0, 300));
    return new Response(`speech service said ${res.status}`, { status: res.status === 429 ? 429 : 501 });
  }
  const { token } = await res.json();
  const url = `${WS_URL}?${new URLSearchParams({ model_id: LISTEN[id].model, audio_format: "pcm_16000", ...END[id], token })}`;
  return Response.json({ id, url }, { headers: { "cache-control": "no-store" } });
}
