// Shared server code: storage for the admin page, prices, access checks.
// Files in api/ that start with "_" are not deployed as their own endpoints.

// ---------- prices (US$) ----------
// DeepSeek price list: api-docs.deepseek.com/quick_start/pricing
// Per 1M tokens at peak time; off-peak is half price.
// Peak: 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday.
export const PRICES = {
  "deepseek-flash": { hit: 0.006, miss: 0.3, out: 1.2, offPeak: true },
  "deepseek-v4-pro": { hit: 0.044, miss: 1.32, out: 3.96, offPeak: true },
  // OpenAI standard tier (from price aggregators, 2026-12; check platform.openai.com/pricing).
  "gpt-6-luna": { hit: 0.01, miss: 0.1, out: 0.5 },
  "gpt-5.6-luna": { hit: 0.02, miss: 0.2, out: 1.2 },
  "gpt-4.1-mini": { hit: 0.1, miss: 0.4, out: 1.6 },
  "gpt-5.4-mini": { hit: 0.075, miss: 0.75, out: 4.5 },
  "gpt-5.5": { hit: 0.5, miss: 5, out: 30 },
  // Alibaba Token Plan: paid by the monthly plan, not per token.
  "qwen4-max": { hit: 0, miss: 0, out: 0, plan: true },
  "qwen3.7-plus": { hit: 0, miss: 0, out: 0, plan: true },
  "qwen3.6-flash": { hit: 0, miss: 0, out: 0, plan: true },
  // Gemini models have no price here yet: their cost shows as $0.
};
// Text-to-speech per 10,000 characters (limited-time price; list price $0.45). Chinese counts 2.
export const VOICE_PRICE = 0.225;

export function isPeak(d = new Date()) {
  const day = d.getUTCDay(), h = d.getUTCHours();
  return day >= 1 && day <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
}

export function tokenCost(model, u) {
  const hit = u?.prompt_cache_hit_tokens ?? u?.prompt_tokens_details?.cached_tokens ?? 0;
  const miss = u?.prompt_cache_miss_tokens ?? Math.max(0, (u?.prompt_tokens ?? 0) - hit);
  const out = u?.completion_tokens ?? 0;
  const p = PRICES[model] ?? PRICES[Object.keys(PRICES).find((k) => model?.startsWith(k))];
  const usd = p ? ((hit * p.hit + miss * p.miss + out * p.out) / 1e6) * (p.offPeak && !isPeak() ? 0.5 : 1) : 0;
  return { hit, miss, out, usd, known: !!p };
}

// OpenAI gpt-4o-mini-tts is billed by tokens; OpenAI's estimate is about $0.015 per minute of audio,
// about 900 characters of speech: so about $0.17 per 10k characters (an estimate, not a bill).
export const OPENAI_VOICE_PRICE = 0.17;

// ElevenLabs Flash/Turbo: $0.04 per 1,000 characters on the pay-as-you-go API (0.5 credit per character).
// A subscription's credits can cost more or less per character: set ELEVENLABS_PRICE (US$ per 10k) to match.
export const ELEVEN_VOICE_PRICE = Number(process.env.ELEVENLABS_PRICE) || 0.4;
// Eleven v3 (the voices that act tags such as "[excited]"): $0.08 per 1,000 characters (1 credit each).
export const ELEVEN_V3_PRICE = Number(process.env.ELEVENLABS_V3_PRICE) || 0.8;
// Qwen Audio 3.0 TTS Plus: $0.20 per 10k characters pay-as-you-go. Set QWEN_VOICE_PRICE=0 if the Token Plan covers it.
export const QWEN_VOICE_PRICE = process.env.QWEN_VOICE_PRICE != null && process.env.QWEN_VOICE_PRICE !== "" ? Number(process.env.QWEN_VOICE_PRICE) : 0.2;

// Tavily (web search and page reading): $0.008 per credit pay-as-you-go; a basic search is 1 credit,
// reading up to 5 pages 1 credit. The free plan's 1,000 credits a month cost nothing: set TAVILY_CREDIT_PRICE=0 then.
export const TAVILY_CREDIT_PRICE = process.env.TAVILY_CREDIT_PRICE != null && process.env.TAVILY_CREDIT_PRICE !== "" ? Number(process.env.TAVILY_CREDIT_PRICE) : 0.008;

