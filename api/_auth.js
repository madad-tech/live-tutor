// Accounts: Google sign-in, the session cookie and user records.
// Files in api/ that start with "_" are not deployed as their own endpoints.
//
// Env:
//   GOOGLE_CLIENT_ID   OAuth web client id from Google Cloud Console (sign-in is off without it)
//   SESSION_SECRET     long random string that signs the session cookie (required in production)
//   DEV_LOGIN=1        allow "dev sign-in" with any email (local dev server only; never set on Vercel)
//   AUTH=off           no sign-in at all: everyone is the user "dev_local" (local tests only)

import { redis, storeKind, today } from "./_lib.js";
import { isClosed } from "./_settings.js";

const COOKIE = "lt_s";
const SESSION_DAYS = 30;
const DAY = 86400;

const enc = new TextEncoder();
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const fromB64url = (s) => Buffer.from(s, "base64url");

export const authOff = () => process.env.AUTH === "off";
export const devLogin = () => process.env.DEV_LOGIN === "1";
export const googleClientId = () => process.env.GOOGLE_CLIENT_ID || "";

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.LT_DEV === "1" || devLogin() || authOff()) return "dev-only-secret-not-for-production";
  throw new Error("SESSION_SECRET is not set (16+ characters)");
}

async function hmac(data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function sameStr(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---------- session cookie ----------

export async function sessionCookie(uid, request) {
  const payload = b64url(enc.encode(JSON.stringify({ uid, exp: Date.now() + SESSION_DAYS * DAY * 1000 })));
  const value = `${payload}.${await hmac(payload)}`;
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * DAY}${secure}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

function readCookie(request) {
  const raw = request.headers.get("cookie") ?? "";
  const m = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

export async function sessionUid(request) {
  const c = readCookie(request);
  if (!c) return null;
  const [payload, sig] = c.split(".");
  if (!payload || !sig || !sameStr(sig, await hmac(payload))) return null;
  try {
    const { uid, exp } = JSON.parse(fromB64url(payload).toString());
    return typeof uid === "string" && exp > Date.now() ? uid : null;
  } catch { return null; }
}

// ---------- Google ID tokens ----------

let jwks = { at: 0, keys: [] };
async function googleKeys() {
  if (Date.now() - jwks.at < 3600_000 && jwks.keys.length) return jwks.keys;
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!res.ok) throw new Error(`google keys: ${res.status}`);
  jwks = { at: Date.now(), keys: (await res.json()).keys ?? [] };
  return jwks.keys;
}

// Checks the token Google's sign-in button gave the browser. Returns the profile or throws.
export async function verifyGoogleToken(token) {
  const aud = googleClientId();
  if (!aud) throw new Error("Google sign-in is not configured (GOOGLE_CLIENT_ID)");
  const [h, p, s] = String(token).split(".");
  if (!h || !p || !s) throw new Error("bad token");
  const header = JSON.parse(fromB64url(h).toString());
  const claims = JSON.parse(fromB64url(p).toString());
  const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== "RS256") throw new Error("unknown signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromB64url(s), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error("bad signature");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(claims.iss)) throw new Error("bad issuer");
  if (claims.aud !== aud) throw new Error("token is for another app");
  if (!(claims.exp * 1000 > Date.now())) throw new Error("token expired");
  if (claims.email_verified !== true && claims.email_verified !== "true") throw new Error("email not verified");
  return { sub: String(claims.sub), email: String(claims.email).toLowerCase(), name: claims.name ?? "", picture: claims.picture ?? "" };
}

// ---------- users ----------
// lt:user:<uid>  hash: id, email, name, picture, plan, created, last,
//                periodStart (ms, paid plans), billingCustomer, billingSub, billingStatus
// lt:email:<email> -> uid

const hashOf = (flat) => { const o = {}; for (let i = 0; i + 1 < (flat?.length ?? 0); i += 2) o[flat[i]] = flat[i + 1]; return o; };

export async function getUser(uid) {
  if (!uid) return null;
  if (!storeKind()) return { id: uid, email: "", name: "", plan: "free", created: 0, nostore: true };
  const [flat] = await redis([["HGETALL", `lt:user:${uid}`]]);
  const h = hashOf(flat);
  if (!h.id) return null;
  return { ...h, created: +h.created || 0, last: +h.last || 0, periodStart: +h.periodStart || 0, plan: h.plan || "free" };
}

// Creates the user on first sign-in, updates the profile after.
export async function upsertUser({ uid, email, name = "", picture = "" }) {
  const now = Date.now();
  await redis([
    ["HSETNX", `lt:user:${uid}`, "created", now],
    ["HSETNX", `lt:user:${uid}`, "plan", "free"],
    ["HDEL", `lt:user:${uid}`, "welcomeLeft"], // the welcome bonus, removed 2026-12-24
    ["HSET", `lt:user:${uid}`, "id", uid, "email", email, "name", name, "picture", picture, "last", now],
    ["SET", `lt:email:${email}`, uid],
    ["SADD", "lt:users", uid],
  ]);
  return getUser(uid);
}

// Fields the billing webhook (and admin) may change.
export async function updateUser(uid, fields) {
  const flat = Object.entries(fields).flatMap(([k, v]) => [k, v ?? ""]);
  if (flat.length) await redis([["HSET", `lt:user:${uid}`, ...flat]]);
}

export async function userByEmail(email) {
  const [uid] = await redis([["GET", `lt:email:${String(email).toLowerCase()}`]]);
  return uid ? getUser(uid) : null;
}

// The signed-in user of a request, or null. With AUTH=off everyone is "dev_local". Also people who may not use
// the app yet (coming soon): only for who-am-I, sign-in and deleting one's account. Everything else asks requireUser.
export async function signedInUser(request) {
  if (authOff()) return (await getUser("dev_local")) ?? (storeKind() ? upsertUser({ uid: "dev_local", email: "dev@localhost", name: "Dev" }) : getUser("dev_local"));
  const uid = await sessionUid(request);
  return uid ? getUser(uid) : null;
}

// The signed-in user if they may use the app, or null: while Bayna is "coming soon", only admins and testers.
export async function requireUser(request) {
  const user = await signedInUser(request);
  return user && !(await isClosed(user)) ? user : null;
}

// ---------- guests (the trial on the landing page) ----------
// A signed cookie lt_g = { gid, exp } names the trial; its counts live in lt:guest:<gid> (see _usage.js).
const GUEST_COOKIE = "lt_g";

export async function guestCookie(gid, request) {
  const payload = b64url(enc.encode(JSON.stringify({ gid, exp: Date.now() + DAY * 1000 })));
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  // No Max-Age: a session cookie. Each page load starts a new trial anyway.
  return `${GUEST_COOKIE}=${payload}.${await hmac(payload)}; Path=/api; HttpOnly; SameSite=Lax${secure}`;
}

async function guestOf(request) {
  const raw = request.headers.get("cookie") ?? "";
  const m = raw.match(new RegExp(`(?:^|;\\s*)${GUEST_COOKIE}=([^;]+)`));
  if (!m) return null;
  const [payload, sig] = m[1].split(".");
  if (!payload || !sig || !sameStr(sig, await hmac(payload))) return null;
  try {
    const { gid, exp } = JSON.parse(fromB64url(payload).toString());
    if (typeof gid !== "string" || !/^[\w-]{8,64}$/.test(gid) || !(exp > Date.now())) return null;
    const [exists] = await redis([["EXISTS", `lt:guest:${gid}`]]);
    return exists ? { id: `guest_${gid}`, gid, guest: true, plan: "guest", email: "", name: "" } : null;
  } catch { return null; }
}

// The signed-in user, else the guest of a running trial, else null. For the tutor's own endpoints.
export async function requireUserOrGuest(request) {
  return (await requireUser(request)) ?? (storeKind() && !(await isClosed(null)) ? guestOf(request) : null);
}

export const publicUser = (u) => u && { id: u.id, email: u.email, name: u.name, picture: u.picture, plan: u.plan, created: u.created };

export const unauthorized = () => Response.json({ error: "sign in required", login: "/login" }, { status: 401 });

export { today };
