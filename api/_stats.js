// How many people come and what they do, for the admin page ("Visitors and usage"). No cookies, no outside service.
// Admins' own visits and questions are not counted. Days are UTC, like the costs.
//
// A visitor is told apart within one day only: a code made from the IP address (its first half for IPv6), the browser's
// name and a random key that is thrown away after 2 days. So nobody can be followed from one day to the next, and the
// codes can't be turned back into addresses. After that only the day's totals are left.
//
//   lt:stats:<day>     hash of totals, kept 400 days: visitors, views, src:<source>, country:<XX>,
//                      questions, questionsGuest, conversations, asked:new | asked:back | asked:guest (people who asked)
//   lt:visitors:<day>, lt:askers:<day>, lt:convs:<day>   sets, who was already counted that day       2 days
//   lt:statskey:<day>  the day's random key                                                              2 days
//   lt:stats:since     when counting began (ms); lt:stats:filled: the questions from before it were added
//   lt:user:<uid>      asked (questions), daysActive, lastActive (day)
import { redis, storeKind, today, sessionSteps } from "./_lib.js";
import { isAdminUser, adminEmails } from "./_settings.js";
import { waitlist, sourceOf } from "./_waitlist.js";

const DAY = 86400, KEEP = 400 * DAY, SHORT = 2 * DAY;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp\/|curl|python|monitor/i;
const keyOf = (d) => `lt:stats:${d}`;
const hashOf = (flat) => { const o = {}; for (let i = 0; i + 1 < (flat?.length ?? 0); i += 2) o[flat[i]] = flat[i + 1]; return o; };
const num = (v) => +v || 0;