// The web tools (web_search, read_page) are offered only with a Tavily key, or canned in test mode.
export const searchMock = () => process.env.MOCK === "1" || process.env.SEARCH_MOCK === "1";
export const searchEnabled = () => searchMock() || !!process.env.TAVILY_API_KEY;

export function voiceCost(text, provider = "deepseek") {
  const chars = [...text].reduce((n, c) => n + (provider === "deepseek" && /[㐀-鿿豈-﫿]/.test(c) ? 2 : 1), 0);
  const price = provider === "openai" ? OPENAI_VOICE_PRICE : provider === "elevenlabs" ? ELEVEN_VOICE_PRICE : provider === "elevenlabs-v3" ? ELEVEN_V3_PRICE : provider === "qwen" ? QWEN_VOICE_PRICE : VOICE_PRICE;
  return { chars, usd: (chars / 10000) * price };
}

// For the admin page: who makes a voice (by its id), and about what a second of its speech costs. Providers bill
// by characters (OpenAI by tokens), so this assumes ordinary English speech: 900 characters a minute.
const CHARS_PER_SECOND = 15;
export function voiceInfo(id) {
  const [provider, key] = id === "browser" ? ["User's device", null]
    : id.startsWith("el-") ? ["ElevenLabs (v3, with feeling)", "elevenlabs-v3"]
    : id.startsWith("elf-") ? ["ElevenLabs (Flash, fast)", "elevenlabs"]
    : id.startsWith("gpt-") ? ["OpenAI", "openai"]
    : id.startsWith("qw-") ? ["Alibaba (Qwen)", "qwen"]
    : ["DeepSeek", "deepseek"];
  return { provider, usdPerSecond: key ? voiceCost("a".repeat(CHARS_PER_SECOND), key).usd : 0 };
}

// ---------- costs by model (admin page's graph) ----------
// Each cost is also added to the day under its category and model: "usd:ai|deepseek-flash", "usd:voice|Eleven v3".
// The mic's versions come from the seconds kept per version (micSec:…).
const VOICE_MODELS = { deepseek: "DeepSeek TTS", openai: "gpt-4o-mini-tts", elevenlabs: "Eleven Flash v2.5", "elevenlabs-v3": "Eleven v3", qwen: "Qwen Audio 3.0 TTS" };
export const NO_MODEL = "Model not recorded";
// Providers answer with dated names ("gpt-6-luna-2026-11-02"): keep the name of the price list.
const plainModel = (m) => (/^deepseek-chat/.test(m ?? "") ? "deepseek-flash" : m === "tavily" ? "Tavily search" : Object.keys(PRICES).find((k) => m?.startsWith(k)) ?? (m || NO_MODEL));
const providerOf = (m) => m === NO_MODEL ? "Not recorded" : /^deepseek/i.test(m) ? "DeepSeek" : /^gpt/.test(m) ? "OpenAI" : /^(eleven|scribe)/i.test(m) ? "ElevenLabs" : /^qwen/i.test(m) ? "Alibaba" : /^gemini/i.test(m) ? "Gemini" : /^tavily/i.test(m) ? "Tavily" : "Other";
const byModel = (d, cat, model, usd) => (usd > 0 ? [["HINCRBYFLOAT", `lt:day:${d}`, `usd:${cat}|${model}`, usd]] : []);
// The names shown on the admin page: company, product, version, and what it does when it isn't the AI itself.
// (DeepSeek's own model list calls deepseek-flash "DeepSeek-V4.1-Flash", 2026-12-25.) The stored names stay as they are.
const FULL_NAMES = {
  "deepseek-flash": "DeepSeek V4.1 Flash", "deepseek-v4-pro": "DeepSeek V4 Pro",
  "gpt-6-luna": "OpenAI GPT-6 Luna", "gpt-5.6-luna": "OpenAI GPT-5.6 Luna", "gpt-4.1-mini": "OpenAI GPT-4.1 mini", "gpt-5.4-mini": "OpenAI GPT-5.4 mini", "gpt-5.5": "OpenAI GPT-5.5",
  "gemini-3.5-flash": "Google Gemini 3.5 Flash", "gemini-3.5-flash-lite": "Google Gemini 3.5 Flash-Lite",
  "qwen4-max": "Alibaba Qwen 4 Max", "qwen3.7-plus": "Alibaba Qwen 3.7 Plus", "qwen3.6-flash": "Alibaba Qwen 3.6 Flash",
  "Tavily search": "Tavily (web search)",
  "DeepSeek TTS": "DeepSeek TTS (voice)", "gpt-4o-mini-tts": "OpenAI GPT-4o mini TTS (voice)", "Eleven v3": "ElevenLabs v3 (voice)", "Eleven Flash v2.5": "ElevenLabs Flash v2.5 (voice)", "Qwen Audio 3.0 TTS": "Alibaba Qwen Audio 3.0 TTS Plus (voice)",
  "Scribe v2 Realtime": "ElevenLabs Scribe v2 Realtime (transcription)", "Scribe v3 Live": "ElevenLabs Scribe v3 Live (transcription)", "Gemini Transcribe Live 1": "Google Gemini Transcribe Live 1 (transcription)",
};
const fullName = (cat, m) => (m === NO_MODEL ? `${cat === "ai" ? "AI" : "Voice"} model not recorded` : FULL_NAMES[m] ?? m);
// A day's costs as [{cat, provider, model, usd}]. What was spent before models were recorded has no model.
function costsOf(h) {
  const out = [], known = { ai: 0, voice: 0 };
  const add = (cat, model, usd) => out.push({ cat, provider: providerOf(model), model: fullName(cat, model), usd });
  for (const k in h) {
    const m = /^usd:(ai|voice)\|(.+)$/.exec(k);
    if (m) { known[m[1]] += +h[k]; add(m[1], m[2], +h[k]); }
  }
  for (const cat of ["ai", "voice"]) { const rest = (+h[cat] || 0) - known[cat]; if (rest > 1e-6) add(cat, NO_MODEL, rest); }
  for (const [id, s] of Object.entries(micSeconds(h))) if (listenCost(id, s) > 0) add("mic", LISTEN[id].name, listenCost(id, s));
  return out;
}

