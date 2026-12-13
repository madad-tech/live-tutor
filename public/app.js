// Live Tutor — browser side.
// The AI talks (its text is spoken) and draws by writing SVG "papers" with tools,
// like a coding agent: write_file, read_file, edit_file, view_file. The tools run here,
// in the browser, and you watch each paper being drawn live. The student draws and writes on
// the same papers with a pen, and the tutor sees it.
import { runTool, listFiles, getFile, getActive, setActive, onPapersChange, paperDoc, partialJsonString, countMatches, forgetReads, exportPapers, importPapers, paperImage, emptySpots, drawingProblems, setBoardCapture, getInk, addInk, removeInk, newBlankPaper, boardPicture } from "./papers.js";

const $ = (id) => document.getElementById(id);
const avatarBox = $("avatarBox");
const statusEl = $("status");
const mouth = $("mouth");
const logEl = $("log");
const textEl = $("text");
const micBtn = $("mic");
const voiceOut = $("voiceOut");
const bargeIn = $("bargeIn");
const frames = [$("frameA"), $("frameB")];
const paperEmpty = $("paperEmpty");
const codeEl = $("code");
const tabsEl = $("tabs");
const activityEl = $("activity");
const codeToggle = $("codeToggle");

const MAX_STEPS = 20; // tool rounds per reply
const WRAP_UP_AT = 12; // after this many, the AI is asked to finish
const KEEP_IMAGES = 4; // renders kept within one reply (removing one changes the conversation, so DeepSeek's cache stops working after it)
const STALL_MS = 45000; // a stream silent this long is given up on

// ---------- state ----------
const history = []; // chat messages in OpenAI format
let turn = null; // the reply in progress
let speaking = false;
let playingAudio = false; // the DeepSeek voice is playing (the mouth follows its loudness)
let currentSpeech = "";
let liveWrite = null; // { path, content } while a file is being written

function setState(state, label) {
  avatarBox.dataset.state = state;
  statusEl.textContent = label ?? { idle: "Ready", listening: "Listening…", thinking: "Thinking…", speaking: "Explaining…" }[state];
}
function updateStatus() {
  activityEl.textContent = turn?.activity ?? "";
  if (speaking || (speechBusy && !turn?.activity)) return setState("speaking");
  if (!turn) return setState(micOn ? "listening" : "idle");
  setState("thinking", turn.activity ? turn.activity + "…" : "Thinking…");
}

// ---------- chat log ----------
// ---- Cost ----
// Prices live on the server (api/_lib.js): it adds the cost of each step to the stream, and of
// each spoken sentence in a response header.
const costTotalEl = document.getElementById("costTotal");
let costTotal = { usd: 0, tokens: 0, voice: 0, ...JSON.parse(localStorage.getItem("lt-cost") || "{}") };
const saveCost = () => (localStorage.setItem("lt-cost", JSON.stringify(costTotal)), renderCostTotal());

function newUsage() {
  return { steps: 0, hit: 0, miss: 0, out: 0, usd: 0 };
}
function addUsage(t, u) {
  const hit = u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0;
  const miss = u.prompt_cache_miss_tokens ?? Math.max(0, (u.prompt_tokens ?? 0) - hit);
  const out = u.completion_tokens ?? 0;
  const s = t.usage;
  s.steps++; s.hit += hit; s.miss += miss; s.out += out;
  costTotal.tokens += hit + miss + out;
  saveCost();
}
function addCost(t, usd) {
  t.usage.usd += usd;
  costTotal.usd += usd;
  saveCost();
}
const fmtTok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n));
const fmtUsd = (x) => "$" + (x < 0.01 ? x.toFixed(4) : x.toFixed(3));
function renderCostTotal() {
  costTotalEl.textContent = `Total cost: ${fmtUsd(costTotal.usd + costTotal.voice)} · AI ${fmtUsd(costTotal.usd)} (${fmtTok(costTotal.tokens)} tokens) · voice ${fmtUsd(costTotal.voice)}`;
}
function addVoiceCost(usd) {
  costTotal.voice += usd || 0;
  saveCost();
}
function showCost(t) {
  const s = t.usage;
  if (!s || t.costShown || !s.steps) return;
  t.costShown = true;
  const input = s.hit + s.miss;
  addMsg("cost", `${s.steps} step${s.steps > 1 ? "s" : ""} · ${fmtTok(input)} in (${fmtTok(s.hit)} cached) · ${fmtTok(s.out)} out · ${fmtUsd(s.usd)}`);
}
costTotalEl.addEventListener("click", () => {
  if (!confirm("Reset the total cost to zero?")) return;
  costTotal = { usd: 0, tokens: 0, voice: 0 };
  saveCost();
});
renderCostTotal();

// ---- talking to the server ----
// Each conversation has an id, so the admin page can group its steps.
let lessonId = crypto.randomUUID();
// If the app has an access code (ACCESS_CODE on the server), ask for it once and keep it.
async function api(url, body, signal) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-access-code": localStorage.getItem("lt-access") ?? "" },
      body: JSON.stringify({ ...body, session: lessonId }),
      signal,
    });
    if (res.status !== 401 || attempt > 2) return res;
    const code = prompt(attempt ? "That code didn't work. Access code:" : "This tutor needs an access code:");
    if (code == null) return res;
    localStorage.setItem("lt-access", code.trim());
  }
}

function addMsg(cls, text = "") {
  const el = document.createElement("div");
  el.className = "msg " + cls;
  el.textContent = text;
  logEl.append(el);
  logEl.scrollTop = logEl.scrollHeight;
  return el;
}

// ---------- the paper on the board ----------
let showCode = false;
let codeText = "";
let front = 0; // which of the two frames is visible
let shownKey = null; // what the visible frame shows
let loading = false;
let queued = null;

