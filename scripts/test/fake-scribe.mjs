// A stand-in for ElevenLabs' and Google's live speech-to-text WebSockets, for testing the mic where WebSockets
// can't leave the machine (this sandbox). It speaks the same messages; the words are real: each piece of audio
// is transcribed by ElevenLabs' normal (HTTPS) Scribe of the same generation. When a sentence ends is
// imitated (silence for v2; silence + a finished-looking sentence for v3), so don't read speeds from it.
//
//   ELEVENLABS_API_KEY=... node scripts/test/fake-scribe.mjs [port 3299]
//   then start the dev server with ELEVENLABS_LISTEN_WS=ws://localhost:3299 GEMINI_LISTEN_URL=http://localhost:3299
// Google: the words come from gemini-transcribe-1 (GEMINI_API_KEY; the OpenAI-style address, which takes the key as
// a Bearer token). It also gives the session tokens and checks what it is asked, against Google's documentation.
//
// GET /stats: sessions, seconds of audio received, texts sent. GET /reject?on=1: refuse new sessions; on=token: refuse Google's tokens.
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.argv[2] || 3299), RATE = 16000;
const BATCH = { scribe_v2_realtime: "scribe_v2", scribe_v3_live: "scribe_v3" };
const stats = { sessions: 0, seconds: 0, closedIdle: 0, texts: [], errors: [] };
let reject = "";

const GOOGLE = "models/gemini-transcribe-live-1", tokens = new Map();
async function googleHears(pcm, tries = 0) {
  const h = Buffer.alloc(44), n = pcm.byteLength;
  h.write("RIFF"); h.writeUInt32LE(36 + n, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(n, 40);
  const data = Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, n)]).toString("base64");
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + process.env.GEMINI_API_KEY }, body: JSON.stringify({ model: "gemini-transcribe-1", messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data, format: "wav" } }] }] }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429 && tries) { stats.waited = (stats.waited ?? 0) + 1; await new Promise((f) => setTimeout(f, 1500)); return googleHears(pcm, tries - 1); }
  if (!r.ok) { stats.errors.push(`${r.status} ${JSON.stringify(j).slice(0, 200)}`); return ""; }
  return (j.choices?.[0]?.message?.content ?? "").trim();
}
async function transcribe(model, pcm, tries) {
  if (model === GOOGLE) return googleHears(pcm, tries);
  const f = new FormData();
  f.set("model_id", BATCH[model]);
  f.set("file_format", "pcm_s16le_16");
  f.set("tag_audio_events", "false");
  f.set("file", new Blob([Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)]), "a.pcm");
  const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY }, body: f });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { stats.errors.push(`${r.status} ${JSON.stringify(j).slice(0, 200)}`); return ""; }
  return (j.text ?? "").trim();
}

function session(q, send, close) {
  const model = q.get("model_id"), strategy = q.get("commit_strategy") ?? "manual";
  const problem = !BATCH[model] ? "unknown model_id"
    : !q.get("token") ? "no token"
    : q.get("audio_format") !== "pcm_16000" ? "audio_format"
    : strategy === "turn_prediction" && model !== "scribe_v3_live" ? "commit_strategy=turn_prediction needs scribe_v3_live"
    : q.has("end_of_turn_silence_ms") && strategy !== "turn_prediction" ? "end_of_turn_silence_ms needs turn_prediction" : "";
  if (problem) { stats.errors.push(problem); send({ message_type: "invalid_request", error: problem }); return close(); }
  stats.sessions++;
  send({ message_type: "session_started", session_id: "sess_test", config: { model_id: model, sample_rate: RATE } });
  const silence = Number(q.get("vad_silence_threshold_secs") ?? 1.5), early = Number(q.get("end_of_turn_silence_ms") ?? 1e9) / 1000;
  let total = 0, seg = [], segLen = 0, voiced = 0, quiet = 0, text = "", busy = false, tried = 0, idle;
  const join = () => { const a = new Int16Array(segLen); let i = 0; for (const p of seg) { a.set(p, i); i += p.length; } return a; };
  const alive = () => { clearTimeout(idle); idle = setTimeout(() => { stats.closedIdle++; send({ message_type: "insufficient_audio_activity", error: "no audio" }); close(); }, 15000); };
  alive();
  const commit = async () => {
    const pcm = join();
    seg = []; segLen = 0; voiced = 0; quiet = 0; text = ""; tried = 0;
    const said = await transcribe(model, pcm);
    stats.texts.push(said);
    send({ message_type: "committed_transcript", text: said });
  };
  async function work() {
    if (total < 2 * RATE) return; // the real one also waits for the first 2 s of audio
    if (voiced > 0.15 && (quiet >= silence || (quiet >= early && /[.?!؟。]$/.test(text) && !/\.\.\.$/.test(text)))) return commit();
    if (busy || voiced < 0.3 || segLen - tried < RATE * 0.4) return;
    busy = true; tried = segLen;
    const mine = seg;
    const said = await transcribe(model, join());
    busy = false;
    if (mine !== seg || !said) return; // committed meanwhile
    text = said;
    send({ message_type: "partial_transcript", text: said, ...(model === "scribe_v3_live" ? { turn_probability: 0.5 } : {}) });
  }
  return {
    message(raw) {
      alive();
      const m = JSON.parse(raw);
      if (m.message_type !== "input_audio_chunk") return;
      const b = Buffer.from(m.audio_base_64, "base64"), pcm = new Int16Array(b.length / 2);
      for (let i = 0; i < pcm.length; i++) pcm[i] = b.readInt16LE(i * 2);
      stats.seconds += pcm.length / RATE;
      for (let i = 0; i < pcm.length; i += 800) {
        const p = pcm.subarray(i, i + 800);
        const loud = Math.sqrt(p.reduce((s, x) => s + x * x, 0) / p.length) / 32768 > 0.012;
        if (loud) { voiced += 0.05; quiet = 0; } else quiet += 0.05;
        seg.push(p.slice()); segLen += p.length; total += p.length;
        work();
      }
    },
    end: () => clearTimeout(idle),
  };
}