// Days from before models were recorded: the AI's models are still in the saved conversations (30 days).
// Only finished days, each one once (field "filled"). The voice's models were never saved.
export async function fillModels() {
  const todo = (await days(KEEP_DAYS)).filter((d) => d.unfilled);
  if (!todo.length) return 0;
  const [ids] = await redis([["ZREVRANGE", "lt:sessions", 0, -1]]);
  const sums = Object.fromEntries(todo.map((d) => [d.day, {}])), queue = [...(ids ?? [])], stop = Date.now() + 40_000;
  await Promise.all([...Array(6)].map(async () => {
    while (queue.length) {
      if (Date.now() > stop) throw new Error("too many conversations to read in one go");
      for (const s of await sessionSteps(queue.shift())) {
        const day = sums[today(new Date(s.t || 0))];
        if (day && s.cost > 0) { const m = plainModel(s.model); day[m] = (day[m] ?? 0) + s.cost; }
      }
    }
  }));
  await redis(todo.flatMap(({ day, ai }) => {
    const found = Object.entries(sums[day]), total = found.reduce((n, [, usd]) => n + usd, 0);
    return [...(total <= ai * 1.001 ? found.map(([m, usd]) => ["HSET", `lt:day:${day}`, `usd:ai|${m}`, usd]) : []), ["HSET", `lt:day:${day}`, "filled", 1]];
  }));
  return todo.length;
}