// Show a paper. The next frame loads in the background and swaps in when ready, so live
// updates don't flash. While a paper is still being written its scripts stay off.
function showPaper(content, { live = false, path = null } = {}) {
  codeText = content ?? "";
  if (showCode) {
    const atBottom = codeEl.scrollTop + codeEl.clientHeight >= codeEl.scrollHeight - 30;
    codeEl.textContent = codeText;
    if (live && atBottom) codeEl.scrollTop = codeEl.scrollHeight;
  }
  if (!content) {
    frames.forEach((f) => f.classList.remove("show"));
    paperEmpty.hidden = false;
    shownKey = null;
    return;
  }
  const key = (live ? "live:" : "final:") + path + ":" + content;
  if (key === shownKey) return;
  if (loading) return void (queued = { content, live, path });
  loading = true;
  const back = frames[1 - front];
  back.setAttribute("sandbox", live ? "" : "allow-scripts");
  back.onload = () => {
    back.onload = null;
    back.classList.add("show");
    frames[front].classList.remove("show");
    front = 1 - front;
    shownKey = key;
    paperEmpty.hidden = true;
    loading = false;
    if (!live) sendMode();
    if (queued) {
      const next = queued;
      queued = null;
      showPaper(next.content, next);
    }
  };
  back.srcdoc = paperDoc(content, { live, ink: path ? getInk(path) : null });
}

// Papers are always laid out at 1000 x 600 (what the AI sees with view_file) and scaled to fit.
const paperArea = $("paperArea");
new ResizeObserver(() => {
  const w = paperArea.clientWidth, h = paperArea.clientHeight, s = Math.min(w / 1000, h / 600);
  paperArea.style.setProperty("--s", s);
  paperArea.style.setProperty("--x", (w - 1000 * s) / 2 + "px");
  paperArea.style.setProperty("--y", (h - 600 * s) / 2 + "px");
}).observe(paperArea);

// While the tutor is explaining with the pointer, the board follows its voice: changes the AI
// makes meanwhile appear when the explanation reaches them, not when they are written.
let pointing = false;
const boardBusy = () => pointing || speechQueue.some((i) => i.point);
let boardPath = null; // the paper on the board

function renderTabs() {
  const names = listFiles();
  if (liveWrite && !names.includes(liveWrite.path)) names.push(liveWrite.path);
  const current = liveWrite?.path ?? boardPath ?? getActive();
  tabsEl.replaceChildren(...names.map((name) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tab" + (name === current ? " active" : "");
    b.textContent = name + (liveWrite?.path === name ? " •" : "");
    b.onclick = () => {
      if (liveWrite) return;
      setActive(name);
      boardPath = name;
      showPaper(getFile(name), { path: name });
      renderTabs();
    };
    return b;
  }));
}

function showActive() {
  if (!liveWrite && !boardBusy()) {
    boardPath = getActive();
    showPaper(getFile(boardPath) ?? "", { path: boardPath });
  }
  renderTabs();
}
onPapersChange(showActive);

let liveTimer = null;
function scheduleLive() {
  renderTabs();
  if (liveTimer) return;
  liveTimer = setTimeout(() => {
    liveTimer = null;
    if (liveWrite && !boardBusy()) showPaper(liveWrite.content, { live: true, path: liveWrite.path });
  }, 120);
}

codeToggle.addEventListener("click", () => {
  showCode = !showCode;
  $("download").title = showCode ? "Download the SVG file" : "Download as a picture";
  codeToggle.classList.toggle("on", showCode);
  codeEl.hidden = !showCode;
  codeEl.textContent = codeText;
});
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
const level = new Uint8Array(512);
function audioLevel() {
  analyser.getByteTimeDomainData(level);
  let sum = 0;
  for (const v of level) sum += (v - 128) ** 2;
  return Math.sqrt(sum / level.length) / 128;
}
(function mouthLoop(t) {
  const target = speaking && playingAudio ? 3 + Math.min(13, audioLevel() * 70) : speaking ? 4 + Math.abs(Math.sin(t / 70)) * 7 + Math.random() * 4 + mouthKick : avatarBox.dataset.state === "listening" ? 2 : 3;
  mouthKick *= 0.85;
  mouthOpen += (target - mouthOpen) * 0.35;
  mouth.setAttribute("ry", mouthOpen.toFixed(2));
  mouth.setAttribute("rx", (16 - Math.min(mouthOpen, 12) * 0.35).toFixed(2));
  requestAnimationFrame(mouthLoop);
})(0);

// ---------- speech out ----------
// Speech has its own queue: it plays alongside the work, never holds it up, and keeps
// going after the AI has finished working. Only an interrupt stops it.
const speechQueue = []; // { text, point? }
let speechBusy = false;
let speechAbort = new AbortController();
const recentSpeech = []; // [time, text] of what the tutor said lately, to recognise its own echo

// The voice: DeepSeek text-to-speech (natural, ~1 s before the first sentence starts), or the
// browser's own speech synthesis (instant, more robotic). If DeepSeek's voice fails, the browser's
// voice reads that sentence. Each sentence's audio is fetched as soon as it is queued, and the next
// ones while one is playing, so they follow each other without gaps.
const voiceSel = $("voice");
voiceSel.value = localStorage.getItem("lt-voice") || "stella";
voiceSel.addEventListener("change", () => localStorage.setItem("lt-voice", voiceSel.value));
let ttsAvailable = true; // false when the server has no voice (mock mode)
const deepseekVoice = () => voiceOut.checked && ttsAvailable && voiceSel.value !== "browser";

let audioCtx = null;
let analyser = null;
function getAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
// Browsers allow sound only after a click or key press: unlock it on the first one.
for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => getAudio(), { passive: true });

async function fetchVoice(text, signal) {
  try {
    const res = await api("/api/tts", { text, voice: voiceSel.value }, signal);
    if (res.status === 501) ttsAvailable = false;
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    const ctx = getAudio();
    const n = bytes.byteLength >> 1;
    if (!ctx || !n) return null;
    const pcm = new DataView(bytes, 0, n * 2);
    const buf = ctx.createBuffer(1, n, 24000); // 16-bit mono PCM at 24 kHz
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = pcm.getInt16(i * 2, true) / 32768;
    addVoiceCost(Number(res.headers.get("x-cost")));
    return buf;
  } catch {
    return null;
  }
}

function prefetchVoices() {
  if (!deepseekVoice()) return;
  for (const item of speechQueue.slice(0, 3)) {
    if (item.text && !item.audio) item.audio = fetchVoice(item.text, speechAbort.signal);
  }
}

function playBuffer(buf, text, signal) {
  return new Promise((resolve) => {
    const src = getAudio().createBufferSource();
    src.buffer = buf;
    src.connect(analyser);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try { src.stop(); } catch {}
      speaking = playingAudio = false;
      lastSpokeAt = Date.now();
      clearTimeout(safety);
      updateStatus();
      resolve();
    };
    const safety = setTimeout(finish, buf.duration * 1000 + 3000);
    src.onended = finish;
    signal.addEventListener("abort", finish, { once: true });
    speaking = playingAudio = true;
    currentSpeech = text;
    recentSpeech.push([Date.now(), text]);
    updateStatus();
    src.start();
  });
}

