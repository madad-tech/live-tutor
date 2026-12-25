// A stand-in for ElevenLabs' live speech-to-text WebSocket, for testing the mic where WebSockets can't
// leave the machine (this sandbox). It speaks the same messages; the words are real: each piece of audio
// is transcribed by ElevenLabs' normal (HTTPS) Scribe of the same generation. When a sentence ends is
// imitated (silence for v2; silence + a finished-looking sentence for v3), so don't read speeds from it.
//
//   ELEVENLABS_API_KEY=... node scripts/test/fake-scribe.mjs [port 3299]
//   then start the dev server with ELEVENLABS_LISTEN_WS=ws://localhost:3299
//
// GET /stats: sessions, seconds of audio received, texts sent. GET /reject?on=1: refuse new sessions.
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.argv[2] || 3299), RATE = 16000;
const BATCH = { scribe_v2_realtime: "scribe_v2", scribe_v3_live: "scribe_v3" };
const stats = { sessions: 0, seconds: 0, closedIdle: 0, texts: [], errors: [] };
let reject = false;

async function transcribe(model, pcm) {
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

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/reject") reject = u.searchParams.get("on") === "1";
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(stats));
});
// The few lines of WebSocket this needs: the handshake, masked text frames in, text frames out.
server.on("upgrade", (req, sock) => {
  if (reject) return sock.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  const key = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  const frame = (op, data) => {
    const n = data.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
    if (!sock.destroyed) sock.write(Buffer.concat([head, data]));
  };
  const s = session(new URL(req.url, "http://x").searchParams, (m) => frame(1, Buffer.from(JSON.stringify(m))), () => { frame(8, Buffer.from([3, 232])); sock.end(); });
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
server.listen(PORT, () => console.log(`fake Scribe on ws://localhost:${PORT}`));