// ---------- voice input (the mic): speech to text ----------
// What the admin can choose on the admin page. "browser" = the browser's own speech recognition (free;
// Chrome, Edge, Safari). The ElevenLabs versions are billed per second of audio sent, silence included,
// no minimum (elevenlabs.io/pricing/api, 2026-12): the app sends audio only while someone is talking.
const LISTEN_PRICE = Number(process.env.ELEVENLABS_LISTEN_PRICE) || 0.22; // US$ per hour of audio, both versions
export const LISTEN = {
  browser: { name: "Browser", version: "built in", provider: "User's browser (Google, Apple, Microsoft)", usdPerHour: 0 },
  "scribe-v2": { name: "Scribe v2 Realtime", version: "v2", provider: "ElevenLabs", model: "scribe_v2_realtime", usdPerHour: LISTEN_PRICE, key: "ELEVENLABS_API_KEY" },
  "scribe-v3": { name: "Scribe v3 Live", version: "v3", provider: "ElevenLabs", model: "scribe_v3_live", usdPerHour: LISTEN_PRICE, key: "ELEVENLABS_API_KEY" },
  // Google bills tokens: $2.50 per 1M in (25 a second) + $15 per 1M out (about 175 a minute) = its own estimate of $0.38 an hour.
  "google-1": { name: "Gemini Transcribe Live 1", version: "1", provider: "Google", model: "gemini-transcribe-live-1", usdPerHour: Number(process.env.GEMINI_LISTEN_PRICE) || 0.38, key: "GEMINI_API_KEY" },
};
export const listenCost = (id, seconds) => ((LISTEN[id]?.usdPerHour ?? 0) / 3600) * seconds;
// The last time each voice engine couldn't speak (no key, credits or quota used up), for the admin page.
export const voiceProblem = (id, text) => storeKind() ? redis([["SET", `lt:voice:problem:${id}`, JSON.stringify({ at: Date.now(), text: String(text).slice(0, 200) }), "EX", 30 * DAY]]) : null;
export async function voiceProblems(ids) {
  if (!storeKind() || !ids.length) return {};
  const got = await redis(ids.map((id) => ["GET", `lt:voice:problem:${id}`]));
  return Object.fromEntries(ids.map((id, i) => [id, got[i] ? JSON.parse(got[i]) : null]).filter(([, v]) => v));
}
// The last time a version could not be used, for the admin page: the app then goes on with the browser's
// recognition, so nobody would notice.
export const listenProblem = (id, text) => storeKind() ? redis([["SET", `lt:listen:problem:${id}`, JSON.stringify({ at: Date.now(), text: String(text).slice(0, 200) }), "EX", 30 * DAY]]) : null;
export async function listenProblems() {
  const ids = Object.keys(LISTEN).filter((id) => LISTEN[id].model);
  const got = storeKind() ? await redis(ids.map((id) => ["GET", `lt:listen:problem:${id}`])) : [];
  return Object.fromEntries(ids.map((id, i) => [id, got[i] ? JSON.parse(got[i]) : null]));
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
    case "ZCARD": return get()?.size ?? 0;
    case "ZREVRANGE": { const all = [...(get() ?? new Map())].sort((x, y) => y[1] - x[1]); const z = all.slice(+a[0], +a[1] < 0 ? all.length + +a[1] + 1 : +a[1] + 1); return a[2] ? z.flatMap(([m, s]) => [m, String(s)]) : z.map(([m]) => m); }
    case "ZREMRANGEBYSCORE": { const z = get(); if (z) for (const [m, s] of z) if (s >= +a[0] && s <= +a[1]) z.delete(m); return 0; }
    case "SADD": { const s = get(() => new Set()); if (s.has(String(a[0]))) return 0; s.add(String(a[0])); return 1; }
    case "SCARD": return (get() ?? new Set()).size;
    case "EXPIRE": return 1;
    case "GET": { const v = get(); return v == null ? null : String(v); }
    case "SET": { if (a.includes("NX") && mem.has(key)) return null; mem.set(key, String(a[0])); return "OK"; }
    case "DEL": return mem.delete(key) ? 1 : 0;
    case "EXISTS": return mem.has(key) ? 1 : 0;
    case "INCR": case "INCRBY": { const v = (Number(get()) || 0) + (cmd === "INCR" ? 1 : Number(a[0])); mem.set(key, String(v)); return v; }
    case "INCRBYFLOAT": { const v = (Number(get()) || 0) + Number(a[0]); mem.set(key, String(v)); return String(v); }
    case "HGET": { const h = get(); return h && a[0] in h ? h[a[0]] : null; }
    case "HDEL": { const h = get(); if (!h) return 0; let n = 0; for (const f of a) if (f in h) { delete h[f]; n++; } return n; }
    case "SMEMBERS": return [...(get() ?? new Set())];
    case "SREM": { const s = get(); return s && s.delete(a[0]) ? 1 : 0; }
    case "ZREM": { const z = get(); return z && z.delete(a[0]) ? 1 : 0; }
    case "TYPE": { const v = get(); return v == null ? "none" : v instanceof Map ? "zset" : v instanceof Set ? "set" : Array.isArray(v) ? "list" : typeof v === "object" ? "hash" : "string"; }
    case "HKEYS": return Object.keys(get() ?? {});
    case "SCAN": { // SCAN cursor MATCH pattern [COUNT n]: one pass, cursor "0"
      const i = a.indexOf("MATCH"), pat = i >= 0 ? String(a[i + 1]) : "*";
      const re = new RegExp("^" + pat.replace(/\\(.)|([.+^${}()|\]\\])|(\*)|(\?)/g, (m, esc, lit, star, q) => esc ? esc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : lit ? "\\" + lit : star ? ".*" : ".") + "$");
      return ["0", [...mem.keys()].filter((k) => re.test(k))];
    }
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
// The words of a document the user showed (a contract, a letter) aren't kept in the records.
const unattached = (s) => (/^\[Attached text\]/.test(s ?? "") ? `[Attached text: ${s.length} characters, not kept]` : s);
export function newInput(messages) {
  const i = messages.findLastIndex((m) => m.role === "assistant");
  return messages.slice(i + 1).map((m) => ({
    role: m.role,
    ...(m.tool_call_id ? { id: m.tool_call_id } : {}),
    content: Array.isArray(m.content)
      ? m.content.map((p) => (p.type === "text" ? unattached(p.text) : "[image]")).join(" ")
      : cut(unattached(m.content), 8000),
  }));
}