async function speak(item, signal, minMs = 0) {
  if (signal.aborted) return;
  if (item.text && (item.audio || deepseekVoice())) {
    const buf = await (item.audio ?? fetchVoice(item.text, signal));
    if (signal.aborted) return;
    if (buf) return playBuffer(buf, item.text, signal);
  }
  return speakBrowser(item.text, signal, minMs);
}

function speakBrowser(text, signal, minMs = 0) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    if (!voiceOut.checked || !("speechSynthesis" in window)) {
      // No voice: still give a pointed-at part time to be seen.
      const timer = setTimeout(resolve, minMs);
      return signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
    }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.08;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      speaking = false;
      lastSpokeAt = Date.now();
      clearTimeout(safety);
      updateStatus();
      resolve();
    };
    // Some browsers occasionally never fire onend: don't let the queue hang.
    const safety = setTimeout(finish, 3000 + text.length * 120);
    u.onstart = () => { speaking = true; currentSpeech = text; recentSpeech.push([Date.now(), text]); updateStatus(); };
    u.onboundary = () => { mouthKick = 5; };
    u.onend = finish;
    u.onerror = finish;
    signal.addEventListener("abort", finish, { once: true });
    speechSynthesis.speak(u);
  });
}
let lastSpokeAt = 0;

const speechPending = () => speaking || speechBusy || speechQueue.length > 0;

function stopSpeech() {
  speechAbort.abort();
  speechAbort = new AbortController();
  speechQueue.length = 0;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  speaking = false;
  pointing = false;
  clearPoint();
}

