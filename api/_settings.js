// Settings the admin chooses on the admin page (kept in storage as "lt:settings"): which AI model and
// thinking level every lesson uses, the voice new users start with, the voices users may pick, and what turns
// the user's speech into text (LISTEN in _lib.js).
// Users never see model names: voices are offered by their names only (VOICE_NAMES).
import { redis, storeKind, LISTEN } from "./_lib.js";
import { LIMIT_DEFAULTS, applyLimits } from "./_plans.js";

// Every voice the server can speak with, by the name users see.
export const VOICE_NAMES = {
  browser: "Device voice (free)",
  "qw-lingxin": "Lingxin",
  "el-sarah": "Sarah", "el-jessica": "Jessica", "el-alice": "Alice", "el-lily": "Lily", "el-brian": "Brian", "el-will": "Will",
  "elf-sarah": "Sarah (quick)", "elf-brian": "Brian (quick)",
  "gpt-coral": "Coral", "gpt-nova": "Nova", "gpt-sage": "Sage", "gpt-ash": "Ash", "gpt-verse": "Verse",
  stella: "Stella", tide: "Tide",
};

// Until the admin saves settings: the MODEL / THINKING environment variables, else DeepSeek Flash, thinking off.
export const DEFAULTS = {
  model: process.env.MODEL || "deepseek-flash",
  effort: process.env.THINKING || "off",
  defaultVoice: "browser",
  voices: ["browser", "el-sarah", "el-brian", "qw-lingxin", "gpt-coral"],
  listen: "browser",
  limits: { ...LIMIT_DEFAULTS },
};

let cache = null, cachedAt = 0;
export async function getSettings() {
  if (cache && Date.now() - cachedAt < 15_000) return cache;
  let saved = {};
  if (storeKind()) {
    try { const [s] = await redis([["GET", "lt:settings"]]); saved = s ? JSON.parse(s) : {}; } catch {}
  }
  cache = clean({ ...DEFAULTS, ...saved });
  cachedAt = Date.now();
  applyLimits(cache.limits);
  return cache;
}

export async function saveSettings(input, models, efforts) {
  const cur = await getSettings();
  const next = clean({ ...cur, ...input }, models, efforts);
  await redis([["SET", "lt:settings", JSON.stringify(next)]]);
  cache = next; cachedAt = Date.now();
  applyLimits(next.limits);
  return next;
}

function clean(s, models, efforts) {
  const voices = Array.isArray(s.voices) ? [...new Set(s.voices.filter((v) => Object.hasOwn(VOICE_NAMES, v)))] : DEFAULTS.voices;
  if (!voices.includes("browser")) voices.unshift("browser"); // the free voice is always there (fallback)
  return {
    model: typeof s.model === "string" && (!models || models.includes(s.model)) ? s.model : DEFAULTS.model,
    effort: typeof s.effort === "string" && (!efforts || efforts.includes(s.effort)) ? s.effort : DEFAULTS.effort,
    voices,
    defaultVoice: voices.includes(s.defaultVoice) ? s.defaultVoice : "browser",
    listen: Object.hasOwn(LISTEN, s.listen) ? s.listen : DEFAULTS.listen,
    limits: cleanLimits(s.limits),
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

// What the app may know: voices by name, and the default. Never the model. listen: "live" = the mic goes
// through /api/listen, "browser" = the browser's own speech recognition.
export async function publicConfig() {
  const s = await getSettings();
  return { voices: s.voices.map((id) => ({ id, name: VOICE_NAMES[id] })), defaultVoice: s.defaultVoice, listen: s.listen !== "browser" && listenReady(s.listen) ? "live" : "browser" };
}

// Admins: Google accounts listed in ADMIN_EMAILS (comma-separated).
export const adminEmails = () => (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
export const isAdminUser = (user) => !!user?.email && adminEmails().includes(String(user.email).toLowerCase());
