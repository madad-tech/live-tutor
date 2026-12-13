// Dual-model mode: the tutor's voice is an OpenAI realtime model (the "master"). It talks with the
// student (speech in and out over one WebSocket) and has tools: draw (DeepSeek draws for it),
// point, look and stay_quiet. Each part DeepSeek draws arrives as a "[Board update]", which the
// master explains while the next part is being drawn.
//
// deps: { api, getAudio, getAnalyser, setSpeaking(bool), addMsg, draw(task), point(args), look(path),
//         listFiles(), recentLog(), onCost(usd), onUserSpoke(), canHearWhileSpeaking() }

const WS_URL = "wss://api.openai.com/v1/realtime";

// The cost of one response from its usage (prices come from the server).
function cost(p, u) {
  if (!p || !u) return 0;
  const i = u.input_token_details ?? {}, c = i.cached_tokens_details ?? {}, o = u.output_token_details ?? {};
  const fresh = (k) => Math.max(0, (i[k + "_tokens"] ?? 0) - (c[k + "_tokens"] ?? 0));
  return (
    fresh("text") * p.text + (c.text_tokens ?? 0) * p.textCached +
    fresh("audio") * p.audio + (c.audio_tokens ?? 0) * p.audioCached +
    fresh("image") * p.image + (c.image_tokens ?? 0) * p.imageCached +
    (o.text_tokens ?? 0) * p.textOut + (o.audio_tokens ?? 0) * p.audioOut
  ) / 1e6;
}