function sayLater(t, text, point = null) {
  text = text.replace(/[*_`#>]+/g, "").trim();
  if (!text && !point) return;
  speechQueue.push({ text, point });
  prefetchVoices();
  if (speechBusy) return;
  speechBusy = true;
  (async () => {
    const signal = speechAbort.signal;
    while (speechQueue.length && !signal.aborted) {
      const item = speechQueue.shift();
      prefetchVoices();
      pointing = !!item.point;
      if (item.point) await showPoint(item.point);
      if (signal.aborted) break;
      await speak(item, signal, item.point ? Math.max(1800, item.text.length * 55) : 0);
    }
    speechBusy = false;
    pointing = false;
    updateStatus();
    if (!speechAbort.signal.aborted) setTimeout(() => { if (!speechPending()) showActive(); }, 2500);
    // Leave the last highlight up a moment after the explanation ends.
    setTimeout(() => { if (!speechPending()) clearPoint(); }, 2500);
  })();
}

// ---------- pointing at a paper ----------
const frameWindow = () => frames[front].contentWindow;

async function showPoint(pt) {
  // Show the paper as it was when the AI pointed (later stages appear later), finished, with scripts on.
  const key = "final:" + pt.path + ":" + pt.content;
  boardPath = pt.path;
  renderTabs();
  if (shownKey !== key) showPaper(pt.content, { path: pt.path });
  for (let i = 0; i < 60 && (loading || shownKey !== key); i++) await new Promise((r) => setTimeout(r, 50));
  frameWindow()?.postMessage({ type: "lt-point", id: "p", selector: pt.selector, region: pt.region, effect: pt.effect, label: pt.label }, "*");
}
function clearPoint() {
  frameWindow()?.postMessage({ type: "lt-clear" }, "*");
}

// view_file looks at the board itself when that paper is on it, so the tutor sees what the student did.
setBoardCapture((path, content) => {
  if (boardPath !== path || shownKey !== "final:" + path + ":" + content || loading || showCode) return Promise.resolve(null);
  const win = frameWindow();
  return new Promise((resolve) => {
    const id = "snap" + Math.random().toString(36).slice(2);
    const done = (v) => { clearTimeout(timer); removeEventListener("message", onMsg); resolve(v); };
    const timer = setTimeout(() => done(null), 4000);
    const onMsg = (e) => { if (e.source === win && e.data?.type === "lt-result" && e.data.id === id) done(e.data); };
    addEventListener("message", onMsg);
    win.postMessage({ type: "lt-snap", id }, "*");
  });
});

// ---------- the student's pen ----------
// Modes: "use" (play with the paper: drag, slide, answer), "pen", "text" (type on the board) and
// "erase". The pen works inside the paper's frame (see INK_LIB in papers.js), in the paper's own
// 1000 x 600 space, so the tutor can point at the student's ink like at its own drawing.
let penMode = "use";
let penColor = localStorage.getItem("lt-pen-color") || "#e63946";
function sendMode() {
  if (shownKey?.startsWith("final:")) frameWindow()?.postMessage({ type: "lt-mode", mode: penMode, color: penColor }, "*");
}
function setMode(mode) {
  penMode = mode;
  document.querySelectorAll("#penTools [data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode));
  paperArea.dataset.mode = mode;
  // Nothing on the board yet: the student gets a blank paper to draw on.
  if (mode !== "use" && !liveWrite && !(boardPath && getFile(boardPath))) {
    boardPath = newBlankPaper();
    addMsg("tutor note", `A blank paper (${boardPath}) for you to draw on.`);
  }
  sendMode();
}
document.querySelectorAll("#penTools [data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
document.querySelectorAll("#penTools [data-color]").forEach((b) => {
  b.classList.toggle("on", b.dataset.color === penColor);
  b.addEventListener("click", () => {
    penColor = b.dataset.color;
    localStorage.setItem("lt-pen-color", penColor);
    document.querySelectorAll("#penTools [data-color]").forEach((x) => x.classList.toggle("on", x === b));
    if (penMode === "use" || penMode === "erase") setMode("pen");
    else sendMode();
  });
});
function eraseInk(ids, how) {
  if (!boardPath || !ids.length) return;
  removeInk(boardPath, ids);
  frameWindow()?.postMessage({ type: "lt-ink-remove", ids }, "*");
  onStudentEvent({ type: "erase", ids, how });
}
$("inkUndo").addEventListener("click", () => {
  const last = boardPath && getInk(boardPath).at(-1);
  if (last) eraseInk([last.id], "undo");
});
$("inkClear").addEventListener("click", () => {
  const ids = boardPath ? getInk(boardPath).map((i) => i.id) : [];
  if (ids.length) eraseInk(ids, "clear");
});
// Ctrl+Z undoes the last stroke when the student is drawing.
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "z" && penMode !== "use" && document.activeElement !== textEl) { e.preventDefault(); $("inkUndo").click(); }
});

// ---------- the shared board: what the student does ----------
// Papers report the student's actions (dragging, sliders, typed answers, clicks). They are shown
// in the chat and sent to the tutor with the next message. If the student stays quiet, the tutor
// reacts on its own: right after an answer or a click, or once the student pauses after moving
// things. It never cuts itself off for that: it waits until it has finished talking.
const watchEl = $("watch");
watchEl.checked = localStorage.getItem("lt-watch") !== "0";
watchEl.addEventListener("change", () => { localStorage.setItem("lt-watch", watchEl.checked ? "1" : "0"); if (watchEl.checked) scheduleReaction(); });
const studentEvents = []; // actions not yet sent to the tutor
let reactTimer = null;
let urgent = false;
let autoStreak = 0; // reactions in a row without the student saying anything
const MAX_AUTO = 6;
const QUIET_MS = 2500; // pause after moving things before the tutor reacts
const fmtVal = (v) => (typeof v === "string" ? JSON.stringify(v.slice(0, 120)) : JSON.stringify(v));
const fmtState = (st) => Object.entries(st).slice(0, 12).map(([k, v]) => `${k}=${fmtVal(v)}`).join(", ");

const idRange = (ids) => (ids.length > 2 ? `${ids[0]} … ${ids.at(-1)}` : ids.join(", "));
function describeEvent(ev) {
  const over = ev.over?.length ? `, over ${ev.over.map((i) => "#" + i).join(", ")}` : "";
  const what =
    ev.type === "strokes" ? `drew ${ev.n} pen stroke${ev.n > 1 ? "s" : ""} (${idRange(ev.ids)}) at board position x ${ev.box[0]}–${ev.box[2]}, y ${ev.box[1]}–${ev.box[3]}${ev.n === 1 ? `, from (${ev.from}) to (${ev.to})${ev.closed ? ", a closed shape" : ""}` : ""}${over}`
    : ev.type === "write" ? `wrote ${fmtVal(ev.text)} at (${ev.x}, ${ev.y}) (${ev.ids[0]})${over}`
    : ev.type === "erase" ? (ev.how === "clear" ? "cleared all their ink" : `${ev.how === "undo" ? "undid" : "erased"} ${idRange(ev.ids)}`)
    : ev.type === "drag" ? `moved ${ev.target} to (${ev.x}, ${ev.y})`
    : ev.type === "input" ? `set ${ev.target} to ${fmtVal(ev.value)}`
    : ev.type === "click" ? `clicked ${ev.target}`
    : ev.type === "answer" ? `answered ${ev.target}: ${Object.entries(ev.values ?? {}).map(([k, v]) => `${k}=${fmtVal(v)}`).join(", ") || "(empty)"}` + (ev.correct === true ? " → correct" : ev.correct === false ? ` → wrong: ${ev.wrong.join("; ")}` : "")
    : `${ev.type}${ev.target ? " " + ev.target : ""}${Object.keys(ev.data ?? {}).length ? " " + JSON.stringify(ev.data).slice(0, 200) : ""}`;
  return what + (ev.state ? ` · page: ${fmtState(ev.state)}` : "");
}

const clampNum = (v) => Math.max(-5000, Math.min(5000, Math.round(Number(v) || 0)));
const cleanIds = (a) => (Array.isArray(a) ? a.slice(0, 200).map((i) => String(i).slice(0, 30)).filter((i) => /^[\w-]+$/.test(i)) : []);
function onInkEvent(raw) {
  const path = boardPath;
  const it = raw.item ?? {};
  const id = String(it.id ?? "");
  if (!/^ink-\d+$/.test(id)) return;
  const color = /^#[0-9a-f]{3,8}$/i.test(it.color) ? it.color : "#e63946";
  const over = cleanIds(raw.over).slice(0, 5);
  let ev;
  if (it.kind === "text") {
    const text = String(it.text ?? "").slice(0, 300);
    if (!text) return;
    addInk(path, { id, kind: "text", x: clampNum(it.x), y: clampNum(it.y), size: 30, text, color });
    ev = { path, type: "write", text, x: clampNum(it.x), y: clampNum(it.y), ids: [id], over };
  } else {
    const d = String(it.d ?? "");
    if (!/^[ML\d .-]+$/.test(d) || d.length > 20000) return;
    addInk(path, { id, kind: "path", d, color, w: 4 });
    const box = Array.isArray(raw.box) ? raw.box.slice(0, 4).map(clampNum) : [0, 0, 0, 0];
    // Strokes drawn one after another are one action: "drew 7 strokes".
    const last = studentEvents.at(-1);
    if (last?.type === "strokes" && last.path === path) {
      last.n++;
      last.ids.push(id);
      last.box = [Math.min(last.box[0], box[0]), Math.min(last.box[1], box[1]), Math.max(last.box[2], box[2]), Math.max(last.box[3], box[3])];
      for (const o of over) if (!last.over.includes(o) && last.over.length < 6) last.over.push(o);
      last.el.textContent = "✏️ " + describeEvent(last);
      return scheduleReaction(INK_QUIET_MS);
    }
    ev = { path, type: "strokes", n: 1, ids: [id], box, from: (raw.from ?? []).slice(0, 2).map(clampNum), to: (raw.to ?? []).slice(0, 2).map(clampNum), closed: !!raw.closed, over };
  }
  ev.ink = true;
  ev.el = addMsg("student", "✏️ " + describeEvent(ev));
  studentEvents.push(ev);
  scheduleReaction(ev.type === "write" ? 1500 : INK_QUIET_MS);
}
function onEraseEvent(raw) {
  const ids = cleanIds(raw.ids);
  if (!ids.length) return;
  if (raw.how !== "undo" && raw.how !== "clear") removeInk(boardPath, ids); // erased in the frame
  // Ink the tutor hasn't heard about yet just disappears from the report.
  let left = [...ids];
  for (let i = studentEvents.length - 1; i >= 0; i--) {
    const ev = studentEvents[i];
    if (!ev.ink || ev.path !== boardPath) continue;
    const keep = ev.ids.filter((x) => !left.includes(x));
    left = left.filter((x) => !ev.ids.includes(x));
    if (keep.length === ev.ids.length) continue;
    if (!keep.length) { ev.el?.remove(); studentEvents.splice(i, 1); continue; }
    ev.ids = keep;
    if (ev.n) ev.n = keep.length;
    ev.el.textContent = "✏️ " + describeEvent(ev);
  }
  if (!left.length) return;
  const ev = { path: boardPath, type: "erase", ids: left, how: raw.how === "undo" || raw.how === "clear" ? raw.how : "erase", ink: true };
  ev.el = addMsg("student", "🧽 " + describeEvent(ev));
  studentEvents.push(ev);
  scheduleReaction(INK_QUIET_MS);
}
const INK_QUIET_MS = 3000; // the student may still be drawing or writing

function onStudentEvent(raw) {
  if (!raw || typeof raw.type !== "string" || !boardPath) return;
  if (raw.type === "ink") return onInkEvent(raw);
  if (raw.type === "erase") return onEraseEvent(raw);
  const ev = { path: boardPath, type: raw.type.slice(0, 40) };
  if (raw.target != null) ev.target = String(raw.target).slice(0, 60);
  if (raw.type === "drag") { ev.x = Number(raw.x); ev.y = Number(raw.y); }
  else if (raw.type === "input") ev.value = typeof raw.value === "boolean" ? raw.value : String(raw.value ?? "").slice(0, 200);
  else if (raw.type === "answer") {
    ev.values = Object.fromEntries(Object.entries(raw.values ?? {}).slice(0, 10).map(([k, v]) => [String(k).slice(0, 40), typeof v === "boolean" ? v : String(v).slice(0, 200)]));
    if (typeof raw.correct === "boolean") { ev.correct = raw.correct; ev.wrong = (raw.wrong ?? []).slice(0, 10).map((w) => String(w).slice(0, 120)); }
  } else if (raw.type !== "click") {
    const { type, target, state, ...data } = raw;
    try { if (JSON.stringify(data).length < 600) ev.data = data; } catch {}
  }
  if (raw.state && typeof raw.state === "object") ev.state = Object.fromEntries(Object.entries(raw.state).slice(0, 12).map(([k, v]) => [String(k).slice(0, 40), typeof v === "number" || typeof v === "boolean" ? v : String(v).slice(0, 80)]));
  // Moving the same thing again replaces the earlier move: only where it ended up matters.
  const last = studentEvents.at(-1);
  if (last && last.path === ev.path && last.target === ev.target && last.type === ev.type && (ev.type === "drag" || ev.type === "input")) {
    studentEvents.pop();
    last.el?.remove();
  }
  ev.el = addMsg("student", "✋ " + describeEvent(ev));
  studentEvents.push(ev);
  if (ev.type === "answer" || ev.type === "click") urgent = true;
  scheduleReaction();
}

addEventListener("message", (e) => {
  if (e.data?.type === "lt-event" && e.source === frameWindow() && !loading) onStudentEvent(e.data.event);
  // A script error on the board (e.g. when the student used a slider): the tutor hears about it with the next message.
  if (e.data?.type === "lt-error" && e.source === frameWindow() && boardPath && !loading) {
    const line = `- ${boardPath}: ${String(e.data.message).slice(0, 200)}`;
    if (boardErrors.length < 3 && !boardErrors.includes(line)) boardErrors.push(line);
  }
});
const boardErrors = [];

function scheduleReaction(delay) {
  clearTimeout(reactTimer);
  if (!studentEvents.length || !watchEl.checked) return;
  reactTimer = setTimeout(() => {
    if (!studentEvents.length || !watchEl.checked) return;
    // Wait while the tutor is busy, or the student is typing or talking.
    if (turn || speechPending() || textEl.value.trim() || pending.trim() || interimEl) return scheduleReaction(1000);
    if (autoStreak >= MAX_AUTO) return; // sent with the student's next message instead
    autoStreak++;
    ask("", { auto: true });
  }, delay ?? (urgent ? 600 : QUIET_MS));
}

// The student's actions as a message for the tutor, then cleared.
function takeStudentEvents() {
  const errors = boardErrors.length ? `[Script errors on the board while it was used; fix them:]\n${boardErrors.splice(0).join("\n")}` : "";
  if (!studentEvents.length) return errors;
  const lines = studentEvents.map((ev) => `- on ${ev.path}: ${describeEvent(ev)}`);
  for (const ev of studentEvents) ev.el?.classList.add("sent");
  studentEvents.length = 0;
  urgent = false;
  clearTimeout(reactTimer);
  return `[Board: what the student did on the papers (not words)]\n${lines.join("\n")}` + (errors ? "\n" + errors : "");
}

// The point tool: check the target, then queue it with its sentence. It returns at once,
// so the AI keeps working while the explanation is spoken.
const EFFECTS = ["highlight", "circle", "arrow", "underline", "glow"];
async function pointTool(t, args) {
  const { path, say, selector, region, effect = "highlight", label } = args ?? {};
  if (!getFile(path)) return { text: `Error: ${path} does not exist. Files: ${listFiles().join(", ") || "none"}.` };
  if (typeof say !== "string" || !say.trim()) return { text: "Error: say is required: the sentence to speak while pointing." };
  if (!EFFECTS.includes(effect)) return { text: `Error: effect must be one of ${EFFECTS.join(", ")}.` };
  let target;
  if (region && [region.x, region.y, region.width, region.height].every((v) => typeof v === "number")) {
    target = { region: { x: region.x, y: region.y, width: region.width, height: region.height } };
  } else if (typeof selector === "string" && selector.trim()) {
    const n = await countMatches(path, selector);
    if (n < 0) return { text: `Error: "${selector}" is not a valid CSS selector.` };
    if (n === 0) return { text: `Error: nothing in ${path} matches "${selector}". Give the part an id (read_file + edit_file) and point at "#that-id", or use region for pixels on a canvas.` };
    target = { selector };
  } else return { text: "Error: give a CSS selector, or a region {x, y, width, height} in the 1000 x 600 page." };
  if (turn !== t) return { text: "Not run: the user interrupted." };
  t.bubble ??= addMsg("tutor");
  t.bubble.textContent += (t.bubble.textContent ? " " : "") + say.trim();
  logEl.scrollTop = logEl.scrollHeight;
  sayLater(t, say, { path, content: getFile(path), effect, label: typeof label === "string" ? label.slice(0, 60) : undefined, ...target });
  return { text: "Queued.", ok: true };
}

// Speak whole sentences as soon as they are complete.
function feedSpeech(t, delta, flush = false) {
  t.speechBuf += delta;
  for (;;) {
    const m = /^([\s\S]*?[.!?…:;])(\s+)/.exec(t.speechBuf) || /^([\s\S]*?)\n+/.exec(t.speechBuf);
    if (!m) break;
    sayLater(t, m[1]);
    t.speechBuf = t.speechBuf.slice(m[0].length);
  }
  if (flush) {
    sayLater(t, t.speechBuf);
    t.speechBuf = "";
  }
}

// ---------- one model step: stream the reply, show writing live ----------
const ACTIVITY = { write_file: "Drawing", edit_file: "Editing", read_file: "Reading", view_file: "Looking at", point: "Explaining" };

const SILENT = "[silent]";

async function streamStep(t) {
  const msg = { content: "", tool_calls: [], finish: null };
  t.partial = msg;
  const res = await api("/api/chat", { messages: history }, t.controller.signal);
  if (!res.ok || !res.body) throw new Error(`server said ${res.status} ${(await res.text().catch(() => "")).slice(0, 120)}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let watchdog;
  const watch = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => { msg.stalled = true; reader.cancel().catch(() => {}); }, STALL_MS);
  };
  watch();
  for (;;) {
    const { value, done } = await reader.read().catch((e) => { if (msg.stalled) return { done: true }; throw e; });
    if (done) break;
    watch();
    buf += value;
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      let chunk;
      try { chunk = JSON.parse(data); } catch { continue; }
      if (chunk.usage) addUsage(t, chunk.usage);
      if (chunk.lt?.cost != null) addCost(t, chunk.lt.cost);
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      const d = choice.delta ?? {};
      if (d.content) {
        msg.content += d.content;
        // After an automatic reaction the tutor may choose to say nothing: "[silent]" is never shown or spoken.
        const head = msg.content.trimStart().toLowerCase();
        const hold = t.auto && (SILENT.startsWith(head) || head.startsWith(SILENT));
        if (hold && head.startsWith(SILENT)) msg.shown = msg.content.length;
        const fresh = hold ? "" : msg.content.slice(msg.shown ?? 0);
        if (!hold) msg.shown = msg.content.length;
        if (fresh && (fresh.trim() || t.bubble)) {
          t.bubble ??= addMsg("tutor");
          if (msg.content.length === fresh.length && t.bubble.textContent) t.bubble.textContent += " ";
          t.bubble.textContent += fresh;
          logEl.scrollTop = logEl.scrollHeight;
          feedSpeech(t, fresh);
        }
      }
      for (const tc of d.tool_calls ?? []) {
        const idx = tc.index ?? 0;
        // A new call starts: the earlier ones are complete, so run them now, while the AI keeps writing.
        if (!msg.tool_calls[idx]) for (let j = 0; j < idx; j++) dispatch(t, msg.tool_calls[j]);
        const call = (msg.tool_calls[idx] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
        if (tc.id) call.id = tc.id;
        if (tc.function?.name) call.function.name += tc.function.name;
        if (tc.function?.arguments) call.function.arguments += tc.function.arguments;
        const name = call.function.name;
        const path = partialJsonString(call.function.arguments, "path");
        if (ACTIVITY[name]) t.activity = `${ACTIVITY[name]} ${path ?? "a paper"}`;
        if (name === "write_file" && path) {
          const content = partialJsonString(call.function.arguments, "content");
          if (content != null) {
            liveWrite = { path, content };
            scheduleLive();
          }
        }
        updateStatus();
      }
      if (choice.finish_reason) msg.finish = choice.finish_reason;
    }
  }
  if (t.auto && msg.content.trim().toLowerCase() !== SILENT && (msg.shown ?? 0) < msg.content.length && SILENT.startsWith(msg.content.trim().toLowerCase())) {
    // Started like "[silent]" but wasn't: show it after all.
    const rest = msg.content.slice(msg.shown ?? 0);
    t.bubble ??= addMsg("tutor");
    t.bubble.textContent += rest;
    feedSpeech(t, rest);
  }
  clearTimeout(watchdog);
  feedSpeech(t, "", true);
  msg.tool_calls = msg.tool_calls.filter((c) => c && c.function.name);
  // DeepSeek stopped sending: keep what came, without the call that was cut off.
  if (msg.stalled) msg.tool_calls = msg.tool_calls.filter((c) => { try { JSON.parse(c.function.arguments); return true; } catch { return false; } });
  msg.tool_calls.forEach((c, i) => (c.id ||= `call_${Date.now()}_${i}`));
  msg.tool_calls.forEach((c) => dispatch(t, c));
  await t.exec;
  return msg;
}

