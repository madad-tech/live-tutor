// POST /api/tts — one sentence of the tutor's voice from DeepSeek text-to-speech.
// Body: { text, voice }. Returns raw 16-bit mono PCM at 24 kHz, streamed as it is made.
// The API key stays on the server.

const TTS_URL = process.env.DEEPSEEK_TTS_URL || "https://api.deepseek.com/v1/tools/tts";
const VOICES = ["stella", "tide"];
const MAX_TEXT = 1000; // one sentence or so; DeepSeek bills per character

export async function POST(request) {
  if (process.env.MOCK === "1") return new Response("no voice in mock mode", { status: 501 });
  let body;
  try { body = JSON.parse(await request.text()); } catch { return new Response("bad json", { status: 400 }); }
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_TEXT) return new Response("text must be 1 to 1000 characters", { status: 400 });
  const voice = VOICES.includes(body.voice) ? body.voice : "stella";

  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());
  let res;
  try {
    res = await fetch(TTS_URL, {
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
  return new Response(res.body, { headers: { "content-type": "audio/pcm", "cache-control": "no-store", "x-audio-rate": "24000" } });
}
