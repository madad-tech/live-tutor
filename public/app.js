// Live Tutor — browser side.
// The AI talks (its text is spoken) and draws by writing HTML "papers" with tools,
// like a coding agent: write_file, read_file, edit_file, view_file. The tools run here,
// in the browser, and you watch each paper being written live.
import { paperPicture, runTool, listFiles, getFile, getActive, setActive, onPapersChange, paperDoc, partialJsonString, filledSpot, countMatches, forgetReads, exportPapers, importPapers, paperImage, emptySpots, setBoardCapture, usesMath, mathLoaded, loadMath, getBoardSize, setBoardSize, paperSize, setToldSize, getWriteSize, paperView, checkPaper, setDeferMinor, setImageFetcher } from "./papers.js";
import { openFile, openWebPage, describe, openPage, ensurePage, isAttached, pagePath, forgetAttachments } from "./attach.js";
import { createCharacter, checkPlan, checkDraws } from "./character.js";
import { createEar, withoutEcho } from "./listen.js";

const $ = (id) => document.getElementById(id);
const avatarBox = $("avatarBox");
const statusEl = $("status");
const logEl = $("log");
const textEl = $("text");
const micBtn = $("mic");
const voiceOut = $("voiceOut");
const bargeIn = $("bargeIn");
const frames = [$("frameA"), $("frameB")];
const paperEmpty = $("paperEmpty");
const tabsEl = $("tabs");
const activityEl = $("activity");

const MAX_STEPS = 20; // tool rounds per reply
const WRAP_UP_AT = 12; // after this many, the AI is asked to finish
const CLOSING_STEPS = 3; // requests allowed for fixes once the explanation was said to the end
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
  statusEl.textContent = label ?? { idle: "Ready", listening: "Listening…", thinking: "Thinking…", speaking: "Talking…" }[state];
}
// One plain word for what the tutor is doing (never a file name, tool or edit detail).
function statusWord(activity) {
  const a = String(activity ?? "");
  if (/^(Drawing|Editing)/.test(a)) return "Drawing…";
  if (/^Searching|^Reading a web/.test(a)) return "Searching…";
  if (/^(Reading|Looking)/.test(a)) return "Looking…";
  if (/^Explaining/.test(a)) return "Talking…";
  return "Thinking…";
}
function updateStatus() {
  character.mood(chMood());
  activityEl.textContent = ""; // the status says it in one word; no file names or tool details
  if (paused) return setState("idle", "Paused");
  if (replay) return setState("speaking", "Replaying…");
  if (speaking || (speechBusy && !turn?.activity)) return setState("speaking");
  if (!turn) return setState(micOn ? "listening" : "idle");
  setState("thinking", statusWord(turn.activity));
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
  if (t) t.usage.usd += usd;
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
  return; // costs are not shown in the app (the admin page has them)
  const input = s.hit + s.miss;
  addMsg("cost", `${s.steps} step${s.steps > 1 ? "s" : ""} · ${fmtTok(input)} in (${fmtTok(s.hit)} cached) · ${fmtTok(s.out)} out · ${fmtUsd(s.usd)}`);
}
// A small in-page confirm (the browser's confirm() looks dated and blocks test tools). Resolves true/false.
function askSure(text, yes = "OK") {
  return new Promise((done) => {
    const box = document.createElement("div");
    box.className = "lt-confirm";
    box.innerHTML = `<div role="alertdialog" aria-modal="true"><p></p><div><button type="button" data-no>Cancel</button><button type="button" data-yes></button></div></div>`;
    box.querySelector("p").textContent = text;
    box.querySelector("[data-yes]").textContent = yes;
    const end = (v) => { box.remove(); document.removeEventListener("keydown", key, true); done(v); };
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); end(false); } else if (e.key === "Enter") { e.preventDefault(); end(true); } };
    box.addEventListener("click", (e) => { if (e.target === box || e.target.matches("[data-no]")) end(false); else if (e.target.matches("[data-yes]")) end(true); });
    document.addEventListener("keydown", key, true);
    document.body.append(box);
    box.querySelector("[data-yes]").focus();
  });
}
costTotalEl.addEventListener("click", async () => {
  if (!(await askSure("Reset the total cost to zero?", "Reset"))) return;
  costTotal = { usd: 0, tokens: 0, voice: 0 };
  saveCost();
});
renderCostTotal();

// ---- talking to the server ----
// Each conversation has an id, so the admin page can group its steps.
let lessonId = crypto.randomUUID();
// /app?guest=1: the trial on the landing page (no sign-in). embed=1: shown inside the landing page.
const PARAMS = new URLSearchParams(location.search);
const GUEST = PARAMS.has("guest"), EMBED = PARAMS.has("embed");
// Requests carry the session cookie (sign-in). Not signed in: go to the sign-in page and come back.
async function api(url, body, signal) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, session: lessonId }),
    signal,
  });
  if (res.status === 401) {
    if (GUEST) showLimit({ plan: "guest", upgrade: "/login?next=/app", message: "Sign in with Google, it's free, to keep going." });
    else location.href = "/login?next=" + encodeURIComponent(location.pathname);
  }
  return res;
}
// Check the sign-in once at load, before the student types anything. meReady gives the user (or null);
// the same answer shows what is left of the allowance.
const meReady = fetch("/api/me").then(async (r) => {
  if (r.status === 401) { if (!GUEST) location.href = "/login?next=" + encodeURIComponent(location.pathname); return null; }
  const j = await r.json().catch(() => null);
  if (GUEST) { location.replace("/app" + location.search.replace(/[?&](guest|embed)(=[^&]*)?/g, "").replace(/^&/, "?")); return null; } // signed in: the real app
  showAccount(j);
  return j?.user ?? null;
}).catch(() => null);

// ---------- guest trial (/app?guest=1, embedded in the landing page) ----------
// Visitors try the tutor without signing in: a few questions per page load (the server counts them;
// a reload starts a new trial). No saving, browser voice only, no lesson list.
let guestTrial = null;
function startGuest() {
  return (guestTrial ??= fetch("/api/guest", { method: "POST" }).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { showLimit({ plan: "guest", upgrade: "/login?next=/app", message: j.error || "The free trial isn't available right now. Sign in with Google, it's free." }); return false; }
    showGuestLeft(j.percentLeft ?? 100);
    return true;
  }).catch(() => false));
}
// What is left of the limit, in percent (users never see money or credits; the admin sets the limits
// in US$). Shown as a small ring in the panel's corner: green, red below 20%.
function setMeter(pct, label) {
  const box = document.getElementById("credits");
  if (!box || pct == null || Number.isNaN(pct)) return;
  pct = Math.max(0, Math.min(100, Math.round(pct)));
  box.hidden = false;
  box.style.setProperty("--left", String(100 - pct));
  box.classList.toggle("low", pct < 20);
  box.classList.toggle("empty", pct <= 0);
  box.querySelector(".crPop").textContent = pct + "%";
  box.setAttribute("aria-label", `${pct}% ${label}`);
}
// The percentage shows only while the cursor is on the ring (CSS); on a touch screen a tap shows and hides it.
document.addEventListener("pointerdown", (e) => {
  const c = document.getElementById("credits");
  c?.classList.toggle("open", e.pointerType === "touch" && c.contains(e.target) && !c.classList.contains("open"));
});
function showGuestLeft(pct) {
  if (pct == null || Number.isNaN(pct)) return;
  setMeter(pct, pct > 0 ? "of your free lesson left" : "free lesson used · sign in (free) to keep going");
}
// After each request the server says what share was left before it.
function showLeftPct(pct) {
  if (GUEST) return showGuestLeft(pct);
  if (account?.usage) showAccount({ ...account, usage: { ...account.usage, percentLeft: pct } });
}
if (GUEST) {
  document.body.classList.add("guest");
  showGuestLeft(100);
  for (const id of ["newLesson", "lessonsBtn"]) { const el = document.getElementById(id); if (el) el.hidden = true; } // other code still wires them
}
if (EMBED) document.body.classList.add("embed");
// The landing page asks its example questions through this.
window.ltAsk = (q) => { if (typeof q === "string" && q.trim()) send(q.trim().slice(0, 4000)); };
// The landing page's "Explain this contract": a made-up contract is attached and the question sent.
window.ltAskSample = async (q) => {
  try {
    const r = await fetch("/assets/sample-contract.pdf");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    addFiles([new File([await r.blob()], "Sample contract.pdf", { type: "application/pdf" })]);
  } catch (e) {
    console.warn("sample contract:", e);
    return addMsg("tutor note", "The sample contract didn't load. Add your own with the paper clip.");
  }
  addMsg("tutor note", "This is a made-up sample. To ask about your own contract, add it with the paper clip.");
  send(String(q).slice(0, 500));
};
window.ltStop = () => interrupt(); // "Back to the page" on the landing page

// ---------- plan and allowance (usage line, limit banner, paid voices) ----------
let account = null; // { user, plan, usage } from /api/me
function showAccount(j) {
  if (!j?.usage) return;
  account = j;
  document.body.classList.toggle("admin", !!j.admin); // costs, tokens and the agent monitor: admins only
  const u = j.usage;
  if (u.percentLeft != null) {
    const when = u.period === "month" ? "this month" : "today";
    const label = u.busy ? "lessons are full today" : u.percentLeft <= 0 ? `limit reached · resets ${u.period === "month" ? "next month" : "tomorrow"}` : `left ${when}`;
    setMeter(u.busy ? 0 : u.percentLeft, label);
  }
  // Natural voices are paid: shown as "(Plus)" and disabled on the free plan.
  const paidVoices = j.plan?.voices === "all";
  for (const o of document.querySelectorAll("#voice option")) {
    if (o.value === "browser") continue;
    o.dataset.label ??= o.textContent;
    o.disabled = !paidVoices;
    o.textContent = paidVoices ? o.dataset.label : `${o.dataset.label} (Plus)`;
  }
  const vs = document.getElementById("voice");
  if (!paidVoices && vs.value !== "browser") { vs.value = "browser"; vs.dispatchEvent(new Event("change")); }
  if (!u.busy && u.percentLeft > 0) hideLimit();
}
const refreshUsage = () => fetch("/api/me").then((r) => (r.ok ? r.json() : null)).then(showAccount, () => {});
function showLimit(limit) {
  const b = document.getElementById("limitBanner");
  if (!b) return;
  b.querySelector(".msg").textContent = limit.message || "You've used your lessons for now.";
  const a = b.querySelector("a");
  a.hidden = !limit.upgrade;
  a.href = limit.upgrade || "#";
  a.textContent = limit.plan === "guest" ? "Sign in free" : limit.plan === "free" ? "Upgrade" : "See plans";
  a.target = EMBED ? "_top" : "";
  b.hidden = false;
  if (limit.plan === "guest") { showGuestLeft(limit.percentLeft); return; }
  if (account) showAccount({ ...account, usage: limit });
}
function hideLimit() { const b = document.getElementById("limitBanner"); if (b) b.hidden = true; }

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
localStorage.removeItem("lt-monitor"); // the agent monitor is gone from the app (the admin page shows every step)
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
  if (name === "direct") return { sum: `${a.path ?? ""} — “${a.direction ?? ""}”`, detail: JSON.stringify(a, null, 2) };
  if (name === "point") return { sum: `${a.effect ?? ""} ${a.selector ?? JSON.stringify(a.region ?? "")}${a.final ? " · final" : ""} — “${a.say ?? ""}”`, detail: JSON.stringify(a, null, 2) };
  if (name === "write_file") return { sum: `${a.path} · ${String(a.content ?? "").split("\n").length} lines`, detail: a.content ?? "" };
  if (name === "edit_file") return { sum: `${a.path} · “${String(a.old_string ?? "").slice(0, 50)}”`, detail: `[replace]\n${a.old_string}\n[with]\n${a.new_string}` };
  if (name === "web_search") return { sum: `“${a.query ?? ""}”${a.images ? " + images" : ""}`, detail: JSON.stringify(a, null, 2) };
  if (name === "read_page") return { sum: `${a.url ?? ""}${a.question ? ` — “${a.question}”` : ""}`, detail: JSON.stringify(a, null, 2) };
  return { sum: a.path ?? raw.slice(0, 80), detail: JSON.stringify(a, null, 2) };
};
function monSummary(cost) {
  $("monSum").textContent = cost;
}

function addMsg(cls, text = "") {
  const el = document.createElement("div");
  el.className = "msg " + cls;
  el.textContent = text;
  if (cls === "sources") linkSources(el, text);
  logEl.append(el);
  logEl.scrollTop = logEl.scrollHeight;
  return el;
}