let daily = { day: "", key: "" }; // kept in memory: one request to the store less per visit
async function dayKey(d) {
  if (daily.day !== d) {
    const [, key] = await redis([["SET", `lt:statskey:${d}`, crypto.randomUUID() + crypto.randomUUID(), "NX", "EX", SHORT], ["GET", `lt:statskey:${d}`]]);
    daily = { day: d, key };
  }
  return daily.key;
}
async function code(text, d) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${await dayKey(d)}|${text}`));
  return Buffer.from(h).toString("base64url").slice(0, 16);
}
function ipOf(request) {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
  return ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
}
const agentOf = (request) => (request.headers.get("user-agent") ?? "").slice(0, 300);

// The link's utm_source, else the site they came from, else the app whose built-in browser this is.
const SITES = [[/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)(facebook\.com|fb\.com)$/, "facebook"], [/(^|\.)google\.[a-z.]+$/, "google"]];
const APPS = [[/Instagram/, "instagram"], [/musical_ly|TikTok|Bytedance/i, "tiktok"], [/FBAN|FBAV/, "facebook"]];
export function visitSource(utm, ref, agent) {
  if (String(utm ?? "").trim()) return sourceOf(utm);
  const host = String(ref ?? "").toLowerCase().slice(0, 100), find = (list, s) => list.find(([re]) => re.test(s))?.[1];
  return find(SITES, host) ?? find(APPS, agent) ?? (host ? "other" : "direct");
}

// A page was opened.
export async function recordVisit(request, user, { source, ref } = {}) {
  const agent = agentOf(request);
  if (!storeKind() || !agent || BOT.test(agent) || isAdminUser(user)) return;
  const d = today(), k = keyOf(d), seen = `lt:visitors:${d}`, who = await code(`${ipOf(request)}|${agent}`, d);
  // At most 300 page views an hour from one address, so nobody can blow up the numbers by reloading.
  const rate = `lt:visitrate:${await code(ipOf(request), d)}:${Math.floor(Date.now() / 3600_000)}`;
  const [n] = await redis([["INCR", rate], ["EXPIRE", rate, 3600]]);
  if (n > 300) return;
  const [isNew] = await redis([["SADD", seen, who], ["EXPIRE", seen, SHORT], ["HINCRBY", k, "views", 1], ["EXPIRE", k, KEEP]]);
  if (!isNew) return;
  const country = request.headers.get("x-vercel-ip-country") ?? "";
  await redis([
    ["HINCRBY", k, "visitors", 1],
    ["HINCRBY", k, `src:${visitSource(source, ref, agent)}`, 1],
    ...(/^[A-Z]{2}$/.test(country) ? [["HINCRBY", k, `country:${country}`, 1]] : []),
    ["SET", "lt:stats:since", Date.now(), "NX"],
  ]);
}

// The words that start a new reply, and not a note the app sends by itself.
export const isQuestion = (text) => !/^\s*\[Automatic (note|: screenshot|: page)/.test(text) && !/\[Automatic: the student said nothing/.test(text);

// A question was let through to the tutor. user: an account (with its lastActive) or a guest.
export async function recordQuestion(request, user, session) {
  if (!storeKind() || !user?.id || isAdminUser(user)) return;
  const d = today(), k = keyOf(d), askers = `lt:askers:${d}`, convs = `lt:convs:${d}`, me = `lt:user:${user.id}`;
  const who = user.guest ? `guest:${await code(`${ipOf(request)}|${agentOf(request)}`, d)}` : user.id;
  const [isNew, , newConv] = await redis([["SADD", askers, who], ["EXPIRE", askers, SHORT], ...(session ? [["SADD", convs, session], ["EXPIRE", convs, SHORT]] : [])]);
  const back = user.lastActive && user.lastActive < d;
  await redis([
    ["HINCRBY", k, "questions", 1],
    ...(user.guest ? [["HINCRBY", k, "questionsGuest", 1]] : [["HINCRBY", me, "asked", 1]]),
    ...(newConv ? [["HINCRBY", k, "conversations", 1]] : []),
    ...(isNew ? [["HINCRBY", k, `asked:${user.guest ? "guest" : back ? "back" : "new"}`, 1]] : []),
    ...(isNew && !user.guest ? [["HINCRBY", me, "daysActive", 1], ["HSET", me, "lastActive", d]] : []),
    ["EXPIRE", k, KEEP],
    ["SET", "lt:stats:since", Date.now(), "NX"],
  ]);
}

async function accounts() {
  const [ids] = await redis([["SMEMBERS", "lt:users"]]);
  return (await redis((ids ?? []).map((id) => ["HGETALL", `lt:user:${id}`]))).map(hashOf).filter((u) => u.id);
}

// Once: the questions of the last 30 days, from before counting began, are in the saved conversations.
async function fill(users) {
  const [first, since] = await redis([["SET", "lt:stats:filled", Date.now(), "NX"], ["GET", "lt:stats:since"]]);
  if (first !== "OK") return;
  try {
    const before = num(since) || Date.now(), skip = new Set(users.filter(isAdminUser).map((u) => u.id)), known = new Set(users.map((u) => u.id));
    const [ids] = await redis([["ZREVRANGE", "lt:sessions", 0, -1]]);
    const queue = [...(ids ?? [])], stop = Date.now() + 25_000, byDay = {}, days = {}, asked = {};
    await Promise.all([...Array(6)].map(async () => {
      while (queue.length) {
        if (Date.now() > stop) throw new Error("too many conversations to read in one go");
        const id = queue.shift();
        for (const s of await sessionSteps(id)) {
          const last = s.input?.at(-1);
          if (s.kind || !s.uid || skip.has(s.uid) || !(s.t < before) || last?.role !== "user" || !isQuestion(String(last.content)) || /allowance used up|free pool full|daily limit/.test(s.error ?? "")) continue;
          const d = today(new Date(s.t)), x = (byDay[d] ??= { questions: 0, questionsGuest: 0, people: new Set(), convs: new Set() });
          x.questions++; x.people.add(s.uid); x.convs.add(id);
          if (s.uid.startsWith("guest_")) x.questionsGuest++;
          else { (days[s.uid] ??= new Set()).add(d); asked[s.uid] = (asked[s.uid] ?? 0) + 1; }
        }
      }
    }));
    const cmds = [];
    for (const [d, x] of Object.entries(byDay)) {
      const n = { questions: x.questions, questionsGuest: x.questionsGuest, conversations: x.convs.size, "asked:new": 0, "asked:back": 0, "asked:guest": 0 };
      for (const uid of x.people) n[uid.startsWith("guest_") ? "asked:guest" : [...days[uid]].some((o) => o < d) ? "asked:back" : "asked:new"]++;
      for (const [f, v] of Object.entries(n)) if (v) cmds.push(["HINCRBY", keyOf(d), f, v]);
      cmds.push(["EXPIRE", keyOf(d), KEEP]);
      if (d === today()) { // still being counted: these are already in
        for (const uid of x.people) if (!uid.startsWith("guest_")) cmds.push(["SADD", `lt:askers:${d}`, uid]);
        for (const id of x.convs) cmds.push(["SADD", `lt:convs:${d}`, id]);
        cmds.push(["EXPIRE", `lt:askers:${d}`, SHORT], ["EXPIRE", `lt:convs:${d}`, SHORT]);
      }
    }
    for (const u of users) if (days[u.id]) {
      const last = [...days[u.id]].sort().at(-1);
      cmds.push(["HINCRBY", `lt:user:${u.id}`, "asked", asked[u.id]], ["HINCRBY", `lt:user:${u.id}`, "daysActive", days[u.id].size], ...(!u.lastActive || u.lastActive < last ? [["HSET", `lt:user:${u.id}`, "lastActive", last]] : []));
    }
    cmds.push(["SET", "lt:stats:since", Date.now(), "NX"]);
    await redis(cmds);
  } catch (e) { await redis([["DEL", "lt:stats:filled"]]); throw e; } // tried again next time
}

// The last n days, oldest first. emails, signups: new that day. path: of the people first known that day (an email left,
// or an account), how many have an account, asked a question, and came back on another day, up to now.
export async function usage(n) {
  let users = await accounts(), problem = "";
  try { await fill(users); users = await accounts(); } catch (e) { console.error("usage fill:", e.message); problem = "Older questions could not be added yet: " + e.message; }
  const list = [...Array(n)].map((_, i) => today(new Date(Date.now() - i * DAY * 1000))).reverse();
  const [emails, [since], res] = await Promise.all([waitlist(), redis([["GET", "lt:stats:since"]]), redis(list.map((d) => ["HGETALL", keyOf(d)]))]);
  const out = Object.fromEntries(list.map((d, i) => {
    const h = hashOf(res[i]), part = (p) => Object.fromEntries(Object.entries(h).filter(([f]) => f.startsWith(p)).map(([f, v]) => [f.slice(p.length), num(v)]));
    return [d, { day: d, visitors: num(h.visitors), views: num(h.views), sources: part("src:"), countries: part("country:"), questions: num(h.questions), questionsGuest: num(h.questionsGuest), conversations: num(h.conversations), asked: part("asked:"), signups: 0, emails: 0, path: { known: 0, account: 0, asked: 0, back: 0 } }];
  }));
  const at = (ms) => out[today(new Date(num(ms)))], people = new Map(), admins = adminEmails();
  for (const p of emails) {
    if (admins.includes(p.email)) continue;
    if (p.source !== "sign-in" && at(p.at)) at(p.at).emails++;
    people.set(p.email, { at: p.at });
  }
  for (const u of users) {
    if (isAdminUser(u)) continue;
    if (at(u.created)) at(u.created).signups++;
    people.set(u.email || u.id, { at: Math.min(num(u.created), people.get(u.email)?.at || Infinity), user: u });
  }
  for (const { at: ms, user } of people.values()) {
    const p = at(ms)?.path;
    if (!p) continue;
    p.known++;
    if (user) p.account++;
    if (num(user?.asked)) p.asked++;
    if (num(user?.daysActive) > 1) p.back++;
  }
  return { since: num(since), problem, days: list.map((d) => out[d]) };
}
