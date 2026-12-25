// Admin page: costs, conversations and every step the agent took (tool calls and their results).
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const usd = (x) => "$" + (x >= 1 ? x.toFixed(2) : x >= 0.01 ? x.toFixed(3) : x.toFixed(4));
const tok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n));
const time = (t) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

let password = sessionStorage.getItem("lt-admin") ?? "";
let selected = null; // open conversation id
let shownSteps = -1; // how many steps of it are on screen
const openCalls = new Set(); // expanded tool calls, kept across refreshes

async function get(query) {
  const res = await fetch("/api/admin" + query, { headers: password ? { authorization: "Bearer " + password } : {} });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (res.status === 401 || res.status === 503) throw Object.assign(new Error(data.error), { login: true });
  if (!res.ok) throw new Error(data.error);
  return data;
}

function showLogin(message = "") {
  $("app").hidden = true;
  $("login").hidden = false;
  $("loginError").textContent = message;
  $("password").focus();
}

$("loginForm").addEventListener("submit", (e) => {
  e.preventDefault();
  password = $("password").value;
  sessionStorage.setItem("lt-admin", password);
  load();
});
$("logout").addEventListener("click", async () => {
  password = "";
  sessionStorage.removeItem("lt-admin");
  await fetch("/api/logout", { method: "POST" }).catch(() => {});
  showLogin();
});
$("refresh").addEventListener("click", () => load());

async function load() {
  let data;
  try {
    data = await get("?view=overview");
  } catch (e) {
    if (e.login) return showLogin(e.message);
    $("notice").hidden = false;
    $("notice").textContent = e.message;
    return;
  }
  $("login").hidden = true;
  $("app").hidden = false;
  renderStore(data);
  renderTiles(data);
  renderChart(data.days);
  renderDayTable(data.days);
  if (!userFilter) renderSessions(data.sessions);
  else loadUserSessions();
  if (selected) loadSession(selected);
  if ($("usersBox").open) loadUsers();
  if (!settingsLoaded) loadSettings();
}

// ---------- settings: the model and the voices, for every user ----------
let settingsLoaded = false, systemPrompt = "";
// Limits in US$ of measured cost (users only see the share left, in percent). A lesson costs about $0.003-0.015.
const LIMITS = [
  ["freeDailyUsd", "Per signed-in user, per day", "resets at 00:00 UTC"],
  ["guestTrialUsd", "Per visitor without an account", "per page load; 0 turns the trial off"],
  ["guestPoolDailyUsd", "All visitors together, per day", "0 = no cap"],
  ["freePoolDailyUsd", "All signed-in users together, per day", "0 = no cap"],
];
const limitFields = (l) =>
  `<fieldset class="limits"><legend>Limits (US$ of AI + voice cost; users see only the % left)</legend>` +
  LIMITS.map(([k, label, note]) => `<label>${esc(label)} <span class="usd">$<input type="number" name="lim_${k}" min="0" max="100" step="0.01" value="${esc(l[k] ?? 0)}"></span> <span class="muted">${esc(note)}${k !== "guestPoolDailyUsd" && k !== "freePoolDailyUsd" && l[k] > 0 ? ` · about ${Math.max(1, Math.round(l[k] / 0.01))} lesson${l[k] >= 0.015 ? "s" : ""}` : ""}</span></label>`).join("") +
  `</fieldset>`;