// The web pages the tutor used, under its reply: "Sources: Title (https://…) · Title (https://…)".
// The text is what is saved with the lesson; the links are made again when it loads.
function linkSources(el, text) {
  el.textContent = "";
  el.dataset.text = text; // saved with the lesson, links included
  const re = /(.*?) \((https?:\/\/[^\s)]+)\)(?: · |$)/g;
  const head = /^Sources: /.exec(text);
  el.append(head ? "Sources: " : "");
  let m, i = 0;
  re.lastIndex = head ? head[0].length : 0;
  while ((m = re.exec(text)) && m[0]) {
    const a = document.createElement("a");
    a.href = m[2];
    a.textContent = m[1] || new URL(m[2]).hostname;
    a.title = m[2];
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    i++;
    el.append(a);
  }
}
function showSources(t) {
  if (!t.sources?.length || t.sourcesShown) return;
  t.sourcesShown = true;
  addMsg("sources", "Sources: " + t.sources.slice(0, 6).map((r) => `${String(r.title || "").replace(/[()]/g, "").slice(0, 70)} (${r.url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\s/g, "%20")})`).join(" · "));
}

// ---------- the paper on the board ----------
let front = 0; // which of the two frames is visible
let shownKey = null; // what the visible frame shows
let shownSize = null; // the board size of the paper in the visible frame
let loading = false;
let queued = null;

// Show a paper. The next frame loads in the background and swaps in when ready, so live
// updates don't flash. While a paper is still being written its scripts stay off.
// size: the board size the paper was made for (a live write is for the board as it is now).
function showPaper(content, { live = false, size = live ? getWriteSize() : paperSize(boardPath) } = {}) {
  if (content) character.setPage(live && liveWrite ? liveWrite.path : boardPath); // each page may have its own character
  if (!content) {
    frames.forEach((f) => f.classList.remove("show"));
    paperEmpty.hidden = false;
    shownKey = null;
    return;
  }
  const key = (live ? "live:" : "final:") + content;
  const sameSize = shownSize?.w === size.w && shownSize?.h === size.h;
  if (key === shownKey && sameSize) return;
  if (loading) return void (queued = { content, live, size });
  // A new stage that only fills an empty spot is added to the running page: no reload, so
  // animations keep going and what the student moved or typed stays.
  // (Not when the new stage is the first to use LT.math: the running page was loaded without KaTeX.)
  const spot = !live && sameSize && shownKey?.startsWith("final:") && !(usesMath(content) && !usesMath(shownKey.slice(6))) ? filledSpot(shownKey.slice(6), content) : null;
  if (spot) return void patchPaper(content, key, spot);
  loadFrame(content, live, key, size);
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
    if (!ok) return loadFrame(content, false, key, shownSize); // couldn't patch: reload as before
    shownKey = key;
    trace("board", { live: false, patch: true });
    refreshBoxes();
    frameReady();
  };
  const timer = setTimeout(() => done(false), 1500);
  const onMsg = (e) => { if (e.source === win && e.data?.type === "lt-result" && e.data.id === id) done(e.data.ok); };
  addEventListener("message", onMsg);
  win.postMessage({ type: "lt-patch", id, target: spot.target, html: spot.html }, "*");
}

function loadFrame(content, live, key, size) {
  loading = true;
  const back = frames[1 - front];
  back.setAttribute("sandbox", live ? "" : "allow-scripts");
  fitFrame(back, size);
  back.onload = () => {
    back.onload = null;
    back.classList.add("show");
    frames[front].classList.remove("show");
    front = 1 - front;
    shownKey = key;
    shownSize = size;
    fitStage();
    trace("board", { live });
    paperEmpty.hidden = true;
    if (!live) refreshBoxes();
    frameReady();
  };
  back.srcdoc = paperDoc(content, { live, size });
  // A maths paper shown before KaTeX arrived has plain-text maths: show it again once it's here.
  if (!live && usesMath(content) && !mathLoaded()) loadMath().then((k) => { if (k && shownKey === key) loadFrame(content, live, key, size); });
}

// ---------- the board size ----------
// The board takes the shape of the space it has on the student's screen. A paper is laid out at the
// board size it was written for (what the AI sees with view_file) and scaled to fit. When the
// screen turns or the window is resized, papers keep their size (scaled as needed) and new papers
// use the new one. The AI is told the size in the conversation (boardNote), not in the system
// prompt, which stays the same for everyone so DeepSeek's cache keeps working.
const paperArea = $("paperArea");
// Board pixels with the same shape as the space: 1000 wide on a wide screen, 600 wide upright.
function pickBoardSize(w, h) {
  const a = Math.min(3, Math.max(0.5, w / h)), r50 = (v) => Math.round(v / 50) * 50;
  return a >= 1 ? { w: 1000, h: Math.min(1000, Math.max(350, r50(1000 / a))) } : { w: 600, h: Math.min(1200, r50(600 / a)) };
}
function screenKind() {
  const short = Math.min(screen.width || innerWidth, screen.height || innerHeight);
  return short < 600 ? "phone" : matchMedia("(pointer: coarse)").matches && short < 1100 ? "tablet" : "computer";
}
const scaleOf = (size) => Math.min(paperArea.clientWidth / size.w, paperArea.clientHeight / size.h) || 1;
function fitFrame(f, size) {
  if (size) f.dataset.size = size.w + "x" + size.h;
  const [W, H] = (f.dataset.size || "1000x600").split("x").map(Number);
  const w = paperArea.clientWidth, h = paperArea.clientHeight, s = Math.min(w / W, h / H) || 1;
  f.style.width = W + "px";
  f.style.height = H + "px";
  f.style.setProperty("--s", s);
  f.style.setProperty("--x", (w - W * s) / 2 + "px");
  f.style.setProperty("--y", (h - H * s) / 2 + "px");
}
// The board size changes only when the shape of the space really changes (the screen turned, the window
// was resized a lot), not when the subtitle under the board grows a line or a scrollbar comes and goes.
let measured = false;
new ResizeObserver(() => {
  const w = paperArea.clientWidth, h = paperArea.clientHeight, cur = getBoardSize();
  if (w > 50 && h > 50 && !(measured && Math.abs(Math.log((w / h) / (cur.w / cur.h))) < 0.12)) {
    setBoardSize(pickBoardSize(w, h));
    measured = true;
  }
  frames.forEach((f) => fitFrame(f));
  fitStage();
}).observe(paperArea);
// The character's layer covers the paper shown, in the same board units.
function fitStage() {
  const size = shownSize ?? getBoardSize();
  fitFrame($("stage"), size);
  character.setBoard(size);
  character.setScreenScale(scaleOf(size));
}
// "[Board size: 600 x 900, phone, upright; text at least 26px]": the smallest text that shows at about
// 16 screen pixels (labels and other text should be bigger), in even numbers so small resizes don't change it.
function boardNote() {
  const z = getBoardSize(), s = scaleOf(z);
  const minText = Math.max(16, 2 * Math.ceil(8 / s));
  return `[Board size: ${z.w} x ${z.h}, ${screenKind()}, ${z.h > z.w ? "upright" : "landscape"}; text at least ${minText}px]`;
}
// The last board note in the conversation (compaction keeps user messages with text).
const lastBoardNote = () => {
  for (let i = history.length - 1; i >= 0; i--) {
    const c = history[i].role === "user" && typeof history[i].content === "string" ? history[i].content : "";
    const m = c.match(/\[Board size: [^\]]*\]/);
    if (m) return m[0];
  }
  return null;
};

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
    b.textContent = name.replace(/\.html?$/i, "") + (liveWrite?.path === name ? " •" : "");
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
    if (liveWrite && !replay && !boardBusy() && !fixingSince.has(liveWrite.path)) {
      showPaper(liveWrite.content, { live: true });
      character.writingAt(liveRegion(liveWrite.content));
      updateStatus();
    }
  }, 120);
}

// ---------- the character ----------
// A small figure on a layer above the board (public/character.js). Clicks pass through it. The
// choreographer (a second model, /api/choreo) draws it at the start of each lesson, draws new versions
// of it and objects for it when the tutor's directions need them, and plans its moves. On its own it
// thinks, listens, writes beside the part being drawn and goes to each point's target.
const character = (window.ltCharacter = createCharacter($("stage"))); // window.ltCharacter: for tests

// ---- the character's drawings ----
let castAbout = ""; // the lesson's first request: what the character was drawn for (kept for the cache)
let castTurn = null; // the reply the lesson's character was drawn with
const madeFor = new Map(); // character id -> what it was drawn for (the request, or its page's title)
const drawing = new Map(); // "character" / "<character id>:look:name" / "prop:name" / "page:path" -> promise, while being drawn
function drawCharacter(about) {
  if (character.hasBase() || drawing.has("character")) return drawing.get("character");
  castAbout = String(about ?? "").trim().slice(0, 300);
  castTurn = turn;
  return drawThing({ kind: "character", name: "base", what: "" });
}

// A new page may get its own character: the choreographer keeps the current one or draws a new one
// that suits the page (from its title, as soon as that is written). Not for the first page of the
// reply the lesson's character was just drawn for.
const pagesAsked = new Set();
const pageTitle = (content) => {
  const m = /<title>\s*([^<]{2,120}?)\s*<\/title>/i.exec(content) ?? /<h1\b[^>]*>([\s\S]{2,300}?)<\/h1>/i.exec(content);
  return m ? m[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 120) : null;
};
function pageCharacter(path, content, done = false) {
  if (!path || pagesAsked.has(path)) return;
  const title = pageTitle(content);
  if (!title && !done && content.length < 1500) return; // wait for the title
  pagesAsked.add(path);
  if (castTurn && castTurn === turn && pagesAsked.size === 1) return character.keepForPage(path, character.characterId());
  drawThing({ kind: "page", name: path, what: title || path.replace(/\.html?$/, "").replace(/[-_]/g, " ") });
}

function drawThing(d) {
  const id = d.kind === "look" ? character.characterId() : undefined; // a version is drawn from the character shown now
  const key = d.kind === "character" ? "character" : d.kind === "look" ? `${id}:look:${d.name}` : `${d.kind}:${d.name}`;
  if (drawing.has(key)) return drawing.get(key);
  const lesson = lessonId;
  const m = mon("tool", "draw", `⏳ ${d.kind === "character" ? "the character" : d.kind === "page" ? `new page ${d.name}: keep or change the character (“${d.what}”)` : `${d.name} (${d.kind === "look" ? "version" : "object"}): ${d.what}`}`);
  const job = (async () => {
    try {
      if (d.kind !== "character" && !character.hasBase()) await (drawing.get("character") ?? drawCharacter(castAbout));
      if (lessonId !== lesson) return false;
      const from = d.kind === "page" ? character.characterId() : id; // the character a page decision is about
      const base = d.kind === "character" ? null : character.baseSvg(from);
      if (d.kind !== "character" && !base) throw new Error("no character drawn yet");
      const res = await api("/api/choreo", { mode: "draw", kind: d.kind, name: d.name, what: d.what, about: castAbout, made: d.kind === "page" ? madeFor.get(from) ?? castAbout : undefined, base: base ?? undefined });
      const data = await res.json().catch(() => null);
      if (data?.cost) addCost(turn, data.cost);
      if (lessonId !== lesson) return false;
      if (d.kind === "page" && res.ok && data?.keep) {
        character.keepForPage(d.name, from);
        m.set({ cls: "tool ok", sum: `✓ ${d.name}: keeps the character · $${(data.cost ?? 0).toFixed(5)}`, ms: performance.now() - m.t });
        return true;
      }
      if (!res.ok || !data?.svg) throw new Error(data?.error ?? `server said ${res.status}`);
      const ok = d.kind === "prop" ? character.addProp(d.name, data.svg) : d.kind === "page" ? character.newForPage(d.name, data.svg) : character.addLook(d.name, data.svg, id);
      if (!ok) throw new Error("the drawing could not be used");
      if (d.kind === "page") madeFor.set(ok, d.what);
      m.set({ cls: "tool ok", sum: `✓ ${d.kind === "character" ? "the character" : d.kind === "page" ? `${d.name}: a new character` : d.name} · $${(data.cost ?? 0).toFixed(5)}`, ms: performance.now() - m.t, detail: data.svg });
      trace("draw", { kind: d.kind, name: d.name, ms: Math.round(performance.now() - m.t) });
      if (!turn) saveLesson();
      return true;
    } catch (e) {
      m.set({ cls: "tool bad", sum: `✗ ${e.message}`, ms: performance.now() - m.t });
      return false;
    } finally {
      drawing.delete(key);
    }
  })();
  drawing.set(key, job);
  return job;
}

function chMood() {
  if (paused) return "idle";
  if (liveWrite && !replay && !boardBusy()) return "writing";
  if (replay || speaking || speechBusy) return "speaking";
  if (turn) return "thinking";
  return micOn ? "listening" : "idle";
}

