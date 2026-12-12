// Live Tutor — browser side.
// The server streams lines:  SAY <speech> | DRAW <svg element> | CLEAR
// Lines run in order on one timeline: drawings appear with a quick pen stroke,
// speech is read aloud, and the user can cut in at any moment.

const $ = (id) => document.getElementById(id);
const ink = $("ink");
const avatarBox = $("avatarBox");
const statusEl = $("status");
const mouth = $("mouth");
const logEl = $("log");
const textEl = $("text");
const micBtn = $("mic");
const voiceOut = $("voiceOut");
const bargeIn = $("bargeIn");

const SVG_NS = "http://www.w3.org/2000/svg";

// ---------- state ----------
const history = []; // {role, content}
let turn = null; // the reply in progress
let speaking = false;
let currentSpeech = "";

function setState(state, label) {
  avatarBox.dataset.state = state;
  statusEl.textContent = label ?? { idle: "Ready", listening: "Listening…", thinking: "Thinking…", speaking: "Explaining…" }[state];
}
const idleState = () => setState(micOn ? "listening" : "idle", micOn ? "Listening…" : "Ready");

// ---------- chat log ----------
function addMsg(cls, text = "") {
  const el = document.createElement("div");
  el.className = "msg " + cls;
  el.textContent = text;
  logEl.append(el);
  logEl.scrollTop = logEl.scrollHeight;
  return el;
}

// ---------- avatar ----------
(function blinkLoop() {
  setTimeout(() => {
    avatarBox.classList.add("blink");
    setTimeout(() => avatarBox.classList.remove("blink"), 130);
    blinkLoop();
  }, 2500 + Math.random() * 3000);
})();

let mouthOpen = 0;
let mouthKick = 0;
(function mouthLoop(t) {
  const target = speaking ? 4 + Math.abs(Math.sin(t / 70)) * 7 + Math.random() * 4 + mouthKick : avatarBox.dataset.state === "listening" ? 2 : 3;
  mouthKick *= 0.85;
  mouthOpen += (target - mouthOpen) * 0.35;
  mouth.setAttribute("ry", mouthOpen.toFixed(2));
  mouth.setAttribute("rx", (16 - Math.min(mouthOpen, 12) * 0.35).toFixed(2));
  requestAnimationFrame(mouthLoop);
})(0);

// ---------- speech out ----------
function speak(text, signal) {
  return new Promise((resolve) => {
    if (!voiceOut.checked || !("speechSynthesis" in window)) {
      // Without voice, pause just long enough to read along.
      const t = setTimeout(resolve, Math.min(2500, 250 + text.length * 25));
      signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.08;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      speaking = false;
      clearTimeout(safety);
      resolve();
    };
    // Some browsers occasionally never fire onend: don't let the timeline hang.
    const safety = setTimeout(finish, 3000 + text.length * 120);
    u.onstart = () => { speaking = true; currentSpeech = text; };
    u.onboundary = () => { mouthKick = 5; };
    u.onend = finish;
    u.onerror = finish;
    signal.addEventListener("abort", finish, { once: true });
    speechSynthesis.speak(u);
  });
}

// ---------- whiteboard ----------
const TAGS = new Set(["path", "line", "polyline", "polygon", "rect", "circle", "ellipse", "text"]);
const ATTRS = new Set(["d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "points", "fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "fill-opacity", "font-size", "font-weight", "text-anchor", "transform", "opacity", "marker-end", "marker-start"]);
const SAFE_VALUE = /^[\w\s#.,%()\-+*/°]*$/;

// Parse one SVG element from the model and rebuild it from an allowlist (no scripts, links or handlers).
function buildElement(markup) {
  const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG_NS}">${markup}</svg>`, "image/svg+xml");
  if (doc.querySelector("parsererror")) return null;
  const src = doc.documentElement.firstElementChild;
  if (!src || !TAGS.has(src.localName)) return null;
  const el = document.createElementNS(SVG_NS, src.localName);
  for (const { name, value } of src.attributes) {
    if (!ATTRS.has(name) || value.length > 4000) continue;
    if (name.startsWith("marker")) {
      if (value === "url(#arrow)") el.setAttribute(name, value);
      continue;
    }
    if (name !== "d" && name !== "points" && !SAFE_VALUE.test(value)) continue;
    el.setAttribute(name, value);
  }
  if (src.localName === "text") el.textContent = src.textContent.slice(0, 200);
  else {
    if (!el.hasAttribute("stroke")) el.setAttribute("stroke", "#1d3557");
    if (!el.hasAttribute("fill")) el.setAttribute("fill", "none");
    if (!el.hasAttribute("stroke-width")) el.setAttribute("stroke-width", "3");
  }
  return el;
}