export async function recordStep(session, step, country) {
  if (!storeKind() || !session) return;
  const now = Date.now(), d = today(), json = JSON.stringify(step);
  // The student's first words (the app may put "[Board size: …]" or "[About this student …]" notes first).
  const words = (m) => (typeof m.content === "string" ? m.content.replace(/^(\s*\[[^\]]*\]\s*)+/, "").trim() : "");
  const title = step.kind ? null : step.input.map((m) => (m.role === "user" ? words(m) : "")).find(Boolean);
  const errors = step.error ? 1 : 0;
  await redis([
    ["RPUSH", `lt:steps:${session}`, json.length > 400_000 ? JSON.stringify({ ...step, output: { ...step.output, tool_calls: [] }, note: "too large to keep" }) : json],
    ["EXPIRE", `lt:steps:${session}`, KEEP_DAYS * DAY],
    ["ZADD", "lt:sessions", now, session],
    ["ZREMRANGEBYSCORE", "lt:sessions", 0, now - KEEP_DAYS * DAY * 1000],
    ["HSETNX", `lt:session:${session}`, "first", now],
    ...(title ? [["HSETNX", `lt:session:${session}`, "title", title.slice(0, 200)]] : []),
    ["HSET", `lt:session:${session}`, "last", now, ...(country ? ["country", country] : []), ...(step.uid ? ["uid", step.uid] : [])],
    ...(step.uid ? [["ZADD", `lt:usessions:${step.uid}`, now, session], ["EXPIRE", `lt:usessions:${step.uid}`, KEEP_DAYS * DAY]] : []),
    ["HINCRBY", `lt:session:${session}`, "steps", 1],
    ["HINCRBY", `lt:session:${session}`, "errors", errors],
    ["HINCRBYFLOAT", `lt:session:${session}`, "ai", step.cost ?? 0],
    ["HINCRBY", `lt:session:${session}`, "tokens", (step.usage?.hit ?? 0) + (step.usage?.miss ?? 0) + (step.usage?.out ?? 0)],
    ["EXPIRE", `lt:session:${session}`, KEEP_DAYS * DAY],
    ["HINCRBYFLOAT", `lt:day:${d}`, "ai", step.cost ?? 0],
    ...byModel(d, "ai", plainModel(step.model), step.cost),
    ["HINCRBY", `lt:day:${d}`, "steps", 1],
    ["HINCRBY", `lt:day:${d}`, "errors", errors],
    ["HINCRBY", `lt:day:${d}`, "tokens", (step.usage?.hit ?? 0) + (step.usage?.miss ?? 0) + (step.usage?.out ?? 0)],
    ["HINCRBY", `lt:day:${d}`, "cached", step.usage?.hit ?? 0],
    ["EXPIRE", `lt:day:${d}`, 400 * DAY],
    ["SADD", `lt:daysessions:${d}`, session],
    ["EXPIRE", `lt:daysessions:${d}`, 400 * DAY],
  ]);
}