// Tool calls run one after another, in order, as soon as each is complete.
function dispatch(t, call) {
  if (!call || call.dispatched) return;
  call.dispatched = true;
  t.exec = t.exec.then(() => runCall(t, call));
}

async function runCall(t, call) {
  if (turn !== t) return;
  const name = call.function.name;
  let args = null;
  try { args = JSON.parse(call.function.arguments || "{}"); } catch {}
  t.activity = ACTIVITY[name] ? `${ACTIVITY[name]} ${args?.path ?? ""}`.trim() : name;
  updateStatus();
  if (name === "write_file" && liveWrite?.path === args?.path) liveWrite = null;
  if (name === "point" && args?.final === true) call.final = true;
  if ((name === "write_file" || name === "edit_file") && args?.path) t.touched.add(args.path);
  call.result = !args
    ? { text: "Error: the tool arguments were not valid JSON (the output may have been cut off). Try again; split very large drawings into a smaller write_file plus edit_file calls." }
    : name === "point"
      ? await pointTool(t, args)
      : await runTool(name, args);
}

const cleanCall = (c) => ({ id: c.id, type: "function", function: { name: c.function.name, arguments: c.function.arguments } });

// Keep only the latest renders in the conversation, so requests stay small.
function pruneImages() {
  let seen = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (!Array.isArray(m.content) || !m.content.some((p) => p.type === "image_url")) continue;
    if (++seen > KEEP_IMAGES) m.content = m.content.filter((p) => p.type !== "image_url").concat({ type: "text", text: "[older render removed]" });
  }
}