// What turns the user's speech into text: the versions, with their price and what they cost lately.
const secs = (s) => (s < 60 ? `${Math.round(s)} s` : `${(s / 60).toFixed(s < 600 ? 1 : 0)} min`);
const listenFields = (list, chosen, ready) =>
  `<fieldset><legend>Mic: what turns the user's speech into text</legend><div class="scroll"><table class="voices"><tr><th>Version</th><th>Provider</th><th class="num">Per second</th><th class="num">Per minute</th><th class="num">Per hour</th><th class="num">Used in the last 30 days</th></tr>` +
  list.map((l) => {
    const paid = l.usdPerHour > 0, off = paid && !ready;
    return `<tr><td><label class="chk"><input type="radio" name="listen" value="${esc(l.id)}"${l.id === chosen ? " checked" : ""}${off ? " disabled" : ""}> ${esc(l.name)}${l.model ? ` <span class="muted">${esc(l.model)}</span>` : ""}</label></td><td>${esc(l.provider)}</td>` +
      (paid ? `<td class="num">$${(l.usdPerHour / 3600).toFixed(5)}</td><td class="num">$${(l.usdPerHour / 60).toFixed(4)}</td><td class="num">$${l.usdPerHour.toFixed(2)}</td><td class="num">${l.usedSeconds ? `${secs(l.usedSeconds)} · ${usd(l.usedUsd)}` : "—"}</td></tr>` : `<td class="num">free</td><td class="num">free</td><td class="num">free</td><td class="num">not counted</td></tr>`);
  }).join("") +
  `</table></div><p class="muted">You pay for the seconds of audio sent, and audio is sent only while someone is talking (plus a few seconds around it). ` +
  `If a version can't be used, the browser's own recognition takes over. Visitors without an account always use the browser's.${ready ? "" : " <b>To use Scribe, set ELEVENLABS_API_KEY in Vercel.</b>"}</p></fieldset>`;
async function loadSettings() {
  let d;
  try { d = await get("?view=settings"); } catch { return; }
  settingsLoaded = true;
  systemPrompt = d.system ?? "";
  const s = d.settings;
  const opt = (v, label, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(label)}</option>`;
  $("settingsForm").innerHTML =
    `<label>AI model <select name="model">${d.models.map((m) => opt(m, m, s.model)).join("")}</select></label>` +
    `<label>Thinking <select name="effort">${d.efforts.map((e) => opt(e, e === "off" ? "off (fast, recommended)" : e + " (slower)", s.effort)).join("")}</select></label>` +
    `<label>Default voice <select name="defaultVoice">${d.voices.map((v) => opt(v.id, `${v.name} · ${v.provider}`, s.defaultVoice)).join("")}</select></label>` +
    `<fieldset><legend>Voices users can pick (in the app's ⚙ settings, by name)</legend><div class="scroll"><table class="voices"><tr><th>Voice</th><th>Provider</th><th class="num">Per second</th><th class="num">Per minute</th></tr>` +
    d.voices.map((v) => `<tr><td><label class="chk"><input type="checkbox" name="voices" value="${esc(v.id)}"${s.voices.includes(v.id) ? " checked" : ""}${v.id === "browser" ? " disabled checked" : ""}> ${esc(v.name)}</label></td><td>${esc(v.provider)}</td>` +
      (v.usdPerSecond ? `<td class="num">$${v.usdPerSecond.toFixed(5)}</td><td class="num">$${(v.usdPerSecond * 60).toFixed(3)}</td></tr>` : `<td class="num">free</td><td class="num">free</td></tr>`)).join("") +
    `</table></div><p class="muted">Estimated cost while the voice is speaking, at about 15 characters a second. Providers bill by text, not by time.</p></fieldset>` +
    listenFields(d.listen, s.listen, d.listenReady) +
    limitFields(s.limits || {}) +
    `<div class="row"><button type="submit">Save</button><span class="muted" id="settingsMsg"></span></div>` +
    `<details class="sys"><summary class="muted">The system prompt every request starts with (${systemPrompt.length.toLocaleString()} characters)</summary><pre>${esc(systemPrompt)}</pre></details>`;
}
$("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const limits = Object.fromEntries(LIMITS.map(([k]) => [k, Number(f.get("lim_" + k))]));
  const settings = { model: f.get("model"), effort: f.get("effort"), defaultVoice: f.get("defaultVoice"), voices: ["browser", ...f.getAll("voices")], ...(f.get("listen") ? { listen: f.get("listen") } : {}), limits };
  const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json", ...(password ? { authorization: "Bearer " + password } : {}) }, body: JSON.stringify({ settings }) });
  const d = await res.json().catch(() => ({}));
  if (res.ok) await loadSettings();
  $("settingsMsg").textContent = res.ok ? `Saved. New requests use these settings within 15 seconds; the mic, the next time someone turns it on.` : d.error || "Could not save.";
});

