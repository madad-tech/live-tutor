// Live Tutor — browser side.
// The AI talks (its text is spoken) and draws by writing HTML "papers" with tools,
// like a coding agent: write_file, read_file, edit_file, view_file. The tools run here,
// in the browser, and you watch each paper being written live.
import { runTool, listFiles, getFile, getActive, setActive, onPapersChange, paperDoc, partialJsonString, filledSpot, countMatches, forgetReads, exportPapers, importPapers, paperImage, emptySpots, setBoardCapture, usesMath, mathLoaded, loadMath, addPaper } from "./papers.js";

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
const STALL_MS = 15000; // a stream silent this long is given up on (normal streams never pause more than a second or two)

// ---------- state ----------
const history = []; // chat messages in OpenAI format
let turn = null; // the reply in progress
let speaking = false;
let replay = null; // { i, ctl } while the player replays an earlier scene
let paused = false; // the player is paused
// A small timeline of what the student hears and sees (speech, board changes, replies), for measuring
// silences in tests: window.ltTrace.
const ltTrace = (window.ltTrace = []);
const trace = (ev, extra) => { if (ltTrace.length < 5000) ltTrace.push({ t: Math.round(performance.now()), ev, ...extra }); };
let playingAudio = false; // the DeepSeek voice is playing (the mouth follows its loudness)
let currentSpeech = "";
let liveWrite = null; // { path, content } while a file is being written