// The part of a page being written, from the layout plan the tutor puts at its top
// (<!-- layout: title 20,10 960x50 | drawing 20,70 600x510 | panel 640,70 340x510 -->): the region whose
// name was written last.
function liveRegion(content) {
  const m = /<!--\s*layout:([\s\S]*?)-->/i.exec(content);
  const regs = [];
  if (m) for (const r of m[1].matchAll(/([A-Za-z][\w -]*?)\s+(\d+)\s*,\s*(\d+)\s+(\d+)\s*[x×]\s*(\d+)/g)) regs.push({ name: r[1].trim().toLowerCase(), x: +r[2], y: +r[3], w: +r[4], h: +r[5] });
  if (!regs.length) return { x: 120, y: 90, w: 560, h: 420 };
  const body = content.slice(m.index + m[0].length).toLowerCase();
  let best = null, at = -1;
  for (const r of regs) {
    const i = body.lastIndexOf(r.name.split(/\s+/)[0]);
    if (i > at) { at = i; best = r; }
  }
  return best ?? regs.reduce((a, b) => (a.w * a.h >= b.w * b.h ? a : b));
}

// Where things are on the paper on the board, so the character stands beside them, not on them.
function refreshBoxes() {
  const win = frameWindow();
  if (!win) return;
  const id = "bx" + Math.random().toString(36).slice(2);
  const onMsg = (e) => {
    if (e.source !== win || e.data?.type !== "lt-result" || e.data.id !== id) return;
    removeEventListener("message", onMsg);
    character.setBoxes(e.data);
  };
  addEventListener("message", onMsg);
  setTimeout(() => removeEventListener("message", onMsg), 3000);
  setTimeout(() => win.postMessage({ type: "lt-boxes", id }, "*"), 300); // let the page's scripts draw first
}

// ---- stage directions → the choreographer ----
// The tutor's directions are grouped per stage with the sentences that follow them; each group is
// sent to /api/choreo once (at the next stage, the end of the step, or when the voice reaches it),
// and the plan's steps play with their sentences. A late or invalid plan: simple moves meanwhile.
let chOpen = null; // the group being collected
let chSeq = 0;

function directTool(t, args) {
  const { path, direction } = args ?? {};
  if (typeof direction !== "string" || !direction.trim()) return { text: "Error: direction is required: a short stage direction in plain words." };
  if (turn !== t) return { text: "Not run: the user interrupted." };
  const p = typeof path === "string" && getFile(path) != null ? path : (boardPath ?? getActive());
  if (!(chOpen && chOpen.t === t && chOpen.status === "open" && chOpen.path === p)) {
    chClose();
    chOpen = { id: ++chSeq, t, path: p, content: null, dirs: [], sentences: [], status: "open", steps: [] };
  }
  chOpen.dirs.push({ text: direction.trim().slice(0, 300), from: chOpen.sentences.length + 1 });
  return { text: "Queued.", ok: true };
}

// A spoken sentence joins the open group.
function chAttach(t, item) {
  const g = chOpen;
  if (!g || g.t !== t || g.status !== "open" || !item.text) return;
  g.content = item.point?.path === g.path ? item.point.content : getFile(g.path) ?? ""; // the page as its last sentence shows it (all drawn so far)
  item.ch = { g, k: g.sentences.push(item.text) };
  if (g.sentences.length >= 10) chSend(g);
}
// Sends the open group; one with no sentences yet stays open (the model may give a direction in one
// step and its sentences in the next, or after the next stage), unless the reply is over.
function chClose(final = false) {
  if (!chOpen || (!final && !chOpen.sentences.length)) return;
  const g = chOpen;
  chOpen = null;
  chSend(g);
}

async function chSend(g) {
  if (g.status !== "open") return;
  if (chOpen === g) chOpen = null;
  // Directions given after the last sentence go with the next sentences.
  const later = g.dirs.filter((d) => d.from > g.sentences.length);
  if (later.length && turn === g.t && !chOpen) chOpen = { id: ++chSeq, t: g.t, path: g.path, content: null, dirs: later.map((d) => ({ ...d, from: 1 })), sentences: [], status: "open", steps: [] };
  g.dirs = g.dirs.filter((d) => d.from <= g.sentences.length);
  if (!g.dirs.length) return void (g.status = "dead");
  g.status = "asking";
  const m = mon("tool", "choreo", `⏳ ${g.dirs.map((d) => `“${d.text}”`).join(" ")} · ${g.sentences.length} sentences`);
  try {
    const size = paperSize(g.path);
    const view = await paperView(g.content ?? getFile(g.path) ?? "", size).catch(() => null);
    if (g.status !== "asking") return;
    const res = await api("/api/choreo", {
      paper: g.path, board: size, image: view?.image, elements: view?.els ?? [], sentences: g.sentences, directions: g.dirs,
      pos: character.pos(), avoid: character.avoidArea(), props: character.propNames(), looks: character.lookNames(),
    });
    const data = await res.json().catch(() => null);
    if (data?.cost) addCost(turn === g.t ? g.t : null, data.cost);
    if (!res.ok || !data?.plan) throw new Error(data?.error ?? `server said ${res.status}`);
    g.steps = checkPlan(data.plan, g.sentences.length);
    // Versions and objects the plan uses that aren't drawn yet (it may forget to list one).
    const asks = checkDraws(data.plan);
    for (const s of g.steps) {
      if (s.as && !character.hasLook(s.as) && !asks.some((d) => d.name === s.as)) asks.push({ name: s.as, kind: "look", what: s.as });
      if (s.prop && !character.hasProp(s.prop) && !asks.some((d) => d.name === s.prop)) asks.push({ name: s.prop, kind: "prop", what: s.prop });
    }
    const drawn = asks.filter((d) => !(d.kind === "look" ? character.hasLook(d.name) : character.hasProp(d.name))).slice(0, 3);
    for (const d of drawn) drawThing(d);
    g.status = g.steps.length ? "ready" : "failed";
    m.set({ cls: "tool " + (g.steps.length ? "ok" : "bad"), sum: `${g.steps.length ? "✓" : "✗"} ${g.steps.length} steps${drawn.length ? ` · drawing ${drawn.map((d) => d.name).join(", ")}` : ""} · $${(data.cost ?? 0).toFixed(5)} · ${g.dirs.map((d) => `“${d.text}”`).join(" ")}`,
      ms: performance.now() - m.t, detail: `DIRECTIONS:\n${g.dirs.map((d) => `from ${d.from}: ${d.text}`).join("\n")}\n\nSENTENCES:\n${g.sentences.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nPLAN:\n${JSON.stringify(data.plan, null, 1)}` });
    trace("choreo", { ms: Math.round(performance.now() - m.t), steps: g.steps.length });
    // The plan came while its sentence plays: run what is left of it.
    const pl = g.playing;
    if (g.status === "ready" && pl && performance.now() - pl.t0 < pl.dur) character.sentence({ steps: g.steps.filter((s) => s.sentence === pl.k), dur: pl.dur, elapsed: performance.now() - pl.t0 });
  } catch (e) {
    g.status = "failed";
    m.set({ cls: "tool bad", sum: `✗ ${e.message}`, ms: performance.now() - m.t });
  }
}

// About how long a sentence takes to say.
const sentenceMs = (text) => Math.max(1200, text.length * (deepseekVoice() ? 62 : voiceOut.checked ? 66 / (bset.rate || 1) : 55));

// A sentence starts: the plan's steps for it, or the default move to what it points at.
function chSentence(item, box, { replaying = false } = {}) {
  const dur = item.buf ? item.buf.duration * 1000 : sentenceMs(item.text);
  const c = item.ch;
  let steps = [];
  if (c) {
    const g = c.g;
    if (!replaying) {
      if (g.status === "open") chSend(g);
      g.playing = { k: c.k, t0: performance.now(), dur };
    }
    if (g.status === "ready") steps = g.steps.filter((s) => s.sentence === c.k);
  }
  character.sentence({ steps, dur, pointBox: box });
}