// After each reply, shrink what earlier replies cost in later requests: the full text of written
// papers, file contents that were read, long edits and screenshots are replaced by short notes.
// (The AI reads a paper again when it needs it.) Requests then stay small and the start of the
// conversation stays the same from reply to reply, so DeepSeek bills it at the cheaper cached price.
function compactHistory() {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.role === "user" && Array.isArray(m.content)) {
      // A student's message with a picture of the board keeps its words; screenshots go.
      const words = m.content.filter((p) => p.type === "text").map((p) => p.text).join("\n");
      if (words.startsWith("[Automatic: screenshot") || !words) history.splice(i, 1);
      else m.content = words.replace(/\[A picture of (\S+) as it is on the board[^\]]*\]/, "[A picture of $1 was shown.]");
      continue;
    }
    if (m.role === "tool" && m.content.length > 400) m.content = m.content.slice(0, 160) + " …(omitted)";
    for (const c of m.tool_calls ?? []) {
      let a;
      try { a = JSON.parse(c.function.arguments); } catch { continue; }
      // Keep only the file name: a placeholder in place of the text gets copied by the model
      // as if it were a real page.
      let changed = false;
      if (c.function.name === "write_file" && "content" in a) { delete a.content; changed = true; }
      if (c.function.name === "edit_file" && [a.old_string, a.new_string].some((v) => typeof v !== "string" || v.length > 200 || v.startsWith("(omitted"))) {
        delete a.old_string;
        delete a.new_string;
        changed = true;
      }
      if (changed) c.function.arguments = JSON.stringify(a);
    }
  }
}