function setState(state, label) {
  avatarBox.dataset.state = state;
  statusEl.textContent = label ?? { idle: "Ready", listening: "Listening…", thinking: "Thinking…", speaking: "Explaining…" }[state];
}
function updateStatus() {
  activityEl.textContent = turn?.activity ?? "";
  if (paused) return setState("idle", "Paused");
  if (replay) return setState("speaking", "Replaying…");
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

// ---------- agent monitor (right tab): every request, text, tool call, note, newest first ----------
const monList = $("monList"), monitorEl = $("monitor"), monTab = $("monTab");
const monAll = []; // plain-text copy of every entry
const monT0 = Date.now();
function monSetOpen(open) {
  monitorEl.hidden = !open;
  document.querySelector("main").classList.toggle("monOpen", open);
  localStorage.setItem("lt-monitor", open ? "1" : "");
  window.dispatchEvent(new Event("resize")); // the board rescales
}
monTab.addEventListener("click", () => monSetOpen(true));
$("monClose").addEventListener("click", () => monSetOpen(false));
$("monClear").addEventListener("click", () => { monList.innerHTML = ""; monAll.length = 0; });
$("monCopy").addEventListener("click", async (e) => {
  const text = monAll.slice().reverse().map((m) => m.text()).join("\n\n");
  try { await navigator.clipboard.writeText(text); e.target.textContent = "✓"; } catch { e.target.textContent = "✗"; }
  setTimeout(() => (e.target.textContent = "📋"), 1200);
});
if (localStorage.getItem("lt-monitor")) monSetOpen(true);
const monClock = () => { const d = new Date(); return d.toTimeString().slice(0, 8); };
// Adds an entry at the top; returns it so it can be updated (e.g. a tool call when its result comes).
function mon(cls, kind, sum, detail = "") {
  monList.querySelector(".monEmpty")?.remove();
  const el = document.createElement("details");
  el.className = "mon " + cls;
  el.innerHTML = `<summary><span class="k"></span><span class="s"></span><span class="tm"></span></summary>`;
  const entry = {
    el, kind, sum, detail, time: monClock(), t: performance.now(),
    set(fields) {
      Object.assign(this, fields);
      el.querySelector(".k").textContent = this.kind;
      el.querySelector(".s").textContent = this.sum;
      el.querySelector(".tm").textContent = this.time + (this.ms != null ? ` · ${(this.ms / 1000).toFixed(1)}s` : "");
      el.querySelector("pre")?.remove();
      if (this.detail) { const pre = document.createElement("pre"); pre.textContent = this.detail; el.append(pre); }
      if (fields.cls) el.className = "mon " + fields.cls;
      return this;
    },
    text() { return `[${this.time}] ${this.kind}: ${this.sum}${this.detail ? "\n" + this.detail : ""}`; },
  };
  entry.set({});
  monList.prepend(el);
  monAll.push(entry);
  while (monAll.length > 400) monAll.shift().el.remove();
  if (monitorEl.hidden) monTab.innerHTML = 'Agent ▸ <span class="dot"></span>';
  return entry;
}
monTab.addEventListener("click", () => (monTab.textContent = "Agent ▸"));
const monArgs = (name, a, raw) => {
  if (!a) return { sum: `(arguments not valid JSON, ${raw.length} chars)`, detail: raw };
  if (name === "point") return { sum: `${a.effect ?? ""} ${a.selector ?? JSON.stringify(a.region ?? "")}${a.final ? " · final" : ""} — “${a.say ?? ""}”`, detail: JSON.stringify(a, null, 2) };
  if (name === "write_file") return { sum: `${a.path} · ${String(a.content ?? "").split("\n").length} lines`, detail: a.content ?? "" };
  if (name === "edit_file") return { sum: `${a.path} · “${String(a.old_string ?? "").slice(0, 50)}”`, detail: `[replace]\n${a.old_string}\n[with]\n${a.new_string}` };
  return { sum: a.path ?? raw.slice(0, 80), detail: JSON.stringify(a, null, 2) };
};
function monSummary(cost) {
  $("monSum").textContent = cost;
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
function showPaper(content, { live = false } = {}) {
  codeText = content ?? "";
  drawInk(); // the student's strokes on this paper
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
  const key = (live ? "live:" : "final:") + content;
  if (key === shownKey) return;
  if (loading) return void (queued = { content, live });
  // A new stage that only fills an empty spot is added to the running page: no reload, so
  // animations keep going and what the student moved or typed stays.
  const spot = !live && shownKey?.startsWith("final:") ? filledSpot(shownKey.slice(6), content) : null;
  if (spot) return void patchPaper(content, key, spot);
  loadFrame(content, live, key);
}

function frameReady() {
  loading = false;
  if (queued) {
    const next = queued;
    queued = null;
    showPaper(next.content, next);
  }
}

function patchPaper(content, key, spot) {
  loading = true;
  const win = frameWindow();
  const id = "patch" + Math.random().toString(36).slice(2);
  const done = (ok) => {
    clearTimeout(timer);
    removeEventListener("message", onMsg);
    if (!ok) return loadFrame(content, false, key); // couldn't patch: reload as before
    shownKey = key;
    trace("board", { live: false, patch: true });
    frameReady();
  };
  const timer = setTimeout(() => done(false), 1500);
  const onMsg = (e) => { if (e.source === win && e.data?.type === "lt-result" && e.data.id === id) done(e.data.ok); };
  addEventListener("message", onMsg);
  win.postMessage({ type: "lt-patch", id, target: spot.target, html: spot.html }, "*");
}

function loadFrame(content, live, key) {
  loading = true;
  const back = frames[1 - front];
  back.setAttribute("sandbox", live ? "" : "allow-scripts");
  back.onload = () => {
    back.onload = null;
    back.classList.add("show");
    frames[front].classList.remove("show");
    front = 1 - front;
    shownKey = key;
    trace("board", { live });
    paperEmpty.hidden = true;
    frameReady();
  };
  back.srcdoc = paperDoc(content, { live });
  // A maths paper shown before KaTeX arrived has plain-text maths: show it again once it's here.
  if (!live && usesMath(content) && !mathLoaded()) loadMath().then((k) => { if (k && shownKey === key) loadFrame(content, live, key); });
}

// Papers are always laid out at 1000 x 600 (what the AI sees with view_file) and scaled to fit.
const paperArea = $("paperArea");
new ResizeObserver(() => {
  const w = paperArea.clientWidth, h = paperArea.clientHeight, s = Math.min(w / 1000, h / 600);
  paperArea.style.setProperty("--s", s);
  paperArea.style.setProperty("--x", (w - 1000 * s) / 2 + "px");
  paperArea.style.setProperty("--y", (h - 600 * s) / 2 + "px");
  drawInk();
}).observe(paperArea);

// ---------- the pen: the student writes and draws over the board ----------
// Strokes live on a canvas outside the paper frames (so they survive the tutor's edits and
// reloads), per paper, in board units (1000 x 600), and are saved with the lesson.
const ink = $("ink"), inkCtx = ink.getContext("2d");
var inkReady = true; // eslint-disable-line no-var -- var, so drawInk can test it before this line ran
let inkStrokes = {}; // paper path -> [{c: colour, pts: [[x, y, width], ...]}]
const inkUndo = {}; // paper path -> [{add: stroke} | {erased: [[index, stroke], ...]}]
let penOn = false, penColor = "#e63946", erasing = false, drawing = null;
const inkPath = () => boardPath ?? getActive();
function inkView() {
  const cs = getComputedStyle(paperArea);
  return { s: parseFloat(cs.getPropertyValue("--s")) || 1, x: parseFloat(cs.getPropertyValue("--x")) || 0, y: parseFloat(cs.getPropertyValue("--y")) || 0 };
}
function drawStroke(st) {
  const p = st.pts;
  inkCtx.strokeStyle = inkCtx.fillStyle = st.c;
  if (p.length === 1) { inkCtx.beginPath(); inkCtx.arc(p[0][0], p[0][1], p[0][2] / 2, 0, 7); inkCtx.fill(); return; }
  for (let i = 1; i < p.length; i++) { // short segments, each with its own width (stylus pressure)
    inkCtx.lineWidth = (p[i - 1][2] + p[i][2]) / 2;
    inkCtx.beginPath();
    inkCtx.moveTo(p[i - 1][0], p[i - 1][1]);
    inkCtx.lineTo(p[i][0], p[i][1]);
    inkCtx.stroke();
  }
}
function drawInk() {
  if (!inkReady) return; // called before this section ran
  const dpr = devicePixelRatio || 1, w = paperArea.clientWidth, h = paperArea.clientHeight;
  if (ink.width !== Math.round(w * dpr) || ink.height !== Math.round(h * dpr)) { ink.width = Math.round(w * dpr); ink.height = Math.round(h * dpr); }
  inkCtx.setTransform(1, 0, 0, 1, 0, 0);
  inkCtx.clearRect(0, 0, ink.width, ink.height);
  if (showCode) return;
  const v = inkView();
  inkCtx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.x, dpr * v.y);
  inkCtx.lineCap = inkCtx.lineJoin = "round";
  for (const st of inkStrokes[inkPath()] ?? []) drawStroke(st);
}
function saveInk() {
  try { localStorage.setItem("lt-ink", JSON.stringify({ id: lessonId, strokes: inkStrokes })); } catch (e) { console.warn("Could not save the drawing:", e); }
}
function loadInk() {
  try { const saved = JSON.parse(localStorage.getItem("lt-ink") || "null"); inkStrokes = saved?.id === lessonId ? saved.strokes ?? {} : {}; } catch { inkStrokes = {}; }
  drawInk();
}
function clearInk() { inkStrokes = {}; for (const k in inkUndo) delete inkUndo[k]; localStorage.removeItem("lt-ink"); drawInk(); }
const boardPoint = (e) => {
  const r = paperArea.getBoundingClientRect(), v = inkView();
  return [(e.clientX - r.left - v.x) / v.s, (e.clientY - r.top - v.y) / v.s];
};
function eraseAt([x, y]) {
  const path = inkPath(), list = inkStrokes[path] ?? [], gone = [];
  for (let i = list.length - 1; i >= 0; i--) if (list[i].pts.some((p) => Math.hypot(p[0] - x, p[1] - y) < 12 + p[2] / 2)) gone.push([i, list.splice(i, 1)[0]]);
  if (gone.length) { (inkUndo[path] ??= []).push({ erased: gone.reverse() }); drawInk(); }
}
function setPen(on) {
  penOn = on;
  ink.classList.toggle("on", on);
  $("penTools").hidden = !on;
  $("penBtn").setAttribute("aria-pressed", on);
  if (on && !inkPath()) newNotebook();
}
function newNotebook() {
  let n = 1;
  while (listFiles().includes(`notebook-${n}.html`)) n++;
  addPaper(`notebook-${n}.html`, `<!DOCTYPE html>
<html><head><title>Notebook</title><style>
html, body { margin: 0; height: 100%; background: #fffef7; }
body { background-image: linear-gradient(#d6e2f0 1px, transparent 1px); background-size: 100% 40px; background-position: 0 79px; }
body::before { content: ""; position: absolute; left: 80px; top: 0; bottom: 0; border-left: 2px solid #f2b8b8; }
</style></head><body></body></html>`);
  if (!turn) saveLesson(); // otherwise saved when the reply ends
}
ink.addEventListener("pointerdown", (e) => {
  if (!penOn || !inkPath()) return;
  e.preventDefault();
  ink.setPointerCapture(e.pointerId);
  const p = boardPoint(e);
  if (erasing) { drawing = { erase: true }; return eraseAt(p); }
  const width = (w) => (e.pointerType === "pen" ? 1.5 + 5 * (w || 0.5) : 3.5);
  drawing = { c: penColor, pts: [[...p, width(e.pressure)]], width };
  (inkStrokes[inkPath()] ??= []).push(drawing);
  drawInk();
});
ink.addEventListener("pointermove", (e) => {
  if (!drawing) return;
  const events = e.getCoalescedEvents?.() ?? [e];
  if (drawing.erase) return events.forEach((ev) => eraseAt(boardPoint(ev)));
  for (const ev of events) {
    const p = boardPoint(ev), last = drawing.pts.at(-1);
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.2) continue;
    drawing.pts.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, Math.round(drawing.width(ev.pressure) * 10) / 10]);
  }
  drawInk();
});
const endStroke = () => {
  if (!drawing) return;
  if (!drawing.erase) { delete drawing.width; (inkUndo[inkPath()] ??= []).push({ add: drawing }); }
  drawing = null;
  saveInk();
};
ink.addEventListener("pointerup", endStroke);
ink.addEventListener("pointercancel", endStroke);
$("penBtn").addEventListener("click", () => setPen(!penOn));
$("notebookBtn").addEventListener("click", () => { newNotebook(); setPen(true); });
for (const b of document.querySelectorAll(".penColor")) b.addEventListener("click", () => {
  penColor = b.dataset.color;
  erasing = false;
  ink.classList.remove("erase");
  document.querySelectorAll("#penTools .on").forEach((x) => x.classList.remove("on"));
  b.classList.add("on");
});
$("penErase").addEventListener("click", () => {
  erasing = true;
  ink.classList.add("erase");
  document.querySelectorAll("#penTools .on").forEach((x) => x.classList.remove("on"));
  $("penErase").classList.add("on");
});
$("penUndo").addEventListener("click", () => {
  const path = inkPath(), step = inkUndo[path]?.pop(), list = (inkStrokes[path] ??= []);
  if (!step) return;
  if (step.add) { const i = list.lastIndexOf(step.add); if (i >= 0) list.splice(i, 1); }
  else for (const [i, st] of step.erased) list.splice(Math.min(i, list.length), 0, st);
  drawInk();
  saveInk();
});
$("penClear").addEventListener("click", () => {
  const path = inkPath(), list = inkStrokes[path] ?? [];
  if (!list.length) return;
  (inkUndo[path] ??= []).push({ erased: list.map((st, i) => [i, st]) });
  inkStrokes[path] = [];
  drawInk();
  saveInk();
});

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
      showPaper(getFile(name));
      renderTabs();
    };
    return b;
  }));
}

