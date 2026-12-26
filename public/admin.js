// Admin page: costs, conversations and every step the agent took (tool calls and their results).
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const usd = (x) => "$" + (!x ? "0" : x >= 1 ? x.toFixed(2) : x >= 0.01 ? x.toFixed(3) : x.toFixed(4));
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

// What only an admin may see: hidden until the server has answered with data.
let opened = false;
const ADMIN_PARTS = ["app", "who", "refresh", "logout", "autoLabel"];

function showLogin(message = "") {
  if (opened) return location.reload(); // signed out: nothing already loaded may stay in the page
  ADMIN_PARTS.forEach((id) => { $(id).hidden = true; });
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
  $("app").hidden = true;
  await fetch("/api/logout", { method: "POST" }).catch(() => {});
  location.reload();
});
$("refresh").addEventListener("click", () => { soonLoaded = false; useAt = 0; load(); });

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
  opened = true;
  $("login").hidden = true;
  ADMIN_PARTS.forEach((id) => { $(id).hidden = false; });
  $("who").textContent = data.who ? `Signed in: ${data.who}` : "Opened with the password";
  renderStore(data);
  renderTiles(data);
  gotDays(data.days);
  showCosts();
  if (!userFilter) renderSessions(data.sessions);
  else loadUserSessions();
  if (selected) loadSession(selected);
  if ($("usersBox").open) loadUsers();
  if (!settingsLoaded) loadSettings();
  if (!soonLoaded) loadSoon();
  if (Date.now() - useAt > 60_000) showUsage(true);
}