function toBase64(int16) {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Collects microphone audio at 24 kHz and sends it in 100 ms chunks.
const WORKLET = `class P extends AudioWorkletProcessor{constructor(){super();this.b=[];this.n=0}process(i){const c=i[0]&&i[0][0];if(c){this.b.push(new Float32Array(c));this.n+=c.length;if(this.n>=2400){const o=new Float32Array(this.n);let k=0;for(const a of this.b){o.set(a,k);k+=a.length}this.port.postMessage(o,[o.buffer]);this.b=[];this.n=0}}return true}}registerProcessor("lt-pcm",P)`;

export function createMaster(deps) {
  let ws = null;
  let ready = null; // promise of an open connection
  let prices = null;
  let model = null;
  let responding = false; // a response is being generated
  let wantResponse = false; // ask for one as soon as the current one is done
  let calls = []; // tool calls of the current response: promises of { follow }
  const updates = []; // board updates not yet sent
  // For the admin page: what was sent since the last response, and the response being made.
  const inputs = [];
  let cur = null;
  let flushTimer = null;
  let bubble = null; // the chat bubble of the response being spoken
  // Walking through a paper: after the sentence about a pointed part, the master is asked to point
  // at the next one (it doesn't keep going by itself). kind is why the current response was asked for.
  let kind = null, nextKind = null, chain = 0;
  const MAX_CHAIN = 3; // parts explained per board update (or per thing the student says)
  let mic = null;
  const stats = { responses: 0, usd: 0, audioIn: 0, audioOut: 0, textIn: 0, cached: 0 };

  // ---------- connection ----------
  const send = (ev) => { if (ws?.readyState === 1) ws.send(JSON.stringify(ev)); };
  const connected = () => ws?.readyState === 1;

  function connect(wantModel) {
    if (ready && ws && ws.readyState <= 1) return ready;
    ready = (async () => {
      const res = await deps.api("/api/realtime", { action: "session", model: wantModel });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.key) throw new Error(data.error || `the voice service said ${res.status}`);
      prices = data.prices;
      model = data.model;
      const sock = new WebSocket(`${WS_URL}?model=${encodeURIComponent(model)}`, ["realtime", "openai-insecure-api-key." + data.key]);
      await new Promise((resolve, reject) => {
        sock.onopen = resolve;
        sock.onerror = () => reject(new Error("could not connect to the voice model"));
      });
      ws = sock;
      responding = false;
      sock.onmessage = (e) => { try { onEvent(JSON.parse(e.data)); } catch (err) { console.error(err); } };
      sock.onclose = (e) => {
        if (ws !== sock) return;
        console.warn("realtime closed", e.code, e.reason);
        ws = null;
        ready = null;
        responding = false;
        stopMic();
        deps.addMsg("tutor note", "(The voice connection closed. It reconnects when you talk or type again.)");
      };
      // What happened before this connection (a reload, or a session that timed out).
      const papers = deps.listFiles();
      const recent = deps.recentLog();
      if (papers.length || recent) {
        addItem(`[Context, not from the student]${recent ? `\nThe lesson so far:\n${recent}` : ""}${papers.length ? `\nPapers on the board: ${papers.join(", ")}.` : ""}`);
      }
      return sock;
    })();
    ready.catch(() => { ready = null; });
    return ready;
  }

  function close() {
    stopMic();
    stopPlayback(false);
    const sock = ws;
    ws = null;
    ready = null;
    sock?.close();
  }

  function addItem(text) {
    inputs.push({ content: text });
    send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text }] } });
  }

  function requestResponse(why = null) {
    nextKind = why;
    if (responding || calls.length) return void (wantResponse = true);
    wantResponse = false;
    responding = true;
    send({ type: "response.create" });
  }

  // ---------- speech out: 24 kHz PCM chunks played back to back ----------
  let nextTime = 0;
  const sources = new Set();
  let playing = null; // { id, start, dur } of the item whose audio is playing
  let speakingNow = false;

  function playChunk(itemId, b64) {
    const ctx = deps.getAudio();
    if (!ctx) return;
    const bin = atob(b64);
    const n = bin.length >> 1;
    if (!n) return;
    const buf = ctx.createBuffer(1, n, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      if (v >= 0x8000) v -= 0x10000;
      ch[i] = v / 32768;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(deps.getAnalyser());
    const at = Math.max(nextTime, ctx.currentTime + 0.04);
    src.start(at);
    nextTime = at + buf.duration;
    if (playing?.id !== itemId) playing = { id: itemId, start: at, dur: 0 };
    playing.dur += buf.duration;
    sources.add(src);
    src.onended = () => sources.delete(src);
  }

  // Stop the voice. With truncate, the model is told how much of its answer was heard.
  function stopPlayback(truncate) {
    const ctx = deps.getAudio();
    for (const s of sources) try { s.stop(); } catch {}
    sources.clear();
    if (truncate && playing && ctx) {
      const ms = Math.round(Math.max(0, Math.min(playing.dur, ctx.currentTime - playing.start)) * 1000);
      if (ctx.currentTime < playing.start + playing.dur) send({ type: "conversation.item.truncate", item_id: playing.id, content_index: 0, audio_end_ms: ms });
    }
    playing = null;
    nextTime = 0;
  }

  const audioLeft = () => { const ctx = deps.getAudio(); return ctx ? Math.max(0, nextTime - ctx.currentTime) : 0; };
  // The pointer moves to the next part once what was said before the call has been heard.
  async function untilHeard(maxMs = 20000) {
    const ctx = deps.getAudio();
    if (!ctx) return;
    const target = nextTime, end = Date.now() + maxMs;
    while (ctx.currentTime < target - 0.05 && nextTime && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
  }

  let busyNow = false;
  setInterval(() => {
    const now = audioLeft() > 0.02;
    if (now !== speakingNow) { speakingNow = now; deps.setSpeaking(now); }
    if (busy() !== busyNow) { busyNow = !busyNow; deps.setSpeaking(speakingNow); }
  }, 60);

  // ---------- events from the model ----------
  function onEvent(ev) {
    switch (ev.type) {
      case "response.created":
        responding = true;
        bubble = null;
        kind = nextKind;
        nextKind = null;
        cur = { t: Date.now(), model, why: kind ?? undefined, input: inputs.splice(0), said: "", calls: [] };
        break;
      case "response.output_audio.delta":
        if (cur) cur.firstAudioMs ??= Date.now() - cur.t;
        playChunk(ev.item_id, ev.delta);
        break;
      case "response.output_audio_transcript.delta":
      case "response.output_text.delta":
        if (cur) cur.said += ev.delta;
        bubble ??= deps.addMsg("tutor");
        bubble.textContent += ev.delta;
        bubble.parentElement.scrollTop = bubble.parentElement.scrollHeight;
        break;
      case "response.function_call_arguments.done":
        calls.push(runCall(ev.call_id, ev.name, ev.arguments, cur));
        break;
      case "response.done":
        onResponseDone(ev.response);
        break;
      case "input_audio_buffer.speech_started":
        chain = 0;
        nextKind = null;
        // The student started talking: the model stops its answer by itself; stop the voice here.
        stopPlayback(true);
        clearTimeout(flushTimer);
        break;
      case "conversation.item.input_audio_transcription.completed":
        if (ev.transcript?.trim()) {
          deps.addMsg("user", ev.transcript.trim());
          deps.onUserSpoke();
          // Usually arrives just after the response it started has begun.
          const said = { content: "(spoken) " + ev.transcript.trim() };
          if (cur && !cur.input.length && Date.now() - cur.t < 8000) cur.input.push(said);
          else inputs.push(said);
        }
        break;
      case "error":
        if (!/no active response|cancel/i.test(ev.error?.message ?? "")) {
          console.error("realtime error", ev.error);
          deps.addMsg("tutor note", `(Voice model: ${ev.error?.message ?? "error"})`);
        }
        break;
    }
  }

  async function onResponseDone(r) {
    const usd = cost(prices, r?.usage);
    if (r?.usage) {
      const u = r.usage, i = u.input_token_details ?? {}, o = u.output_token_details ?? {};
      stats.responses++;
      stats.usd += usd;
      stats.audioIn += i.audio_tokens ?? 0;
      stats.textIn += (i.text_tokens ?? 0) + (i.image_tokens ?? 0);
      stats.cached += i.cached_tokens ?? 0;
      stats.audioOut += o.audio_tokens ?? 0;
      deps.onCost(usd);
    }
    if (r?.status === "failed") console.warn("realtime response failed", r.status_details);
    const turn = cur;
    cur = null;
    const pending = calls;
    calls = [];
    const results = await Promise.all(pending);
    responding = false;
    if (turn) {
      const detail = r?.status_details;
      deps.api("/api/realtime", { action: "turn", turn: { ...turn, ms: Date.now() - turn.t, status: (r?.status ?? "") + (detail?.reason ? ` (${detail.reason})` : ""), usage: r?.usage, error: r?.status === "failed" ? JSON.stringify(detail?.error ?? detail ?? "").slice(0, 300) : undefined } }).catch(() => {});
    }
    if (wantResponse) return requestResponse(nextKind);
    if (results.some((x) => x.follow)) return requestResponse(results.some((x) => x.pointed) ? "afterPoint" : null);
    if (updates.length) return flushUpdates();
    // It explained a pointed part and stopped: ask for the next part.
    if (kind === "afterPoint" && r?.status === "completed" && !pending.length && chain++ < MAX_CHAIN) {
      addItem(chain < MAX_CHAIN
        ? "[Automatic: continue: point at the next important part of what was just drawn that you haven't explained (skip small labels, grids and decoration). If the main ideas are explained, stop: say nothing more, or, once the drawing is finished, say what the student can try now.]"
        : "[Automatic: that's enough on this part. Wait for the next board update, or, if the drawing is finished, say in one sentence what the student can try now.]");
      requestResponse("continue");
    }
  }

  // ---------- the master's tools ----------
  async function runCall(callId, name, argText, turn) {
    let args = {};
    try { args = JSON.parse(argText || "{}"); } catch {}
    let output, follow = true, image = null, pointed = false;
    if (name === "draw") {
      if (typeof args.task !== "string" || !args.task.trim()) output = "Error: task is required.";
      else {
        const queued = deps.draw(args.task.trim());
        output = queued
          ? "Queued: the assistant is still drawing your previous request, and this task runs after it. Don't ask again for parts of the previous request: their board updates are still coming. Say nothing now."
          : "The assistant is drawing now. If you haven't said anything yet, say one short sentence, then stop: wait for the [Board update] messages and explain each part when it arrives.";
        follow = false; // its first board update starts the next response
      }
    } else if (name === "point") {
      await untilHeard(); // point when the voice gets there, not before
      const r = await deps.point(args);
      output = r.ok ? "Pointed. Now say your sentence about it." : r.text;
      pointed = r.ok;
    } else if (name === "look") {
      const r = await deps.look(args.path);
      output = r.text;
      image = r.image;
    } else if (name === "stay_quiet") {
      output = "OK.";
      follow = false;
    } else output = `Error: unknown tool ${name}.`;
    send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output } });
    turn?.calls.push({ name, arguments: argText, result: output });
    if (image) send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: `[Automatic: the screenshot of ${args.path} you asked for]` }, { type: "input_image", image_url: image }] } });
    return { follow, pointed };
  }

  // ---------- board updates from the drawing assistant ----------
  // Sent together, as soon as the master is free, and each starts a response (it explains them).
  function boardUpdate(text) {
    updates.push(text);
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => { if (!responding && !calls.length) flushUpdates(); }, 300);
  }
  function flushUpdates() {
    if (!updates.length || !connected()) return;
    chain = 0;
    addItem(updates.splice(0).join("\n"));
    requestResponse();
  }

  // ---------- the student ----------
  async function userSays(text, wantModel) {
    await connect(wantModel);
    interruptSpeech();
    chain = 0;
    addItem(text);
    requestResponse();
  }
  // What the student did on the board, with no words: the master reacts or stays quiet.
  async function boardEvents(text, wantModel) {
    await connect(wantModel);
    addItem(text);
    requestResponse();
  }
  function interruptSpeech() {
    if (responding) send({ type: "response.cancel" });
    stopPlayback(true);
  }
  const busy = () => responding || calls.length > 0 || audioLeft() > 0.05 || updates.length > 0;

  // ---------- microphone ----------
  async function startMic(wantModel) {
    if (mic) return;
    await connect(wantModel);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const ctx = new AudioContext({ sampleRate: 24000 });
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" })));
    const node = new AudioWorkletNode(ctx, "lt-pcm");
    const mute = ctx.createGain();
    mute.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(mute).connect(ctx.destination);
    node.port.onmessage = (e) => {
      // Without barge-in, the mic is off while the tutor speaks (no echo, no interruptions).
      if (audioLeft() > 0.05 && !deps.canHearWhileSpeaking()) return;
      const f = e.data, pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, f[i] * 32768));
      send({ type: "input_audio_buffer.append", audio: toBase64(pcm) });
    };
    mic = { stream, ctx };
  }
  function stopMic() {
    if (!mic) return;
    mic.stream.getTracks().forEach((t) => t.stop());
    mic.ctx.close().catch(() => {});
    mic = null;
  }

  return { connect, close, userSays, boardEvents, boardUpdate, interruptSpeech, busy, startMic, stopMic, micOn: () => !!mic, stats, model: () => model };
}