// Draw fast: a pen stroke for shapes, a quick typewriter for text.
function draw(markup, signal) {
  const el = buildElement(markup);
  if (!el) return Promise.resolve(false);
  ink.append(el);
  if (signal.aborted) return Promise.resolve(true);

  if (el.localName === "text") {
    const full = el.textContent;
    el.textContent = "";
    return new Promise((resolve) => {
      let i = 0;
      const step = () => {
        if (signal.aborted) return (el.textContent = full), resolve(true);
        i = Math.min(full.length, i + 2);
        el.textContent = full.slice(0, i);
        i < full.length ? setTimeout(step, 14) : resolve(true);
      };
      step();
    });
  }

  let len = 0;
  try { len = el.getTotalLength(); } catch {}
  if (!len || el.getAttribute("stroke") === "none") {
    el.animate([{ opacity: 0 }, { opacity: el.getAttribute("opacity") ?? 1 }], { duration: 120 });
    return new Promise((r) => setTimeout(() => r(true), 60));
  }
  const fill = el.getAttribute("fill");
  const dash = el.getAttribute("stroke-dasharray");
  const duration = Math.max(90, Math.min(380, len * 0.45));
  el.style.strokeDasharray = `${len}`;
  el.style.strokeDashoffset = `${len}`;
  if (fill && fill !== "none") el.style.fillOpacity = "0";
  const anim = el.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration, easing: "ease-out" });
  return new Promise((resolve) => {
    const done = () => {
      el.style.strokeDasharray = dash ?? "";
      el.style.strokeDashoffset = "";
      if (fill && fill !== "none") el.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 150 }).onfinish = () => (el.style.fillOpacity = "");
      resolve(true);
    };
    anim.onfinish = done;
    anim.oncancel = done;
    signal.addEventListener("abort", () => anim.finish(), { once: true });
  });
}

function clearBoard() {
  ink.replaceChildren();
}

// ---------- seeing the board ----------
const MAX_REVIEWS = 2;
let reviewsEnabled = true;

// Render the whiteboard to a JPEG so the AI can look at what it drew.
async function snapshotBoard() {
  const svg = $("board").cloneNode(true);
  svg.setAttribute("width", "1000");
  svg.setAttribute("height", "600");
  const style = document.createElementNS(SVG_NS, "style");
  style.textContent = "text{font-family:'Comic Sans MS','Chalkboard SE','Segoe Print',cursive} *{stroke-linecap:round;stroke-linejoin:round}";
  svg.prepend(style);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url; });
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 1000, 600);
    ctx.drawImage(img, 0, 0, 1000, 600);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- one tutor reply ----------
// Stream one server reply into the turn's timeline and play it to the end.
async function playRound(t, payload) {
  const { controller } = t;
  t.queue = [];
  t.finished = false;
  t.drew = false;
  let reviewOk = false;

  const runner = (async () => {
    for (;;) {
      if (controller.signal.aborted) return;
      const cmd = t.queue.shift();
      if (!cmd) {
        if (t.finished) return;
        await new Promise((r) => (t.wake = r));
        continue;
      }
      if (cmd.type === "CLEAR") clearBoard();
      else if (cmd.type === "DRAW") {
        if (avatarBox.dataset.state !== "speaking") setState("speaking", t.reviewing ? "Fixing my drawing…" : undefined);
        if (await draw(cmd.arg, controller.signal)) t.drew = true;
      } else if (cmd.type === "SAY") {
        setState("speaking");
        t.bubble ??= addMsg("tutor");
        t.bubble.textContent += (t.bubble.textContent ? " " : "") + cmd.arg;
        logEl.scrollTop = logEl.scrollHeight;
        await speak(cmd.arg, controller.signal);
      }
      if (!controller.signal.aborted) t.executed.push(cmd.line);
    }
  })();

  const push = (line) => {
    line = line.trim();
    if (line === "OK") return void (reviewOk = true);
    if (line === "NOVISION") {
      reviewsEnabled = false;
      addMsg("tutor note", "(The AI model can't look at images, so I can't check my drawings. Set VISION_MODEL on the server to a model that can.)");
      return;
    }
    const m = /^(SAY|DRAW|CLEAR)\b\s*(.*)$/.exec(line);
    if (!m) return;
    t.queue.push({ type: m[1], arg: m[2], line });
    t.wake?.();
    t.wake = null;
  };

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) throw new Error(`server said ${res.status}`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        push(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    }
    push(buf);
  } catch (err) {
    if (!controller.signal.aborted) push(`SAY Sorry, I couldn't reach the server (${err.message}).`);
  }
  t.finished = true;
  t.wake?.();
  await runner;
  return { drew: t.drew, ok: reviewOk };
}