// ---------- coming soon: the switch, the testers, the email list ----------
let soonLoaded = false, soon = null;
const press = (id, value) => $(id).querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.value === value));
function showSoon(d) {
  soonLoaded = true;
  soon = d.soon;
  $("soonForm").hidden = false;
  $("soonState").className = "badge " + (soon.on ? "" : "good");
  $("soonState").textContent = soon.on ? "ON: only admins and testers can use the app" : "OFF: Bayna is open to everyone";
  press("soonOn", soon.on ? "on" : "off");
  press("soonText", soon.text);
  $("testers").innerHTML = d.testers.map((t) => `<li>${esc(t)} <button type="button" class="ghost" data-remove="${esc(t)}" aria-label="Remove ${esc(t)}">Remove</button></li>`).join("") || `<li class="muted">No testers yet. Admins always have access.</li>`;
  $("emailCount").innerHTML = `<b class="big">${d.emails}</b> email${d.emails === 1 ? "" : "s"} <span class="muted">${Object.entries(d.sources).map(([s, n]) => `${esc(s)} ${n}`).join(" · ")}</span>`;
}
async function loadSoon() {
  try { showSoon(await get("?view=soon")); }
  catch (e) { $("soonState").className = "badge bad"; $("soonState").textContent = `Can't be read (${e.message}). The app stays closed until launch.`; }
}
async function saveSoon(body, done) {
  const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json", ...(password ? { authorization: "Bearer " + password } : {}) }, body: JSON.stringify(body) }).catch(() => null);
  const d = await res?.json().catch(() => ({})) ?? {};
  if (res?.ok) showSoon(d);
  $("soonMsg").textContent = res?.ok ? done : d.error || "Could not save.";
  return !!res?.ok;
}
$("soonOn").addEventListener("click", (e) => {
  const on = e.target.value === "on";
  if (!e.target.value || on === soon.on) return;
  if (!confirm(on ? "Close Bayna? Only admins and testers will be able to use it." : "Open Bayna to everyone now?")) return;
  saveSoon({ soon: { ...soon, on } }, "Saved. The site changes within about a minute.");
});
$("soonText").addEventListener("click", (e) => { if (e.target.value && e.target.value !== soon.text) saveSoon({ soon: { ...soon, text: e.target.value } }, "Saved. The page changes within about a minute."); });
$("soonForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("testerEmail").value.trim();
  if (email && await saveSoon({ tester: { add: email } }, `${email} can sign in with Google and use the app.`)) $("testerEmail").value = "";
});
$("testers").addEventListener("click", (e) => { const t = e.target.dataset?.remove; if (t) saveSoon({ tester: { remove: t } }, `${t} is not a tester any more.`); });
$("emailForget").addEventListener("click", () => { const m = prompt("Email to delete from the list:"); if (m) saveSoon({ forget: m }, "Deleted from the list."); });
$("emailCsv").addEventListener("click", async () => {
  const res = await fetch("/api/admin?view=waitlist", { headers: password ? { authorization: "Bearer " + password } : {} }).catch(() => null);
  if (!res?.ok) return void ($("soonMsg").textContent = "Could not download the list.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download = `bayna-emails-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});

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
const listenFields = (list, chosen) =>
  `<fieldset><legend>Mic: what turns the user's speech into text</legend><div class="scroll"><table class="voices"><tr><th>Version</th><th>Provider</th><th class="num">Per second</th><th class="num">Per minute</th><th class="num">Per hour</th><th class="num">Used in the last 30 days</th></tr>` +
  list.map((l) => {
    const paid = l.usdPerHour > 0, off = !!l.needs;
    return `<tr><td><label class="chk"><input type="radio" name="listen" value="${esc(l.id)}"${l.id === chosen ? " checked" : ""}${off ? " disabled" : ""}> ${esc(l.name)}${l.model ? ` <span class="muted">${esc(l.model)}</span>` : ""}</label>${off ? `<div class="muted">needs ${esc(l.needs)} in Vercel</div>` : l.problem ? `<div class="muted note">last problem, ${time(l.problem.at)}: ${esc(l.problem.text)}</div>` : ""}</td><td>${esc(l.provider)}</td>` +
      (paid ? `<td class="num">$${(l.usdPerHour / 3600).toFixed(5)}</td><td class="num">$${(l.usdPerHour / 60).toFixed(4)}</td><td class="num">$${l.usdPerHour.toFixed(2)}</td><td class="num">${l.usedSeconds ? `${secs(l.usedSeconds)} · ${usd(l.usedUsd)}` : "—"}</td></tr>` : `<td class="num">free</td><td class="num">free</td><td class="num">free</td><td class="num">not counted</td></tr>`);
  }).join("") +
  `</table></div><p class="muted">You pay for the seconds of audio sent, and audio is sent only while someone is talking (plus a few seconds around it). ` +
  `If a version can't be used, the browser's own recognition takes over. Visitors without an account always use the browser's. Google's price is its own estimate for normal speech.</p></fieldset>`;
// Voice profiles: what users pick (by name). Each has a first engine and a fallback, tried in that order for
// every sentence; if neither can speak, the device voice reads it.
const engineLabel = (v) => `${v.provider} · ${v.name} · ${v.usdPerSecond ? "$" + (v.usdPerSecond * 60).toFixed(3) + "/min" : "free"}${v.needs ? ` (needs ${v.needs})` : ""}`;
const engineSelect = (name, engines, sel, none) =>
  `<select name="${name}">${none ? `<option value="">${esc(none)}</option>` : ""}${engines.map((v) => `<option value="${esc(v.id)}"${v.id === sel ? " selected" : ""}>${esc(engineLabel(v))}</option>`).join("")}</select>`;
const profileRow = (p, engines, i, isDefault) =>
  `<tr class="profile"><td><input type="text" name="pname" maxlength="30" placeholder="${p ? "" : "new profile name"}" value="${esc(p?.name ?? "")}"><input type="hidden" name="pid" value="${esc(p?.id ?? "")}"></td>` +
  `<td>${engineSelect("pprimary", engines, p?.primary)}</td><td>${engineSelect("pfallback", engines, p?.fallback, "no fallback (device voice)")}</td>` +
  `<td><input type="radio" name="defaultVoice" value="#${i}"${isDefault ? " checked" : ""}${p ? "" : " disabled"} title="New users start with this profile"></td>` +
  `<td>${p ? `<label class="chk"><input type="checkbox" name="premove"> remove</label>` : ""}</td></tr>`;
const profileFields = (s, engines) =>
  `<fieldset><legend>Voice profiles: what users pick in the app's ⚙ settings (by name only)</legend><div class="scroll"><table class="voices profiles">` +
  `<tr><th>Name users see</th><th>First engine</th><th>Fallback engine</th><th>Default</th><th></th></tr>` +
  `<tr><td>Device voice (free)</td><td class="muted">the user's own device</td><td class="muted">—</td><td><input type="radio" name="defaultVoice" value="browser"${s.defaultVoice === "browser" ? " checked" : ""}></td><td class="muted">always offered</td></tr>` +
  s.profiles.map((p, i) => profileRow(p, engines, i, s.defaultVoice === p.id)).join("") + profileRow(null, engines, s.profiles.length, false) +
  `</table></div><p class="muted">Each sentence tries the first engine, then the fallback, then the device voice. An engine that can't speak (no key, credits or quota used up) is skipped for 10 minutes. Fill in the empty row to add a profile. Visitors without an account always get the device voice.</p></fieldset>`;
// Every engine: provider, price and its last problem.
const engineTable = (engines) =>
  `<fieldset><legend>Voice engines</legend><div class="scroll"><table class="voices"><tr><th>Engine</th><th>Provider</th><th class="num">Per second</th><th class="num">Per minute</th></tr>` +
  engines.map((v) => `<tr><td>${esc(v.name)}${v.needs ? `<div class="muted">needs ${esc(v.needs)} in Vercel</div>` : v.problem ? `<div class="muted note">last problem, ${time(v.problem.at)}: ${esc(v.problem.text)}</div>` : ""}</td><td>${esc(v.provider)}</td>` +
    `<td class="num">$${v.usdPerSecond.toFixed(5)}</td><td class="num">$${(v.usdPerSecond * 60).toFixed(3)}</td></tr>`).join("") +
  `</table></div><p class="muted">Estimated cost while the voice is speaking, at about 15 characters a second. Providers bill by text, not by time.</p></fieldset>`;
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
    profileFields(s, d.voices) +
    engineTable(d.voices) +
    listenFields(d.listen, s.listen) +
    limitFields(s.limits || {}) +
    `<div class="row"><button type="submit">Save</button><span class="muted" id="settingsMsg"></span></div>` +
    `<details class="sys"><summary class="muted">The system prompt every request starts with (${systemPrompt.length.toLocaleString()} characters)</summary><pre>${esc(systemPrompt)}</pre></details>`;
}
$("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const limits = Object.fromEntries(LIMITS.map(([k]) => [k, Number(f.get("lim_" + k))]));
  // The profiles kept, in order; the default is sent as "#n" (its place among them) or "browser".
  const profiles = [];
  let defaultVoice = "browser";
  e.target.querySelectorAll("tr.profile").forEach((tr, i) => {
    const name = tr.querySelector("[name=pname]").value.trim();
    if (!name || tr.querySelector("[name=premove]")?.checked) return;
    if (tr.querySelector("[name=defaultVoice]").checked) defaultVoice = "#" + profiles.length;
    profiles.push({ id: tr.querySelector("[name=pid]").value, name, primary: tr.querySelector("[name=pprimary]").value, fallback: tr.querySelector("[name=pfallback]").value });
  });
  const settings = { model: f.get("model"), effort: f.get("effort"), defaultVoice, profiles, ...(f.get("listen") ? { listen: f.get("listen") } : {}), limits };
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
    ? `<tr><th>Email</th><th>Name</th><th class="num">Conversations</th><th class="num">Questions</th><th class="num">Days used</th><th>Created</th><th>Last sign-in</th></tr>` +
      list.map((u) => `<tr data-uid="${esc(u.id)}" data-email="${esc(u.email)}"><td>${esc(u.email)}</td><td>${esc(u.name)}</td><td class="num">${u.conversations}</td><td class="num">${u.admin ? "admin" : u.asked}</td><td class="num">${u.admin ? "—" : u.daysActive}</td><td>${u.created ? time(u.created) : "—"}</td><td>${u.last ? time(u.last) : "—"}</td></tr>`).join("")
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

// ---------- the cost graph: any dates, by category, provider or model ----------
const DAY_MS = 86400e3, isoDay = (t) => new Date(t).toISOString().slice(0, 10); // days are UTC, as on the server
const costDays = new Map(); // day -> its costs, for every day loaded so far
let costFrom = null; // the oldest day loaded
let filling = false, drawn = "";
const pick = { range: "30", by: "cat", from: "", to: "", ...(() => { try { return JSON.parse(localStorage.getItem("lt-admin-costs")) || {}; } catch { return {}; } })() };

// Colours belong to a name and never change while the page is open. Grey = the model wasn't recorded.
const HUES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"], GREY = "#a9aeb5", REST = "#6b7280";
const NAMES = { ai: "AI", voice: "Voice", mic: "Mic" };
const colours = { cat: new Map([["AI", 0], ["Voice", 1], ["Mic", 2]]), provider: new Map(["DeepSeek", "OpenAI", "ElevenLabs", "Alibaba", "Gemini", "Tavily"].map((n, i) => [n, i])), model: new Map() };
const seriesOf = (c) => (pick.by === "cat" ? NAMES[c.cat] : c[pick.by]);
const noModel = (n) => /not recorded$/i.test(n);
const hue = (n) => (noModel(n) ? GREY : HUES[colours[pick.by].get(n)] ?? REST); // more names than colours: dark grey, still named

function gotDays(days) {
  for (const d of days) costDays.set(d.day, d);
  if (days.length && (!costFrom || days[0].day < costFrom)) costFrom = days[0].day;
  if (days.some((d) => d.unfilled) && !filling) {
    filling = true; // once per visit: find the AI models of older days in the saved conversations
    fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json", ...(password ? { authorization: "Bearer " + password } : {}) }, body: '{"fillModels":true}' })
      .then((r) => (r.ok ? load() : null)).catch(() => {});
  }
}
// The chosen dates, first and last included.
function chosen(p = pick) {
  const today = isoDay(Date.now());
  if (p.range === "custom" && p.from && p.to) return p.from <= p.to ? [p.from, p.to] : [p.to, p.from];
  return [isoDay(Date.now() - ((+p.range || 30) - 1) * DAY_MS), today];
}
async function showCosts() {
  localStorage.setItem("lt-admin-costs", JSON.stringify(pick));
  document.querySelectorAll("#costRange button").forEach((b) => b.setAttribute("aria-pressed", b.value === pick.range));
  document.querySelectorAll("#costBy button").forEach((b) => b.setAttribute("aria-pressed", b.value === pick.by));
  $("costCustom").hidden = pick.range !== "custom";
  const [from, to] = chosen();
  $("costFrom").value = from; $("costTo").value = to;
  $("costFrom").max = $("costTo").max = isoDay(Date.now());
  $("costFrom").min = $("costTo").min = isoDay(Date.now() - 399 * DAY_MS);
  if (costFrom && from < costFrom) {
    $("chart").classList.add("loading");
    const n = Math.min(400, Math.round((Date.parse(isoDay(Date.now())) - Date.parse(from)) / DAY_MS) + 1);
    try { gotDays((await get("?view=costs&days=" + n)).days); } catch (e) { $("costTotal").textContent = "Could not load these dates: " + e.message; return; } finally { $("chart").classList.remove("loading"); }
    if (chosen()[0] !== from) return; // the dates changed meanwhile: that click draws
  }
  drawCosts();
}
function drawCosts() {
  const [from, to] = chosen(), days = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAY_MS) { const day = isoDay(t); days.push(costDays.get(day) ?? { day, costs: [], sessions: 0, steps: 0, tokens: 0, errors: 0 }); }
  const width = $("chart").clientWidth, now = JSON.stringify([pick.by, width, days]);
  if (now === drawn || !width) return;
  drawn = now;
  const totals = new Map();
  for (const d of days) for (const c of d.costs) totals.set(seriesOf(c), (totals.get(seriesOf(c)) ?? 0) + c.usd);
  if (pick.by === "model") for (const [n] of [...totals].sort((a, b) => b[1] - a[1])) if (!noModel(n) && !colours.model.has(n) && colours.model.size < HUES.length) colours.model.set(n, colours.model.size);
  const slot = (n) => (noModel(n) ? 99 : colours[pick.by].get(n) ?? 98);
  const add = (into, d) => { for (const c of d.costs) into.by.set(seriesOf(c), (into.by.get(seriesOf(c)) ?? 0) + c.usd); into.sessions += d.sessions; into.steps += d.steps; };
  const all = { by: new Map(), sessions: 0, steps: 0 };
  days.forEach((d) => add(all, d));
  if (pick.by === "cat") for (const n of Object.values(NAMES)) if (!all.by.has(n)) all.by.set(n, 0); // always the three categories
  const series = [...all.by.keys()].sort((a, b) => slot(a) - slot(b));
  const total = (x) => [...x.by.values()].reduce((s, v) => s + v, 0);
  // One bar per day; per week (from Monday) when there would be too many.
  const weekly = days.length > 92, bars = [];
  for (const d of days) {
    const monday = isoDay(Date.parse(d.day) - ((new Date(d.day).getUTCDay() + 6) % 7) * DAY_MS);
    const key = weekly ? monday : d.day;
    if (bars.at(-1)?.key !== key) bars.push({ key, first: d.day, by: new Map(), sessions: 0, steps: 0 });
    bars.at(-1).last = d.day;
    add(bars.at(-1), d);
  }
  const nice = (day) => new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(from.slice(0, 4) !== to.slice(0, 4) ? { year: "numeric" } : {}) });
  $("costTitle").textContent = weekly ? "Cost per week" : "Cost per day";
  $("costTotal").textContent = `${usd(total(all))} in total, ${from === to ? nice(from) : `${nice(from)} to ${nice(to)}`} (UTC days)`;
  $("costLegend").innerHTML = series.map((n) => `<span><i style="background:${hue(n)}"></i>${esc(n)} <b>${usd(all.by.get(n))}</b></span>`).join("") || `<span>Nothing was spent on these dates.</span>`;
  drawBars($("chart"), bars, series, total, nice, width);
  $("dayTable").innerHTML =
    `<tr><th>Day</th>${series.map((n) => `<th class="num">${esc(n)}</th>`).join("")}<th class="num">Total</th><th class="num">Conversations</th><th class="num">Requests</th><th class="num">Tokens</th><th class="num">Errors</th></tr>` +
    [...days].reverse().map((d) => { const x = { by: new Map(), sessions: 0, steps: 0 }; add(x, d); return `<tr><td>${d.day}</td>${series.map((n) => `<td class="num">${usd(x.by.get(n) ?? 0)}</td>`).join("")}<td class="num">${usd(total(x))}</td><td class="num">${d.sessions}</td><td class="num">${d.steps}</td><td class="num">${tok(d.tokens)}</td><td class="num">${d.errors}</td></tr>`; }).join("");
}
// Stacked bars, hover (or Tab) for the numbers. The costs' graph, and with "opts" the visitors' one.
const COST_BARS = { colour: hue, fmt: usd, max: (v) => niceMax(Math.max(0.001, v)), label: "Cost over time, in US dollars", foot: (b, sum) => `<div><b>${usd(sum)}</b> total</div><div>${b.sessions} conversations · ${b.steps} requests</div>` };
function drawBars(el, bars, series, total, nice, W, opts = COST_BARS) {
  const { colour, fmt } = opts;
  const H = 240, L = 54, R = 8, T = 10, B = 26;
  const max = opts.max(Math.max(0, ...bars.map(total))), y = (v) => T + (H - T - B) * (1 - v / max);
  const slot = (W - L - R) / bars.length, bw = Math.max(2, Math.min(28, slot * 0.65)), every = Math.ceil(bars.length / Math.max(1, Math.floor((W - L) / 70)));
  let svg = [0, max / 2, max].map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join("");
  bars.forEach((b, i) => {
    const x = L + i * slot + (slot - bw) / 2, parts = series.filter((n) => b.by.get(n) > 0);
    let sum = 0;
    parts.forEach((n, k) => {
      const y0 = y(sum) - (k ? 2 : 0), y1 = y((sum += b.by.get(n))), h = y0 - y1; // a 2px gap between the parts
      if (h <= 0.5) return;
      const r = k === parts.length - 1 ? Math.min(4, h, bw / 2) : 0;
      svg += `<path fill="${colour(n)}" d="M${x} ${y0} V${y1 + r} Q${x} ${y1} ${x + r} ${y1} H${x + bw - r} Q${x + bw} ${y1} ${x + bw} ${y1 + r} V${y0} Z"/>`;
    });
    if ((bars.length - 1 - i) % every === 0) svg += `<text class="axis" x="${Math.min(x + bw / 2, W - 22)}" y="${H - 8}" text-anchor="middle">${nice(b.first).split(",")[0]}</text>`;
    svg += `<rect class="hit" tabindex="0" data-i="${i}" x="${L + i * slot}" y="${T}" width="${slot}" height="${H - T - B}"/>`;
  });
  const tip = $("tip");
  tip.hidden = true;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${opts.label}">${svg}</svg>`;
  el.querySelectorAll(".hit").forEach((r) => {
    const b = bars[+r.dataset.i];
    const show = (cx, cy) => {
      tip.innerHTML = `<div>${nice(b.first)}${b.last !== b.first ? " to " + nice(b.last) : ""}</div>` +
        [...series].reverse().filter((n) => b.by.get(n) > 0).map((n) => `<div><i style="background:${colour(n)}"></i><b>${fmt(b.by.get(n))}</b> ${esc(n)}</div>`).join("") + opts.foot(b, total(b));
      tip.hidden = false;
      tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 8, cx + 12)) + "px";
      tip.style.top = Math.min(innerHeight - tip.offsetHeight - 8, cy + 12) + "px";
    };
    r.addEventListener("mousemove", (e) => show(e.clientX, e.clientY));
    r.addEventListener("focus", () => { const q = r.getBoundingClientRect(); show(q.left, q.top + 20); });
    for (const ev of ["mouseleave", "blur"]) r.addEventListener(ev, () => (tip.hidden = true));
  });
}
function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}
$("costRange").addEventListener("click", (e) => {
  if (!e.target.value) return;
  if (e.target.value === "custom") [pick.from, pick.to] = chosen(); // start from the dates on screen
  pick.range = e.target.value;
  showCosts();
});
$("costBy").addEventListener("click", (e) => { if (e.target.value) { pick.by = e.target.value; showCosts(); } });
for (const [id, k] of [["costFrom", "from"], ["costTo", "to"]]) $(id).addEventListener("change", (e) => { if (e.target.value && e.target.checkValidity()) { pick[k] = e.target.value; showCosts(); } });
addEventListener("resize", () => { drawCosts(); drawUsage(); });

