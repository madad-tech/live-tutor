// Per-user allowances, charging, rate limits and the free-tier pool cap.
// Files in api/ that start with "_" are not deployed as their own endpoints.
//
// Money is counted in US$ of real cost (the server prices every AI step and every voice sentence).
//   free plan:  PLANS.free.dailyUsd per UTC day, plus the one-time welcome credit (used first)
//   paid plans: monthlyUsd per billing period, from user.periodStart (else the 1st of the month, UTC)
//
// Env:
//   FREE_POOL_DAILY_USD  all free users together may spend this much a day (unset = no cap)
//   OVERDRAFT_USD        how far a reply already in progress may go past the allowance (default 0.03)
//   RATE_CHAT_PER_MIN, RATE_TTS_PER_MIN, RATE_CHOREO_PER_MIN  per-user requests per minute (40, 120, 30)
//
// Keys:
//   lt:use:<uid>:d:<YYYY-MM-DD>   string, US$ spent that day (free plan)       expires after 3 days
//   lt:use:<uid>:p:<periodStart>  string, US$ spent in that period (paid plans) expires after 40 days
//   <either key above>:all        string, US$ spent in it with the welcome credit included (for the share left)
//   lt:freepool:<YYYY-MM-DD>      string, US$ spent by all free users that day  expires after 3 days
//   lt:rl:<kind>:<uid>:<minute>   request counter                                expires after 2 minutes
//   lt:user:<uid> welcomeLeft     the welcome credit left (US$)

import { redis, storeKind, today } from "./_lib.js";
import { planOf, planIdOf, LESSON_USD, PAYMENTS, GUEST, percent, freePoolDailyUsd } from "./_plans.js";
import { getSettings } from "./_settings.js";

const DAY = 86400;
const num = (v) => Number(v) || 0;
const round = (x) => Math.round(x * 1e6) / 1e6;

export const OVERDRAFT_USD = () => Number(process.env.OVERDRAFT_USD ?? 0.03);
const freePoolCap = () => freePoolDailyUsd();

function addMonth(ms) {
  const d = new Date(ms);
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  const last = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0)).getUTCDate();
  m.setUTCDate(Math.min(d.getUTCDate(), last));
  m.setUTCHours(d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
  return m.getTime();
}

// The current period of a user: { period, key, start, resetsAt, limitUsd }.
function periodOf(user, now = Date.now()) {
  const plan = planOf(user);
  if (plan.monthlyUsd != null) {
    let start = num(user.periodStart);
    if (!start || start > now) { const d = new Date(now); start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }
    // A period start that billing didn't move on: count whole months from it.
    for (let i = 0; i < 240 && addMonth(start) <= now; i++) start = addMonth(start);
    return { period: "month", key: `lt:use:${user.id}:p:${start}`, start, resetsAt: addMonth(start), limitUsd: plan.monthlyUsd, ttl: 40 * DAY };
  }
  const d = new Date(now);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return { period: "day", key: `lt:use:${user.id}:d:${today(d)}`, start, resetsAt: start + DAY * 1000, limitUsd: num(plan.dailyUsd), ttl: 3 * DAY };
}

const isFree = (user) => planOf(user).monthlyUsd == null;

// ---------- guests (the trial on the landing page) ----------
// lt:guest:<gid>  hash: rounds (questions asked), usd (spent), ip        expires after a day
// lt:guestpool:<YYYY-MM-DD>  US$ spent by all guests that day
// lt:guestip:<ip>:<YYYY-MM-DD>  trials started from that IP that day

async function guestAllowance(user) {
  const [flat, pool] = await redis([["HGETALL", `lt:guest:${user.gid}`], ["GET", `lt:guestpool:${today()}`]]);
  const h = {}; for (let i = 0; i + 1 < (flat?.length ?? 0); i += 2) h[flat[i]] = flat[i + 1];
  const rounds = num(h.rounds), usedUsd = num(h.usd);
  const busy = GUEST.poolDailyUsd > 0 && num(pool) >= GUEST.poolDailyUsd;
  const roundsLeft = GUEST.rounds ? Math.max(0, GUEST.rounds - rounds) : null;
  const leftUsd = round(GUEST.trialUsd - usedUsd);
  return { plan: "guest", period: "trial", rounds: GUEST.rounds, roundsLeft, limitUsd: GUEST.trialUsd, usedUsd: round(usedUsd), welcomeLeft: 0, leftUsd, lessonsLeft: busy || leftUsd <= 0 ? 0 : 1, percentLeft: busy ? 0 : percent(leftUsd, GUEST.trialUsd), resetsAt: 0, busy };
}

// A guest's new question: counted when it is let through.
export async function countRound(user) {
  if (user?.guest && storeKind()) await redis([["HINCRBY", `lt:guest:${user.gid}`, "rounds", 1]]);
}

