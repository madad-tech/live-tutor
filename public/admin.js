// Admin page: costs, conversations and every step the agent took (tool calls and their results).
const $ = (id) => document.getElementById(id);
import { createTimeline } from "./admin-timeline.js";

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
}

function renderStore({ store, settings }) {
  const b = $("storeBadge");
  b.className = "badge " + (store === "redis" ? "good" : store ? "" : "bad");
  b.textContent = store === "redis" ? "Recording: Upstash Redis" : store === "memory" ? "Recording: memory (local dev)" : "Not recording";
  const notes = [];
  if (!store) notes.push("Nothing is being recorded: add an Upstash Redis store to this project in Vercel (Storage → Create → Upstash for Redis, then connect it to the project and redeploy). Until then, this page stays empty.");
  if (!settings.dailyLimit) notes.push("No daily spending limit: set DAILY_LIMIT_USD (for example 2) to stop the AI and the DeepSeek voice for the rest of the day once it is reached.");
  if (!settings.accessCode) notes.push("The app has no access code: anyone with the link can use it on your DeepSeek account. Set ACCESS_CODE to require one.");
  if (settings.mock) notes.push("Mock mode is on: no real DeepSeek calls, made-up costs.");
  if (!settings.master) notes.push("Dual mode (GPT voice + DeepSeek drawing) is not set up: add OPENAI_API_KEY.");
  $("notice").hidden = !notes.length;
  $("notice").innerHTML = notes.map(esc).join("<br>");
}

const dayTotal = (d) => d.ai + d.voice + d.master;
function renderTiles({ days, settings }) {
  const d = days.at(-1);
  const sum = (k) => days.reduce((s, x) => s + x[k], 0);
  const cacheRate = d.tokens ? Math.round((d.cached / d.tokens) * 100) : null;
  const limit = settings.dailyLimit;
  const split = (ai, voice, master) => `DeepSeek ${usd(ai)} · DS voice ${usd(voice)} · GPT ${usd(master)}`;
  const tiles = [
    ["Today", usd(dayTotal(d)), split(d.ai, d.voice, d.master) + (limit ? ` · limit ${usd(limit)}` : "")],
    ["Last 30 days", usd(sum("ai") + sum("voice") + sum("master")), split(sum("ai"), sum("voice"), sum("master"))],
    ["Conversations today", d.sessions, `${sum("sessions")} in 30 days`],
    ["GPT voice today", usd(d.master), d.masterTurns ? `${d.masterTurns} responses · ${usd(d.master / d.masterTurns)} each` : "no responses"],
    ["DeepSeek requests today", d.steps, `${tok(d.tokens)} tokens` + (cacheRate == null ? "" : `, ${cacheRate}% cached`)],
    ["Errors today", d.errors, `${sum("errors")} in 30 days`],
  ];
  $("tiles").innerHTML = tiles.map(([l, v, s]) => `<div class="tile"><div class="label">${esc(l)}</div><div class="value">${esc(v)}</div><div class="sub">${esc(s)}</div></div>`).join("");
}

// Stacked bars: AI (blue) under voice (orange), one bar per day, hover for the numbers.
function renderChart(days) {
  const W = 1000, H = 220, L = 52, R = 8, T = 10, B = 26;
  const max = Math.max(0.001, ...days.map(dayTotal));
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
    // Stacked parts with a 2px gap between them; the top one gets rounded corners.
    const parts = [[d.ai, "var(--ai)"], [d.voice, "var(--voice)"], [d.master, "var(--master)"]].filter(([v]) => v > 0);
    let base = 0;
    parts.forEach(([v, color], k) => {
      svg += bar(x, y(base) - (k ? 2 : 0), y(base + v), color, k === parts.length - 1);
      base += v;
    });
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
      tip.innerHTML = `<b>${d.day}</b><br>DeepSeek AI ${usd(d.ai)} · DeepSeek voice ${usd(d.voice)}<br>GPT voice ${usd(d.master)} (${d.masterTurns} responses)<br>Total ${usd(dayTotal(d))}<br>${d.sessions} conversations · ${d.steps} DeepSeek requests`;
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
    `<tr><th>Day</th><th class="num">DeepSeek AI</th><th class="num">DeepSeek voice</th><th class="num">GPT voice</th><th class="num">Total</th><th class="num">Conversations</th><th class="num">DeepSeek requests</th><th class="num">GPT responses</th><th class="num">Tokens</th><th class="num">Errors</th></tr>` +
    [...days].reverse().map((d) => `<tr><td>${d.day}</td><td class="num">${usd(d.ai)}</td><td class="num">${usd(d.voice)}</td><td class="num">${usd(d.master)}</td><td class="num">${usd(dayTotal(d))}</td><td class="num">${d.sessions}</td><td class="num">${d.steps}</td><td class="num">${d.masterTurns}</td><td class="num">${tok(d.tokens)}</td><td class="num">${d.errors}</td></tr>`).join("");
}