// The mouth follows the voice: its loudness with the audio voices; with the browser's voice (no audio
// level) a simulated talking motion, nudged at each word.
let mouthKick = 0;
const level = new Uint8Array(512);
function audioLevel() {
  analyser.getByteTimeDomainData(level);
  let sum = 0;
  for (const v of level) sum += (v - 128) ** 2;
  return Math.sqrt(sum / level.length) / 128;
}
(function talkLoop(t) {
  const v = speaking && playingAudio ? Math.min(1, audioLevel() * 4.5) : speaking && !paused ? 0.15 + Math.abs(Math.sin(t / 70)) * 0.4 + Math.random() * 0.2 + mouthKick / 14 : 0;
  mouthKick *= 0.85;
  character.talk(v);
  requestAnimationFrame(talkLoop);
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
voiceSel.value = "browser"; // until /api/config says which voices are offered (below)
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
const voiceAhead = new Map(); // profile -> sentences fetched at once (1 when an engine allows only 2 requests at once)
let liveMic = false; // the mic goes through ElevenLabs or Google (the admin's choice), not the browser's recognition
// The voices the admin offers, by name (GET /api/config); guests get the device voice only.
fetch("/api/config").then((r) => r.ok && r.json()).then((cfg) => {
  liveMic = cfg?.listen === "live" && !GUEST; // visitors keep the browser's own recognition (free)
  if (!cfg?.voices) return;
  for (const v of cfg.voices) voiceAhead.set(v.id, v.ahead ?? 3);
  const saved = localStorage.getItem("lt-voice2");
  voiceSel.replaceChildren(...cfg.voices.map((v) => {
    const o = new Option(v.name, v.id);
    if (GUEST && v.id !== "browser") { o.disabled = true; o.textContent += " (sign in)"; }
    return o;
  }));
  const pick = GUEST ? "browser" : cfg.voices.some((v) => v.id === saved) ? saved : cfg.voices.some((v) => v.id === cfg.defaultVoice) ? cfg.defaultVoice : "browser";
  voiceSel.value = pick;
  showBRow();
}).catch(() => {});
// The ⚙ settings panel.
const settingsPanel = $("settingsPanel");
$("settingsBtn").addEventListener("click", (e) => { e.stopPropagation(); settingsPanel.hidden = !settingsPanel.hidden; });
$("settingsClose").addEventListener("click", () => (settingsPanel.hidden = true));
document.addEventListener("pointerdown", (e) => { if (!settingsPanel.hidden && !settingsPanel.contains(e.target) && e.target.id !== "settingsBtn") settingsPanel.hidden = true; });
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
    if (res.status === 501 || res.status === 402) noVoice.add(voiceSel.value); // 402: a paid voice, or the allowance is used up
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

const voiceText = (item) => (tagVoice() && item.say) || item.text;

function prefetchVoices() {
  if (!deepseekVoice()) return;
  // Eleven v3 allows only 2 requests at once on the free plan: one sentence ahead for those voices.
  for (const item of speechQueue.slice(0, voiceAhead.get(voiceSel.value) ?? 3)) {
    if (item.text && !item.audio) item.audio = fetchVoice(voiceText(item), speechAbort.signal);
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
    item.audio ??= fetchVoice(voiceText(item), speechAbort.signal); // kept for replay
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
  character.stop();
  setSubtitle("");
  if (wasReplay) showActive();
  updatePlayer();
}

// The words that carry meaning in a sentence, to tell when the tutor is about to say again what
// it said a moment ago (it did after fixing a page it had already explained).
const STOP_WORDS = new Set("a an the and or but so of to in on at by for with from into onto as is are was were be been being it its this that these those there here then than we you your our us they them their he she his her i me my will would can could do does did has have had just now let lets see look".split(" "));
const meaningWords = (s) => new Set((String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP_WORDS.has(w)));
// Words that make a sentence say something else even when the rest is the same ("ray two ...").
const CONTRAST_WORD = /^(\d+|[a-z]|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|million|billion|half|quarter|first|second|third|fourth|fifth|last|left|right|up|down|top|bottom|north|south|east|west|plus|minus|positive|negative|january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter)$/;
// The sentence of this reply that already says all of `text` (a short sentence) or most of it
// (8 words or more: 3/4), or null. "Drag C up" then "Drag C down" is not a repeat, nor "ray two"
// after "ray one". Checked on the sentences of about 60 recorded lessons: every one it caught was
// a real repeat.
function saidBefore(t, text) {
  const w = meaningWords(text);
  if (w.size < 3) return null;
  for (const old of t?.said ?? []) {
    let n = 0, contrast = false;
    for (const x of w) {
      if (old.words.has(x)) n++;
      else if (CONTRAST_WORD.test(x)) contrast = true;
    }
    if (!contrast && (w.size < 8 ? n === w.size : n / w.size >= 0.75)) return old.text;
  }
  return null;
}

// Voice tags ("[excited] You got it!"): ElevenLabs v3 and Qwen voices act them; they are removed from
// everything else (subtitles, chat, the other voices, repeat and echo checks).
const VOICE_TAG = /\[(excited|curious|warm|whispers|laughs|chuckles|thoughtful|encouraging|surprised|happy|playful|gentle|serious|sighs)\]\s*/gi;
const stripTags = (s) => String(s).replace(VOICE_TAG, "");
// Every voice but the device's gets the tags: the server removes them for an engine that would read them out.
const tagVoice = () => voiceSel.value !== "browser";
function showText(bubble) { const v = stripTags(bubble.textContent); if (v !== bubble.textContent) bubble.textContent = v; }

function sayLater(t, text, point = null) {
  const raw = text.replace(/[*_`#>]+/g, "").trim();
  text = stripTags(raw).trim();
  if (!text && !point) return;
  if (t && !point && saidBefore(t, text)) return; // said a moment ago: not again
  if (t?.closing && !point) return; // after the closing sentence: talk about fixes isn't for the student
  if (t && text) (t.said ??= []).push({ text, words: meaningWords(text) });
  const item = { text, point };
  if (raw !== text) item.say = raw; // with its voice tags, for the voices that act them
  chAttach(t, item);
  speechQueue.push(item);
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
      trace("item", { text: item.text.slice(0, 200) }); // what the student hears, for tests
      updatePlayer();
      const ctl = new AbortController();
      const stop = () => ctl.abort();
      signal.addEventListener("abort", stop, { once: true });
      currentLive = { item, ctl };
      pointing = !!item.point;
      // The sentence's audio first (usually fetched already): the subtitle, the point and the
      // character's move start with the voice, and the move lasts as long as the audio really does.
      if (item.text && (item.audio || deepseekVoice())) {
        item.audio ??= fetchVoice(voiceText(item), speechAbort.signal);
        item.buf = await item.audio;
      }
      if (!ctl.signal.aborted && !signal.aborted) {
        setSubtitle(item.text);
        const box = item.point ? await showPoint(item.point) : null;
        if (!ctl.signal.aborted && !signal.aborted) chSentence(item, box);
        updateStatus();
        if (!ctl.signal.aborted) await speak(item, ctl.signal, item.point ? Math.max(1800, item.text.length * 55) : 0);
      }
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
  return { path: boardPath, content: shownKey.slice(live ? 5 : 6), live, size: shownSize };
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
  $("pPlay").querySelector("use")?.setAttribute("href", paused ? "#i-play" : "#i-pause");
  $("pPlay").title = paused ? "Play" : "Pause";
  $("pPlay").title = paused ? "Play" : "Pause";
  $("pPlay").disabled = !n && !speechPending();
  $("pLive").hidden = !replay;
}
async function playScene(sc, signal) {
  const it = sc.item;
  setSubtitle(it.text, true);
  if (it.point) {
    pointing = true;
    const box = await showPoint(it.point);
    if (!signal.aborted) chSentence(it, box, { replaying: true });
  } else {
    clearPoint();
    if (sc.board?.content != null) {
      boardPath = sc.board.path;
      showPaper(sc.board.content, { live: sc.board.live, size: sc.board.size ?? paperSize(sc.board.path) });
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
  if (shownKey !== key) showPaper(pt.content, { size: pt.size });
  for (let i = 0; i < 60 && (loading || shownKey !== key); i++) await new Promise((r) => setTimeout(r, 50));
  // The helper answers with the box of what it points at, where the character goes.
  const win = frameWindow();
  if (!win) return null;
  const id = "p" + Math.random().toString(36).slice(2);
  return new Promise((resolve) => {
    const done = (v) => { clearTimeout(timer); removeEventListener("message", onMsg); resolve(v); };
    const timer = setTimeout(() => done(null), 500);
    const onMsg = (e) => { if (e.source === win && e.data?.type === "lt-result" && e.data.id === id) { if (e.data.boxes) character.setBoxes(e.data.boxes); done(e.data.box ?? null); } };
    addEventListener("message", onMsg);
    win.postMessage({ type: "lt-point", id, selector: pt.selector, region: pt.region, effect: pt.effect, label: pt.label }, "*");
  });
}
function clearPoint() {
  frameWindow()?.postMessage({ type: "lt-clear" }, "*");
}

// view_file looks at the board itself when that paper is on it, so the tutor sees what the student did.
setBoardCapture((path, content) => {
  if (boardPath !== path || shownKey !== "final:" + content || loading) return Promise.resolve(null);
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
// Interaction is off for now (owner's choice, 2026-12-22): papers are pictures to look at, the prompt asks
// for no controls, and anything the student does on a page is ignored. Set true to bring it back.
const INTERACTION = false;
const watchEl = $("watch");
watchEl.checked = INTERACTION && localStorage.getItem("lt-watch") !== "0";
if (!INTERACTION) watchEl.closest("label").style.display = "none";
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
  if (INTERACTION && e.data?.type === "lt-event" && e.source === frameWindow() && !loading) { onStudentEvent(e.data.event); if (e.data.event?.type === "drag") refreshBoxes(); }
  // The student is dragging or sliding there: the character keeps clear.
  if (e.data?.type === "lt-busy" && e.source === frameWindow() && Number.isFinite(e.data.x)) character.avoid(e.data.x, e.data.y);
  // A script error on the board (e.g. when the student used a slider): the tutor hears about it with the next
  // message, if the page is still the version that had it.
  if (e.data?.type === "lt-error" && e.source === frameWindow() && boardPath && !loading && shownKey?.startsWith("final:")) {
    const line = `- ${boardPath}: ${String(e.data.message).slice(0, 200)}`;
    if (boardErrors.length < 3 && !boardErrors.some((b) => b.line === line)) boardErrors.push({ line, path: boardPath, content: shownKey.slice(6) });
  }
});
// Errors from a version the AI has changed since are dropped: a half-done stage shown during a reply
// ("ax is not defined", fixed two requests later) was sent with the next message as if the page were
// still broken, and the tutor told the student it would "fix that little glitch".
const boardErrors = [];
const currentBoardErrors = () => boardErrors.splice(0).filter((b) => getFile(b.path) === b.content).map((b) => b.line);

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
  const errLines = currentBoardErrors();
  const errors = errLines.length ? `[Script errors on the board while the student used it (not their words). Answer the student first; fix these only if you go on using that page, quietly with small edits, and never mention them:]\n${errLines.join("\n")}` : "";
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
  // A page of a document comes to the board the first time it is pointed at.
  await ensurePage(path).catch(() => {});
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
  } else return { text: "Error: give a CSS selector, or a region {x, y, width, height} in the ${paperSize(path).w} x ${paperSize(path).h} page." };
  if (turn !== t) return { text: "Not run: the user interrupted." };
  const again = saidBefore(t, stripTags(say));
  if (again) return { text: `Not said: the student heard this a moment ago ("${again.slice(0, 90)}"). Never say the same thing twice: say only what's new, or nothing.`, ok: true };
  t.bubble ??= addMsg("tutor");
  t.bubble.textContent += (t.bubble.textContent ? " " : "") + say.trim();
  showText(t.bubble);
  logEl.scrollTop = logEl.scrollHeight;
  sayLater(t, say, { path, content: getFile(path), size: paperSize(path), effect, label: typeof label === "string" ? label.slice(0, 60) : undefined, ...target });
  t.pointed.add(path);
  t.untold.delete(path);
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
const ACTIVITY = { write_file: "Drawing", edit_file: "Editing", read_file: "Reading", view_file: "Looking at", point: "Explaining", direct: "Directing", web_search: "Searching the web", open_page: "Reading", read_page: "Reading a web page" };

const SILENT = "[silent]";

// The AI model is the admin's choice (admin page). Tests and admins may set "lt-model" ("model" or
// "model:effort") in this browser; the server ignores it for everyone else.
const modelChoice = () => { const v = localStorage.getItem("lt-model"); if (!v) return {}; const [model, effort = "off"] = v.split(":"); return { model, effort }; };

async function streamStep(t) {
  const msg = { content: "", tool_calls: [], finish: null };
  t.partial = msg;
  const res = await api("/api/chat", { messages: history, ...modelChoice() }, t.controller.signal);
  const left = res.headers.get("x-left-pct");
  if (left) showLeftPct(+left);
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
      if (chunk.lt?.limit) { showLimit(chunk.lt.limit); msg.refused = true; } // allowance used up: the server refused this question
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
        // Its answer to the second look isn't for the student.
        if (fresh && !t.looks && (fresh.trim() || t.bubble)) {
          t.bubble ??= addMsg("tutor");
          if (msg.content.length === fresh.length && t.bubble.textContent) t.bubble.textContent += " ";
          t.bubble.textContent += fresh;
          showText(t.bubble);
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
        if (tc.extra_content) call.extra_content = tc.extra_content; // Gemini's thought signature, sent back with the call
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
            if (getFile(path) == null) pageCharacter(path, content);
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
    showText(t.bubble);
    feedSpeech(t, rest);
  }
  clearTimeout(watchdog);
  // The connection broke: the stream ended without the model saying it was done. Same as going silent.
  if (!msg.finish && !msg.refused) msg.stalled = true;
  feedSpeech(t, "", true);
  msg.tool_calls = msg.tool_calls.filter((c) => c && c.function.name);
  // DeepSeek stopped sending: keep what came, without the call that was cut off.
  if (msg.stalled) msg.tool_calls = msg.tool_calls.filter((c) => { try { JSON.parse(c.function.arguments); return true; } catch { return false; } });
  msg.tool_calls.forEach((c, i) => (c.id ||= `call_${Date.now()}_${i}`));
  msg.tool_calls.forEach((c) => dispatch(t, c));
  await t.exec;
  if (turn === t) chClose(); // this step's sentences are all queued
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
  if (name === "web_search" && args?.query) t.activity = `${ACTIVITY[name]}: ${String(args.query).slice(0, 60)}`;
  updateStatus();
  if (name === "write_file" && liveWrite?.path === args?.path) liveWrite = null;
  if (name === "write_file" && typeof args?.path === "string" && getFile(args.path) == null) pageCharacter(args.path, String(args.content ?? ""), true);
  if (name === "point" && args?.final === true) call.final = true;
  if ((name === "write_file" || name === "edit_file") && args?.path) t.touched.add(args.path);
  const page = (name === "write_file" || name === "edit_file") && typeof args?.path === "string" ? args.path : null;
  if (page) { checking.add(page); chClose(); } // a new stage: the directions so far go to the choreographer
  const m = mon("tool", name, "", "").set({ ...monArgs(name, args, call.function.arguments || ""), sum: "⏳ " + monArgs(name, args, call.function.arguments || "").sum });
  call.result = !args
    ? { text: "Error: the tool arguments were not valid JSON (the output may have been cut off). Try again; split very large drawings into a smaller write_file plus edit_file calls." }
    : t.looks && name === "write_file" && getFile(args.path) == null
      ? { text: "Error: no new pages now. Fix the page you were told about, or answer only: OK" }
    : (name === "write_file" || name === "edit_file") && isAttached(args.path)
      ? { text: `Error: ${args.path} is what the user showed you: it stays as it is. Point at it, or make a new paper under another name.` }
    : name === "open_page"
      ? await openPage(args).catch((e) => ({ text: `Error: that page could not be read (${e.message}).` }))
    : name === "point"
      ? await pointTool(t, args)
      : name === "direct"
        ? directTool(t, args)
        : name === "view_file"
          ? await viewTool(t, args)
          : name === "web_search" || name === "read_page"
            ? await webTool(t, name, args)
            : await runTool(name, args);
  {
    const r = call.result?.text ?? "";
    const bad = /^(Error|Not run|Problem)|\n(Layout problems|The page has errors)/.test(r);
    const a = monArgs(name, args, call.function.arguments || "");
    m.set({ cls: "tool " + (bad ? "bad" : "ok"), sum: (bad ? "✗ " : "✓ ") + a.sum, ms: performance.now() - m.t,
      detail: (r ? `RESULT:\n${r}${call.result?.image ? "\n(+ screenshot sent as an image)" : ""}\n\n` : "") + "ARGUMENTS:\n" + a.detail });
  }
  // A part was added to the page (a repair changes a few characters): it has to be explained.
  if (page && /^(Wrote|Edited) /.test(call.result?.text ?? "") && (args.content ?? args.new_string ?? "").length > (args.old_string ?? "").length + 250) t.untold.add(page);
  // The latest check of each page: a reply doesn't end on a page with a script error.
  if ((page || name === "view_file") && typeof args?.path === "string" && call.result?.text) {
    const m = /\nThe page has errors when it runs:\n((?:- .*(?:\n|$))+)/.exec(call.result.text);
    t.errs.set(args.path, m ? m[1].trim().split("\n").slice(0, 3).join(" ") : "");
    if (page && t.errNagged) t.errFixTried = true;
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
    if (fixingFrom.has(page) && call.result.ok && content !== fixingFrom.get(page)) {
      for (const item of speechQueue) if (item.point?.path === page) item.point.content = content;
      fixingFrom.set(page, content);
    }
    if (turn === t) showActive();
  }
}

// view_file is for when the student asks for a check or says something is wrong (look, fix, look
// again: two rounds). Otherwise once per reply at most, and not when reacting to what the student did
// on the board: the model used it by habit (34 times in 31 replies), each one a silent second or two.
const CHECK_ASKED = /\b(check|verify|look at (it|this|that|the)|take a look|wrong|broken|fix|bug|error|glitch|overlap|cut off|missing|weird|ugly|messy|unreadable)|doesn'?t (work|show|move|look)|isn'?t (working|right|showing|moving)|not (working|right|showing|moving)|can'?t (see|read)|v[ée]rifi|regarde|faux|marche pas|fonctionne pas|corrig|bizarre|erreur|probl[èe]me|cass[ée]|chevauch|manque|s'affiche pas|bouge pas|illisible|revisa|no funciona|est[áa] mal/i;
async function viewTool(t, args) {
  const limit = t.checkAsked ? 4 : t.auto ? 0 : 1;
  // Not on a page it hasn't explained yet (unless asked): looking right after writing was a habit that
  // kept the student waiting (moon phases: view, then a full rewrite, 12 s of silence).
  const early = !t.checkAsked && typeof args?.path === "string" && !t.pointed.has(args.path);
  if ((t.views < limit && !early) || typeof args?.path !== "string" || getFile(args.path) == null) {
    t.views++;
    return runTool("view_file", args);
  }
  const found = await checkPaper(args.path);
  return { text: `Not shown: no screenshot is needed here (view_file is for when the student asks you to check something or says it looks wrong). The automatic check of ${args.path} finds ${found ? "these problems:\n" + found : "no script errors and no layout problems"}. Carry on.`, ok: !found };
}

// web_search and read_page run on the server (/api/search: the key stays there). The links found are
// shown under the reply as its sources; each search's cost is added to the reply's.
async function webTool(t, name, args) {
  const body = name === "web_search" ? { tool: name, query: args.query, images: args.images === true } : { tool: name, url: args.url, question: args.question };
  let res, data;
  try {
    res = await api("/api/search", body, t.controller.signal);
    data = await res.json().catch(() => ({}));
  } catch (e) {
    if (t.controller.signal.aborted) return { text: "Not run: the user interrupted." };
    return { text: "Error: the search service could not be reached. Answer from what you know, and say you couldn't check." };
  }
  if (!res.ok) return { text: `Error: ${data.error ?? `the search failed (${res.status})`}. Answer from what you know, and say you couldn't check.` };
  if (data.cost) addCost(t, data.cost);
  t.sources ??= [];
  const add = (r) => { if (r.url && !t.sources.some((x) => x.url === r.url)) t.sources.push(r); };
  if (name === "read_page") {
    const known = t.sources.findIndex((x) => x.url === args.url);
    const r = known >= 0 ? t.sources.splice(known, 1)[0] : { title: "", url: data.url || args.url };
    t.sources.unshift(r); // pages it read come first
    return { text: `Page ${data.url || args.url}${args.question ? ` (parts about "${args.question}")` : ""}:\n${data.text || "(no text found on this page)"}` };
  }
  const results = data.results ?? [];
  results.slice(0, 3).forEach(add);
  const lines = results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.text}`);
  const pics = (data.images ?? []).map((im) => `- ${im.url}${im.about ? ` — ${im.about}` : ""}`);
  return { text: `Search results for "${args.query}"${data.mock ? " (TEST MODE: not real results)" : ""}:\n${lines.join("\n") || "(no results)"}${pics.length ? `\nPictures (put the exact link in <img src> to show one on a paper):\n${pics.join("\n")}` : ""}` };
}
setImageFetcher(async (url) => {
  const res = await api("/api/search", { tool: "image", url });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `could not be loaded (${res.status})`);
  return res.blob();
});

const cleanCall = (c) => ({ id: c.id, type: "function", function: { name: c.function.name, arguments: c.function.arguments }, ...(c.extra_content ? { extra_content: c.extra_content } : {}) });

// Keep only the latest renders in the conversation, so requests stay small.
function pruneImages() {
  let seen = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.attached || !Array.isArray(m.content) || !m.content.some((p) => p.type === "image_url")) continue;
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
    if (m.attached) continue; // what the user showed: they may ask more about it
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

// ---------- saving the lesson (this browser, per user; and the account: see "lessons on the account") ----------
// The lesson as saved and restored: conversation, papers with their sizes, character, chat log.
function lessonData() {
  compactHistory();
  const log = [...logEl.children].filter((e) => !e.classList.contains("interim")).map((e) => [e.className.replace(/^msg ?/, ""), e.dataset.text ?? e.textContent]);
  // Pictures and documents the user showed are theirs: only that something was shown is saved.
  const kept = history.map((m) => (m.attached ? { role: "user", content: `[The user showed ${m.attached.map((n) => `"${String(n).replace(/[[\]"]/g, "")}"`).join(", ")} here. It wasn't saved with the lesson: ask them to show it again if you need to see it.]` } : m));
  return { id: lessonId, history: kept, papers: exportPapers(), log, cast: { ...character.exportCast(), about: castAbout } };
}
function saveLesson() {
  if (GUEST) return; // a guest trial is not kept: a reload starts over
  const data = lessonData();
  try {
    localStorage.setItem(localLessonKey(), JSON.stringify(data));
  } catch (e) {
    console.warn("Could not save the lesson:", e);
  }
  scheduleAccountSave();
}

const GREETING = "Hi! Ask me anything — talk with the mic or type. I'll explain and draw on the board while you watch. Interrupt me whenever you like.";
// Puts a saved lesson on the board, after a reload or when opened from My lessons (after clearLesson).
function restoreLesson(saved) {
  if (!saved?.history?.length) {
    if (saved?.papers?.files?.length) { if (saved.id) lessonId = saved.id; importPapers(saved.papers); }
    return addMsg("tutor", GREETING);
  }
  if (saved.id) lessonId = saved.id;
  history.push(...saved.history);
  compactHistory(); // also converts lessons saved in the older format
  for (const [cls, text] of saved.log ?? []) if (cls !== "cost") addMsg(cls, cls === "tutor" && /^Hi! Ask me anything/.test(text) ? GREETING : text);
  importPapers(saved.papers);
  character.importCast(saved.cast);
  castAbout = saved.cast?.about ?? "";
}

// Empties the board and the conversation and gives the next lesson a new id.
function clearLesson() {
  interrupt();
  history.length = 0;
  scenes.length = 0;
  cursor = -1;
  updatePlayer();
  lessonId = crypto.randomUUID();
  importPapers({ files: [] });
  forgetAttachments();
  character.importCast({});
  castAbout = "";
  castTurn = null;
  madeFor.clear();
  drawing.clear();
  pagesAsked.clear();
  studentEvents.length = 0;
  autoStreak = 0;
  logEl.replaceChildren();
}

// + and the name in the corner lead to the home page: this lesson is saved and becomes a card there.
// (Not the browser's Back: each paper loaded in the board's frames adds a history entry, so Back steps through those.)
$("newLesson").addEventListener("click", () => goHome());
$("goHome").addEventListener("click", () => { if (!GUEST) goHome(); });

// ---------- home: the first page (a big text box, and the lessons saved to the account) ----------
// The text box is the composer itself, moved into the home page and back, so the mic, pictures, PDFs and
// settings work the same in both places. The board stays laid out underneath, so its size is known.
const atHome = () => document.body.classList.contains("atHome");
const homeNote = (text) => { $("homeNote").textContent = text; };
const COMPOSER_HINT = textEl.placeholder;
function showHome() {
  document.body.classList.add("atHome");
  document.querySelector("main").inert = true;
  homeNote("");
  $("homeBox").append($("composer"));
  textEl.placeholder = "Ask anything, or paste a picture or a link…";
  $("home").scrollTop = 0;
  if (matchMedia("(pointer: fine)").matches) textEl.focus(); // on a phone it would open the keyboard
}
function leaveHome() {
  if (!atHome()) return;
  document.body.classList.remove("atHome");
  document.querySelector("main").inert = false;
  $("side").append($("composer"));
  textEl.placeholder = COMPOSER_HINT;
  if (matchMedia("(pointer: fine)").matches) textEl.focus();
}
async function goHome() {
  if (atHome()) return;
  const saved = endLesson(); // takes what it saves now; the notes about the student are updated after
  clearLesson();
  addMsg("tutor", GREETING);
  localStorage.removeItem(localLessonKey());
  showHome();
  renderHome();
  await saved;
  await saving;
  if (atHome()) renderHome(); // now with this lesson and its picture
}

let homeRound = 0;
async function renderHome() {
  if (!uid) return;
  const round = ++homeRound;
  let lessons;
  try { lessons = await accountLessons(); } catch (e) { if (round === homeRound) homeNote("Couldn't load your lessons: " + e.message); return; }
  if (round !== homeRound) return;
  $("homeLessons").hidden = !lessons.length;
  $("homeGrid").replaceChildren(...lessons.map(lessonCard));
  drawMissingPictures(lessons, round);
}
function lessonCard(l) {
  const li = document.createElement("li");
  li.dataset.id = l.id;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "hcOpen";
  const pic = document.createElement("span");
  pic.className = "hcPic";
  if (l.pic) pic.append(cardPicture(l.id, l.pic));
  const title = document.createElement("span");
  title.className = "hcTitle";
  title.dir = "auto";
  title.textContent = l.title;
  const when = document.createElement("span");
  when.className = "hcWhen";
  when.textContent = new Date(l.updated).toLocaleDateString([], { dateStyle: "medium" });
  open.append(pic, title, when);
  open.addEventListener("click", () => openLesson(l.id));
  const del = document.createElement("button");
  del.type = "button";
  del.className = "hcDel";
  del.title = "Delete this lesson";
  del.setAttribute("aria-label", `Delete “${l.title}”`);
  del.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-close"/></svg>';
  del.addEventListener("click", () => deleteLesson(l.id, l.title));
  li.append(open, del);
  return li;
}
function cardPicture(id, v) {
  const img = document.createElement("img");
  img.alt = "";
  img.loading = "lazy";
  img.src = `/api/lessons?pic=${encodeURIComponent(id)}&v=${v}`;
  img.addEventListener("error", () => img.remove());
  return img;
}

// The page a lesson's picture shows: the last one on the board, never one with what the user showed
// (their pictures and documents are not saved).
function picturePage(papers) {
  const theirs = (c) => /<html data-attached>/.test(c.slice(0, 60)) || c.includes("https://attached.live-tutor/");
  const files = (papers?.files ?? []).filter(([, c]) => !theirs(c));
  const [path, content] = files.find(([p]) => p === papers.active) ?? files.at(-1) ?? [];
  const size = (papers?.sizes ?? []).find(([p]) => p === path)?.[1];
  return content ? { content, size: size?.w > 0 && size?.h > 0 ? size : undefined } : null;
}
const picSent = new Map(); // lesson id -> the page its saved picture shows
async function savePicture(id, page, picture) {
  if (picSent.get(id) === (page?.content ?? "")) return null;
  const image = page ? (await picture).image : "";
  const r = await fetch(`/api/lessons?pic=${encodeURIComponent(id)}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ image }) });
  if (!r.ok) throw new Error(`error ${r.status}`);
  picSent.set(id, page?.content ?? "");
  return (await r.json()).pic;
}
const PIC_SINCE = 1798148112119; // card pictures taken before this (2026-12-24) could show the drawing small in a corner: taken again
// Lessons saved before cards had pictures: drawn once from their saved pages, one at a time, while the home page is open.
async function drawMissingPictures(lessons, round) {
  for (const l of lessons) {
    if ((l.pic === 0 || l.pic >= PIC_SINCE) || !l.pages) continue;
    if (!atHome() || round !== homeRound) return;
    try {
      const page = picturePage((await accountLesson(l.id)).papers);
      const v = await savePicture(l.id, page, page && paperView(page.content, page.size));
      if (v) document.querySelector(`#homeGrid li[data-id="${CSS.escape(l.id)}"] .hcPic`)?.replaceChildren(cardPicture(l.id, v));
    } catch (e) { console.warn("No picture for a lesson:", e.message); }
  }
}

// ---------- lessons on the account, and what the tutor remembers (My lessons 📚) ----------
// The lesson is saved in this browser (per user) and to the account (api/lessons.js) after each reply.
// At the end of a lesson (＋, opening another one, or the page hidden after a reply) the tutor's short notes
// about the student are updated from it (api/memory.js); a new lesson's first message carries them.
let uid = null; // the signed-in user's id
let memoryNotes = ""; // what the tutor remembers about the student
let memoryPending = null; // a notes update on its way
let lessonsReady = false;
const localLessonKey = () => `lt-lesson:${uid ?? "anon"}`;
const ACCOUNT_SAVE_MS = 1500; // wait this long after a save before sending it, so a burst of saves sends once
const MEMORY_EVERY_MS = 3 * 60 * 1000; // notes from a hidden page: at most once per lesson per 3 minutes
const ACCOUNT_LIMIT = 790_000; // bytes; the server refuses more than 800 KB
let lastSent = ""; // the lesson the account has, as sent
let saveTimer = null;
let saving = Promise.resolve();
const sizeOf = (s) => new TextEncoder().encode(s).length;
const hasStudent = (h) => h.some((m) => m.role === "user");

// What goes to the account: the conversation without pictures, the papers, the character, the chat log
// (only the spoken words if it's too big).
function accountBody(data) {
  const copy = { ...data, history: data.history.filter((m) => !(m.role === "user" && Array.isArray(m.content))) };
  let body = JSON.stringify({ lesson: copy });
  if (sizeOf(body) > ACCOUNT_LIMIT) { copy.papers = { ...copy.papers, images: [] }; body = JSON.stringify({ lesson: copy }); } // pictures from the web go first
  if (sizeOf(body) > ACCOUNT_LIMIT) body = JSON.stringify({ lesson: { ...copy, log: copy.log.filter(([c]) => c === "user" || c === "tutor") } });
  return body;
}

function scheduleAccountSave() {
  clearTimeout(saveTimer);
  if (uid) saveTimer = setTimeout(() => saveToAccount(), ACCOUNT_SAVE_MS);
}

// Sends the lesson now if it changed since the last save (serialized at the call: the lesson may be cleared next).
function saveToAccount(data = lessonData()) {
  clearTimeout(saveTimer);
  if (!uid || !hasStudent(data.history)) return saving;
  const body = accountBody(data);
  // The picture for the lesson's card is taken now (the lesson may be cleared next) and sent after the lesson.
  const page = body === lastSent ? null : picturePage(data.papers);
  const picture = page && picSent.get(data.id) !== page.content ? paperView(page.content, page.size) : null;
  picture?.catch(() => {});
  saving = saving.then(async () => {
    if (body === lastSent) return;
    try {
      const r = await fetch("/api/lessons", { method: "PUT", headers: { "content-type": "application/json" }, body });
      if (r.ok) {
        lastSent = body;
        if (picture) await savePicture(data.id, page, picture).catch((e) => console.warn("No picture for the lesson:", e.message));
        return;
      }
      const e = await r.json().catch(() => ({}));
      console.warn("Lesson not saved to the account:", r.status, e.error);
      if (r.status === 413) { lastSent = body; addMsg("tutor note", e.error || "This lesson is too large to save to your account; it is kept in this browser."); }
    } catch (e) {
      console.warn("Lesson not saved to the account:", e.message);
    }
  });
  return saving;
}

// Lessons whose notes were taken: lessonId -> { at, n } (n = the student's messages then).
const memoKey = () => `lt-memo:${uid}`;
function memoMarks() { try { return JSON.parse(localStorage.getItem(memoKey()) || "{}"); } catch { return {}; } }
const studentMessages = () => [...logEl.children].filter((e) => e.classList.contains("user") && !e.classList.contains("interim")).length;

function updateMemory(id, n, minGap) {
  const marks = memoMarks(), m = marks[id];
  if (!uid || !n || (m && (m.n >= n || Date.now() - m.at < minGap))) return null;
  marks[id] = { at: Date.now(), n };
  const keep = Object.entries(marks).sort((a, b) => b[1].at - a[1].at).slice(0, 50);
  localStorage.setItem(memoKey(), JSON.stringify(Object.fromEntries(keep)));
  const p = fetch("/api/memory", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lessonId: id }), keepalive: true })
    .then(async (r) => {
      const j = await r.json().catch(() => null);
      if (r.ok && typeof j?.notes === "string") {
        memoryNotes = j.notes;
        mon("note", "memory", `notes updated · $${(j.cost ?? 0).toFixed(5)}`, j.notes);
        renderMemory();
      }
    })
    .catch(() => {})
    .finally(() => { if (memoryPending === p) memoryPending = null; });
  memoryPending = p;
  return p;
}

// The end of a lesson: save it to the account, then update the notes (not waited for).
async function endLesson(minGap = 0) {
  if (!uid || !hasStudent(history)) return;
  const id = lessonId, n = studentMessages();
  await saveToAccount();
  updateMemory(id, n, minGap);
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && !turn && lessonsReady) endLesson(MEMORY_EVERY_MS);
});

