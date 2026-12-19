// POST /api/login — sign in. Body: { credential } (the ID token from Google's sign-in button),
// or { dev: "email" } when DEV_LOGIN=1 (local only), plus { turnstile } when the bot check is on.
// Sets the session cookie.
//
// Free-tier abuse checks:
//   TURNSTILE_SECRET     Cloudflare Turnstile secret: when set, every sign-in needs a valid token
//                        (the page shows the widget with TURNSTILE_SITE_KEY, given out by /api/me)
//   SIGNUPS_PER_IP_DAY   new accounts per IP address per day that get the welcome credit (default 3);
//                        accounts beyond that can still sign in, with no welcome credit

import { verifyGoogleToken, upsertUser, updateUser, getUser, sessionCookie, devLogin, publicUser } from "../_auth.js";
import { storeKind, redis, today } from "../_lib.js";

const DAY = 86400;

const clientIp = (request) =>
  (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";

async function turnstileOk(token, ip) {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return true;
  if (typeof token !== "string" || !token || token.length > 4096) return false;
  try {
    const form = new URLSearchParams({ secret, response: token, ...(ip !== "unknown" ? { remoteip: ip } : {}) });
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
    return (await res.json().catch(() => ({}))).success === true;
  } catch (e) {
    console.error("turnstile:", e.message);
    return false;
  }
}

export async function POST(request) {
  let body;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  if (!storeKind()) return Response.json({ error: "accounts need storage (Upstash Redis)" }, { status: 503 });
  const ip = clientIp(request);
  if (!(await turnstileOk(body?.turnstile, ip))) return Response.json({ error: "The bot check failed. Please try again." }, { status: 403 });
  let profile;
  try {
    if (typeof body?.credential === "string") {
      const g = await verifyGoogleToken(body.credential);
      profile = { uid: `g_${g.sub}`, email: g.email, name: g.name, picture: g.picture };
    } else if (devLogin() && typeof body?.dev === "string" && /^[^@\s]+@[^@\s]+$/.test(body.dev)) {
      const email = body.dev.toLowerCase();
      profile = { uid: `dev_${email.replace(/[^a-z0-9]/g, "_")}`, email, name: email.split("@")[0] };
    } else {
      return Response.json({ error: "no credential" }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: e.message }, { status: 401 });
  }
  const isNew = !(await getUser(profile.uid));
  let user = await upsertUser(profile);
  if (isNew) {
    // New accounts from one address: only the first few get the welcome credit.
    const key = `lt:signups:${ip}:${today()}`;
    const [n] = await redis([["INCR", key], ["EXPIRE", key, 2 * DAY]]);
    const max = Number(process.env.SIGNUPS_PER_IP_DAY ?? 3);
    if (n > max) {
      await updateUser(user.id, { welcomeLeft: 0, signupFlag: "ip-limit" });
      user = await getUser(user.id);
    }
  }
  return Response.json({ user: publicUser(user) }, { headers: { "set-cookie": await sessionCookie(user.id, request) } });
}
