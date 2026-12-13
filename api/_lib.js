// Shared server code: storage for the admin page, prices, access checks.
// Files in api/ that start with "_" are not deployed as their own endpoints.

// ---------- prices (US$) ----------
// DeepSeek price list: api-docs.deepseek.com/quick_start/pricing
// Per 1M tokens at peak time; off-peak is half price.
// Peak: 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday.
export const PRICES = {
  "deepseek-flash": { hit: 0.006, miss: 0.3, out: 1.2 },
  "deepseek-v4-pro": { hit: 0.044, miss: 1.32, out: 3.96 },
};
// Text-to-speech per 10,000 characters (limited-time price; list price $0.45). Chinese counts 2.
export const VOICE_PRICE = 0.225;

// OpenAI realtime (the master voice in dual-model mode), per 1M tokens: text, audio and image
// input (and their cached price), text and audio output. Speech-to-text of the student's words
// (gpt-4o-mini-transcribe) is billed separately by the minute and is not counted here.
export const REALTIME_PRICES = {
  "gpt-realtime": { text: 4, textCached: 0.4, audio: 32, audioCached: 0.4, image: 5, imageCached: 0.5, textOut: 16, audioOut: 64 },
  "gpt-realtime-mini": { text: 0.6, textCached: 0.06, audio: 10, audioCached: 0.3, image: 0.8, imageCached: 0.08, textOut: 2.4, audioOut: 20 },
};

export function realtimeCost(model, u) {
  const p = REALTIME_PRICES[model];
  if (!p || !u) return 0;
  const i = u.input_token_details ?? {}, c = i.cached_tokens_details ?? {}, o = u.output_token_details ?? {};
  const fresh = (k) => Math.max(0, (i[k + "_tokens"] ?? 0) - (c[k + "_tokens"] ?? 0));
  return (
    fresh("text") * p.text + (c.text_tokens ?? 0) * p.textCached +
    fresh("audio") * p.audio + (c.audio_tokens ?? 0) * p.audioCached +
    fresh("image") * p.image + (c.image_tokens ?? 0) * p.imageCached +
    (o.text_tokens ?? 0) * p.textOut + (o.audio_tokens ?? 0) * p.audioOut
  ) / 1e6;
}

export function isPeak(d = new Date()) {
  const day = d.getUTCDay(), h = d.getUTCHours();
  return day >= 1 && day <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
}

export function tokenCost(model, u) {
  const hit = u?.prompt_cache_hit_tokens ?? u?.prompt_tokens_details?.cached_tokens ?? 0;
  const miss = u?.prompt_cache_miss_tokens ?? Math.max(0, (u?.prompt_tokens ?? 0) - hit);
  const out = u?.completion_tokens ?? 0;
  const p = PRICES[model] ?? PRICES[Object.keys(PRICES).find((k) => model?.startsWith(k))];
  const usd = p ? ((hit * p.hit + miss * p.miss + out * p.out) / 1e6) * (isPeak() ? 1 : 0.5) : 0;
  return { hit, miss, out, usd, known: !!p };
}

export function voiceCost(text) {
  const chars = [...text].reduce((n, c) => n + (/[㐀-鿿豈-﫿]/.test(c) ? 2 : 1), 0);
  return { chars, usd: (chars / 10000) * VOICE_PRICE };
}

// ---------- storage ----------
// Upstash Redis over its REST API (add it in Vercel: Storage → Upstash for Redis), or an
// in-memory store when running the local dev server. Without either, nothing is recorded.

// Vercel names the variables after the prefix chosen when connecting the database
// (KV_REST_API_URL by default, or e.g. MYDB_KV_REST_API_URL), so look for any of them.
function redisEnv(suffix) {
  const env = process.env;
  if (env[`KV_REST_API_${suffix}`]) return env[`KV_REST_API_${suffix}`];
  if (env[`UPSTASH_REDIS_REST_${suffix}`]) return env[`UPSTASH_REDIS_REST_${suffix}`];
  const key = Object.keys(env).find((k) => k.endsWith(`_REST_API_${suffix}`) && !k.includes("READ_ONLY")) ?? Object.keys(env).find((k) => k.endsWith(`_REDIS_REST_${suffix}`));
  return key ? env[key] : undefined;
}
const REDIS_URL = () => redisEnv("URL");
const REDIS_TOKEN = () => redisEnv("TOKEN");