// ---------- visitors and usage: any dates, one number at a time in the graph ----------
let useAt = 0, useData = null, useN = 0; // when it was loaded, the answer, for how many days
const look = { range: "30", by: "visitors", from: "", to: "", ...(() => { try { return JSON.parse(localStorage.getItem("lt-admin-usage")) || {}; } catch { return {}; } })() };
const SOURCES = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook", google: "Google", direct: "Direct or not known", other: "Other sites" };
const count = (n) => Math.round(n).toLocaleString("en-US"), few = (n) => (n >= 10 || Number.isInteger(n) ? count(n) : n.toFixed(1));
const sumOf = (o) => Object.values(o).reduce((s, v) => s + v, 0);
// Each number: its name, and its parts on one day.
const USES = {
  visitors: { name: "Visitors", parts: Object.values(SOURCES), of: (d) => Object.fromEntries(Object.entries(d.sources).map(([s, n]) => [SOURCES[s] ?? SOURCES.other, n])) },
  people: { name: "People who asked", parts: ["First day", "Came back", "Without an account"], of: (d) => ({ "First day": d.asked.new ?? 0, "Came back": d.asked.back ?? 0, "Without an account": d.asked.guest ?? 0 }) },
  questions: { name: "Questions", parts: ["With an account", "Without an account"], of: (d) => ({ "With an account": d.questions - d.questionsGuest, "Without an account": d.questionsGuest }) },
  conversations: { name: "Conversations", parts: ["Conversations"], of: (d) => ({ Conversations: d.conversations }) },
  signups: { name: "New accounts", parts: ["New accounts"], of: (d) => ({ "New accounts": d.signups }) },
  emails: { name: "Emails left", parts: ["Emails left"], of: (d) => ({ "Emails left": d.emails }) },
};
const daysTo = (from) => Math.min(400, Math.round((Date.parse(isoDay(Date.now())) - Date.parse(from)) / DAY_MS) + 1);
async function showUsage(again = false) {
  if (!USES[look.by]) look.by = "visitors";
  localStorage.setItem("lt-admin-usage", JSON.stringify(look));
  document.querySelectorAll("#useRange button").forEach((b) => b.setAttribute("aria-pressed", b.value === look.range));
  $("useCustom").hidden = look.range !== "custom";
  const [from, to] = chosen(look), n = Math.max(30, daysTo(from), useN);
  $("useFrom").value = from; $("useTo").value = to;
  $("useFrom").max = $("useTo").max = isoDay(Date.now());
  $("useFrom").min = $("useTo").min = isoDay(Date.now() - 399 * DAY_MS);
  if (again || !useData || n > useN) {
    useAt = Date.now();
    $("useChart").classList.toggle("loading", !again);
    try { const d = await get("?view=usage&days=" + n); useData = d; useN = n; } catch (e) { $("useTotal").textContent = "Could not load the numbers: " + e.message; return; } finally { $("useChart").classList.remove("loading"); }
  }
  drawUsage();
}
function drawUsage() {
  const W = $("useChart").clientWidth;
  if (!useData || !W) return;
  const [from, to] = chosen(look), days = useData.days.filter((d) => d.day >= from && d.day <= to), use = USES[look.by];
  const sum = (f) => days.reduce((s, d) => s + f(d), 0), per = (x) => `${few(x / Math.max(1, days.length))} a day`;
  const all = { visitors: sum((d) => d.visitors), people: sum((d) => sumOf(d.asked)), questions: sum((d) => d.questions), conversations: sum((d) => d.conversations), signups: sum((d) => d.signups), emails: sum((d) => d.emails) };
  const under = { visitors: `${per(all.visitors)} · ${count(sum((d) => d.views))} pages opened`, people: `${per(all.people)} · ${count(sum((d) => d.asked.back ?? 0))} came back`, questions: all.people ? `${few(all.questions / all.people)} per person a day` : "—", conversations: per(all.conversations), signups: per(all.signups), emails: per(all.emails) };
  // The buttons stay the same elements, so the keyboard focus isn't lost at each refresh.
  if (!$("useNums").children.length) $("useNums").innerHTML = Object.entries(USES).map(([k, u]) => `<button type="button" value="${k}"><span class="label">${u.name}</span><span class="value"></span><span class="sub"></span></button>`).join("");
  for (const b of $("useNums").children) { b.setAttribute("aria-pressed", b.value === look.by); b.querySelector(".value").textContent = count(all[b.value]); b.querySelector(".sub").textContent = under[b.value]; }

  const weekly = days.length > 92, bars = [], by = new Map();
  for (const d of days) {
    const key = weekly ? isoDay(Date.parse(d.day) - ((new Date(d.day).getUTCDay() + 6) % 7) * DAY_MS) : d.day;
    if (bars.at(-1)?.key !== key) bars.push({ key, first: d.day, by: new Map() });
    const b = bars.at(-1);
    b.last = d.day;
    for (const [n, v] of Object.entries(use.of(d))) if (v) for (const m of [b.by, by]) m.set(n, (m.get(n) ?? 0) + v);
  }
  const nice = (day) => new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(from.slice(0, 4) !== to.slice(0, 4) ? { year: "numeric" } : {}) });
  const colour = (n) => (n === SOURCES.other ? GREY : HUES[use.parts.indexOf(n)]), series = use.parts.filter((n) => by.get(n)), total = (b) => [...b.by.values()].reduce((s, v) => s + v, 0);
  $("useTotal").textContent = `${use.name.toLowerCase()} per ${weekly ? "week" : "day"}, ${from === to ? nice(from) : `${nice(from)} to ${nice(to)}`} (UTC days)`;
  $("useLegend").innerHTML = !series.length ? "<span>Nothing on these dates yet.</span>" : use.parts.length === 1 ? "" : series.map((n) => `<span><i style="background:${colour(n)}"></i>${esc(n)} <b>${count(by.get(n))}</b></span>`).join("");
  $("tip").hidden = true;
  drawBars($("useChart"), bars, series, total, nice, W, { colour, fmt: count, label: `${use.name} over time`, foot: (b, s) => (use.parts.length > 1 ? `<div><b>${count(s)}</b> total</div>` : s ? "" : "<div>0</div>"),
    max: (v) => { let m = 2; while (m < v) m = String(m)[0] === "4" ? m * 2.5 : m * 2; return m; } }); // 2, 4, 10, 20, 40, 100: half of it is a whole number

  // The path of the people first known on these dates.
  const path = { known: 0, account: 0, asked: 0, back: 0 };
  for (const d of days) for (const k in path) path[k] += d.path[k];
  $("usePath").innerHTML = `<h3>The path <span class="muted">of the people who first left an email or made an account on these dates, up to now</span></h3>` +
    [["known", "Left an email or made an account"], ["account", "Made an account"], ["asked", "Asked a question"], ["back", "Asked again on another day"]].map(([k, name]) =>
      `<div class="step"><span>${name}</span><div class="track"><i style="width:${path.known ? (path[k] / path.known) * 100 : 0}%"></i></div><b>${count(path[k])}</b><span class="muted">${path.known ? Math.round((path[k] / path.known) * 100) + "%" : ""}</span></div>`).join("");
  const lands = {};
  for (const d of days) for (const [c, v] of Object.entries(d.countries)) lands[c] = (lands[c] ?? 0) + v;
  const names = new Intl.DisplayNames("en", { type: "region" }), top = Object.entries(lands).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, v]) => { let n = c; try { n = names.of(c); } catch {} return `${n} ${count(v)}`; });
  $("useNote").textContent = (top.length ? `Visitors by country: ${top.join(", ")}. ` : "") + (useData.problem ? useData.problem + " " : "") +
    `Visitors are counted since ${useData.since ? new Date(useData.since).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "today"}, without cookies. The totals add up the days: someone who comes on two days, or on a phone and a computer, counts twice. Admins (you) are not counted when signed in.`;
  $("useTable").innerHTML = `<tr><th>Day</th>${["Visitors", "Pages opened", "People who asked", "Came back", "Questions", "Conversations", "New accounts", "Emails left"].map((h) => `<th class="num">${h}</th>`).join("")}</tr>` +
    [...days].reverse().map((d) => `<tr><td>${d.day}</td>${[d.visitors, d.views, sumOf(d.asked), d.asked.back ?? 0, d.questions, d.conversations, d.signups, d.emails].map((v) => `<td class="num">${count(v)}</td>`).join("")}</tr>`).join("");
}
$("useRange").addEventListener("click", (e) => {
  if (!e.target.value) return;
  if (e.target.value === "custom") [look.from, look.to] = chosen(look);
  look.range = e.target.value;
  showUsage();
});
$("useNums").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { look.by = b.value; showUsage(); } });
for (const [id, k] of [["useFrom", "from"], ["useTo", "to"]]) $(id).addEventListener("change", (e) => { if (e.target.value && e.target.checkValidity()) { look[k] = e.target.value; showUsage(); } });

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