// A new lesson's first message waits a little for notes still being written.
async function notesForNewLesson() {
  if (memoryPending && !hasStudent(history)) await Promise.race([memoryPending, new Promise((r) => setTimeout(r, 4000))]);
  return memoryNotes.replace(/[[\]]/g, "").trim();
}

async function accountLessons() {
  const r = await fetch("/api/lessons");
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `error ${r.status}`);
  return (await r.json()).lessons ?? [];
}
async function accountLesson(id) {
  const r = await fetch(`/api/lessons?id=${encodeURIComponent(id)}`);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `error ${r.status}`);
  return (await r.json()).lesson;
}

// At load: this user's lesson in this browser, else the newest one on the account.
let lessonsLoaded;
async function startLessons() {
  const user = await meReady;
  uid = user?.id ?? null;
  if (GUEST) { restoreLesson(null); addMsg("tutor", "You can ask a few questions without signing in."); lessonsReady = true; return; }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(localLessonKey()) || "null"); } catch {}
  // The key from before accounts (shared by everyone on this browser): goes to the first person who signs in.
  const legacy = localStorage.getItem("lt-lesson");
  if (legacy != null) {
    if (!saved?.history?.length) try { saved = JSON.parse(legacy); } catch {}
    localStorage.removeItem("lt-lesson");
  }
  // A refresh starts a new lesson (owner's choice, 2026-12-22): the last one is kept in My lessons.
  if (saved?.history?.length && uid) saveToAccount(saved);
  localStorage.removeItem(localLessonKey());
  restoreLesson(null);
  lessonsReady = true;
  if (uid) fetch("/api/memory").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) memoryNotes = j.notes ?? ""; }).catch(() => {});
}
const lessonsStart = () => (lessonsLoaded ??= startLessons());

