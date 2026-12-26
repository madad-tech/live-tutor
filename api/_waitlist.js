// The coming-soon list: people who asked to be told when Bayna opens. Nothing here sends an email.
// Redis hash lt:waitlist: email -> {"at": ms, "source": "instagram"}
import { redis } from "./_lib.js";
import { cleanEmail } from "./_settings.js";

const KEY = "lt:waitlist";
// utm_source of the link, and the short names Instagram, Facebook and link tools use for themselves.
const NAMES = { instagram: "instagram", ig: "instagram", tiktok: "tiktok", tt: "tiktok", youtube: "youtube", yt: "youtube", facebook: "facebook", fb: "facebook" };
export function sourceOf(utm) {
  const s = String(utm ?? "").trim().toLowerCase().replace(/^www\.|\.com$/g, "").slice(0, 40);
  return !s ? "direct" : Object.hasOwn(NAMES, s) ? NAMES[s] : "other";
}

// The first date and source stay: adding an email twice changes nothing.
export async function addToWaitlist(email, source) {
  const e = cleanEmail(email);
  if (e) await redis([["HSETNX", KEY, e, JSON.stringify({ at: Date.now(), source })]]);
}
export async function removeFromWaitlist(email) {
  const [n] = await redis([["HDEL", KEY, cleanEmail(email)]]);
  return n > 0;
}
// [{email, at, source}], newest first.
export async function waitlist() {
  const [flat] = await redis([["HGETALL", KEY]]), out = [];
  for (let i = 0; i + 1 < (flat?.length ?? 0); i += 2) {
    let v = {};
    try { v = JSON.parse(flat[i + 1]); } catch {}
    out.push({ email: flat[i], at: +v.at || 0, source: v.source || "direct" });
  }
  return out.sort((a, b) => b.at - a.at);
}
export const waitlistCsv = (list) => ["email,date,source", ...list.map((p) => [p.email, new Date(p.at).toISOString(), p.source].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\r\n") + "\r\n";
