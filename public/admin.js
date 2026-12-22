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
  const res = await fetch("/api/admin" + query, { headers: { authorization: "Bearer " + password } });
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
$("logout").addEventListener("click", () => {
  password = "";
  sessionStorage.removeItem("lt-admin");
  showLogin();
});
$("refresh").addEventListener("click", () => load());

async function load() {
  let data;
  try {
    data = await get("?view=overview");
  } catch (e) {
    if (e.login) return showLogin(password ? e.message : "");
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
  renderSessions(data.sessions);
  if (selected) loadSession(selected);
  if ($("usersBox").open) loadUsers();
}

// Accounts: loaded when the "Users" box is opened (and on refresh while it is open).
async function loadUsers() {
  let data;
  try { data = await get("?view=users"); } catch (e) { return void ($("users").innerHTML = `<tr><td class="error">${esc(e.message)}</td></tr>`); }
  const list = data.users ?? [];
  const paid = list.filter((u) => u.plan !== "free").length;
  $("usersCount").textContent = `${list.length} accounts · ${paid} paid`;
  $("users").innerHTML = list.length
    ? `<tr><th>Email</th><th>Plan</th><th>Created</th><th>Last sign-in</th><th>Billing</th></tr>` +
      list.map((u) => `<tr><td>${esc(u.email)}</td><td>${esc(u.plan)}</td><td>${u.created ? time(u.created) : "—"}</td><td>${u.last ? time(u.last) : "—"}</td><td>${esc(u.billingStatus || "—")}${u.renews ? ` <span class="muted">until ${new Date(u.renews).toLocaleDateString()}</span>` : ""}</td></tr>`).join("")
    : `<tr><td class="muted">No accounts yet.</td></tr>`;
}
$("usersBox").addEventListener("toggle", () => { if ($("usersBox").open) loadUsers(); });

function renderStore({ store, settings }) {
  const b = $("storeBadge");
  b.className = "badge " + (store === "redis" ? "good" : store ? "" : "bad");
  b.textContent = store === "redis" ? "Recording: Upstash Redis" : store === "memory" ? "Recording: memory (local dev)" : "Not recording";
  const notes = [];
  if (!store) notes.push("Nothing is being recorded: add an Upstash Redis store to this project in Vercel (Storage → Create → Upstash for Redis, then connect it to the project and redeploy). Until then, this page stays empty.");
  if (!settings.dailyLimit) notes.push("No daily spending limit: set DAILY_LIMIT_USD (for example 2) to stop the AI and the DeepSeek voice for the rest of the day once it is reached.");
  if (!settings.accessCode) notes.push("The app has no access code: anyone with the link can use it on your DeepSeek account. Set ACCESS_CODE to require one.");
  if (settings.mock) notes.push("Mock mode is on: no real AI calls, made-up costs.");
  $("notice").hidden = !notes.length;
  $("notice").innerHTML = notes.map(esc).join("<br>");
}

function renderTiles({ days, settings }) {
  const d = days.at(-1);
  const sum = (k) => days.reduce((s, x) => s + x[k], 0);
  const total30 = sum("ai") + sum("voice");
  const cacheRate = d.tokens ? Math.round((d.cached / d.tokens) * 100) : null;
  const limit = settings.dailyLimit;
  const tiles = [
    ["Today", usd(d.ai + d.voice), `AI ${usd(d.ai)} · voice ${usd(d.voice)}` + (limit ? ` · limit ${usd(limit)}` : "")],
    ["Last 30 days", usd(total30), `AI ${usd(sum("ai"))} · voice ${usd(sum("voice"))}`],
    ["Conversations today", d.sessions, `${sum("sessions")} in 30 days`],
    ["AI requests today", d.steps, d.sessions ? `${(d.steps / d.sessions).toFixed(1)} per conversation` : "—"],
    ["Tokens today", tok(d.tokens), cacheRate == null ? "—" : `${cacheRate}% cached (cheap)`],
    ["Errors today", d.errors, `${sum("errors")} in 30 days`],
  ];
  $("tiles").innerHTML = tiles.map(([l, v, s]) => `<div class="tile"><div class="label">${esc(l)}</div><div class="value">${esc(v)}</div><div class="sub">${esc(s)}</div></div>`).join("");
}

// Stacked bars: AI (blue) under voice (orange), one bar per day, hover for the numbers.
function renderChart(days) {
  const W = 1000, H = 220, L = 52, R = 8, T = 10, B = 26;
  const max = Math.max(0.001, ...days.map((d) => d.ai + d.voice));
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
    const yAi = y(d.ai), yAll = y(d.ai + d.voice);
    const gap = d.ai > 0 && d.voice > 0 ? 2 : 0; // a 2px surface gap between the two parts
    svg += bar(x, y(0), yAi, "var(--ai)", d.voice === 0);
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
      tip.innerHTML = `<b>${d.day}</b><br>AI ${usd(d.ai)} · voice ${usd(d.voice)}<br>Total ${usd(d.ai + d.voice)}<br>${d.sessions} conversations · ${d.steps} requests`;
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
    `<tr><th>Day</th><th class="num">AI</th><th class="num">Voice</th><th class="num">Total</th><th class="num">Conversations</th><th class="num">Requests</th><th class="num">Tokens</th><th class="num">Errors</th></tr>` +
    [...days].reverse().map((d) => `<tr><td>${d.day}</td><td class="num">${usd(d.ai)}</td><td class="num">${usd(d.voice)}</td><td class="num">${usd(d.ai + d.voice)}</td><td class="num">${d.sessions}</td><td class="num">${d.steps}</td><td class="num">${tok(d.tokens)}</td><td class="num">${d.errors}</td></tr>`).join("");
}

function renderSessions(list) {
  const t = $("sessions");
  if (!list.length) return void (t.innerHTML = `<tr><td class="muted">No conversations yet.</td></tr>`);
  t.innerHTML =
    `<tr><th>Last activity</th><th>First message</th><th class="num">Requests</th><th class="num">AI</th><th class="num">Voice</th><th></th></tr>` +
    list.map((s) => `<tr data-id="${esc(s.id)}" class="${s.id === selected ? "sel" : ""}"><td>${time(s.last)}</td><td class="title">${esc(s.title || "—")}</td><td class="num">${s.steps}</td><td class="num">${usd(s.ai)}</td><td class="num">${usd(s.voice)}</td><td>${s.errors ? `<span class="dot" title="errors">${s.errors}</span>` : ""}${s.country ? ` <span class="muted">${esc(s.country)}</span>` : ""}</td></tr>`).join("");
  t.querySelectorAll("tr[data-id]").forEach((tr) => tr.addEventListener("click", () => {
    selected = tr.dataset.id;
    shownSteps = -1;
    openCalls.clear();
    t.querySelectorAll("tr").forEach((r) => r.classList.toggle("sel", r === tr));
    loadSession(selected);
  }));
}

async function loadSession(id) {
  let data;
  try { data = await get("?view=session&id=" + encodeURIComponent(id)); } catch (e) { return void ($("detail").innerHTML = `<p class="error">${esc(e.message)}</p>`); }
  if (id !== selected || data.steps.length === shownSteps) return;
  shownSteps = data.steps.length;
  renderDetail(data.steps);
}

// One conversation: replies (each starts with the user's words), each made of AI steps.
// A step shows what the AI said and each tool call, with the result the browser sent back
// (found in the next step's input). The last calls of a reply may have no result sent back.
function renderDetail(steps) {
  const results = new Map();
  for (const s of steps) for (const m of s.input ?? []) if (m.role === "tool") results.set(m.id, m.content);
  const total = steps.reduce((a, s) => a + (s.cost || 0), 0);
  shownData = steps;
  let html = `<h2>Conversation</h2><div class="muted">${steps.length} AI requests · AI cost ${usd(total)} · started ${steps[0] ? time(steps[0].t) : ""}</div>` +
    `<div class="row"><button class="ghost" data-copy="all">📋 Copy the whole log</button><button class="ghost" data-copy="json">Copy as JSON</button></div>`;
  steps.forEach((s, i) => {
    const user = (s.input ?? []).filter((m) => m.role === "user");
    const words = user.filter((m) => !m.content.startsWith("["));
    if (words.length) html += `<div class="reply">` + words.map((m) => `<div class="userMsg">${esc(m.content)}</div>`).join("");
    for (const m of user.filter((m) => m.content.startsWith("["))) html += `<div class="muted" style="margin:4px 2px">${esc(m.content.slice(0, 200))}</div>`;
    const u = s.usage;
    const tags = [
      s.kind === "choreo" && `<span class="tag">character choreographer</span>`,
      s.kind === "search" && `<span class="tag">web search</span>`,
      s.error && `<span class="tag err">${esc(s.error.slice(0, 160))}</span>`,
      s.interrupted && `<span class="tag warn">interrupted</span>`,
      s.finish === "length" && `<span class="tag warn">cut off (too long)</span>`,
    ].filter(Boolean).join(" ");
    html += `<div class="step"><div class="stepHead"><b>Step ${i + 1}</b><span>${clock(s.t)}</span>` +
      `<span>${s.firstMs != null ? `first token ${(s.firstMs / 1000).toFixed(1)} s · ` : ""}${(s.ms / 1000).toFixed(1)} s</span>` +
      (u ? `<span>${tok(u.hit + u.miss)} in (${tok(u.hit)} cached) · ${tok(u.out)} out</span>` : "") +
      `<span>${usd(s.cost || 0)}</span>${tags}<button class="ghost copyBtn" data-copy="${i}" title="Copy this step">📋</button></div>`;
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
  el.innerHTML = html;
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
if (password) load(); else showLogin();