// Fix rounds stay off the board: while a page is being checked, or the checks found problems the AI is
// fixing, the board keeps what it shows; it changes once, to the fixed page (or after FIX_HOLD_MS).
const checking = new Set(); // paths whose new version is being checked
const fixingSince = new Map(); // path -> when its checks found problems
const flagged = new Map(); // path -> versions (contents) with problems
const FIX_HOLD_MS = 15000;
const held = (p) => checking.has(p) || (fixingSince.has(p) && performance.now() - fixingSince.get(p) < FIX_HOLD_MS);
function releaseFixes() {
  checking.clear();
  fixingSince.clear();
  flagged.clear();
  showActive();
}

function showActive() {
  if (replay) return renderTabs(); // an earlier scene is on the board
  if (!liveWrite && !boardBusy() && !(shownKey && held(getActive()))) {
    boardPath = getActive();
    showPaper(getFile(boardPath) ?? "");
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
    // A page being redone to fix problems isn't redrawn live: the fixed page appears in one go.
    if (liveWrite && !replay && !boardBusy() && !fixingSince.has(liveWrite.path)) showPaper(liveWrite.content, { live: true });
  }, 120);
}

codeToggle.addEventListener("click", () => {
  showCode = !showCode;
  drawInk();
  $("download").title = showCode ? "Download the HTML file" : "Download as a picture";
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
// The browser's free voice by default; a saved choice is kept (new key: everyone starts on the browser voice once).
voiceSel.value = localStorage.getItem("lt-voice2") || "browser";
if (!voiceSel.value) voiceSel.value = "browser";
voiceSel.addEventListener("change", () => { localStorage.setItem("lt-voice2", voiceSel.value); noVoice.delete(voiceSel.value); });
const noVoice = new Set(); // voices the server can't give (mock mode, no key): the browser voice is used instead
// Browser voice settings: which system voice, speed, pitch (saved in this browser).
const bset = Object.assign({ name: "", rate: 1.08, pitch: 1 }, JSON.parse(localStorage.getItem("lt-bvoice") || "{}"));
const bvoiceSel = $("bvoice"), brate = $("brate"), bpitch = $("bpitch");
brate.value = bset.rate; bpitch.value = bset.pitch;
const saveB = () => { bset.name = bvoiceSel.value; bset.rate = +brate.value; bset.pitch = +bpitch.value; localStorage.setItem("lt-bvoice", JSON.stringify(bset)); };
function listBrowserVoices() {
  if (!("speechSynthesis" in window)) return;
  const lang = (navigator.language || "en").slice(0, 2).toLowerCase();
  const good = (v) => /natural|online|google|premium|enhanced|neural/i.test(v.name);
  const all = speechSynthesis.getVoices().slice().sort((a, b) =>
    (b.lang.toLowerCase().startsWith(lang) - a.lang.toLowerCase().startsWith(lang)) || (good(b) - good(a)) || a.name.localeCompare(b.name));
  bvoiceSel.innerHTML = "";
  bvoiceSel.append(new Option("default voice", ""));
  for (const v of all) bvoiceSel.append(new Option(`${v.name} (${v.lang})${good(v) ? " ★" : ""}`, v.name));
  bvoiceSel.value = all.some((v) => v.name === bset.name) ? bset.name : "";
}
const browserVoice = () => bset.name && speechSynthesis.getVoices().find((v) => v.name === bset.name);
if ("speechSynthesis" in window) { listBrowserVoices(); speechSynthesis.addEventListener("voiceschanged", listBrowserVoices); }
for (const el of [bvoiceSel, brate, bpitch]) el.addEventListener("change", saveB);
$("btest").addEventListener("click", () => {
  saveB();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance("Hi! This is how I will sound when I explain things.");
  const v = browserVoice(); if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = bset.rate; u.pitch = bset.pitch;
  speechSynthesis.speak(u);
});
const showBRow = () => { $("bvoiceRow").hidden = voiceSel.value !== "browser"; };
showBRow(); voiceSel.addEventListener("change", showBRow);

const deepseekVoice = () => voiceOut.checked && voiceSel.value !== "browser" && !noVoice.has(voiceSel.value);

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
  if (audioCtx.state === "suspended" && !paused) audioCtx.resume();
  return audioCtx;
}
// Browsers allow sound only after a click or key press: unlock it on the first one.
for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => getAudio(), { passive: true });