function renderSessions(list) {
  const t = $("sessions");
  if (!list.length) return void (t.innerHTML = `<tr><td class="muted">No conversations yet.</td></tr>`);
  t.innerHTML =
    `<tr><th>Last activity</th><th>Mode</th><th>First message</th><th class="num" title="DeepSeek requests / GPT responses">Requests</th><th class="num">DeepSeek</th><th class="num">GPT</th><th class="num">Total</th><th></th></tr>` +
    list.map((s) => `<tr data-id="${esc(s.id)}" class="${s.id === selected ? "sel" : ""}"><td>${time(s.last)}</td><td><span class="mode ${s.mode === "dual" ? "dual" : ""}">${s.mode === "dual" ? "dual" : "DeepSeek"}</span></td><td class="title">${esc(s.title || "—")}</td><td class="num">${s.steps}${s.masterTurns ? " / " + s.masterTurns : ""}</td><td class="num">${usd(s.ai + s.voice)}</td><td class="num">${s.master ? usd(s.master) : "—"}</td><td class="num">${usd(s.ai + s.voice + s.master)}</td><td>${s.errors ? `<span class="dot" title="errors">${s.errors}</span>` : ""}${s.country ? ` <span class="muted">${esc(s.country)}</span>` : ""}</td></tr>`).join("");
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
  const first = shownSteps === -1;
  shownSteps = data.steps.length;
  const steps = [...data.steps].sort((a, b) => a.t - b.t);
  const last = steps.length ? Math.max(...steps.map((s) => s.t + (s.ms || 0))) : 0;
  timeline.show(id, steps, { live: Date.now() - last < 90_000 });
  renderDetail(steps);
  if (first) $("timeline").scrollIntoView({ behavior: "smooth", block: "start" });
}