// ---------- one user's conversations ----------
let userFilter = null; // {id, email}
async function loadUserSessions() {
  let d;
  try { d = await get("?view=sessions&uid=" + encodeURIComponent(userFilter.id)); } catch (e) { return; }
  renderSessions(d.sessions);
}
function showUser(u) {
  userFilter = u;
  $("sessionsTitle").innerHTML = u ? `Conversations of ${esc(u.email || u.id)}` : `Conversations <span class="muted">last 30 days</span>`;
  $("allSessions").hidden = !u;
  if (u) loadUserSessions(); else load();
  $("sessionsTitle").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("allSessions").addEventListener("click", () => showUser(null));

// Accounts: loaded when the "Users" box is opened (and on refresh while it is open).
async function loadUsers() {
  let data;
  try { data = await get("?view=users"); } catch (e) { return void ($("users").innerHTML = `<tr><td class="error">${esc(e.message)}</td></tr>`); }
  const list = data.users ?? [];
  $("usersCount").textContent = `${list.length} accounts`;
  $("users").innerHTML = list.length
    ? `<tr><th>Email</th><th>Name</th><th class="num">Conversations</th><th>Created</th><th>Last sign-in</th></tr>` +
      list.map((u) => `<tr data-uid="${esc(u.id)}" data-email="${esc(u.email)}"><td>${esc(u.email)}</td><td>${esc(u.name)}</td><td class="num">${u.conversations}</td><td>${u.created ? time(u.created) : "—"}</td><td>${u.last ? time(u.last) : "—"}</td></tr>`).join("")
    : `<tr><td class="muted">No accounts yet.</td></tr>`;
  $("users").querySelectorAll("tr[data-uid]").forEach((tr) => tr.addEventListener("click", () => showUser({ id: tr.dataset.uid, email: tr.dataset.email })));
}
$("usersBox").addEventListener("toggle", () => { if ($("usersBox").open) loadUsers(); });

function renderStore({ store, settings }) {
  const b = $("storeBadge");
  b.className = "badge " + (store === "redis" ? "good" : store ? "" : "bad");
  b.textContent = store === "redis" ? "Recording: Upstash Redis" : store === "memory" ? "Recording: memory (local dev)" : "Not recording";
  const notes = [];
  if (!store) notes.push("Nothing is being recorded: add an Upstash Redis store to this project in Vercel (Storage → Create → Upstash for Redis, then connect it to the project and redeploy). Until then, this page stays empty.");
  if (!settings.dailyLimit) notes.push("No daily spending limit: set DAILY_LIMIT_USD (for example 2) to stop the AI and the DeepSeek voice for the rest of the day once it is reached.");
  if (!settings.admins) notes.push("No admin Google account: set ADMIN_EMAILS (your Google address) in Vercel to open this page by signing in with Google.");
  if (settings.mock) notes.push("Mock mode is on: no real AI calls, made-up costs.");
  $("notice").hidden = !notes.length;
  $("notice").innerHTML = notes.map(esc).join("<br>");
}

function renderTiles({ days, settings }) {
  const d = days.at(-1);
  const sum = (k) => days.reduce((s, x) => s + x[k], 0);
  const total30 = sum("ai") + sum("voice") + sum("mic");
  const cacheRate = d.tokens ? Math.round((d.cached / d.tokens) * 100) : null;
  const limit = settings.dailyLimit;
  const tiles = [
    ["Today", usd(d.ai + d.voice + d.mic), `AI ${usd(d.ai)} · voice ${usd(d.voice)} · mic ${usd(d.mic)}` + (limit ? ` · limit ${usd(limit)}` : "")],
    ["Last 30 days", usd(total30), `AI ${usd(sum("ai"))} · voice ${usd(sum("voice"))} · mic ${usd(sum("mic"))}`],
    ["Conversations today", d.sessions, `${sum("sessions")} in 30 days`],
    ["AI requests today", d.steps, d.sessions ? `${(d.steps / d.sessions).toFixed(1)} per conversation` : "—"],
    ["Tokens today", tok(d.tokens), cacheRate == null ? "—" : `${cacheRate}% cached (cheap)`],
    ["Errors today", d.errors, `${sum("errors")} in 30 days`],
  ];
  $("tiles").innerHTML = tiles.map(([l, v, s]) => `<div class="tile"><div class="label">${esc(l)}</div><div class="value">${esc(v)}</div><div class="sub">${esc(s)}</div></div>`).join("");
}

// Stacked bars: AI (blue) under voice and mic (orange), one bar per day, hover for the numbers.
function renderChart(days) {
  const sound = (d) => d.voice + d.mic;
  const W = 1000, H = 220, L = 52, R = 8, T = 10, B = 26;
  const max = Math.max(0.001, ...days.map((d) => d.ai + sound(d)));
  const nice = niceMax(max), ticks = [0, nice / 2, nice];
  const y = (v) => T + (H - T - B) * (1 - v / nice);
  const slot = (W - L - R) / days.length, bw = Math.max(4, Math.min(22, slot * 0.6));
  const bar = (x, y0, y1, color, roundTop) => {
    const h = y0 - y1;
    if (h <= 0.5) return "";
    if (!roundTop) return `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" fill="${color}"/>`;
    const r = Math.min(4, h, bw / 2);
    return `<path d="M${x} ${y0} V${y1 + r} Q${x} ${y1} ${x + r} ${y1} H${x + bw - r} Q${x + bw} ${y1} ${x + bw} ${y1 + r} V${y0} Z" fill="${color}"/>`;
  };
  let svg = ticks.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${usd(v)}</text>`).join("");
  days.forEach((d, i) => {
    const x = L + i * slot + (slot - bw) / 2;
    const yAi = y(d.ai), yAll = y(d.ai + sound(d));
    const gap = d.ai > 0 && sound(d) > 0 ? 2 : 0; // a 2px surface gap between the two parts
    svg += bar(x, y(0), yAi, "var(--ai)", sound(d) === 0);
    svg += bar(x, yAi - gap, yAll, "var(--voice)", true);
    if (i % 5 === 4 || i === days.length - 1) svg += `<text class="axis" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${d.day.slice(5)}</text>`;
    svg += `<rect class="hit" data-i="${i}" x="${L + i * slot}" y="${T}" width="${slot}" height="${H - T - B}"/>`;
  });
  const el = $("chart");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Cost per day, last 30 days">${svg}</svg>`;
  const tip = $("tip");
  el.querySelectorAll(".hit").forEach((r) => {
    r.addEventListener("mousemove", (e) => {
      const d = days[+r.dataset.i];
      tip.hidden = false;
      tip.innerHTML = `<b>${d.day}</b><br>AI ${usd(d.ai)} · voice ${usd(d.voice)} · mic ${usd(d.mic)}<br>Total ${usd(d.ai + sound(d))}<br>${d.sessions} conversations · ${d.steps} requests`;
      tip.style.left = Math.min(innerWidth - 200, e.clientX + 12) + "px";
      tip.style.top = e.clientY + 12 + "px";
    });
    r.addEventListener("mouseleave", () => (tip.hidden = true));
  });
}
function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}

