// Settings the admin chooses on the admin page (kept in storage as "lt:settings"): which AI model and
// thinking level every lesson uses, the voice new users start with, the voices users may pick, and what turns
// the user's speech into text (LISTEN in _lib.js).
// Users never see model names: voices are offered by their names only (VOICE_NAMES).
import { redis, storeKind, LISTEN } from "./_lib.js";
import { LIMIT_DEFAULTS, applyLimits } from "./_plans.js";

// Every voice engine the server can speak with (the admin page names them; users never see these).
export const VOICE_NAMES = {
  browser: "Device voice (free)",
  "qw-lingxin": "Lingxin",
  "el-sarah": "Sarah", "el-jessica": "Jessica", "el-alice": "Alice", "el-lily": "Lily", "el-brian": "Brian", "el-will": "Will",
  "elf-sarah": "Sarah (quick)", "elf-brian": "Brian (quick)",
  "gpt-coral": "Coral", "gpt-nova": "Nova", "gpt-sage": "Sage", "gpt-ash": "Ash", "gpt-verse": "Verse",
  stella: "Stella", tide: "Tide",
};

// Voice profiles (owner's choice, 2026-12-26): users pick a profile by its name; the admin gives each one a
// first engine and a fallback, tried in that order for every sentence (then the device voice).
export const DEFAULT_PROFILES = [
  { id: "sarah", name: "Sarah", primary: "el-sarah", fallback: "gpt-coral" },
  { id: "brian", name: "Brian", primary: "tide", fallback: "el-brian" },
];
const ENGINE = (v) => typeof v === "string" && v !== "browser" && Object.hasOwn(VOICE_NAMES, v);
function cleanProfiles(list) {
  if (!Array.isArray(list)) return DEFAULT_PROFILES.map((p) => ({ ...p }));
  const out = [], ids = new Set(["browser"]);
  for (const p of list.slice(0, 12)) {
    const name = String(p?.name ?? "").replace(/[<>]/g, "").trim().slice(0, 30);
    if (!name || !ENGINE(p.primary)) continue;
    let id = String(p.id || name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "voice";
    while (ids.has(id)) id += "-2";
    ids.add(id);
    out.push({ id, name, primary: p.primary, fallback: ENGINE(p.fallback) && p.fallback !== p.primary ? p.fallback : "" });
  }
  return out;
}
// The key an engine needs on the server.
export const engineKey = (id) => (id === "stella" || id === "tide" ? "DEEPSEEK_API_KEY" : { el: "ELEVENLABS_API_KEY", elf: "ELEVENLABS_API_KEY", gpt: "OPENAI_API_KEY", qw: "ALIBABA_API_KEY" }[id.split("-")[0]]);
// The engines a profile tries, in order.
export const profileEngines = (p) => [p.primary, p.fallback].filter(Boolean);

// An email address in lower case, or "" when it isn't one. It starts with a letter or a digit, so a
// spreadsheet never takes one for a formula in the downloaded list.
export function cleanEmail(v) {
  const e = String(v ?? "").trim().toLowerCase();
  return e.length <= 254 && /^[a-z0-9][a-z0-9.!#$%&'*+/=?^_`{|}~-]{0,63}@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(e) && !e.includes("..") && !e.includes(".@") ? e : "";
}

// Until the admin saves settings: the MODEL / THINKING environment variables, else DeepSeek Flash, thinking off.
export const DEFAULTS = {
  model: process.env.MODEL || "deepseek-flash",
  effort: process.env.THINKING || "off",
  defaultVoice: "browser",
  profiles: DEFAULT_PROFILES,
  listen: "browser",
  limits: { ...LIMIT_DEFAULTS },
  // Coming soon (2026-12-26): closed unless the admin saved "off". Only the local dev server starts open
  // (COMING_SOON=on closes it there too); LT_DEV is never set on Vercel.
  soon: { on: !(process.env.LT_DEV === "1" && process.env.COMING_SOON !== "on"), text: "soon" },
  testers: [],
};
// When the settings can't be read and this server has never read them: closed until launch day is over
// (January 26, 2027), open after.
const LAUNCHED = Date.UTC(2027, 0, 27);

let cache = null, cachedAt = 0;
// fresh: read the storage now, and throw if it can't be read (before a change is saved, and for the admin page).
export async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cachedAt < 15_000) return cache;
  let saved = {}, read = false;
  if (storeKind()) {
    try { const [s] = await redis([["GET", "lt:settings"]]); saved = s ? JSON.parse(s) : {}; read = true; }
    catch (e) { console.error("settings:", e.message); if (fresh) throw e; }
  }
  if (!read && cache) { cachedAt = Date.now(); return cache; } // the last known settings
  if (!read) saved = { soon: { ...DEFAULTS.soon, on: Date.now() < LAUNCHED } };
  cache = clean({ ...DEFAULTS, ...saved });
  cachedAt = Date.now();
  applyLimits(cache.limits);
  return cache;
}