async function fetchVoice(text, signal) {
  try {
    const res = await api("/api/tts", { text, voice: voiceSel.value }, signal);
    if (res.status === 501) noVoice.add(voiceSel.value);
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
      trace("hush");
      lastSpokeAt = Date.now();
      safety?.();
      updateStatus();
      resolve();
    };
    const safety = playTimer(finish, buf.duration * 1000 + 3000);
    src.onended = finish;
    signal.addEventListener("abort", finish, { once: true });
    speaking = playingAudio = true;
    trace("say", { ms: Math.round(buf.duration * 1000) });
    currentSpeech = text;
    recentSpeech.push([Date.now(), text]);
    updateStatus();
    src.start();
  });
}

async function speak(item, signal, minMs = 0) {
  if (signal.aborted) return;
  if (item.text && (item.audio || deepseekVoice())) {
    item.audio ??= fetchVoice(item.text, speechAbort.signal); // kept for replay
    const buf = await item.audio;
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
      const cancel = playTimer(resolve, minMs);
      return signal.addEventListener("abort", () => (cancel(), resolve()), { once: true });
    }
    const u = new SpeechSynthesisUtterance(text);
    const bv = browserVoice();
    if (bv) { u.voice = bv; u.lang = bv.lang; }
    u.rate = bset.rate; u.pitch = bset.pitch;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      speaking = false;
      trace("hush");
      lastSpokeAt = Date.now();
      safety();
      updateStatus();
      resolve();
    };
    // Some browsers occasionally never fire onend: don't let the queue hang.
    const safety = playTimer(finish, 3000 + text.length * 120 / bset.rate);
    u.onstart = () => { trace("say"); speaking = true; currentSpeech = text; recentSpeech.push([Date.now(), text]); updateStatus(); };
    u.onboundary = () => { mouthKick = 5; };
    u.onend = finish;
    u.onerror = finish;
    // Cut off (⏮ / ⏭ / Live / interrupt): stop this sentence now, or the browser would finish it
    // before starting the next one (it queues utterances).
    signal.addEventListener("abort", () => {
      if (done) return;
      finish();
      speechSynthesis.cancel();
      if (!paused) speechSynthesis.resume(); // Chrome can stay paused after a cancel
    }, { once: true });
    speechSynthesis.speak(u);
  });
}
let lastSpokeAt = 0;