function renderDayTable(days) {
  $("dayTable").innerHTML =
    `<tr><th>Day</th><th class="num">AI</th><th class="num">Voice</th><th class="num">Mic</th><th class="num">Total</th><th class="num">Conversations</th><th class="num">Requests</th><th class="num">Tokens</th><th class="num">Errors</th></tr>` +
    [...days].reverse().map((d) => `<tr><td>${d.day}</td><td class="num">${usd(d.ai)}</td><td class="num">${usd(d.voice)}</td><td class="num">${usd(d.mic)}</td><td class="num">${usd(d.ai + d.voice + d.mic)}</td><td class="num">${d.sessions}</td><td class="num">${d.steps}</td><td class="num">${tok(d.tokens)}</td><td class="num">${d.errors}</td></tr>`).join("");
}

function renderSessions(list) {
  const t = $("sessions");
  if (!list.length) return void (t.innerHTML = `<tr><td class="muted">No conversations yet.</td></tr>`);
  t.innerHTML =
    `<tr><th>Last activity</th><th>User</th><th>First message</th><th class="num">Requests</th><th class="num">AI</th><th class="num">Voice</th><th class="num">Mic</th><th></th></tr>` +
    list.map((s) => `<tr data-id="${esc(s.id)}" class="${s.id === selected ? "sel" : ""}"><td>${time(s.last)}</td><td>${esc(s.email || "—")}</td><td class="title">${esc(stripNotes(s.title) || "—")}</td><td class="num">${s.steps}</td><td class="num">${usd(s.ai)}</td><td class="num">${usd(s.voice)}</td><td class="num">${usd(s.mic)}</td><td>${s.errors ? `<span class="dot" title="errors">${s.errors}</span>` : ""}${s.country ? ` <span class="muted">${esc(s.country)}</span>` : ""}</td></tr>`).join("");
  t.querySelectorAll("tr[data-id]").forEach((tr) => tr.addEventListener("click", () => {
    selected = tr.dataset.id;
    shownSteps = -1;
    openCalls.clear();
    t.querySelectorAll("tr").forEach((r) => r.classList.toggle("sel", r === tr));
    loadSession(selected);
    $("detail").scrollIntoView({ behavior: "smooth", block: "start" });
  }));
}
// "[Board size: …]" and "[About this student …]" notes the app puts before the student's words.
const stripNotes = (t) => String(t ?? "").replace(/^(\s*\[[^\]]*\]\s*)+/, "").trim();
const VOICE_TAGS = /\[(excited|curious|warm|whispers|laughs|chuckles|thoughtful|encouraging|surprised|happy|playful|gentle|serious|sighs)\]\s*/gi;