export const storeKind = () => (REDIS_URL() && REDIS_TOKEN() ? "redis" : process.env.LT_DEV === "1" ? "memory" : null);

// Run Redis commands in one round trip. Returns one result per command.
export async function redis(commands) {
  const kind = storeKind();
  if (!kind || !commands.length) return commands.map(() => null);
  if (kind === "memory") return commands.map((c) => memory(c));
  const res = await fetch(`${REDIS_URL()}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${REDIS_TOKEN()}`, "content-type": "application/json" },
    body: JSON.stringify(commands.map((c) => c.map(String))),
  });
  if (!res.ok) throw new Error(`storage said ${res.status}`);
  return (await res.json()).map((r) => r.result ?? null);
}

// A tiny Redis for local development: only the commands used here.
const mem = (globalThis.__ltMem ??= new Map());
function memory([cmd, key, ...a]) {
  const get = (make) => (mem.has(key) ? mem.get(key) : make ? (mem.set(key, make()), mem.get(key)) : null);
  switch (cmd) {
    case "RPUSH": { const l = get(() => []); l.push(...a); return l.length; }
    case "LRANGE": { const l = get() ?? []; const end = +a[1] < 0 ? l.length + +a[1] + 1 : +a[1] + 1; return l.slice(+a[0], end); }
    case "LLEN": return (get() ?? []).length;
    case "HINCRBYFLOAT": case "HINCRBY": { const h = get(() => ({})); h[a[0]] = (Number(h[a[0]]) || 0) + Number(a[1]); return String(h[a[0]]); }
    case "HSET": { const h = get(() => ({})); for (let i = 0; i < a.length; i += 2) h[a[i]] = String(a[i + 1]); return 1; }
    case "HSETNX": { const h = get(() => ({})); if (a[0] in h) return 0; h[a[0]] = String(a[1]); return 1; }
    case "HGETALL": return Object.entries(get() ?? {}).flat();
    case "ZADD": { const z = get(() => new Map()); z.set(a[1], Number(a[0])); return 1; }
    case "ZREVRANGE": { const z = [...(get() ?? new Map())].sort((x, y) => y[1] - x[1]).slice(+a[0], +a[1] + 1); return a[2] ? z.flatMap(([m, s]) => [m, String(s)]) : z.map(([m]) => m); }
    case "ZREMRANGEBYSCORE": { const z = get(); if (z) for (const [m, s] of z) if (s >= +a[0] && s <= +a[1]) z.delete(m); return 0; }
    case "SADD": { const s = get(() => new Set()); s.add(a[0]); return 1; }
    case "SCARD": return (get() ?? new Set()).size;
    case "EXPIRE": return 1;
    default: throw new Error("memory store: unsupported " + cmd);
  }
}

const hash = (flat) => { const o = {}; for (let i = 0; i + 1 < (flat?.length ?? 0); i += 2) o[flat[i]] = flat[i + 1]; return o; };
export const today = (d = new Date()) => d.toISOString().slice(0, 10);
const DAY = 86400;
const KEEP_DAYS = 30; // conversations are kept this long

// ---------- recording ----------

const cut = (s, n) => (typeof s === "string" && s.length > n ? s.slice(0, n) + ` …(${s.length - n} more characters)` : s);

// What the browser sent that is new since the AI's last message: the user's words or tool results.
export function newInput(messages) {
  const i = messages.findLastIndex((m) => m.role === "assistant");
  return messages.slice(i + 1).map((m) => ({
    role: m.role,
    ...(m.tool_call_id ? { id: m.tool_call_id } : {}),
    content: Array.isArray(m.content)
      ? m.content.map((p) => (p.type === "text" ? p.text : "[image]")).join(" ")
      : cut(m.content, 8000),
  }));
}