export async function recordVoice(session, chars, usd, provider) {
  if (!storeKind()) return;
  const d = today();
  await redis([
    ["HINCRBYFLOAT", `lt:day:${d}`, "voice", usd],
    ...byModel(d, "voice", VOICE_MODELS[provider] ?? NO_MODEL, usd),
    ["HINCRBY", `lt:day:${d}`, "voiceChars", chars],
    ["EXPIRE", `lt:day:${d}`, 400 * DAY],
    ...(session ? [["HINCRBYFLOAT", `lt:session:${session}`, "voice", usd], ["EXPIRE", `lt:session:${session}`, KEEP_DAYS * DAY]] : []),
  ]);
}

// Seconds of the user's speech turned into text, by version: per day and per conversation.
export async function recordListen(session, id, seconds) {
  if (!storeKind()) return;
  const d = today(), usd = listenCost(id, seconds);
  await redis([
    ["HINCRBYFLOAT", `lt:day:${d}`, "mic", usd],
    ["HINCRBYFLOAT", `lt:day:${d}`, `micSec:${id}`, seconds],
    ["EXPIRE", `lt:day:${d}`, 400 * DAY],
    ...(session ? [["HINCRBYFLOAT", `lt:session:${session}`, "mic", usd], ["HINCRBYFLOAT", `lt:session:${session}`, `micSec:${id}`, seconds], ["EXPIRE", `lt:session:${session}`, KEEP_DAYS * DAY]] : []),
  ]);
}
// { "scribe-v3": 41.2, ... } from a day's or a conversation's hash.
export const micSeconds = (h) => Object.fromEntries(Object.keys(LISTEN).filter((id) => +h[`micSec:${id}`] > 0).map((id) => [id, +h[`micSec:${id}`]]));

// ---------- reading (admin page) ----------

export async function days(n) {
  const list = [...Array(n)].map((_, i) => today(new Date(Date.now() - i * DAY * 1000))).reverse();
  const res = await redis(list.flatMap((d) => [["HGETALL", `lt:day:${d}`], ["SCARD", `lt:daysessions:${d}`]]));
  return list.map((d, i) => {
    const h = hash(res[2 * i]), costs = costsOf(h);
    return { day: d, ai: +h.ai || 0, voice: +h.voice || 0, mic: +h.mic || 0, micSeconds: micSeconds(h), costs,
      unfilled: d !== today() && !h.filled && costs.some((c) => c.cat === "ai" && c.provider === "Not recorded"), steps: +h.steps || 0, errors: +h.errors || 0, tokens: +h.tokens || 0, cached: +h.cached || 0, voiceChars: +h.voiceChars || 0, sessions: +res[2 * i + 1] || 0 };
  });
}

export async function sessions(limit = 50, uid = null) {
  const [flat] = await redis([["ZREVRANGE", uid ? `lt:usessions:${uid}` : "lt:sessions", 0, limit - 1]]);
  const ids = flat ?? [];
  const res = await redis(ids.map((id) => ["HGETALL", `lt:session:${id}`]));
  return ids.map((id, i) => {
    const h = hash(res[i]);
    return { id, title: h.title ?? "", first: +h.first || 0, last: +h.last || 0, steps: +h.steps || 0, errors: +h.errors || 0, ai: +h.ai || 0, voice: +h.voice || 0, mic: +h.mic || 0, tokens: +h.tokens || 0, country: h.country ?? "", uid: h.uid ?? "" };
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
  return (+h.ai || 0) + (+h.voice || 0) + (+h.mic || 0);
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