async function loadSession(id) {
  let data;
  try { data = await get("?view=session&id=" + encodeURIComponent(id)); } catch (e) { return void ($("detail").innerHTML = `<p class="error">${esc(e.message)}</p>`); }
  if (id !== selected || data.steps.length === shownSteps) return;
  shownSteps = data.steps.length;
  renderDetail(data.steps, data);
}

// One conversation: replies (each starts with the user's words), each made of AI steps.
// A step shows what the AI said and each tool call, with the result the browser sent back
// (found in the next step's input). The last calls of a reply may have no result sent back.
function renderDetail(steps, meta = {}) {
  const results = new Map();
  for (const s of steps) for (const m of s.input ?? []) if (m.role === "tool") results.set(m.id, m.content);
  const total = steps.reduce((a, s) => a + (s.cost || 0), 0);
  shownData = steps;
  const who = meta.owner ? `${esc(meta.owner.email || meta.owner.id)}${meta.owner.name ? ` (${esc(meta.owner.name)})` : ""}` : "unknown user";
  const head = `<h2>${esc(stripNotes(meta.title) || "Conversation")}</h2><div class="muted">${who} · ${steps.length} AI requests · AI cost ${usd(total)}${meta.voice ? ` · voice ${usd(meta.voice)}` : ""}${(meta.mic ?? []).map((m) => ` · mic ${esc(m.name)}, ${secs(m.seconds)}, ${usd(m.usd)}`).join("")} · started ${steps[0] ? time(steps[0].t) : ""}</div>` +
    `<div class="row"><button class="ghost" data-copy="all">📋 Copy the whole log</button><button class="ghost" data-copy="json">Copy as JSON</button></div>`;
  let html = `<h3 class="paneTitle">Behind the scenes <span class="muted">every request to the AI: what was sent, the raw answer, each tool call and its result</span></h3>`;
  steps.forEach((s, i) => {
    const user = (s.input ?? []).filter((m) => m.role === "user");
    const words = user.filter((m) => !m.content.startsWith("["));
    if (words.length) html += `<div class="reply">` + words.map((m) => `<div class="userMsg">${esc(m.content)}</div>`).join("");
    for (const m of user.filter((m) => m.content.startsWith("["))) html += `<div class="muted" style="margin:4px 2px">${esc(m.content.slice(0, 200))}</div>`;
    const u = s.usage;
    const tags = [
      s.kind === "choreo" && `<span class="tag">character choreographer</span>`,
      s.kind === "review" && `<span class="tag">second look at the page</span>`,
      s.kind === "search" && `<span class="tag">web search</span>`,
      s.error && `<span class="tag err">${esc(s.error.slice(0, 160))}</span>`,
      s.interrupted && `<span class="tag warn">interrupted</span>`,
      s.finish === "length" && `<span class="tag warn">cut off (too long)</span>`,
    ].filter(Boolean).join(" ");
    html += `<div class="step"><div class="stepHead"><b>Step ${i + 1}</b><span>${clock(s.t)}</span>` +
      `<span>${s.firstMs != null ? `first token ${(s.firstMs / 1000).toFixed(1)} s · ` : ""}${(s.ms / 1000).toFixed(1)} s</span>` +
      (u ? `<span>${tok(u.hit + u.miss)} in (${tok(u.hit)} cached) · ${tok(u.out)} out</span>` : "") +
      `<span>${usd(s.cost || 0)}</span>${tags}<button class="ghost copyBtn" data-copy="${i}" title="Copy this step">📋</button></div>` +
      `<details class="raw"><summary>Raw: what the AI received and returned</summary>` +
      `<div class="muted">Received: ${["choreo", "search", "review"].includes(s.kind) ? "the request" : "the messages added since the previous request (the system prompt and the earlier conversation come first)"}${s.model ? ` · model ${esc(s.model)}${s.effort && s.effort !== "off" ? ", thinking " + esc(s.effort) : ""}` : ""}</div><pre>${esc(JSON.stringify(s.input ?? [], null, 2))}</pre>` +
      `<div class="muted">Returned</div><pre>${esc(JSON.stringify({ output: s.output, usage: s.usage, finish: s.finish, error: s.error }, null, 2))}</pre></details>`;
    if (s.output?.content) html += `<div class="said">${esc(s.output.content)}</div>`;
    // The app ends a reply on a "final" point only when every call in that message worked.
    const endedOk = (s.output?.tool_calls ?? []).some((c) => /"final"\s*:\s*true/.test(c.arguments)) &&
      !(s.output.tool_calls ?? []).some((c) => results.has(c.id));
    (s.output?.tool_calls ?? []).forEach((c, j) => {
      const key = `${i}:${j}`;
      let args = null;
      try { args = JSON.parse(c.arguments); } catch {}
      const res = results.get(c.id);
      const bad = res != null && /^Error|errors when it runs|Problem:|Not run/.test(res);
      html += `<div class="call${openCalls.has(key) ? " open" : ""}" data-key="${key}">` +
        `<div class="callHead"><span class="callName">${esc(c.name)}</span><span class="callSum">${esc(summary(c.name, args, c.arguments))}</span></div>` +
        `<div class="result ${res == null ? (endedOk ? "" : "none") : bad ? "bad" : ""}">${res == null ? (endedOk ? "↳ done (the reply ended here, so no result was sent back)" : "↳ no result sent back (the reply ended, or it was interrupted)") : "↳ " + esc(res.length > 600 ? res.slice(0, 600) + " …" : res)}</div>` +
        `<div class="callBody">${body(c.name, args, c.arguments, key)}</div></div>`;
    });
    html += `</div>`;
    if (steps[i + 1]?.input?.some((m) => m.role === "user" && !m.content.startsWith("[")) || i === steps.length - 1) html += `</div>`;
  });
  const el = $("detail");
  el.innerHTML = head + `<div class="twoPane"><div class="convo">${conversationPane(steps)}</div><div class="behind">${html}</div></div>`;
  el.querySelectorAll("button[data-page]").forEach((b) => b.addEventListener("click", () => {
    let frame = b.parentElement.querySelector("iframe");
    if (frame) return void frame.remove();
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc = CSP + (pagesShown.get(b.dataset.page) ?? "");
    b.parentElement.append(frame);
  }));
  el.querySelectorAll(".raw pre").forEach((pre) => {
    const b = document.createElement("button");
    b.className = "ghost copyPre"; b.textContent = "📋 Copy";
    b.addEventListener("click", (e) => { e.stopPropagation(); copy(pre.textContent, b); });
    pre.before(b);
  });
  el.querySelectorAll(".callHead").forEach((h) => h.addEventListener("click", () => {
    const call = h.parentElement;
    call.classList.toggle("open");
    call.classList.contains("open") ? openCalls.add(call.dataset.key) : openCalls.delete(call.dataset.key);
  }));
  el.querySelectorAll("button[data-copy]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const k = b.dataset.copy;
    const text = k === "all" ? logText(shownData, results) : k === "json" ? JSON.stringify(shownData, null, 2) : logText([shownData[+k]], results, +k);
    copy(text, b);
  }));
  el.querySelectorAll(".callBody pre").forEach((pre) => {
    const b = document.createElement("button");
    b.className = "ghost copyPre"; b.textContent = "📋 Copy";
    b.addEventListener("click", (e) => { e.stopPropagation(); copy(pre.textContent, b); });
    pre.before(b);
  });
  el.querySelectorAll("button[data-preview]").forEach((b) => b.addEventListener("click", () => {
    const pre = b.closest(".callBody").querySelector("pre");
    let frame = b.closest(".callBody").querySelector("iframe");
    if (frame) return void frame.remove();
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts"); // its own origin: no access to this page
    frame.srcdoc = CSP + pre.textContent;
    b.closest(".callBody").append(frame);
  }));
}