// What the user has left. busy: the free pool is spent for today (free users wait for tomorrow).
export async function allowance(user) {
  await getSettings(); // the admin's limits (cached 15 s)
  if (user?.guest) return guestAllowance(user);
  const p = periodOf(user);
  const planId = planIdOf(user);
  if (!storeKind() || user?.nostore) {
    // No storage: nothing can be counted, so nothing is limited (local tests without a store).
    return { plan: planId, period: p.period, limitUsd: p.limitUsd, usedUsd: 0, welcomeLeft: 0, leftUsd: p.limitUsd, lessonsLeft: Math.floor(p.limitUsd / LESSON_USD), percentLeft: 100, resetsAt: p.resetsAt, busy: false, counted: false };
  }
  const cmds = [["GET", p.key], ["HGET", `lt:user:${user.id}`, "welcomeLeft"], ["GET", `${p.key}:all`]];
  if (isFree(user) && freePoolCap()) cmds.push(["GET", `lt:freepool:${today()}`]);
  const [used, welcome, all, pool] = await redis(cmds);
  const usedUsd = num(used), welcomeLeft = Math.max(0, num(welcome));
  const busy = isFree(user) && freePoolCap() > 0 && num(pool) >= freePoolCap();
  const leftUsd = round(welcomeLeft + p.limitUsd - usedUsd);
  const spentUsd = Math.max(num(all), usedUsd); // welcome credit included
  return {
    plan: planId,
    period: p.period,
    limitUsd: p.limitUsd,
    usedUsd: round(usedUsd),
    welcomeLeft: round(welcomeLeft),
    leftUsd,
    lessonsLeft: busy ? 0 : Math.max(0, Math.floor(leftUsd / LESSON_USD + 1e-9)),
    // The share of all they had when the day (or month) started, welcome credit included, so every
    // lesson moves it. Against the limit alone it stayed at 100% until the welcome credit was gone.
    percentLeft: busy ? 0 : percent(leftUsd, leftUsd + spentUsd),
    resetsAt: p.resetsAt,
    busy,
  };
}

// What the browser may see: the share left, never money (owner's choice, 2026-12-22).
export const publicUsage = (a) => ({ plan: a.plan, period: a.period, percentLeft: a.percentLeft, resetsAt: a.resetsAt, busy: a.busy, roundsLeft: a.roundsLeft ?? null });

// A new lesson or question may start.
export const canStart = (a) => !a.busy && a.leftUsd > 0 && (a.plan !== "guest" || a.roundsLeft == null || a.roundsLeft > 0);
// A reply already in progress may take one more step (a small overdraft, with a hard cap).
export const canContinue = (a) => a.leftUsd > -OVERDRAFT_USD();

// Takes a cost from the welcome credit first, then from the day/period counter.
export async function charge(user, usd) {
  usd = Number(usd);
  if (!user?.id || user.nostore || !storeKind() || !(usd > 0)) return;
  if (user.guest) {
    const k = `lt:guestpool:${today()}`;
    await redis([["HINCRBYFLOAT", `lt:guest:${user.gid}`, "usd", usd], ["INCRBYFLOAT", k, usd], ["EXPIRE", k, 3 * DAY]]);
    return;
  }
  const p = periodOf(user);
  const [welcome] = await redis([["HGET", `lt:user:${user.id}`, "welcomeLeft"]]);
  const fromWelcome = Math.min(Math.max(0, num(welcome)), usd);
  const rest = round(usd - fromWelcome);
  const cmds = [];
  if (fromWelcome > 0) cmds.push(["HINCRBYFLOAT", `lt:user:${user.id}`, "welcomeLeft", -round(fromWelcome)]);
  if (rest > 0) cmds.push(["INCRBYFLOAT", p.key, rest], ["EXPIRE", p.key, p.ttl]);
  cmds.push(["INCRBYFLOAT", `${p.key}:all`, usd], ["EXPIRE", `${p.key}:all`, p.ttl]);
  if (isFree(user)) { const k = `lt:freepool:${today()}`; cmds.push(["INCRBYFLOAT", k, usd], ["EXPIRE", k, 3 * DAY]); }
  // Per-user totals for the admin page.
  cmds.push(["HINCRBYFLOAT", `lt:user:${user.id}`, "spentUsd", usd]);
  await redis(cmds);
  user.welcomeLeft = round(num(welcome) - fromWelcome);
}

// Requests per minute per user. Returns { ok, retryAfter }.
const RATE_DEFAULTS = { search: 60, chat: 40, tts: 120, choreo: 30, review: 20 };
export async function rateLimit(user, kind) {
  const max = Number(process.env[`RATE_${kind.toUpperCase()}_PER_MIN`] ?? RATE_DEFAULTS[kind] ?? 60);
  if (!max || !user?.id || !storeKind()) return { ok: true };
  const minute = Math.floor(Date.now() / 60000);
  const key = `lt:rl:${kind}:${user.id}:${minute}`;
  const [n] = await redis([["INCR", key], ["EXPIRE", key, 120]]);
  return n > max ? { ok: false, retryAfter: 60 - Math.floor((Date.now() / 1000) % 60) } : { ok: true };
}

export const tooMany = (r) => new Response("too many requests, slow down", { status: 429, headers: { "retry-after": String(r.retryAfter ?? 60) } });

// What the tutor says when a new question is refused.
export function limitMessage(a) {
  if (a.plan === "guest") {
    return a.busy
      ? "Lots of visitors are trying the tutor today, so the free trial is full for now. Sign in with Google, it's free, to keep learning."
      : "That was your free lesson. Sign in with Google, it's free, to keep learning every day and save your lessons.";
  }
  if (!PAYMENTS()) {
    return a.busy
      ? "So many students are learning today that the free lessons are full for now. Please come back tomorrow."
      : "You've reached today's limit. It resets tomorrow.";
  }
  if (a.busy) return "So many students are learning today that the free lessons are full for now. Please come back tomorrow, or upgrade to keep going today.";
  if (a.period === "month") {
    const when = new Date(a.resetsAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
    return `You've used this month's lessons. They renew on ${when}, or you can move to a bigger plan to keep going.`;
  }
  return "You've used today's free lessons. They come back tomorrow, or you can upgrade to Plus to keep learning now.";
}