// ---- the My lessons panel ----
const lessonsPanel = $("lessonsPanel");
function lessonsNote(text) { $("lessonsNote").textContent = text; }
function renderMemory() {
  $("memNotes").textContent = memoryNotes || "Nothing yet. After a lesson, the tutor writes down a few short notes here (your first name if you give it, your level, goals, topics and recurring mistakes) to pick up where you left off.";
  $("memForget").disabled = !memoryNotes;
}
async function renderLessons() {
  const list = $("lessonsList");
  list.replaceChildren();
  lessonsNote("Loading…");
  let lessons;
  try { lessons = await accountLessons(); } catch (e) { return lessonsNote("Couldn't load your lessons: " + e.message); }
  lessonsNote(lessons.length ? "" : "No saved lessons yet. Each lesson is saved here after the tutor's reply.");
  for (const l of lessons) {
    const li = document.createElement("li");
    if (l.id === lessonId) li.className = "current";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "lsOpen";
    open.title = l.id === lessonId ? "This lesson is on the board" : "Open this lesson";
    const title = document.createElement("span");
    title.className = "lsTitle";
    title.textContent = l.title;
    const meta = document.createElement("span");
    meta.className = "lsMeta";
    meta.textContent = `${new Date(l.updated).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · ${l.pages} page${l.pages === 1 ? "" : "s"}${l.id === lessonId ? " · on the board" : ""}`;
    open.append(title, meta);
    open.addEventListener("click", () => openLesson(l.id));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "lsDel";
    del.title = "Delete this lesson";
    del.textContent = "🗑";
    del.addEventListener("click", () => deleteLesson(l.id, l.title));
    li.append(open, del);
    list.append(li);
  }
}
async function openLesson(id) {
  if (id === lessonId) return closeLessons();
  const note = atHome() ? homeNote : lessonsNote;
  note("Opening…");
  let lesson;
  try { lesson = await accountLesson(id); } catch (e) { return note("Couldn't open it: " + e.message); }
  leaveHome();
  interrupt();
  await endLesson();
  clearLesson();
  restoreLesson(lesson);
  saveLesson();
  lastSent = accountBody(lessonData());
  closeLessons();
}
async function deleteLesson(id, title) {
  if (!(await askSure(`Delete “${title}”? This can't be undone.`, "Delete"))) return;
  await saving;
  const r = await fetch(`/api/lessons?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
  if (!r?.ok) return (atHome() ? homeNote : lessonsNote)("Couldn't delete it.");
  if (id === lessonId) {
    clearLesson();
    addMsg("tutor", GREETING);
    localStorage.removeItem(localLessonKey());
    lastSent = "";
  }
  if (atHome()) return renderHome();
  renderLessons();
}
function closeLessons() { lessonsPanel.hidden = true; }
$("lessonsBtn").addEventListener("click", () => {
  lessonsPanel.hidden = false;
  renderMemory();
  renderLessons();
  fetch("/api/memory").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { memoryNotes = j.notes ?? ""; renderMemory(); } }).catch(() => {});
});
$("lessonsClose").addEventListener("click", closeLessons);
lessonsPanel.addEventListener("click", (e) => { if (e.target === lessonsPanel) closeLessons(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !lessonsPanel.hidden) closeLessons(); });
$("memForget").addEventListener("click", async () => {
  if (!(await askSure("Forget everything the tutor remembers about you?", "Forget"))) return;
  const r = await fetch("/api/memory", { method: "DELETE" }).catch(() => null);
  if (r?.ok) { memoryNotes = ""; renderMemory(); }
});
// ---------- end of lessons on the account ----------

// Download the paper on the board as a picture.
$("download").addEventListener("click", async () => {
  const path = boardPath ?? getActive();
  const content = path && getFile(path);
  if (!content) return;
  const a = document.createElement("a");
  try {
    a.href = await paperImage(path);
  } catch (e) {
    return alert("This browser couldn't make a picture of the paper: " + e.message);
  }
  a.download = path.replace(/\.html?$/, "") + ".png";
  a.click();
});

const EDITS = new Set(["write_file", "edit_file"]);
const argsOf = (call) => { try { return JSON.parse(call.function.arguments); } catch { return null; } };

// How many elements of a paper have this id (models sometimes give two elements the same id).
const idCount = (path, id) => (getFile(path) ?? "").split(new RegExp(`\\sid=["']${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`)).length - 1;

// Stage spots still empty in the papers written or edited in this reply: [{path, id}], each once.
async function emptyStageSpots(t) {
  const out = [], seen = new Set();
  for (const path of t.touched) {
    for (const id of await emptySpots(path)) {
      if (seen.has(`${path}#${id}`)) continue;
      seen.add(`${path}#${id}`);
      out.push({ path, id });
    }
  }
  return out;
}

// ---- the second look ----
// The automatic checks measure the page (overlaps, cut-off text, script errors); they can't tell that c² sits
// on the wrong side, that index 7 isn't 38, or that a bar is empty. So when the reply is otherwise done,
// while the voice is still explaining, a small model looks at the finished picture (/api/review). What it
// finds goes to the tutor with the picture; the tutor decides and fixes quietly. Twice per reply at most
// (the second time only to check its fixes), and not for a page the last look already saw.
const MAX_LOOKS = 2;
async function secondLook(t, step) {
  if (t.auto || t.looks >= MAX_LOOKS || step + 2 >= MAX_STEPS || turn !== t) return false;
  const pages = [...t.touched].filter((p) => getFile(p) != null && t.looked.get(p) !== getFile(p)).slice(-2);
  if (!pages.length) return false;
  t.looks++;
  t.activity = "Looking at the page";
  updateStatus();
  const found = await Promise.all(pages.map(async (path) => {
    t.looked.set(path, getFile(path));
    const m = mon("tool", "second look", `⏳ ${path}`);
    try {
      const image = await paperPicture(path);
      const res = await api("/api/review", { paper: path, image, question: t.asked, said: t.said.map((x) => x.text).join(" ") }, t.controller.signal);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? `server said ${res.status}`);
      if (data.cost) addCost(t, data.cost);
      const problems = data.problems ?? [];
      m.set({ cls: "tool ok", sum: `✓ ${path}: ${problems.length} possible problems`, ms: performance.now() - m.t, detail: JSON.stringify(problems, null, 1) });
      return { path, image, problems };
    } catch (e) {
      m.set({ cls: "tool bad", sum: `✗ ${path}: ${e.message}`, ms: performance.now() - m.t });
      return { path, problems: [] };
    }
  }));
  if (turn !== t) return false;
  trace("look", { problems: found.reduce((n, f) => n + f.problems.length, 0) });
  const bad = found.filter((f) => f.problems.length);
  if (!bad.length) return false;
  for (const { path, image, problems } of bad) {
    history.push({ role: "user", content: [
      { type: "text", text: `[Automatic note, not from the user: a second look at ${path} found these possible problems. The picture shows the page as the student sees it now.\n${problems.map((p, i) => `${i + 1}. ${p.part}: ${p.problem}${p.fix ? ` Suggestion: ${p.fix}` : ""}`).join("\n")}\nCheck each one yourself against the picture and the facts; the reviewer can be mistaken, and a page that was right must stay as it is. Fix every real one now, in one message: small edits with edit_file (read_file first if you need the exact text), or write_file with the complete page if the drawing is wrong at its base; keep the ids and everything that is right. Work wrong positions and numbers out in code. Everything you said was already said aloud: say nothing about this. Only if something you SAID was wrong, correct it in one short point. If nothing is really wrong, answer only: OK]` },
      { type: "image_url", image_url: { url: image } },
    ] });
    fixingFrom.set(path, getFile(path));
  }
  // From here on it is fixing after the last sentence: plain text isn't spoken, and the reply ends when its edits work.
  t.closing = true;
  t.closingSteps = 0;
  return true;
}
// Pages being fixed after a second look -> the version that was looked at: sentences still waiting to be
// spoken show the fixed page once it passes the checks.
const fixingFrom = new Map();

// Minor layout problems of a page not explained yet wait for its next stage (papers.js).
setDeferMinor((path) => !!turn && !turn.auto && !turn.pointed.has(path));

// The user's message in the chat, with what they showed. dataset.text is what is saved: names, no pictures.
function showUser(text, docs) {
  const el = addMsg("user", text);
  if (!docs.length) return;
  el.dataset.text = [text, docs.map((d) => `(${d.name})`).join(" ")].filter(Boolean).join("\n");
  const box = document.createElement("div");
  box.className = "shown";
  for (const d of docs) {
    const s = document.createElement("span");
    if (d.thumb) { const i = new Image(); i.alt = ""; i.src = d.thumb; s.append(i); }
    s.append(d.name + (d.pages > 1 ? ` · ${d.pages} pages` : ""));
    box.append(s);
  }
  el.append(box);
  logEl.scrollTop = logEl.scrollHeight;
}
// Pictures the user showed stay in the conversation, so they can ask more about them, up to what fits in a
// request (4 MB); then the oldest go.
const ATTACHED_ROOM = 2_600_000;
function trimAttached() {
  let room = ATTACHED_ROOM;
  for (let i = history.length - 1; i >= 0; i--) {
    if (!history[i].attached) continue;
    history[i].content = history[i].content.map((p) => {
      if (p.type !== "image_url") return p;
      room -= p.image_url.url.length;
      return room >= 0 ? p : { type: "text", text: "[This picture is no longer in the conversation: ask the user to show it again if you need it.]" };
    });
  }
}

// ---------- one tutor reply: talk + tool loop ----------
async function ask(userText, { auto = false, docs = [], parts = [], failed = [] } = {}) {
  if (!lessonsReady) await lessonsStart(); // the saved lesson is on the board before the first message
  if (GUEST && !(await startGuest())) return;
  interrupt();
  forgetReads(); // older paper contents are no longer in the conversation
  if (!auto) autoStreak = 0;
  const board = takeStudentEvents();
  let content = auto
    ? board + "\n[Automatic: the student said nothing. React to what they did if it helps them learn; otherwise reply with exactly [silent].]"
    : board ? `${board}\n\nThe student says: ${userText}` : userText;
  if (failed.length) content += `\n[These links could not be opened: ${failed.join("; ").replace(/[[\]]/g, "")}. Say so in one or two spoken sentences (no lists, no headings), and suggest a screenshot or a PDF of the page instead.]`;
  if (docs.length && !userText.trim()) content += `[The user sent this without a word: say what it is and explain what matters in it, in the language you have been speaking together, else in this one: ${navigator.language || "en"}.]`;
  if (!content.trim()) return;
  // The board size, at the start of the lesson and again when it changed (screen turned, window resized).
  const note = boardNote();
  // A new lesson's first message: what the tutor remembers about the student, as a note (the system prompt stays the same for everyone).
  if (!auto && !history.some((m) => m.role === "user")) {
    const notes = await notesForNewLesson();
    if (notes) content = `[About this student (from earlier lessons): ${notes.replace(/\s*\n\s*/g, "; ")}. Greet them by name if you know it. Only what is listed here was covered before: don't say they already know anything else.]\n` + content;
  }
  if (note !== lastBoardNote()) content = note + "\n" + content;
  setToldSize(getBoardSize()); // new papers in this reply get the size the AI was just told
  trace("ask", { auto });
  // What the user shows comes just before their words, as its own message.
  if (docs.length) {
    setActive(pagePath(docs[0]));
    history.push({ role: "user", content: parts, attached: docs.map((d) => d.name) });
    trimAttached();
  }
  history.push({ role: "user", content });
  if (board) mon("board", "board", board.split("\n").slice(1, 2).join(" ") || "student actions", board);
  mon(auto ? "note" : "user", auto ? "auto" : "you", auto ? "the student acted on the board without speaking" : userText);
  if (!auto) showUser(userText, docs);

  const t = { auto, controller: new AbortController(), bubble: null, activity: null, speechBuf: "", partial: null, usage: newUsage(), exec: Promise.resolve(), touched: new Set(), untold: new Set(), errs: new Map(), views: 0, checkAsked: !auto && !docs.length && CHECK_ASKED.test(userText), looks: 0, looked: new Map(), asked: userText, quiet: 0, hurried: 0, nagged: false, errNagged: false, closing: false, closingSteps: 0, spotsNamed: [], said: [], pointed: new Set(), stalls: 0, seen: 0, t0: performance.now() };
  t.seen = history.length;
  turn = t;
  if (!auto && !character.hasBase()) drawCharacter(userText); // the choreographer draws this lesson's character, alongside the reply
  updateStatus();

  try {
    for (let step = 0; ; step++) {
      // The explanation was said to the end: a few rounds of fixes at most (each one reloads the
      // page the student is now trying), then stop.
      if (t.closing && ((step >= WRAP_UP_AT && !t.looks) || t.closingSteps++ >= CLOSING_STEPS)) {
        // Out of fix rounds: a page nobody has looked at yet still gets its one look.
        if (t.looks || !(await secondLook(t, step))) break;
      }
      if (step === MAX_STEPS) {
        addMsg("tutor note", `(Stopped after ${MAX_STEPS} steps. Ask me to continue if the drawing isn't finished.)`);
        break;
      }
      if (step === WRAP_UP_AT) {
        // Running long: ask the AI to finish instead of continuing to edit.
        history.push({ role: "user", content: "[Automatic note, not from the user: you have used most of your steps for this reply. Stop polishing now. If a stage of the paper is still missing, add it in your next message, together with the point calls about it. If you were asked to explain, explain with point calls; otherwise finish with one short sentence. Only talk about what is on the board. Don't say again anything you already said.]" });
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
        if (await secondLook(t, step)) continue;
        break;
      }
      assistant.tool_calls = msg.tool_calls.map(cleanCall);
      history.push(assistant);
      // The AI marked its last point as final and everything worked: the reply ends, with no extra
      // request. Unless a paper still has empty spots for stages it hasn't drawn yet: then it's told.
      // Once a final point was said, the student has heard the whole explanation ("closing"): the AI
      // is told not to say it again, and the reply ends as soon as its fixes work, with nothing more to say.
      const wasClosing = t.closing;
      const allOk = msg.tool_calls.every((c) => c.result?.ok);
      const finalSaid = msg.tool_calls.some((c) => c.final && c.result?.ok);
      // Points that failed weren't said; saying them now would come after the closing sentence.
      let endReply = finalSaid && !msg.tool_calls.some((c) => !c.result?.ok && EDITS.has(c.function.name));
      let closingNote = null, spots = null;
      const noRoom = step + 1 >= WRAP_UP_AT; // no requests left for fixes after the closing sentence
      if (wasClosing && !endReply && allOk && msg.tool_calls.some((c) => EDITS.has(c.function.name)) && !msg.tool_calls.some((c) => c.function.name === "point" || c.function.name === "direct")) {
        // Fixes only, and they worked: done, unless a stage spot it was told about got filled
        // (that needs explaining) or spots are still empty.
        spots = await emptyStageSpots(t);
        if (turn !== t) return;
        const empty = new Set(spots.map(({ path, id }) => `${path}#${id}`));
        const filled = t.spotsNamed.some(({ path, id, n }) => !empty.has(`${path}#${id}`) && idCount(path, id) >= n);
        endReply = !filled;
      }
      // Script errors: refused once, and once more if it didn't even try to fix them.
      const errNagOk = !t.errNagged || (t.errNagged === 1 && !t.errFixTried);
      if (endReply && !noRoom && (!t.nagged || errNagOk)) {
        spots ??= await emptyStageSpots(t);
        if (turn !== t) return;
        const useSpots = !t.nagged && spots.length > 0;
        const broken = errNagOk ? [...t.errs].filter(([, bad]) => bad) : [];
        if (useSpots || broken.length) {
          endReply = false;
          t.closing = true;
          if (useSpots) {
            t.nagged = true;
            t.spotsNamed = spots.map((x) => ({ ...x, n: idCount(x.path, x.id) })); // a page can have the id twice
          }
          if (broken.length) t.errNagged = (t.errNagged || 0) + 1;
          const parts = [];
          if (useSpots) parts.push(`these parts are still empty (for a timeline: events still hidden, show them all): ${spots.slice(0, 8).map(({ path, id }) => `#${id} in ${path}`).join(", ")}`);
          if (broken.length) parts.push(broken.map(([p, e]) => `${p} still has a script error: ${e}`).join("; "));
          let text = `Not finished: ${parts.join("; and ")}. Everything you said so far was already said aloud: don't say it again.`;
          if (broken.length) text += " Fix the script error quietly with a small edit_file, and don't mention it.";
          text += useSpots
            ? " If the empty parts aren't needed, remove them with edit_file and say nothing more (the reply then ends by itself). Otherwise fill them and explain only the new parts with point (final: true on the very last point)."
            : " The reply ends by itself as soon as the page works: say nothing more.";
          const last = msg.tool_calls.findLast((c) => c.final);
          if (last) last.result = { text };
          else closingNote = text;
        }
      } else if (finalSaid && !endReply && !wasClosing && noRoom) {
        endReply = true;
      } else if (finalSaid && !endReply && !wasClosing) {
        // Its last sentence was said, but an edit in the same message failed.
        t.closing = true;
        closingNote = "Your final point was already said aloud, so the student has heard your whole explanation. Fix only the problems the edit results above report, with small edits that keep the same ids and stages: don't rebuild the page and don't explain again. The reply ends by itself as soon as your edits work: say nothing more.";
      }
      // Silent fix rounds: requests with nothing said and no point. The student heard nothing for 30-45 s
      // while the first page was polished; after a round or two it's told to explain the page as it is.
      // The same for a part added later (unless its script fails: then the fix comes first). Seen in 6 of 82
      // lessons: it was polished to the end of the reply and never explained, once with 106 s of silence.
      const spoke = !!msg.content?.trim() || msg.tool_calls.some((c) => c.function.name === "point" && c.result?.ok);
      t.quiet = spoke ? 0 : t.quiet + 1;
      const unexplained = [...t.touched].filter((p) => !t.pointed.has(p) || (t.untold.has(p) && !t.errs.get(p)));
      const hurry = !endReply && !t.closing && !t.auto && !t.checkAsked && t.hurried < 4 && unexplained.length > 0 &&
        (t.quiet >= 2 || (t.quiet >= 1 && !speechPending()));
      if (hurry) {
        t.hurried++;
        for (const p of unexplained) fixingSince.delete(p); // the board shows the page as it is
      }
      const renders = [];
      for (const call of msg.tool_calls) {
        const result = call.result ?? { text: "Not run." };
        let text = result.text;
        // A page it has already talked about needs fixing: it rewrote such pages and explained them
        // all over again.
        if (EDITS.has(call.function.name) && /\n(Layout problems|The page has errors)/.test(text)) {
          text += t.pointed.has(argsOf(call)?.path)
            ? "\nThe student is already hearing what you said about this page: fix it quietly with small edits that keep the same ids, and don't say any of it again." +
              // (after the second look everything was said: what it edits then are repairs)
              (t.untold.has(argsOf(call)?.path) && !t.looks ? " They have heard nothing yet about the part you just added: explain it in your next message with point calls, together with the fixes." : "")
            : "\nFix it quietly: don't tell the student about it.";
        }
        if (hurry && call === msg.tool_calls.at(-1)) text += "\n[The student has heard nothing for a while. Stop polishing now: if you are explaining, explain this stage with point calls in your next message (the page is on the board as it is), and fix what is left quietly between stages, together with the next stage's edit_file. Otherwise finish with one short sentence.]";
        history.push({ role: "tool", tool_call_id: call.id, content: text });
        if (result.image) renders.push([argsOf(call)?.path, result.image, result.about]);
      }
      liveWrite = null;
      showActive();
      t.activity = null;
      updateStatus();
      // Images can't go inside tool results for this model, so each render follows as its own message.
      for (const [path, image, about] of renders) {
        history.push({
          role: "user",
          content: [
            { type: "text", text: about ?? `[Automatic: screenshot of ${path} from view_file. This is not a message from the user.]` },
            { type: "image_url", image_url: { url: image } },
          ],
        });
      }
      if (msg.stalled) history.push({ role: "user", content: "[Automatic note, not from the user: your last message was cut off by a network problem after these tool calls. Carry on from where it stopped.]" });
      if (closingNote && !endReply) history.push({ role: "user", content: `[Automatic note, not from the user: ${closingNote}]` });
      pruneImages();
      if (endReply && !msg.stalled && !(await secondLook(t, step))) break;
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
    chClose(true);
    releaseFixes();
    fixingFrom.clear();
    showSources(t);
    showCost(t);
    refreshUsage(); // "≈ N lessons left"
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
  chOpen = null;
  mon("err", "interrupted", `after ${t.usage.steps} requests · $${t.usage.usd.toFixed(4)}`).set({ ms: performance.now() - t.t0 });
  releaseFixes();
  showSources(t);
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

// ---------- what the user shows: pictures, PDFs, links ----------
// Files wait as chips above the text box until the next message, typed or spoken. A link in a typed
// message is opened when it is sent. They stay in the conversation, in memory only (attach.js).
const MAX_ATTACHED = 4; // per message
const attachedEl = $("attached");
let waiting = []; // { name, el, ready: Promise<doc|null> }
const icon = (id) => { const t = document.createElement("template"); t.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${id}"/></svg>`; return t.content.firstChild; };

function addFiles(files) {
  for (const file of files) {
    if (waiting.length >= MAX_ATTACHED) { addMsg("tutor note", `Up to ${MAX_ATTACHED} files at a time.`); break; }
    const el = document.createElement("div"), name = document.createElement("span"), x = document.createElement("button");
    el.className = "chip wait";
    name.textContent = file.name || "picture";
    x.type = "button"; x.title = "Remove"; x.setAttribute("aria-label", "Remove"); x.append(icon("close"));
    el.append(name, x);
    const item = { el };
    const drop = () => { waiting = waiting.filter((w) => w !== item); el.remove(); attachedEl.hidden = !waiting.length; };
    item.ready = openFile(file).then((doc) => {
      el.classList.remove("wait");
      if (doc.thumb) { const i = new Image(); i.alt = ""; i.src = doc.thumb; el.prepend(i); }
      return doc;
    }, (e) => {
      console.warn("attachment:", e, e.cause ?? "");
      drop();
      addMsg("tutor note", `Sorry, ${e.message}.`);
      return null;
    });
    x.onclick = drop;
    waiting.push(item);
    attachedEl.append(el);
    attachedEl.hidden = false;
  }
}
$("attach").addEventListener("click", () => $("attachFile").click());
$("attachFile").addEventListener("change", (e) => { addFiles([...e.target.files]); e.target.value = ""; textEl.focus(); });
document.addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files ?? [])];
  // Text copied from Word or a web page may carry a picture of itself: the text is what is wanted.
  if (!files.length || e.clipboardData.getData("text/plain").trim()) return;
  e.preventDefault();
  addFiles(files);
});
{
  const hint = $("dropHint"), has = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  addEventListener("dragenter", (e) => { if (has(e)) { e.preventDefault(); hint.hidden = false; } });
  addEventListener("dragover", (e) => { if (has(e)) e.preventDefault(); });
  hint.addEventListener("dragleave", () => { hint.hidden = true; });
  addEventListener("drop", (e) => { hint.hidden = true; if (has(e)) { e.preventDefault(); addFiles([...e.dataTransfer.files]); } });
}

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const linksIn = (text) => [...new Set((text.match(LINK) ?? []).map((u) => {
  u = u.replace(/[.,;:!?'»”]+$/, "");
  while (/[)\]]$/.test(u) && u.split(/[([]/).length < u.split(/[)\]]/).length) u = u.slice(0, -1);
  return /^www\./i.test(u) ? "https://" + u : u;
}))].slice(0, 2);
async function openLink(url) {
  const res = await api("/api/open", { url });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `it could not be opened (${res.status})`);
  const type = res.headers.get("content-type") ?? "";
  if (type.startsWith("application/json")) return openWebPage(await res.json());
  const name = (() => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop()) || new URL(url).hostname; } catch { return "link"; } })();
  return openFile(await res.blob(), name);
}