let shownData = [];
const pagesShown = new Map();

// The conversation as the student lived it: their words, what the tutor said (and pointed at),
// the pages it drew. Choreographer and search requests are left out here (they are on the right).
function conversationPane(steps) {
  pagesShown.clear();
  let out = `<h3 class="paneTitle">Conversation <span class="muted">what was said and drawn</span></h3>`;
  steps.forEach((s, i) => {
    if (["choreo", "search", "review"].includes(s.kind)) return;
    for (const m of s.input ?? []) {
      if (m.role !== "user" || typeof m.content !== "string") continue;
      const words = stripNotes(m.content);
      if (words) out += `<div class="bubble you">${esc(words)}</div>`;
      else if (/^\[(Board|Automatic)/.test(m.content)) out += `<div class="note">${esc(m.content.slice(0, 160))}</div>`;
    }
    const said = (s.output?.content ?? "").replace(VOICE_TAGS, "").trim();
    if (said) out += `<div class="bubble tutor">${esc(said)}</div>`;
    (s.output?.tool_calls ?? []).forEach((c, j) => {
      let a = null;
      try { a = JSON.parse(c.arguments); } catch {}
      if (!a) return;
      const name = (p) => esc(String(p ?? "").replace(/\.html?$/, ""));
      if (c.name === "point" && a.say) out += `<div class="bubble tutor">${esc(String(a.say).replace(VOICE_TAGS, ""))}<span class="pt">👉 ${esc(a.selector ?? "a region")}</span></div>`;
      else if (c.name === "write_file") { pagesShown.set(`${i}:${j}`, a.content ?? ""); out += `<div class="act">🖼 drew the page “${name(a.path)}” <button class="ghost" data-page="${i}:${j}">Show</button></div>`; }
      else if (c.name === "edit_file") out += `<div class="act">✎ changed “${name(a.path)}”</div>`;
      else if (c.name === "web_search") out += `<div class="act">🔎 searched the web: ${esc(a.query ?? "")}</div>`;
      else if (c.name === "read_page") out += `<div class="act">🌐 read ${esc(a.url ?? "")}</div>`;
      else if (c.name === "view_file") out += `<div class="act">👁 looked at “${name(a.path)}”</div>`;
      else if (c.name === "direct") out += `<div class="act">🎭 ${esc(a.direction ?? "")}</div>`;
    });
  });
  return out;
}

async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select();
    document.execCommand("copy"); t.remove();
  }
  const old = btn.textContent; btn.textContent = "✓ Copied"; setTimeout(() => (btn.textContent = old), 1200);
}