// ---------- saving the lesson (this browser only) ----------
function saveLesson() {
  compactHistory();
  const log = [...logEl.children].filter((e) => !e.classList.contains("interim")).map((e) => [e.className.replace(/^msg ?/, ""), e.textContent]);
  try {
    localStorage.setItem("lt-lesson", JSON.stringify({ id: lessonId, history, papers: exportPapers(), log }));
  } catch (e) {
    console.warn("Could not save the lesson:", e);
  }
}

const GREETING = "Hi! Ask me anything — talk with the 🎤 or type. I'll explain and draw on the board while you watch. You can play with what I draw (drag it, slide it, answer on it) and draw or write on the board yourself with the ✏️ pen: I see what you do. Interrupt me whenever you like.";
function loadLesson() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("lt-lesson") || "null"); } catch {}
  if (!saved?.history?.length) return addMsg("tutor", GREETING);
  if (saved.id) lessonId = saved.id;
  history.push(...saved.history);
  compactHistory(); // also converts lessons saved in the older format
  for (const [cls, text] of saved.log ?? []) addMsg(cls, text);
  importPapers(saved.papers);
}

$("newLesson").addEventListener("click", () => {
  if (history.length && !confirm("Start a new lesson? This conversation and its papers will be cleared.")) return;
  interrupt();
  history.length = 0;
  lessonId = crypto.randomUUID();
  importPapers({ files: [] });
  studentEvents.length = 0;
  autoStreak = 0;
  logEl.replaceChildren();
  addMsg("tutor", GREETING);
  localStorage.removeItem("lt-lesson");
});

// Download the paper on the board: a picture, or the HTML file when the code view is open.
$("download").addEventListener("click", async () => {
  const path = boardPath ?? getActive();
  const content = path && getFile(path);
  if (!content) return;
  const a = document.createElement("a");
  if (showCode) {
    a.href = URL.createObjectURL(new Blob([content], { type: /\.svg$/.test(path) ? "image/svg+xml" : "text/html" }));
    a.download = path;
  } else {
    try {
      a.href = await paperImage(path);
    } catch (e) {
      return alert("This browser couldn't make a picture of the paper: " + e.message);
    }
    a.download = path.replace(/\.(html?|svg)$/, "") + ".png";
  }
  a.click();
});