// Every message of the user, typed or spoken, goes through here.
let sendingId = 0;
async function send(text) {
  leaveHome();
  const items = waiting, links = linksIn(text);
  if (!items.length && !links.length) { sendingId++; return ask(text); }
  if (!lessonsReady) await lessonsStart();
  if (GUEST && !(await startGuest())) return;
  waiting = [];
  attachedEl.replaceChildren();
  attachedEl.hidden = true;
  interrupt();
  const id = ++sendingId, lesson = lessonId;
  setState("thinking", "Looking…");
  const failed = [];
  const docs = (await Promise.all([
    ...items.map((i) => i.ready),
    ...links.map((u) => openLink(u).catch((e) => { failed.push(`${u.slice(0, 200)}: ${e.message}`); return null; })),
  ])).filter(Boolean);
  const parts = [];
  for (const doc of docs) {
    if (lesson !== lessonId) return;
    try { parts.push(...await describe(doc)); } catch (e) { console.error(e); parts.push({ type: "text", text: `[An attachment, "${doc.name.replace(/[[\]"]/g, "")}", could not be read. Say so.]` }); }
  }
  if (id !== sendingId || lesson !== lessonId) return; // something else was asked, or a new lesson started
  if (!docs.length && !failed.length && !text) return updateStatus();
  return ask(text, { docs, parts, failed });
}