// The log as plain text: user words, what the AI said, every tool call with full arguments and result.
function logText(steps, results, first = 0) {
  const out = [];
  steps.forEach((s, n) => {
    const i = first + n;
    for (const m of s.input ?? []) if (m.role === "user") out.push(`\n${m.content.startsWith("[") ? "NOTE" : "USER"}: ${m.content}`);
    const u = s.usage;
    out.push(`\n--- Step ${i + 1} · ${clock(s.t)} · ${(s.ms / 1000).toFixed(1)} s${u ? ` · ${u.hit + u.miss} in (${u.hit} cached) · ${u.out} out` : ""} · ${usd(s.cost || 0)}${s.error ? " · ERROR " + s.error : ""}${s.interrupted ? " · interrupted" : ""}`);
    if (s.output?.content) out.push(`AI: ${s.output.content}`);
    for (const c of s.output?.tool_calls ?? []) {
      let a = null;
      try { a = JSON.parse(c.arguments); } catch {}
      if (a && c.name === "write_file") out.push(`> write_file ${a.path}\n${a.content}`);
      else if (a && c.name === "edit_file") out.push(`> edit_file ${a.path}${a.replace_all ? " (every occurrence)" : ""}\n[replace]\n${a.old_string}\n[with]\n${a.new_string}`);
      else out.push(`> ${c.name} ${a ? JSON.stringify(a) : c.arguments}`);
      const r = results.get(c.id);
      out.push(r == null ? "< (no result sent back)" : `< ${r}`);
    }
  });
  return out.join("\n").trim() + "\n";
}