export async function recordStep(session, step, country) {
  if (!storeKind() || !session) return;
  const now = Date.now(), d = today(), json = JSON.stringify(step);
  const title = step.input.find((m) => m.role === "user" && !m.content.startsWith("["))?.content;
  const errors = step.error ? 1 : 0;
  await redis([
    ["RPUSH", `lt:steps:${session}`, json.length > 400_000 ? JSON.stringify({ ...step, output: { ...step.output, tool_calls: [] }, note: "too large to keep" }) : json],
    ["EXPIRE", `lt:steps:${session}`, KEEP_DAYS * DAY],
    ["ZADD", "lt:sessions", now, session],
    ["ZREMRANGEBYSCORE", "lt:sessions", 0, now - KEEP_DAYS * DAY * 1000],
    ["HSETNX", `lt:session:${session}`, "first", now],
    ...(title ? [["HSETNX", `lt:session:${session}`, "title", title.slice(0, 200)]] : []),
    ["HSET", `lt:session:${session}`, "last", now, ...(country ? ["country", country] : [])],
    ["HINCRBY", `lt:session:${session}`, "steps", 1],
    ["HINCRBY", `lt:session:${session}`, "errors", errors],
    ["HINCRBYFLOAT", `lt:session:${session}`, "ai", step.cost ?? 0],
    ["HINCRBY", `lt:session:${session}`, "tokens", (step.usage?.hit ?? 0) + (step.usage?.miss ?? 0) + (step.usage?.out ?? 0)],
    ["EXPIRE", `lt:session:${session}`, KEEP_DAYS * DAY],
    ["HINCRBYFLOAT", `lt:day:${d}`, "ai", step.cost ?? 0],
    ["HINCRBY", `lt:day:${d}`, "steps", 1],
    ["HINCRBY", `lt:day:${d}`, "errors", errors],
    ["HINCRBY", `lt:day:${d}`, "tokens", (step.usage?.hit ?? 0) + (step.usage?.miss ?? 0) + (step.usage?.out ?? 0)],
    ["HINCRBY", `lt:day:${d}`, "cached", step.usage?.hit ?? 0],
    ["EXPIRE", `lt:day:${d}`, 400 * DAY],
    ["SADD", `lt:daysessions:${d}`, session],
    ["EXPIRE", `lt:daysessions:${d}`, 400 * DAY],
  ]);
}

export async function recordVoice(session, chars, usd) {
  if (!storeKind()) return;
  const d = today();
  await redis([
    ["HINCRBYFLOAT", `lt:day:${d}`, "voice", usd],
    ["HINCRBY", `lt:day:${d}`, "voiceChars", chars],
    ["EXPIRE", `lt:day:${d}`, 400 * DAY],
    ...(session ? [["HINCRBYFLOAT", `lt:session:${session}`, "voice", usd], ["EXPIRE", `lt:session:${session}`, KEEP_DAYS * DAY]] : []),
  ]);
}