// ---------- one tutor reply: talk + tool loop ----------
// Before a reply ends, the papers it drew are checked once: stages announced but not drawn (empty
// spots), and drawing problems (overlapping or cut-off text, empty paths).
async function unfinished(t) {
  const spots = [], problems = [];
  for (const path of t.touched) {
    for (const id of await emptySpots(path)) spots.push(`#${id} in ${path}`);
    for (const p of await drawingProblems(path)) problems.push(`${path}: ${p}`);
  }
  return [spots.length ? { spots } : null, problems.length ? { problems } : null].filter(Boolean);
}
function fixNote(left) {
  const spots = left.find((l) => l.spots)?.spots ?? [];
  const problems = left.find((l) => l.problems)?.problems ?? [];
  return [
    spots.length && `Not finished: these parts are still empty: ${spots.slice(0, 8).join(", ")}. Fill them with edit_file and explain them with point (final: true on the very last point), or remove them.`,
    problems.length && `The finished board has drawing problems:\n- ${problems.slice(0, 8).join("\n- ")}\nFix them all now with edit_file calls in ONE message (move, shrink or shorten the text; fix the loop of an empty path), without re-explaining, then stop${spots.length ? "" : " (no more words needed)"}.`,
  ].filter(Boolean).join("\n");
}
async function ask(userText, { auto = false } = {}) {
  interrupt();
  forgetReads(); // older paper contents are no longer in the conversation
  if (!auto) autoStreak = 0;
  const inkPath = studentEvents.findLast((ev) => ev.ink && ev.type !== "erase")?.path;
  let board = takeStudentEvents();
  // The student drew or wrote: the tutor gets a picture of the board to read it.
  const picture = inkPath && getFile(inkPath) ? await boardPicture(inkPath) : null;
  if (picture) board += `\n[A picture of ${inkPath} as it is on the board, with the student's ink, is attached.]`;
  const text = auto
    ? board + "\n[Automatic: the student said nothing. React to what they did if it helps them learn; otherwise reply with exactly [silent].]"
    : board ? `${board}\n\nThe student says: ${userText}` : userText;
  if (!text.trim()) return;
  if (turn) interrupt(); // a message came in while the picture was taken
  history.push({ role: "user", content: picture ? [{ type: "text", text }, { type: "image_url", image_url: { url: picture } }] : text });
  if (!auto) addMsg("user", userText);

  const t = { auto, controller: new AbortController(), bubble: null, activity: null, speechBuf: "", partial: null, usage: newUsage(), exec: Promise.resolve(), touched: new Set(), nagged: false, stalls: 0 };
  turn = t;
  updateStatus();

  try {
    for (let step = 0; ; step++) {
      if (step === MAX_STEPS) {
        addMsg("tutor note", `(Stopped after ${MAX_STEPS} steps. Ask me to continue if the drawing isn't finished.)`);
        break;
      }
      if (step === WRAP_UP_AT) {
        // Running long: ask the AI to finish instead of continuing to edit.
        history.push({ role: "user", content: "[Automatic note, not from the user: you have used most of your steps for this reply. Stop editing now. If you were asked to explain, explain with point calls; otherwise finish with one short sentence.]" });
      }
      const msg = await streamStep(t);
      if (turn !== t) return;
      t.partial = null;
      if (msg.stalled) {
        console.warn("stream stalled, carrying on");
        if (!msg.content && !msg.tool_calls.length) {
          // Nothing came at all: ask again (twice at most).
          if (++t.stalls > 2) throw new Error("DeepSeek stopped answering");
          continue;
        }
      }
      const assistant = { role: "assistant", content: msg.content || null };
      if (!msg.tool_calls.length && msg.stalled) {
        history.push(assistant, { role: "user", content: "[Automatic note, not from the user: your last message was cut off by a network problem. Carry on from where it stopped.]" });
        continue;
      }
      if (!msg.tool_calls.length) {
        if (msg.content) history.push(assistant);
        // Ending on words after drawing: check the drawings once.
        const left = t.nagged ? [] : await unfinished(t);
        if (turn !== t) return;
        if (left.length) {
          t.nagged = true;
          history.push({ role: "user", content: `[Automatic check, not from the user: ${fixNote(left)}]` });
          continue;
        }
        break;
      }
      assistant.tool_calls = msg.tool_calls.map(cleanCall);
      history.push(assistant);
      // The AI marked its last point as final and everything worked: the reply ends, with no extra
      // request. Unless a paper still has empty spots for stages it hasn't drawn yet: then it's told.
      let endReply = msg.tool_calls.some((c) => c.final) && msg.tool_calls.every((c) => c.result?.ok);
      if (endReply && !t.nagged) {
        const left = await unfinished(t);
        if (turn !== t) return;
        if (left.length) {
          t.nagged = true;
          endReply = false;
          const last = msg.tool_calls.findLast((c) => c.final);
          last.result = { text: fixNote(left) };
        }
      }
      const renders = [];
      for (const call of msg.tool_calls) {
        const result = call.result ?? { text: "Not run." };
        history.push({ role: "tool", tool_call_id: call.id, content: result.text });
        if (result.image) renders.push([JSON.parse(call.function.arguments).path, result.image]);
      }
      liveWrite = null;
      showActive();
      t.activity = null;
      updateStatus();
      // Images can't go inside tool results for this model, so each render follows as its own message.
      for (const [path, image] of renders) {
        history.push({
          role: "user",
          content: [
            { type: "text", text: `[Automatic: screenshot of ${path} from view_file. This is not a message from the user.]` },
            { type: "image_url", image_url: { url: image } },
          ],
        });
      }
      if (msg.stalled) history.push({ role: "user", content: "[Automatic note, not from the user: your last message was cut off by a network problem after these tool calls. Carry on from where it stopped.]" });
      pruneImages();
      if (endReply && !msg.stalled) break;
    }
  } catch (err) {
    if (turn !== t) return;
    console.error(err);
    const say = `Sorry, something went wrong: ${err.message}`;
    addMsg("tutor note", say);
    sayLater(t, "Sorry, something went wrong.");
  }

  if (turn === t) {
    showCost(t);
    turn = null;
    liveWrite = null;
    showActive();
    updateStatus();
    saveLesson();
  }
}

// Stop the tutor right away and leave the conversation in a valid state for the next message.
function interrupt() {
  stopSpeech();
  const t = turn;
  if (!t) return updateStatus();
  turn = null;
  t.controller.abort();
  showCost(t);

  // Calls that already ran while the message was streaming stay in the conversation.
  const p = t.partial;
  const ran = p?.tool_calls.filter((c) => c?.result && c.id) ?? [];
  if (ran.length) {
    history.push({ role: "assistant", content: p.content || null, tool_calls: ran.map(cleanCall) });
    for (const c of ran) history.push({ role: "tool", tool_call_id: c.id, content: c.result.text });
    p.content = "";
  }
  // Every tool call must have a result before the next message.
  const last = history.findLast((m) => m.role === "assistant");
  if (last?.tool_calls) {
    const answered = new Set(history.filter((m) => m.role === "tool").map((m) => m.tool_call_id));
    for (const c of last.tool_calls) {
      if (!answered.has(c.id)) history.push({ role: "tool", tool_call_id: c.id, content: "Not run: the user interrupted." });
    }
  }
  const said = t.partial?.content?.trim();
  const note = (said ? said + " " : "") + "[interrupted by the user]";
  const tail = history.at(-1);
  if (tail?.role === "assistant" && !tail.tool_calls) tail.content = (tail.content ? tail.content + " " : "") + note;
  else history.push({ role: "assistant", content: note });

  liveWrite = null; // a half-written file is dropped
  t.bubble?.append(" …");
  showActive();
  updateStatus();
  saveLesson();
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
textEl.addEventListener("input", () => { if ((turn || speechPending()) && textEl.value.trim()) interrupt(); });
$("stop").addEventListener("click", interrupt);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") interrupt(); });

// ---------- voice in (hands-free) ----------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let micOn = false;
let rec = null;
let pending = "";
let sendTimer = null;
let interimEl = null;

// Ignore the tutor's own voice leaking from the speakers into the mic: compare what the mic
// heard with everything the tutor said in the last 30 seconds and what it is about to say.
function isEcho(heard) {
  if (!speaking && Date.now() - lastSpokeAt > 2000) return false;
  const now = Date.now();
  while (recentSpeech.length && now - recentSpeech[0][0] > 30000) recentSpeech.shift();
  const said = [...recentSpeech.map((r) => r[1]), ...speechQueue.map((q) => q.text)].join(" ").toLowerCase();
  const spoken = new Set(said.match(/[\p{L}\p{N}']+/gu) || []);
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
    if ((turn || speechPending()) && bargeIn.checked && heard.split(/\s+/).length >= 2) interrupt();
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
updateStatus();
loadLesson();