// Papers can't load anything from the network here either.
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:">`;

function summary(name, a, raw) {
  if (!a) return "(arguments not valid JSON: " + raw.length + " characters)";
  if (name === "point") return `${a.effect ?? ""} ${a.selector ?? (a.region ? JSON.stringify(a.region) : "")}${a.label ? ` [${a.label}]` : ""}${a.final ? " · final" : ""} — “${a.say ?? ""}”`;
  if (name === "write_file") return `${a.path} · ${String(a.content ?? "").split("\n").length} lines`;
  if (name === "edit_file") return `${a.path} · “${String(a.old_string ?? "").slice(0, 60)}” → “${String(a.new_string ?? "").slice(0, 60)}”`;
  return a.path ?? raw.slice(0, 100);
}

function body(name, a, raw) {
  if (name === "write_file" && a) return `<pre>${esc(a.content)}</pre><div class="row"><button class="ghost" data-preview>Preview the page</button></div>`;
  if (name === "edit_file" && a) return `<div class="muted">Replace</div><pre>${esc(a.old_string)}</pre><div class="muted">with${a.replace_all ? " (every occurrence)" : ""}</div><pre>${esc(a.new_string)}</pre>`;
  let pretty = raw;
  try { pretty = JSON.stringify(JSON.parse(raw), null, 2); } catch {}
  return `<pre>${esc(pretty)}</pre>`;
}

setInterval(() => { if ($("auto").checked && !$("app").hidden && !document.hidden) load(); }, 5000);
load(); // signed in with an admin Google account, or the saved password