// The timeline graph above the conversation; clicking an event opens its step in the list.
const timeline = createTimeline($("timeline"), {
  onPick(i) {
    const el = document.querySelector(`#detail .step[data-i="${i}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  },
});
// While following a live conversation, fetch new steps every 2 seconds.
setInterval(() => { if (selected && timeline.following() && !document.hidden) loadSession(selected); }, 2000);

// One conversation as a timeline, in the order things happened. Each reply starts with what the
// student said. In dual mode, GPT voice responses (purple) and DeepSeek drawing requests (blue)
// interleave: GPT asks for a drawing, DeepSeek draws it in stages, each stage reaches GPT as a
// board update, GPT explains it with the pointer.
// A DeepSeek step shows what it said and each tool call, with the result the browser sent back
// (found in the next DeepSeek step's input). The last calls of a reply may have no result.
const isMaster = (s) => s.kind === "master";
const sec = (ms) => (ms / 1000).toFixed(1) + " s";

function renderDetail(raw) {
  const steps = [...raw].sort((a, b) => a.t - b.t);
  const results = new Map();
  for (const s of steps) for (const m of s.input ?? []) if (m.role === "tool") results.set(m.id, m.content);
  const ds = steps.filter((s) => !isMaster(s)), gpt = steps.filter(isMaster);
  const dsCost = ds.reduce((a, s) => a + (s.cost || 0), 0), gptCost = gpt.reduce((a, s) => a + (s.cost || 0), 0);
  const firsts = gpt.map((s) => s.firstAudioMs).filter((v) => v != null);
  const draws = ds.filter((s) => (s.input ?? []).some((m) => m.content?.startsWith("[Master]"))).length;
  const t0 = steps[0]?.t ?? 0;
  const span = steps.length ? Math.max(...steps.map((s) => s.t + (s.ms || 0))) - t0 : 0;
  const errors = steps.filter((s) => s.error).length;
  let html = `<div class="cardHead"><h2>Conversation</h2><div class="spacer"></div>` +
    `<button class="ghost" type="button" id="copyText" title="Copy the whole conversation, every detail, as plain text">Copy as text</button>` +
    `<button class="ghost" type="button" id="exportText" title="Download the whole conversation, every detail, as a .txt file">Download as text</button></div>` +
    `<div class="muted">started ${steps[0] ? time(t0) : ""} · ${sec(span)} from first to last step</div>` +
    `<div class="summary">` +
    `<span>Total <b>${usd(dsCost + gptCost)}</b></span>` +
    (gpt.length ? `<span>GPT voice <b>${usd(gptCost)}</b> · ${gpt.length} responses${firsts.length ? ` · voice starts after ${sec(firsts.reduce((a, b) => a + b, 0) / firsts.length)} on average` : ""}</span>` : "") +
    `<span>DeepSeek <b>${usd(dsCost)}</b> · ${ds.length} requests${draws ? ` for ${draws} drawing${draws > 1 ? "s" : ""}` : ""}</span>` +
    (errors ? `<span class="error">${errors} with errors</span>` : "") +
    `</div>`;
  let open = false;
  steps.forEach((s, i) => {
    const inputs = (s.input ?? []).filter((m) => m.role === "user");
    // The student's own words open a new reply.
    const words = inputs.filter((m) => !m.content.startsWith("[") || /The student says:/.test(m.content));
    if (words.length) {
      if (open) html += `</div>`;
      html += `<div class="reply">` + words.map((m) => `<div class="userMsg">${esc(m.content.replace(/^[\s\S]*The student says: /, ""))}</div>`).join("");
      open = true;
    }
    html += isMaster(s) ? masterStep(s, i, t0) : deepseekStep(s, i, t0, inputs, results);
  });
  if (open) html += `</div>`;
  const el = $("detail");
  el.innerHTML = html;
  $("exportText").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([conversationText(steps)], { type: "text/plain;charset=utf-8" }));
    a.download = `live-tutor-${new Date(t0).toISOString().slice(0, 16).replace(/[:T]/g, "-")}-${selected.slice(0, 8)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("copyText").addEventListener("click", async (e) => {
    try {
      await navigator.clipboard.writeText(conversationText(steps));
      e.target.textContent = "Copied ✓";
    } catch {
      e.target.textContent = "Copy failed";
    }
    setTimeout(() => (e.target.textContent = "Copy as text"), 2000);
  });
  el.querySelectorAll(".callHead").forEach((h) => h.addEventListener("click", () => {
    const call = h.parentElement;
    call.classList.toggle("open");
    call.classList.contains("open") ? openCalls.add(call.dataset.key) : openCalls.delete(call.dataset.key);
  }));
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

// What started a step, other than the student's words: board updates, the student's actions on
// the board, automatic nudges, the drawing task GPT gave.
function triggers(inputs) {
  return inputs.map((m) => {
    const c = m.content;
    const board = c.match(/^\[Board:[^\]]*\]\n?([\s\S]*?)(\n\nThe student says:|\n\[Automatic|$)/);
    if (board) return `<div class="trigger student">✋ ${esc(board[1].trim())}</div>`;
    if (/The student says:/.test(c) || !c.startsWith("[")) return "";
    if (c.startsWith("[Board update]")) return `<div class="trigger board">${esc(c.replace(/\[Board update\] /g, "▸ "))}</div>`;
    if (c.startsWith("[Master]")) return `<div class="trigger task">✏️ Task from GPT: ${esc(c.slice(9))}</div>`;
    if (c.startsWith("[Context")) return `<div class="trigger">↺ Connected with the lesson so far (${c.split("\n").length - 1} lines of context)</div>`;
    return `<div class="trigger">⚙ ${esc(c.slice(0, 300))}</div>`;
  }).join("");
}

function head(s, t0, who, extra) {
  return `<div class="stepHead"><span class="who">${who}</span><span>${clock(s.t)} · +${sec(s.t - t0)}</span>${extra}</div>`;
}

function masterStep(s, i, t0) {
  const u = s.usage;
  const why = { afterPoint: "after a point", continue: "asked to continue" }[s.why] ?? "";
  const tags = [
    s.error && `<span class="tag err">${esc(s.error.slice(0, 160))}</span>`,
    s.status && !/^completed/.test(s.status) && `<span class="tag warn">${esc(s.status)}</span>`,
  ].filter(Boolean).join(" ");
  let html = `<div class="step master" data-i="${i}">` + head(s, t0, "GPT voice",
    (why ? `<span>${why}</span>` : "") +
    `<span>${s.firstAudioMs != null ? `voice after ${sec(s.firstAudioMs)} · ` : ""}${s.ms != null ? sec(s.ms) : ""}</span>` +
    (u ? `<span title="in: text ${u.text}, audio ${u.audio}, image ${u.image} (${u.cached} cached) · out: text ${u.textOut}, audio ${u.audioOut}">${tok(u.text + u.audio + u.image)} in (${tok(u.cached)} cached, ${tok(u.audio)} audio) · ${tok(u.textOut + u.audioOut)} out (${tok(u.audioOut)} audio)</span>` : "") +
    `<span>${usd(s.cost || 0)}</span>${tags}`);
  html += triggers((s.input ?? []).filter((m) => m.role === "user"));
  if (s.said) html += `<div class="said">${esc(s.said)}</div>`;
  (s.calls ?? []).forEach((c, j) => {
    let args = null;
    try { args = JSON.parse(c.arguments); } catch {}
    const bad = /^Error/.test(c.result ?? "");
    html += callBlock(`m${i}:${j}`, c.name, args, c.arguments, `<div class="result ${bad ? "bad" : ""}">↳ ${esc(c.result ?? "")}</div>`);
  });
  return html + `</div>`;
}

function deepseekStep(s, i, t0, inputs, results) {
  const u = s.usage;
  const tags = [
    s.error && `<span class="tag err">${esc(s.error.slice(0, 160))}</span>`,
    s.interrupted && `<span class="tag warn">interrupted</span>`,
    s.finish === "length" && `<span class="tag warn">cut off (too long)</span>`,
  ].filter(Boolean).join(" ");
  let html = `<div class="step ${s.mode === "draw" ? "draw" : "chat"}" data-i="${i}">` + head(s, t0, s.mode === "draw" ? "DeepSeek · drawing" : "DeepSeek",
    `<span>${s.firstMs != null ? `first token ${sec(s.firstMs)} · ` : ""}${sec(s.ms)}</span>` +
    (u ? `<span>${tok(u.hit + u.miss)} in (${tok(u.hit)} cached) · ${tok(u.out)} out</span>` : "") +
    `<span>${usd(s.cost || 0)}</span>${tags}`);
  html += triggers(inputs);
  if (s.output?.content) html += `<div class="said">${esc(s.output.content)}</div>`;
  // The app ends a reply on a "final" point (or the drawer's "done" call) only when every call worked.
  const endedOk = (s.output?.tool_calls ?? []).some((c) => /"(final|done)"\s*:\s*true/.test(c.arguments)) &&
    !(s.output.tool_calls ?? []).some((c) => results.has(c.id));
  (s.output?.tool_calls ?? []).forEach((c, j) => {
    let args = null;
    try { args = JSON.parse(c.arguments); } catch {}
    const res = results.get(c.id);
    const bad = res != null && /^Error|errors when it runs|Problem:|Not run/.test(res);
    html += callBlock(`${i}:${j}`, c.name, args, c.arguments,
      `<div class="result ${res == null ? (endedOk ? "" : "none") : bad ? "bad" : ""}">${res == null ? (endedOk ? "↳ done (the reply ended here, so no result was sent back)" : "↳ no result sent back (the reply ended, or it was interrupted)") : "↳ " + esc(res.length > 600 ? res.slice(0, 600) + " …" : res)}</div>`);
  });
  return html + `</div>`;
}

function callBlock(key, name, args, raw, result) {
  return `<div class="call${openCalls.has(key) ? " open" : ""}" data-key="${key}">` +
    `<div class="callHead"><span class="callName">${esc(name)}</span><span class="callSum">${esc(summary(name, args, raw))}</span></div>` +
    result + `<div class="callBody">${body(name, args, raw)}</div></div>`;
}

// The whole conversation as plain text, nothing cut: every step in order with what it was sent,
// what it said, every tool call with its full arguments (pages included) and the result it got
// back, timing, tokens and cost. For reading, searching, or pasting into another chat.
function conversationText(steps) {
  const results = new Map();
  for (const s of steps) for (const m of s.input ?? []) if (m.role === "tool") results.set(m.id, m.content);
  const t0 = steps[0]?.t ?? 0;
  const ds = steps.filter((s) => !isMaster(s)), gpt = steps.filter(isMaster);
  const sum = (list) => list.reduce((a, s) => a + (s.cost || 0), 0);
  const line = "=".repeat(78), thin = "-".repeat(78);
  const indent = (text, pre = "    ") => String(text ?? "").replace(/\n/g, "\n" + pre);
  const pretty = (raw) => { try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; } };
  const out = [
    "LIVE TUTOR - CONVERSATION EXPORT",
    line,
    `Conversation id: ${selected}`,
    `Started:         ${new Date(t0).toISOString()}`,
    `Mode:            ${gpt.length ? "dual (GPT voice + DeepSeek drawing)" : "DeepSeek only"}`,
    `Total cost:      ${usd(sum(steps))}`,
    gpt.length ? `GPT voice:       ${usd(sum(gpt))} in ${gpt.length} responses` : null,
    `DeepSeek:        ${usd(sum(ds))} in ${ds.length} requests`,
    `Steps with errors: ${steps.filter((s) => s.error).length}`,
    line,
    "",
  ].filter((x) => x != null);
  steps.forEach((s, i) => {
    const at = `${new Date(s.t).toISOString().slice(11, 23)} (+${sec(s.t - t0)})`;
    if (isMaster(s)) {
      const u = s.usage;
      out.push(thin, `#${i + 1}  GPT VOICE (${s.model ?? ""})  ${at}`, thin);
      out.push(`  started by:   ${s.why === "afterPoint" ? "a point result" : s.why === "continue" ? "automatic 'continue' nudge" : "new input"}`);
      out.push(`  status:       ${s.status ?? ""}${s.error ? "  ERROR: " + s.error : ""}`);
      out.push(`  timing:       ${s.firstAudioMs != null ? `voice after ${sec(s.firstAudioMs)}, ` : ""}${s.ms != null ? `done after ${sec(s.ms)}` : ""}`);
      if (u) out.push(`  tokens in:    text ${u.text}, audio ${u.audio}, image ${u.image} (cached ${u.cached})`, `  tokens out:   text ${u.textOut}, audio ${u.audioOut}`);
      out.push(`  cost:         ${usd(s.cost || 0)}`);
      for (const m of s.input ?? []) out.push("", "  >> INPUT:", "    " + indent(m.content));
      if (s.said) out.push("", "  << SAID:", "    " + indent(s.said));
      for (const c of s.calls ?? []) out.push("", `  << TOOL CALL ${c.name}:`, "    " + indent(pretty(c.arguments)), "  -> RESULT:", "    " + indent(c.result));
    } else {
      const u = s.usage;
      out.push(thin, `#${i + 1}  DEEPSEEK${s.mode === "draw" ? " DRAWING" : ""} (${s.model ?? ""})  ${at}`, thin);
      out.push(`  timing:       ${s.firstMs != null ? `first token ${sec(s.firstMs)}, ` : ""}done after ${sec(s.ms || 0)}${s.finish ? `, finish: ${s.finish}` : ""}${s.interrupted ? ", INTERRUPTED" : ""}`);
      if (u) out.push(`  tokens:       ${u.hit + u.miss} in (${u.hit} cached, ${u.miss} not), ${u.out} out`);
      out.push(`  cost:         ${usd(s.cost || 0)}`);
      if (s.error) out.push(`  ERROR:        ${s.error}`);
      for (const m of s.input ?? []) {
        if (m.role === "tool") out.push("", `  >> TOOL RESULT (${m.id}):`, "    " + indent(m.content));
        else out.push("", `  >> ${m.role.toUpperCase()}:`, "    " + indent(m.content));
      }
      if (s.output?.content) out.push("", "  << SAID:", "    " + indent(s.output.content));
      for (const c of s.output?.tool_calls ?? []) {
        let a = null;
        try { a = JSON.parse(c.arguments); } catch {}
        out.push("", `  << TOOL CALL ${c.name} (${c.id}):`);
        if (a && typeof a === "object") {
          for (const [k, v] of Object.entries(a)) {
            if (typeof v === "string" && v.includes("\n")) out.push(`    ${k}:`, "      | " + indent(v, "      | "));
            else out.push(`    ${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
          }
        } else out.push("    (arguments not valid JSON)", "    " + indent(c.arguments));
        const r = results.get(c.id);
        out.push("  -> RESULT:", "    " + (r == null ? "(no result sent back: the reply ended here, or it was interrupted)" : indent(r)));
      }
    }
    out.push("");
  });
  out.push(line, "END", "");
  return out.join("\n");
}

// Papers can't load anything from the network here either.
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:">`;

function summary(name, a, raw) {
  if (!a) return "(arguments not valid JSON: " + raw.length + " characters)";
  if (name === "point") return `${a.path ? a.path + " · " : ""}${a.effect ?? ""} ${a.selector ?? (a.region ? JSON.stringify(a.region) : "")}${a.label ? ` [${a.label}]` : ""}${a.final ? " · final" : ""}${a.say ? ` — “${a.say}”` : ""}`;
  if (name === "draw") return a.task ?? "";
  if (name === "stay_quiet") return "(said nothing)";
  const stage = a.stage ? ` — ${a.stage}` : "", done = a.done ? " · done" : "";
  if (name === "write_file") return `${a.path} · ${String(a.content ?? "").split("\n").length} lines${done}${stage}`;
  if (name === "edit_file") return a.stage ? `${a.path}${done}${stage}` : `${a.path} · “${String(a.old_string ?? "").slice(0, 60)}” → “${String(a.new_string ?? "").slice(0, 60)}”`;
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