// Google: a setup message, audio, "audioStreamEnd"; texts come back as interim and final ones, in binary frames.
// Its own voice detection ends a stretch of speech after 0.7 s here (the real time isn't documented).
function googleSession(q, sendRaw, close) {
  const send = (m) => sendRaw(m, 2), bad = (code, why) => { stats.errors.push(why); close(code, why); };
  const setup = tokens.get(q.get("access_token"));
  if (!setup) { bad(1008, "unknown or used token"); return null; }
  tokens.delete(q.get("access_token"));
  let on = false, seg = [], voiced = 0, quiet = 0, text = "", busy = false, tried = 0;
  const join = (s) => { const a = new Int16Array(s.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of s) { a.set(p, i); i += p.length; } return a; };
  const commit = async () => {
    const mine = seg, spoke = voiced > 0.15;
    seg = []; voiced = 0; quiet = 0; text = ""; tried = 0;
    if (!spoke) return;
    const said = await transcribe(GOOGLE, join(mine), 6);
    stats.texts.push(said);
    send({ serverContent: { inputTranscription: { text: said } } });
  };
  async function work() {
    if (voiced > 0.15 && quiet >= 0.7) return commit();
    if (busy || voiced < 0.3 || seg.length - tried < 24) return; // few requests: the key's limit is per minute
    busy = true; tried = seg.length;
    const mine = seg, said = await transcribe(GOOGLE, join(seg));
    busy = false;
    if (mine !== seg || !said) return;
    send({ serverContent: { interimInputTranscription: { text: (text = said) } } });
  }
  return {
    message(raw) {
      const m = JSON.parse(raw);
      if (!on) {
        if (JSON.stringify(m.setup) !== setup) return bad(1007, "the setup differs from the token's");
        on = true; stats.sessions++;
        return send({ setupComplete: {} });
      }
      const r = m.realtimeInput;
      if (r?.audioStreamEnd) { stats.ends = (stats.ends ?? 0) + 1; return commit(); }
      if (r?.audio?.mimeType !== "audio/pcm;rate=16000") return bad(1007, "not an audio message: " + raw.slice(0, 80));
      const b = Buffer.from(r.audio.data, "base64"), pcm = new Int16Array(b.length / 2);
      for (let i = 0; i < pcm.length; i++) pcm[i] = b.readInt16LE(i * 2);
      stats.seconds += pcm.length / RATE;
      for (let i = 0; i < pcm.length; i += 800) {
        const p = pcm.slice(i, i + 800);
        if (Math.sqrt(p.reduce((s, x) => s + x * x, 0) / p.length) / 32768 > 0.012) { voiced += 0.05; quiet = 0; } else quiet += 0.05;
        seg.push(p);
        work();
      }
    },
    end() {},
  };
}
// The token request, checked against the documented fields.
function token(req, res) {
  let s = "";
  req.on("data", (d) => (s += d)).on("end", () => {
    const b = JSON.parse(s), start = Date.parse(b.newSessionExpireTime), stop = Date.parse(b.expireTime), up = b.bidiGenerateContentSetup;
    const wrong = reject === "token" ? "API key not valid. Please pass a valid API key." : !req.headers["x-goog-api-key"] ? "no key" : b.uses !== 1 || !(start > Date.now()) || !(stop > start) ? "times or uses" : up?.model !== GOOGLE || up.generationConfig?.responseModalities?.join() !== "TEXT" || !up.inputAudioTranscription ? "setup" : "";
    if (wrong) return res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: 400, message: wrong, status: "INVALID_ARGUMENT" } }));
    const name = "auth_tokens/" + crypto.randomBytes(16).toString("hex");
    tokens.set(name, JSON.stringify(up));
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ name }));
  });
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/v1beta/auth_tokens" && req.method === "POST") return token(req, res);
  if (u.pathname === "/reject") reject = { 1: "1", token: "token" }[u.searchParams.get("on")] ?? "";
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(stats));
});
// The few lines of WebSocket this needs: the handshake, masked text frames in, text frames out.
server.on("upgrade", (req, sock) => {
  if (reject === "1") return sock.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  const key = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  const frame = (op, data) => {
    const n = data.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
    if (!sock.destroyed) sock.write(Buffer.concat([head, data]));
  };
  const u = new URL(req.url, "http://x");
  const s = (u.pathname.endsWith(".BidiGenerateContentConstrained") ? googleSession : session)(u.searchParams, (m, op = 1) => frame(op, Buffer.from(JSON.stringify(m))), (code = 1000, why = "") => { frame(8, Buffer.concat([Buffer.from([code >> 8, code & 255]), Buffer.from(why)])); sock.end(); });
  let buf = Buffer.alloc(0);
  sock.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 6) return;
      let n = buf[1] & 127, at = 2;
      if (n === 126) { n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { n = Number(buf.readBigUInt64BE(2)); at = 10; }
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4), data = Buffer.from(buf.subarray(at + 4, at + 4 + n)), op = buf[0] & 15;
      for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + n);
      if (op === 8) { frame(8, data); return sock.end(); }
      if (op === 1) s?.message(data.toString());
    }
  });
  sock.on("error", () => {});
  sock.on("close", () => s?.end());
});
server.listen(PORT, () => console.log(`fake Scribe and Google on ws://localhost:${PORT}`));