export async function saveSettings(input, models, efforts) {
  const cur = await getSettings({ fresh: true });
  const next = clean({ ...cur, ...input }, models, efforts);
  await redis([["SET", "lt:settings", JSON.stringify(next)]]);
  cache = next; cachedAt = Date.now();
  applyLimits(next.limits);
  return next;
}

function clean(s, models, efforts) {
  const profiles = cleanProfiles(s.profiles);
  // Settings saved before profiles chose an engine as the default: its profile takes over.
  if (/^#\d+$/.test(s.defaultVoice ?? "")) s = { ...s, defaultVoice: profiles[+s.defaultVoice.slice(1)]?.id ?? "browser" }; // from the admin page
  const def = s.defaultVoice === "browser" || profiles.some((p) => p.id === s.defaultVoice) ? s.defaultVoice : profiles.find((p) => p.primary === s.defaultVoice)?.id ?? "browser";
  return {
    model: typeof s.model === "string" && (!models || models.includes(s.model)) ? s.model : DEFAULTS.model,
    effort: typeof s.effort === "string" && (!efforts || efforts.includes(s.effort)) ? s.effort : DEFAULTS.effort,
    profiles,
    defaultVoice: def,
    listen: Object.hasOwn(LISTEN, s.listen) ? s.listen : DEFAULTS.listen,
    limits: cleanLimits(s.limits),
    soon: { on: s.soon?.on !== false, text: s.soon?.text === "date" ? "date" : "soon" },
    testers: [...new Set((Array.isArray(s.testers) ? s.testers : []).map(cleanEmail).filter(Boolean))].slice(0, 500),
  };
}

// Limits in US$ (0 = none for the pools; 0 for a trial turns it off). At most $100 each.
function cleanLimits(l) {
  const out = {};
  for (const [k, d] of Object.entries(LIMIT_DEFAULTS)) {
    const v = Number(l?.[k]);
    out[k] = Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 10000) / 10000 : d;
  }
  return out;
}

// A live version needs its provider's key on the server; without it the browser's own recognition is used.
export const listenReady = (id) => !LISTEN[id].key || !!process.env[LISTEN[id].key];

// What the app may know: the device voice and the profiles by name, and the default. Never the model or
// engine. ahead = how many sentences the app may fetch at once (Eleven v3 allows 2 requests at once on a free plan). listen: "live" = the mic goes
// through /api/listen, "browser" = the browser's own speech recognition.
export async function publicConfig() {
  const s = await getSettings();
  const voices = [{ id: "browser", name: VOICE_NAMES.browser, ahead: 0 }, ...s.profiles.map((p) => ({ id: p.id, name: p.name, ahead: profileEngines(p).some((e) => e.startsWith("el-")) ? 1 : 3 }))];
  return { voices, defaultVoice: s.defaultVoice, listen: s.listen !== "browser" && listenReady(s.listen) ? "live" : "browser" };
}

// Admins: Google accounts listed in ADMIN_EMAILS (comma-separated).
export const adminEmails = () => (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
export const isAdminUser = (user) => !!user?.email && adminEmails().includes(String(user.email).toLowerCase());

// ---------- coming soon ----------
// While it is on, only admins and testers (emails added on the admin page) may use the app. This is the one
// rule: _auth.js asks it for every signed-in user, api/_routes/page.js for the pages.
export async function isClosed(user) {
  const s = await getSettings();
  return s.soon.on && !isAdminUser(user) && !s.testers.includes(String(user?.email ?? "").toLowerCase());
}