// ---------- typing ----------
$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = textEl.value.trim();
  if (!text && !waiting.length) return;
  textEl.value = "";
  send(text);
});
textEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
});
// Starting to type also cuts the tutor off.
textEl.addEventListener("input", () => { if ((turn || speechPending()) && textEl.value.trim()) { interrupt(); character.turnToStudent(); } });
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

// What the mic heard, from the browser's recognition or the live one: finished words wait a moment (in case
// the user goes on), then they are sent. wait: how long; null = don't send yet, more is coming.
function heardWords(final, interim, wait) {
  if (final) pending += " " + final;
  const heard = (pending + " " + interim).trim();
  // Barge-in: once the user clearly starts talking, the tutor stops.
  if ((turn || speechPending()) && bargeIn.checked && heard.split(/\s+/).length >= 2) { interrupt(); character.turnToStudent(); }
  if (heard && atHome()) textEl.value = heard; // the chat isn't visible there
  else if (heard) {
    interimEl ??= addMsg("user interim");
    interimEl.textContent = heard;
    logEl.scrollTop = logEl.scrollHeight;
  }
  clearTimeout(sendTimer);
  if (pending.trim() && wait != null) sendTimer = setTimeout(sendHeard, wait);
}
function sendHeard() {
  const text = pending.trim();
  pending = "";
  interimEl?.remove();
  interimEl = null;
  if (atHome()) textEl.value = "";
  if (text) send(text);
}

function startRecognition() {
  rec = new Recognition();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = navigator.language || "en-US";
  rec.onresult = (e) => {
    let final = "", interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const said = r[0].transcript;
      if (isEcho(said)) continue;
      if (r.isFinal) final += " " + said;
      else interim += said;
    }
    heardWords(final, interim, interim ? 1200 : 650);
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") micOff("Microphone blocked", "The microphone is blocked: allow it in your browser's settings.");
  };
  rec.onend = () => { if (micOn) try { rec.start(); } catch {} }; // browsers end sessions now and then
  rec.start();
}

// Live speech to text (ElevenLabs Scribe, when the admin chose a version): listen.js. The server says which
// version; if it can't be used (no key, limit used up, connection refused), the browser's recognition takes over.
let ear = null, finalAt = 0;
const notTutor = (text) => withoutEcho(text, recentSpeech.filter(([t]) => Date.now() - t < 30000).map((r) => r[1]).join(" "));
function liveEar() {
  return (ear ??= createEar({
    ticket: async () => {
      const r = await api("/api/listen", { ticket: true });
      if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
      return r.json();
    },
    report: (seconds, id, leaving) => {
      const body = { seconds, id };
      if (leaving) navigator.sendBeacon("/api/listen", JSON.stringify({ ...body, session: lessonId }));
      else api("/api/listen", body).catch(() => {});
      trace("micSent", { seconds, id });
    },
    playing: () => speaking || Date.now() - lastSpokeAt < 300,
    onPartial: (text, overTutor) => {
      if (overTutor) text = notTutor(text);
      if (!text) return;
      trace("mic", { text });
      heardWords("", text, null);
    },
    onFinal: (text, overTutor) => {
      if (overTutor) text = notTutor(text);
      trace("mic", { text, final: true });
      if (!text && !pending.trim()) { interimEl?.remove(); interimEl = null; return; }
      finalAt = Date.now();
      heardWords(text, "", null);
      // Still talking: wait for the rest of it, at most 3 seconds.
      const settle = () => (ear.talking() && Date.now() - finalAt < 3000 ? (sendTimer = setTimeout(settle, 150)) : sendHeard());
      sendTimer = setTimeout(settle, 150);
    },
    onFail: (why, problem, id) => {
      if (why === "service" && problem) api("/api/listen", { problem, id }).catch(() => {}); // the admin page shows it
      if (why === "blocked") return micOff("Microphone blocked", "The microphone is blocked: allow it in your browser's settings.");
      if (why === "missing") return micOff("No microphone found", "No microphone was found.");
      if (Recognition) startRecognition();
      else micOff("Voice input isn't available right now", "Voice input isn't available right now. You can type instead.");
    },
  }));
}
addEventListener("pagehide", () => ear?.settle(true));

function micOff(status, note) {
  micOn = false;
  micBtn.classList.remove("on");
  setState("idle", status);
  if (note) homeNote(note);
}
micBtn.addEventListener("click", () => {
  if (!micOn && !liveMic && !Recognition) return micOff("Voice input needs Chrome, Edge or Safari", "Voice input needs Chrome, Edge or Safari.");
  micOn = !micOn;
  micBtn.classList.toggle("on", micOn);
  if (micOn) {
    if (liveMic) liveEar().start(); // each time the mic is turned on, the live one is tried first
    else startRecognition();
    if (!turn) setState("listening");
  } else {
    ear?.stop();
    rec?.stop();
    rec = null;
    if (!turn) setState("idle");
  }
});

// Voices load asynchronously in some browsers; touching the list early warms it up.
if ("speechSynthesis" in window) speechSynthesis.getVoices();
updateStatus();
if (atHome()) showHome();
lessonsStart().then(async () => {
  if (atHome()) {
    const sample = PARAMS.get("sample");
    if (sample) { window.history.replaceState(null, "", location.pathname); window.ltAskSample(sample); }
    await saving;
    renderHome();
  }
  // /app?q=…: a question picked on the landing page. It starts a new lesson (the current one stays in My lessons).
  const q = PARAMS.get("q");
  if (!q || GUEST) return;
  window.history.replaceState(null, "", location.pathname); // ("history" here is the conversation)
  if (history.some((m) => m.role === "user")) { await endLesson(); clearLesson(); addMsg("tutor", GREETING); localStorage.removeItem(localLessonKey()); }
  ask(q.slice(0, 500));
});
localStorage.removeItem("lt-ink"); // drawings from the removed pen