async function ask(userText) {
  interrupt();
  history.push({ role: "user", content: userText });
  addMsg("user", userText);

  const controller = new AbortController();
  const t = { controller, executed: [], queue: [], wake: null, finished: false, bubble: null, reviewing: false };
  turn = t;
  setState("thinking");

  let round = await playRound(t, { messages: history });

  // Look at the board and fix the drawing, a couple of times at most.
  for (let i = 0; i < MAX_REVIEWS && round.drew && reviewsEnabled && turn === t; i++) {
    t.reviewing = true;
    setState("thinking", "Checking my drawing…");
    let image;
    try { image = await snapshotBoard(); } catch { break; }
    if (turn !== t) break;
    const draft = [...history, { role: "assistant", content: t.executed.join("\n") }];
    round = await playRound(t, { messages: draft, review: { image, round: i + 1 } });
    if (round.ok) break;
  }

  if (turn === t) {
    // Finished normally.
    history.push({ role: "assistant", content: t.executed.join("\n") || "SAY (no reply)" });
    turn = null;
    idleState();
  }
}

// Stop the tutor mid-sentence and remember how far it got.
function interrupt() {
  const t = turn;
  if (!t) return;
  turn = null;
  t.controller.abort();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  speaking = false;
  history.push({ role: "assistant", content: [...t.executed, "[interrupted]"].join("\n") });
  t.bubble?.append(" …");
  idleState();
}

// ---------- typing ----------
$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = textEl.value.trim();
  if (!text) return;
  textEl.value = "";
  ask(text);
});
textEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
});
// Starting to type also cuts the tutor off.
textEl.addEventListener("input", () => { if (turn && textEl.value.trim()) interrupt(); });
$("stop").addEventListener("click", interrupt);
$("clear").addEventListener("click", clearBoard);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") interrupt(); });

// ---------- voice in (hands-free) ----------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let micOn = false;
let rec = null;
let pending = "";
let sendTimer = null;
let interimEl = null;

// Ignore the tutor's own voice leaking from the speakers into the mic.
function isEcho(heard) {
  if (!speaking || !currentSpeech) return false;
  const spoken = new Set(currentSpeech.toLowerCase().match(/[\p{L}\p{N}']+/gu) || []);
  const words = heard.toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
  if (!words.length) return true;
  return words.filter((w) => spoken.has(w)).length / words.length > 0.6;
}

function startRecognition() {
  rec = new Recognition();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = navigator.language || "en-US";
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const said = r[0].transcript;
      if (isEcho(said)) continue;
      if (r.isFinal) pending += " " + said;
      else interim += said;
    }
    const heard = (pending + " " + interim).trim();
    // Barge-in: once the user clearly starts talking, the tutor stops.
    if (turn && bargeIn.checked && heard.split(/\s+/).length >= 2) interrupt();
    if (heard) {
      interimEl ??= addMsg("user interim");
      interimEl.textContent = heard;
      logEl.scrollTop = logEl.scrollHeight;
    }
    clearTimeout(sendTimer);
    if (pending.trim()) {
      sendTimer = setTimeout(() => {
        const text = pending.trim();
        pending = "";
        interimEl?.remove();
        interimEl = null;
        if (text) ask(text);
      }, interim ? 1200 : 650);
    }
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      micOn = false;
      micBtn.classList.remove("on");
      setState("idle", "Microphone blocked");
    }
  };
  rec.onend = () => { if (micOn) try { rec.start(); } catch {} }; // browsers end sessions now and then
  rec.start();
}

micBtn.addEventListener("click", () => {
  if (!Recognition) {
    setState("idle", "Voice input needs Chrome, Edge or Safari");
    return;
  }
  micOn = !micOn;
  micBtn.classList.toggle("on", micOn);
  if (micOn) {
    startRecognition();
    if (!turn) setState("listening");
  } else {
    rec?.stop();
    rec = null;
    if (!turn) setState("idle");
  }
});

// Voices load asynchronously in some browsers; touching the list early warms it up.
if ("speechSynthesis" in window) speechSynthesis.getVoices();
setState("idle");
addMsg("tutor", "Hi! Ask me anything — talk with the 🎤 or type. I'll explain and draw on the board. Interrupt me whenever you like.");