const speechPending = () => speaking || speechBusy || speechQueue.length > 0 || !!replay;

function stopSpeech() {
  const wasReplay = !!replay;
  if (replay) { replay.ctl?.abort(); replay = null; }
  if (paused) setPaused(false);
  speechAbort.abort();
  speechAbort = new AbortController();
  speechQueue.length = 0;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  speaking = false;
  pointing = false;
  clearPoint();
  setSubtitle("");
  if (wasReplay) showActive();
  updatePlayer();
}

function sayLater(t, text, point = null) {
  text = text.replace(/[*_`#>]+/g, "").trim();
  if (!text && !point) return;
  speechQueue.push({ text, point });
  prefetchVoices();
  updatePlayer();
  runSpeech();
}

// Plays the speech queue. Each item that starts becomes a scene of the player (with what the board
// showed), so it can be replayed. Waits while paused or while an earlier scene is replayed.
function runSpeech() {
  if (speechBusy) return;
  speechBusy = true;
  (async () => {
    const signal = speechAbort.signal;
    while (speechQueue.length && !signal.aborted) {
      await waitWhile(() => (paused || replay) && !signal.aborted);
      if (signal.aborted || !speechQueue.length) break;
      const item = speechQueue.shift();
      prefetchVoices();
      if (item.scene == null) { item.scene = scenes.length; scenes.push({ item, board: boardSnapshot() }); }
      cursor = item.scene;
      setSubtitle(item.text);
      updatePlayer();
      const ctl = new AbortController();
      const stop = () => ctl.abort();
      signal.addEventListener("abort", stop, { once: true });
      currentLive = { item, ctl };
      pointing = !!item.point;
      if (item.point) await showPoint(item.point);
      if (!ctl.signal.aborted) await speak(item, ctl.signal, item.point ? Math.max(1800, item.text.length * 55) : 0);
      signal.removeEventListener("abort", stop);
      currentLive = null;
      // Interrupted by going back to an earlier scene: it plays again when the replay reaches it.
      if (item.requeue && !signal.aborted) { item.requeue = false; speechQueue.unshift(item); }
    }
    speechBusy = false;
    pointing = false;
    updateStatus();
    updatePlayer();
    if (!speechAbort.signal.aborted) setTimeout(() => { if (!speechPending()) { showActive(); setSubtitle(""); } }, 2500);
    // Leave the last highlight up a moment after the explanation ends.
    setTimeout(() => { if (!speechPending()) clearPoint(); }, 2500);
  })();
}

// ---------- the player: subtitles, pause, previous / next scene ----------
const scenes = []; // { item: {text, point?, audio?}, board: {path, content, live} | null }
let cursor = -1; // the scene shown now
let currentLive = null; // { item, ctl } while a live item plays
const subtitleEl = $("subtitle");
const waitWhile = async (cond) => { while (cond()) await new Promise((r) => setTimeout(r, 100)); };
// A timeout that doesn't count time spent paused. Returns a cancel function.
function playTimer(fn, ms) {
  let left = ms, last = performance.now(), id;
  const tick = () => {
    const now = performance.now();
    if (!paused) left -= now - last;
    last = now;
    if (left <= 0) return fn();
    id = setTimeout(tick, Math.min(250, Math.max(10, left)));
  };
  id = setTimeout(tick, Math.min(250, ms));
  return () => clearTimeout(id);
}
function setSubtitle(text, past = false) {
  subtitleEl.textContent = text;
  subtitleEl.classList.toggle("past", past);
}
function boardSnapshot() {
  if (!shownKey) return null;
  const live = shownKey.startsWith("live:");
  return { path: boardPath, content: shownKey.slice(live ? 5 : 6), live };
}
function setPaused(p) {
  paused = p;
  if (p) {
    audioCtx?.suspend();
    if ("speechSynthesis" in window && speechSynthesis.speaking) speechSynthesis.pause();
  } else {
    if (audioCtx?.state === "suspended") audioCtx.resume();
    if ("speechSynthesis" in window) speechSynthesis.resume();
  }
  updatePlayer();
  updateStatus();
}
// The first scene still waiting in the live queue: replay stops there and the live tutor carries on.
const liveEdge = () => speechQueue.find((i) => i.scene != null)?.scene ?? scenes.length;
function updatePlayer() {
  const n = scenes.length, at = replay ? replay.i : cursor;
  $("pPos").textContent = n ? `scene ${Math.min(at + 1, n)} / ${n}` : "";
  $("pBack").disabled = !n || (replay ? replay.i <= 0 : false);
  $("pFwd").disabled = !replay && !currentLive;
  $("pPlay").textContent = paused ? "▶" : "⏸";
  $("pPlay").title = paused ? "Play" : "Pause";
  $("pPlay").disabled = !n && !speechPending();
  $("pLive").hidden = !replay;
}
async function playScene(sc, signal) {
  const it = sc.item;
  setSubtitle(it.text, true);
  if (it.point) {
    pointing = true;
    await showPoint(it.point);
  } else {
    clearPoint();
    if (sc.board?.content != null) {
      boardPath = sc.board.path;
      showPaper(sc.board.content, { live: sc.board.live });
      renderTabs();
    }
  }
  if (signal.aborted) return;
  // At least about the time it takes to say it, even if no voice plays (so the scene can be seen).
  const min = Math.max(1800, it.text.length * 55);
  const t0 = performance.now();
  await speak(it, signal, min);
  let left = min - (performance.now() - t0);
  if (left > 0 && !signal.aborted) await new Promise((r) => { const c = playTimer(r, left); signal.addEventListener("abort", () => (c(), r()), { once: true }); });
  pointing = false;
}
async function runReplay() {
  if (replay.running) return;
  replay.running = true;
  while (replay && replay.i < liveEdge()) {
    const r = replay, i = r.i;
    cursor = i;
    updatePlayer();
    r.ctl = new AbortController();
    await waitWhile(() => paused && replay === r && !r.ctl.signal.aborted);
    if (replay !== r) return;
    if (!r.ctl.signal.aborted) await playScene(scenes[i], r.ctl.signal);
    if (replay !== r) return;
    if (r.i === i) r.i++; // went on by itself (back/forward set r.i themselves)
  }
  if (!replay) return;
  // Caught up with now: the live tutor carries on (or the board shows the latest page).
  replay = null;
  updatePlayer();
  updateStatus();
  if (speechQueue.length) runSpeech();
  else { setSubtitle(""); clearPoint(); showActive(); }
}
function goBack() {
  if (!scenes.length) return;
  if (replay) {
    replay.i = Math.max(0, replay.i - 1);
    replay.ctl?.abort();
    return updatePlayer();
  }
  let target = scenes.length - 1;
  if (currentLive) {
    target = Math.max(0, currentLive.item.scene - 1);
    currentLive.item.requeue = true;
    currentLive.ctl.abort();
  }
  replay = { i: target };
  runReplay();
}
function goForward() {
  if (replay) {
    replay.i++;
    replay.ctl?.abort();
  } else if (currentLive) currentLive.ctl.abort(); // skip this sentence
  updatePlayer();
}
function goLive() {
  if (!replay) return;
  replay.ctl?.abort();
  replay = null;
  updatePlayer();
  updateStatus();
  if (speechQueue.length) runSpeech();
  else { setSubtitle(""); clearPoint(); showActive(); }
}
$("pBack").addEventListener("click", goBack);
$("pFwd").addEventListener("click", goForward);
$("pPlay").addEventListener("click", () => setPaused(!paused));
$("pStop").addEventListener("click", () => interrupt());
$("pLive").addEventListener("click", goLive);
updatePlayer();

// ---------- pointing at a paper ----------
const frameWindow = () => frames[front].contentWindow;

async function showPoint(pt) {
  // Show the paper as it was when the AI pointed (later stages appear later), finished, with scripts on.
  const key = "final:" + pt.content;
  boardPath = pt.path;
  renderTabs();
  if (shownKey !== key) showPaper(pt.content);
  for (let i = 0; i < 60 && (loading || shownKey !== key); i++) await new Promise((r) => setTimeout(r, 50));
  frameWindow()?.postMessage({ type: "lt-point", id: "p", selector: pt.selector, region: pt.region, effect: pt.effect, label: pt.label }, "*");
}
function clearPoint() {
  frameWindow()?.postMessage({ type: "lt-clear" }, "*");
}

// view_file looks at the board itself when that paper is on it, so the tutor sees what the student did.
setBoardCapture((path, content) => {
  if (boardPath !== path || shownKey !== "final:" + content || loading || showCode) return Promise.resolve(null);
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

function describeEvent(ev) {
  const what =
    ev.type === "drag" ? `moved ${ev.target} to (${ev.x}, ${ev.y})`
    : ev.type === "input" ? `set ${ev.target} to ${fmtVal(ev.value)}`
    : ev.type === "click" ? `clicked ${ev.target}`
    : ev.type === "answer" ? `answered ${ev.target}: ${Object.entries(ev.values ?? {}).map(([k, v]) => `${k}=${fmtVal(v)}`).join(", ") || "(empty)"}` + (ev.correct === true ? " → correct" : ev.correct === false ? ` → wrong: ${ev.wrong.join("; ")}` : "")
    : `${ev.type}${ev.target ? " " + ev.target : ""}${Object.keys(ev.data ?? {}).length ? " " + JSON.stringify(ev.data).slice(0, 200) : ""}`;
  return what + (ev.state ? ` · page: ${fmtState(ev.state)}` : "");
}

function onStudentEvent(raw) {
  if (!raw || typeof raw.type !== "string" || !boardPath) return;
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
      if (d.reasoning_content) {
        msg.reasoning = (msg.reasoning ?? "") + d.reasoning_content;
        if (!msg.content && !msg.tool_calls.length) { t.activity ??= "Thinking"; updateStatus(); }
      }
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
      // The AI moves on to a tool call: what it said so far is complete, so it can be spoken now
      // (a sentence ending the text has no space after it, so it would otherwise wait for the step to end).
      if (d.tool_calls?.length && t.speechBuf.trim()) feedSpeech(t, "", true);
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
  const page = (name === "write_file" || name === "edit_file") && typeof args?.path === "string" ? args.path : null;
  if (page) checking.add(page);
  const m = mon("tool", name, "", "").set({ ...monArgs(name, args, call.function.arguments || ""), sum: "⏳ " + monArgs(name, args, call.function.arguments || "").sum });
  call.result = !args
    ? { text: "Error: the tool arguments were not valid JSON (the output may have been cut off). Try again; split very large drawings into a smaller write_file plus edit_file calls." }
    : name === "point"
      ? await pointTool(t, args)
      : await runTool(name, args);
  {
    const r = call.result?.text ?? "";
    const bad = /^(Error|Not run|Problem)|\n(Layout problems|The page has errors)/.test(r);
    const a = monArgs(name, args, call.function.arguments || "");
    m.set({ cls: "tool " + (bad ? "bad" : "ok"), sum: (bad ? "✗ " : "✓ ") + a.sum, ms: performance.now() - m.t,
      detail: (r ? `RESULT:\n${r}${call.result?.image ? "\n(+ screenshot sent as an image)" : ""}\n\n` : "") + "ARGUMENTS:\n" + a.detail });
  }
  if (page) {
    checking.delete(page);
    const content = getFile(page);
    if (/\n(Layout problems|The page has errors)/.test(call.result.text ?? "")) {
      if (!fixingSince.has(page)) {
        fixingSince.set(page, performance.now());
        setTimeout(showActive, FIX_HOLD_MS + 50);
      }
      if (!flagged.has(page)) flagged.set(page, new Set());
      flagged.get(page).add(content);
    } else if (content != null && flagged.has(page)) {
      // Fixed: points still waiting to be spoken show the fixed page instead of the faulty one.
      for (const item of speechQueue) if (item.point?.path === page && flagged.get(page).has(item.point.content)) item.point.content = content;
      flagged.delete(page);
      fixingSince.delete(page);
    }
    if (turn === t) showActive();
  }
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
    if (m.role === "user" && Array.isArray(m.content)) { history.splice(i, 1); continue; }
    if (m.role === "tool" && m.content.length > 400) m.content = m.content.slice(0, 160) + " …(omitted)";
    delete m.reasoning_content; // the thinking of past replies isn't needed again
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

const GREETING = "Hi! Ask me anything — talk with the 🎤 or type. I'll explain and draw on the board while you watch, and you can play with what I draw: drag it, change it, answer on it, and I'll see what you do. Interrupt me whenever you like.";
function loadLesson() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("lt-lesson") || "null"); } catch {}
  if (!saved?.history?.length) {
    if (saved?.papers?.files?.length) { if (saved.id) lessonId = saved.id; importPapers(saved.papers); } // a notebook made before any question
    return addMsg("tutor", GREETING);
  }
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
  scenes.length = 0;
  cursor = -1;
  updatePlayer();
  lessonId = crypto.randomUUID();
  importPapers({ files: [] });
  clearInk();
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
    a.href = URL.createObjectURL(new Blob([content], { type: "text/html" }));
    a.download = path;
  } else {
    try {
      a.href = await paperImage(path);
    } catch (e) {
      return alert("This browser couldn't make a picture of the paper: " + e.message);
    }
    a.download = path.replace(/\.html?$/, "") + ".png";
  }
  a.click();
});

// ---------- one tutor reply: talk + tool loop ----------
async function ask(userText, { auto = false } = {}) {
  interrupt();
  forgetReads(); // older paper contents are no longer in the conversation
  if (!auto) autoStreak = 0;
  const board = takeStudentEvents();
  const content = auto
    ? board + "\n[Automatic: the student said nothing. React to what they did if it helps them learn; otherwise reply with exactly [silent].]"
    : board ? `${board}\n\nThe student says: ${userText}` : userText;
  if (!content.trim()) return;
  trace("ask", { auto });
  history.push({ role: "user", content });
  if (board) mon("board", "board", board.split("\n").slice(1, 2).join(" ") || "student actions", board);
  mon(auto ? "note" : "user", auto ? "auto" : "you", auto ? "the student acted on the board without speaking" : userText);
  if (!auto) addMsg("user", userText);

  const t = { auto, controller: new AbortController(), bubble: null, activity: null, speechBuf: "", partial: null, usage: newUsage(), exec: Promise.resolve(), touched: new Set(), nagged: false, stalls: 0, seen: 0, t0: performance.now() };
  t.seen = history.length;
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
      // Automatic notes added to the conversation since the last request.
      for (; t.seen < history.length; t.seen++) {
        const h = history[t.seen];
        if (h.role === "user" && typeof h.content === "string" && h.content.startsWith("[Automatic note")) mon("note", "note", h.content.replace(/^\[Automatic note, not from the user: /, "").replace(/\]$/, ""));
        if (h.role === "user" && Array.isArray(h.content)) mon("note", "image", h.content.find((p) => p.type === "text")?.text ?? "image");
        if (h.role === "tool" && /^Not finished/.test(h.content)) mon("note", "note", h.content);
      }
      const before = { ...t.usage };
      const sm = mon("step", `request ${step + 1}`, `⏳ ${history.length} messages sent`);
      const msg = await streamStep(t);
      t.seen = history.length;
      {
        const u = t.usage, inTok = (u.hit - before.hit) + (u.miss - before.miss);
        sm.set({ ms: performance.now() - sm.t, sum: `${inTok} in (${u.hit - before.hit} cached) · ${u.out - before.out} out · $${(u.usd - before.usd).toFixed(5)} · ${msg.tool_calls.length} tool call${msg.tool_calls.length === 1 ? "" : "s"}${msg.finish ? " · " + msg.finish : ""}${msg.stalled ? " · STALLED" : ""}`,
          detail: msg.reasoning ? "THINKING:\n" + msg.reasoning : "" });
        if (msg.content?.trim()) {
          // What it said came before its tool calls: put it right above this request.
          const said = mon("said", "said", msg.content.trim());
          sm.el.before(said.el);
          monAll.splice(monAll.indexOf(said), 1);
          monAll.splice(monAll.indexOf(sm) + 1, 0, said);
        }
        monSummary(`this reply: ${u.steps} req · $${u.usd.toFixed(4)}`);
      }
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
      if (msg.reasoning) assistant.reasoning_content = msg.reasoning; // kept within the reply, dropped by compaction
      if (!msg.tool_calls.length && msg.stalled) {
        history.push(assistant, { role: "user", content: "[Automatic note, not from the user: your last message was cut off by a network problem. Carry on from where it stopped.]" });
        continue;
      }
      if (!msg.tool_calls.length) {
        if (msg.content) history.push(assistant);
        break;
      }
      assistant.tool_calls = msg.tool_calls.map(cleanCall);
      history.push(assistant);
      // The AI marked its last point as final and everything worked: the reply ends, with no extra
      // request. Unless a paper still has empty spots for stages it hasn't drawn yet: then it's told.
      let endReply = msg.tool_calls.some((c) => c.final) && msg.tool_calls.every((c) => c.result?.ok);
      if (endReply && !t.nagged) {
        const spots = [];
        for (const path of t.touched) for (const id of await emptySpots(path)) spots.push(`#${id} in ${path}`);
        if (turn !== t) return;
        if (spots.length) {
          t.nagged = true;
          endReply = false;
          const last = msg.tool_calls.findLast((c) => c.final);
          last.result = { text: `Not finished: these parts are still empty: ${spots.slice(0, 8).join(", ")}. Fill them with edit_file and explain them with point (final: true on the very last point), or remove them.` };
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
    mon("err", "error", err.message, err.stack ?? "");
    const say = `Sorry, something went wrong: ${err.message}`;
    addMsg("tutor note", say);
    sayLater(t, "Sorry, something went wrong.");
  }

  if (turn === t) {
    mon("done", "done", `${t.usage.steps} requests · ${t.usage.hit + t.usage.miss} in (${t.usage.hit} cached) · ${t.usage.out} out · AI $${t.usage.usd.toFixed(4)}`).set({ ms: performance.now() - t.t0 });
    trace("done");
    releaseFixes();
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
  mon("err", "interrupted", `after ${t.usage.steps} requests · $${t.usage.usd.toFixed(4)}`).set({ ms: performance.now() - t.t0 });
  releaseFixes();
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
loadInk();