// One response of the master voice (dual-model mode), reported by the browser when it is done:
// what started it, what it said, its tool calls with their results, timing, tokens. Stored with
// the conversation's DeepSeek steps (kind "master"); its cost is counted apart from DeepSeek's.
export async function recordMaster(session, turn, country) {
  if (!storeKind() || !session) return;
  const now = Date.now(), d = today(), usd = turn.cost ?? 0;
  const title = turn.input?.find((m) => m.role === "user" && !m.content.startsWith("["))?.content;
  const errors = turn.error ? 1 : 0;
  await redis([
    ["RPUSH", `lt:steps:${session}`, JSON.stringify(turn)],
    ["EXPIRE", `lt:steps:${session}`, KEEP_DAYS * DAY],
    ["ZADD", "lt:sessions", now, session],
    ["HSETNX", `lt:session:${session}`, "first", now],
    ...(title ? [["HSETNX", `lt:session:${session}`, "title", title.slice(0, 200)]] : []),
    ["HSET", `lt:session:${session}`, "last", now, "mode", "dual", ...(country ? ["country", country] : [])],
    ["HINCRBY", `lt:session:${session}`, "masterTurns", 1],
    ["HINCRBY", `lt:session:${session}`, "errors", errors],
    ["HINCRBYFLOAT", `lt:session:${session}`, "master", usd],
    ["EXPIRE", `lt:session:${session}`, KEEP_DAYS * DAY],
    ["HINCRBYFLOAT", `lt:day:${d}`, "master", usd],
    ["HINCRBY", `lt:day:${d}`, "masterTurns", 1],
    ["HINCRBY", `lt:day:${d}`, "errors", errors],
    ["EXPIRE", `lt:day:${d}`, 400 * DAY],
    ["SADD", `lt:daysessions:${d}`, session],
    ["EXPIRE", `lt:daysessions:${d}`, 400 * DAY],
  ]);
}

// ---------- reading (admin page) ----------

export async function days(n) {
  const list = [...Array(n)].map((_, i) => today(new Date(Date.now() - i * DAY * 1000))).reverse();
  const res = await redis(list.flatMap((d) => [["HGETALL", `lt:day:${d}`], ["SCARD", `lt:daysessions:${d}`]]));
  return list.map((d, i) => {
    const h = hash(res[2 * i]);
    return { day: d, ai: +h.ai || 0, voice: +h.voice || 0, master: +h.master || 0, masterTurns: +h.masterTurns || 0, steps: +h.steps || 0, errors: +h.errors || 0, tokens: +h.tokens || 0, cached: +h.cached || 0, voiceChars: +h.voiceChars || 0, sessions: +res[2 * i + 1] || 0 };
  });
}

export async function sessions(limit = 50) {
  const [flat] = await redis([["ZREVRANGE", "lt:sessions", 0, limit - 1]]);
  const ids = flat ?? [];
  const res = await redis(ids.map((id) => ["HGETALL", `lt:session:${id}`]));
  return ids.map((id, i) => {
    const h = hash(res[i]);
    return { id, title: h.title ?? "", mode: h.mode ?? "single", first: +h.first || 0, last: +h.last || 0, steps: +h.steps || 0, masterTurns: +h.masterTurns || 0, errors: +h.errors || 0, ai: +h.ai || 0, voice: +h.voice || 0, master: +h.master || 0, tokens: +h.tokens || 0, country: h.country ?? "" };
  });
}

export async function sessionSteps(id) {
  const [list] = await redis([["LRANGE", `lt:steps:${id}`, 0, -1]]);
  return (list ?? []).map((s) => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean);
}

// Today's spending, for the daily limit.
export async function spentToday() {
  const [flat] = await redis([["HGETALL", `lt:day:${today()}`]]);
  const h = hash(flat);
  return (+h.ai || 0) + (+h.voice || 0) + (+h.master || 0);
}

export async function overLimit() {
  const limit = Number(process.env.DAILY_LIMIT_USD);
  if (!limit || !storeKind()) return false;
  try { return (await spentToday()) >= limit; } catch { return false; }
}

// ---------- access ----------

function same(a, b) {
  a = String(a ?? ""); b = String(b ?? "");
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= a.charCodeAt(i % (a.length || 1)) ^ b.charCodeAt(i % (b.length || 1));
  return diff === 0;
}
// The app's access code (ACCESS_CODE). No code set: anyone with the link can use the app.
export const accessOk = (request) => !process.env.ACCESS_CODE || same(request.headers.get("x-access-code"), process.env.ACCESS_CODE);
export const adminOk = (request) => !!process.env.ADMIN_PASSWORD && same((request.headers.get("authorization") ?? "").replace(/^Bearer /, ""), process.env.ADMIN_PASSWORD);
export const validSession = (s) => (typeof s === "string" && /^[\w-]{8,64}$/.test(s) ? s : null);
