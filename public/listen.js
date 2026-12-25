// The live microphone: sends what the user says to ElevenLabs Scribe or Google and gives back the text as they
// speak. Which one is the admin's choice: the server gives the session's address (and Google's first message).
//
// Audio is billed per second sent, silence included, so nothing is sent while nobody talks: a small detector
// here (loudness against the room's own noise) starts the sending, with the moment before it so the first
// syllable isn't lost. The service decides when the sentence is over ("committed_transcript").
// A session is opened when someone starts to talk and closed after a while without speech.
const FRAME_MS = 50, RATE = 16000;
const BEFORE_NEW = 40; // frames kept from before the speech: a new session only starts working after 2 s of audio...
const BEFORE = 8; // ...an open one needs just the first syllable
const IDLE_CLOSE_MS = 12_000; // the service closes a silent session after 15 s
const RENEW_MS = 150_000; // sessions last 180 s: change to a new one between two sentences
const OPEN_MS = 7000; // no answer from the service in this time: give up
const SPARE_MS = 600_000; // an address can be used for 15 minutes
const HARMLESS = new Set(["insufficient_audio_activity", "session_time_limit_exceeded", "commit_throttled"]);

// When the tutor's voice leaks into the microphone, the text starts with what it was saying: "Here is a line,
// y equals 2x. Wait, stop!" -> "Wait, stop!". spoken: what the tutor said lately. The start of the text is
// lined up, in order, with a stretch of the tutor's words (a few may differ) and cut off. "" = only its echo.
const NUMBERS = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
const SIGNS = { "=": "equals", "+": "plus", "−": "minus", "×": "times", "²": "squared", "³": "cubed", "%": "percent" };
const wordsOf = (s) => [...String(s).toLowerCase().replace(/[=+−×²³%]/g, (c) => ` ${SIGNS[c]} `).matchAll(/[\p{L}\p{M}\p{N}'’]+/gu)].map((m) => { const n = NUMBERS.indexOf(m[0]); return n < 0 ? m[0].replace(/’/g, "'") : String(n); });
export function withoutEcho(text, spoken) {
  text = String(text).trim().replace(/^\p{L}{1,4}-\s+/u, ""); // the end of a word that was cut off ("at- Can you…")
  const pieces = text.split(/\s+/), said = wordsOf(spoken);
  const heard = pieces.flatMap((p, i) => wordsOf(p).map((w) => ({ w, i })));
  // Best match of the first k words with any stretch of the tutor's: +1 for the same word, -1 for a different,
  // missing or added one.
  let row = new Array(said.length + 1).fill(0), best = 0, cut = 0;
  heard.forEach(({ w }, k) => {
    const next = [row[0] - 1];
    for (let j = 1; j <= said.length; j++) next[j] = Math.max(row[j - 1] + (said[j - 1] === w ? 1 : -1), row[j] - 1, next[j - 1] - 1);
    row = next;
    const top = Math.max(...row);
    if (top >= best && top > 0) { best = top; cut = k + 1; }
  });
  if (best < Math.min(4, heard.length * 0.6)) return text;
  const rest = pieces.slice(cut ? heard[cut - 1].i + 1 : 0);
  // A lone word left over is usually a misheard end of the echo, unless a sentence ended before it ("… line. Stop.").
  if (rest.length === 1 && !/[.?!؟。]["”»]?$/.test(pieces[pieces.length - 2] ?? "")) return "";
  return rest.join(" ");
}

// Google's messages, as Scribe's. Its texts come in one message or two, as text or as bytes.
function google(m) {
  const c = m.serverContent, out = [];
  if (m.setupComplete) out.push({ message_type: "session_started" });
  if (c?.interimInputTranscription) out.push({ message_type: "partial_transcript", text: c.interimInputTranscription.text });
  if (c?.inputTranscription?.text) out.push({ message_type: "committed_transcript", text: c.inputTranscription.text });
  if (m.goAway) out.push({ message_type: "leaving" });
  return out;
}
const utf8 = new TextDecoder();

const base64 = (pcm) => btoa(String.fromCharCode(...new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)));

// ticket() -> {id, url, setup?, pause?} (throws when live listening isn't available; setup = Google's protocol;
// pause = the ms of silence that end a sentence, when that is decided here); report(seconds, id, leaving) counts the
// audio sent; playing() = the tutor's voice is heard now. onPartial/onFinal(text, overTutor): overTutor = the
// speech began while the tutor was talking, so it may be its echo. onFail(why, detail, id): "blocked", "missing" or
// "service" (detail: what a session that had an address said).
export function createEar({ ticket, report, playing, onPartial, onFinal, onFail }) {
  let on = false, ctx = null, stream = null, node = null;
  let recent = []; // the last 2 s: { pcm, sent, played }
  let ws = null, ready = false, id = null, openedAt = 0, openTimer = 0, spare = null, failures = 0;
  let waiting = []; // frames for a session that isn't open yet, or half a message
  let since = []; // frames of the sentence being said, to send again if the connection drops
  let pad = 0; // how many of those come from before the speech
  let newPart = 0; // where in them the user went on talking after a pause
  let samples = 0; // sent and not reported yet
  let googles = false, pause = 0, ended = false; // ended: Google was told that the sentence is over
  let sending = false, talking = false, loud = 0, lastLoud = 0, lastSent = 0;
  let partial = "", committed = false, overTutor = null, wasOver = null;
  let lows = [], low = 1, lowN = 0; // the quietest moments of the last ~3 s = the room's noise

  const newSpare = () => { spare = { at: performance.now(), ticket: ticket() }; spare.ticket.catch(() => {}); return spare.ticket; };

  function frame({ pcm, level }) {
    if (!on) return;
    const now = performance.now(), played = playing();
    low = Math.min(low, level);
    if (++lowN === 6) { lows = [...lows, low].slice(-10); low = 1; lowN = 0; }
    // Over the tutor's voice it takes a bit more to count as speech: some of it leaks into the microphone.
    const bar = Math.max(0.004, 3 * Math.min(0.03, ...lows)) * (played ? 1.5 : 1);
    if (level > (talking ? bar * 0.6 : bar)) { loud++; lastLoud = now; } else loud = 0;
    if (!talking && loud >= (played ? 4 : 2)) {
      talking = true;
      newPart = Math.max(0, since.length - BEFORE);
      overTutor ??= played;
      if (!sending) begin();
    }
    if (talking && now - lastLoud > 400) talking = false;

    const f = { pcm, sent: false, played };
    recent = [...recent, f].slice(-BEFORE_NEW);
    if (sending) {
      const quiet = now - lastLoud;
      if (!ended) push(f);
      else if (talking) { ended = false; recent.filter((f) => !f.sent).slice(-BEFORE).forEach(push); } // not over after all
      if (googles && ready && !ended && !committed && !talking && quiet > pause) { flush(); ended = true; ws.send('{"realtimeInput":{"audioStreamEnd":true}}'); }
      if (committed && !talking && quiet > 300) end(); // the sentence came back
      else if (ready && !partial && !committed && quiet > 2500) end(); // a cough, a door
      else if (quiet > 4000) { if (partial) final(partial); end(); close(); } // no end came: take what was heard
    } else if (ws && (now - lastSent > IDLE_CLOSE_MS || now - openedAt > RENEW_MS)) close();
  }

  function begin() {
    sending = true; committed = ended = false; since = [];
    const fresh = !ws;
    // The tutor's own voice from before the user spoke is sent as silence.
    const before = recent.filter((f) => !f.sent).slice(fresh ? 0 : -BEFORE);
    pad = Math.max(0, before.length - BEFORE);
    before.forEach((f, i) => push(f.played && i < before.length - BEFORE ? Object.assign(f, { pcm: new Int16Array(f.pcm.length) }) : f));
    if (fresh) connect();
  }
  function end() {
    flush();
    sending = committed = ended = false; partial = ""; wasOver = overTutor; overTutor = null;
    settle();
  }
  function push(f) {
    f.sent = true;
    waiting.push(f.pcm); since.push(f.pcm);
    if (ready && waiting.length >= 2) flush();
  }
  function flush() {
    if (!ready) return;
    while (waiting.length) { // messages of at most half a second
      const part = waiting.splice(0, 10), pcm = new Int16Array(part.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of part) { pcm.set(p, at); at += p.length; }
      ws.send(JSON.stringify(googles ? { realtimeInput: { audio: { data: base64(pcm), mimeType: `audio/pcm;rate=${RATE}` } } } : { message_type: "input_audio_chunk", audio_base_64: base64(pcm), sample_rate: RATE }));
      samples += pcm.length;
      lastSent = performance.now();
    }
  }
  function settle(leaving = false) {
    if (samples) report(Math.round(samples / RATE * 100) / 100, id, leaving);
    samples = 0;
  }
  function final(text) {
    partial = "";
    const over = !!(sending ? overTutor : wasOver); // (a text can come after its sentence was given up)
    overTutor = talking ? playing() : null;
    onFinal(text, over);
  }

  async function connect() {
    let t;
    const mine = (ws = {}); // taken: no second one while this one opens
    openTimer = setTimeout(() => fail("service", "no answer"), OPEN_MS);
    try {
      t = await (spare && performance.now() - spare.at < SPARE_MS ? spare.ticket : newSpare());
    } catch (e) { return void (ws === mine && fail("service", e.message, false)); }
    spare = null;
    if (ws !== mine) return; // stopped meanwhile
    const s = (ws = new WebSocket(t.url));
    let why = "";
    googles = !!t.setup; pause = t.pause ?? 0; id = t.id;
    if (googles) {
      s.binaryType = "arraybuffer";
      s.onopen = () => s.send(JSON.stringify({ setup: t.setup }));
      waiting.splice(0, pad); since.splice(0, pad); // only Scribe needs 2 s of sound to start
    }
    pad = 0;
    s.onmessage = (e) => {
      if (ws !== s) return;
      let m;
      try { m = JSON.parse(typeof e.data === "string" ? e.data : utf8.decode(e.data)); } catch { return; }
      for (const x of googles ? google(m) : [m]) got(x);
    };
    const got = (m) => {
      const text = String(m.text ?? "").trim();
      if (m.message_type === "session_started") {
        clearTimeout(openTimer);
        ready = true; openedAt = lastSent = performance.now();
        flush();
        newSpare(); // the next session opens without waiting for an address
      } else if (m.message_type === "partial_transcript") {
        if (!text || !sending) return;
        partial = text; committed = false; failures = 0;
        onPartial(text, !!overTutor);
      } else if (m.message_type === "committed_transcript") {
        if (text) { failures = 0; final(text); }
        // Talking already again: this text was the part before the pause, and what is being said now is still to come.
        committed = !talking; ended = false; since = talking ? since.slice(newPart) : [];
        newPart = 0;
      } else if (m.message_type === "leaving") {
        openedAt = -Infinity; // the service will close soon: change sessions after this sentence
      } else if ("error" in m || /error|exceeded|limited|overflow|exhausted|invalid|unaccepted|insufficient|throttled/.test(m.message_type)) {
        why = m.message_type;
        if (!HARMLESS.has(why)) console.warn("listen:", why, m.error ?? "");
      }
    };
    s.onclose = (e) => {
      if (ws !== s) return;
      const opened = ready;
      drop();
      if (!opened || (why && !HARMLESS.has(why))) return fail("service", why || `closed ${e.code} ${e.reason ?? ""}`.trim());
      if (!sending) return;
      if (++failures > 2) return fail("service", "keeps closing");
      partial = ""; waiting = [...since]; ended = false; // in the middle of a sentence: say it again to a new session
      connect();
    };
  }
  function drop() {
    clearTimeout(openTimer);
    settle();
    ws = null; ready = false;
  }
  function close() {
    const s = ws;
    drop();
    try { s?.close?.(); } catch {}
    if (on && !spare) newSpare();
  }
  function fail(why, detail, tell = true) {
    if (!on) return;
    console.warn("listen:", why, detail ?? "");
    stop();
    onFail(why, tell ? detail : "", id);
  }

  // Call it from a click: some browsers only let sound start there.
  async function start() {
    on = true; failures = 0;
    let c;
    try {
      c = ctx = new (window.AudioContext || window.webkitAudioContext)();
      c.resume();
      const first = newSpare();
      const s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (!on || ctx !== c) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      stream.getAudioTracks()[0].onended = () => fail("missing", "the microphone went away");
      await Promise.all([c.audioWorklet.addModule("/mic-worklet.js"), first]);
      if (!on || ctx !== c) return;
      node = new AudioWorkletNode(c, "lt-mic");
      node.port.onmessage = (e) => frame(e.data);
      c.createMediaStreamSource(stream).connect(node).connect(c.destination); // (it plays nothing: a node must lead somewhere to run)
    } catch (e) {
      if (ctx !== c) return; // turned off (and maybe on again) meanwhile
      fail(e.name === "NotAllowedError" ? "blocked" : e.name === "NotFoundError" ? "missing" : "service", e.message);
    }
  }
  // Words heard but not finished are given as they are.
  function stop() {
    if (!on) return;
    const text = partial;
    on = sending = talking = false;
    partial = ""; loud = 0; recent = []; lows = []; low = 1; lowN = 0; spare = null;
    close();
    waiting = [];
    node?.port.close(); node?.disconnect(); node = null;
    stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = null;
    ctx?.close().catch(() => {}); ctx = null;
    if (text) final(text);
    overTutor = null;
  }
  // Still talking, or a pause too short to call the sentence over, or the text of the last words is on its way.
  return { start, stop, settle, talking: () => on && (talking || (googles && sending && !committed) || performance.now() - lastLoud < pause) };
}
