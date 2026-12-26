// /api/account — the signed-in user's account.
//   GET    -> { user, billing: { provider, configured, status, renews, cancelAtEnd, hasCustomer } }
//   DELETE { cancelSubscription?: true } -> deletes everything stored about the user and signs them out.
//          Refused (409) while a paid subscription is active, unless cancelSubscription is true:
//          then the subscription is cancelled at the provider first.
import { signedInUser, unauthorized, publicUser, clearCookie } from "../_auth.js";
import { redis } from "../_lib.js";
import { configured, providerName, hasActiveSub, cancelSubscription, BillingError } from "../_billing.js";

export async function GET(request) {
  const user = await signedInUser(request);
  if (!user) return unauthorized();
  return Response.json({
    user: publicUser(user),
    billing: {
      provider: providerName(),
      configured: configured(),
      status: user.billingStatus || null,
      renews: +user.billingRenews || null,
      cancelAtEnd: user.billingCancelAtEnd === "1",
      hasCustomer: !!user.billingCustomer,
      periodStart: user.periodStart || null,
    },
  });
}

const globEscape = (s) => String(s).replace(/[*?[\]\\]/g, "\\$&");

// Keys matching a pattern, with SCAN (never KEYS); capped so a huge store can't hang the request.
async function scanKeys(pattern, maxRounds = 50) {
  const found = [];
  let cursor = "0";
  for (let i = 0; i < maxRounds; i++) {
    const [r] = await redis([["SCAN", cursor, "MATCH", pattern, "COUNT", 1000]]);
    if (!Array.isArray(r)) break;
    cursor = String(r[0]);
    found.push(...(r[1] ?? []));
    if (cursor === "0") break;
  }
  return found;
}

// Ids in an index key, whatever type another part of the app chose for it.
async function indexMembers(key) {
  const [type] = await redis([["TYPE", key]]);
  const cmd = { zset: ["ZREVRANGE", key, 0, -1], set: ["SMEMBERS", key], list: ["LRANGE", key, 0, -1], hash: ["HKEYS", key] }[type];
  if (!cmd) return [];
  const [r] = await redis([cmd]);
  return Array.isArray(r) ? r.map(String) : [];
}

export async function deleteUserData(user) {
  const uid = user.id, u = globEscape(uid);
  const keys = new Set([`lt:user:${uid}`, `lt:lessons:${uid}`, `lt:memory:${uid}`, `lt:lessonmeta:${uid}`]);
  for (const id of await indexMembers(`lt:lessons:${uid}`)) keys.add(`lt:lesson:${uid}:${id}`).add(`lt:lessonpic:${uid}:${id}`);
  for (const p of [`lt:use:${u}:*`, `lt:listen:${u}:*`, `lt:lesson:${u}:*`, `lt:lessonpic:${u}:*`, `lt:memory:${u}:*`]) {
    try { for (const k of await scanKeys(p)) keys.add(k); } catch (e) { console.warn("account delete: scan", p, e.message); }
  }
  const [emailOwner] = user.email ? await redis([["GET", `lt:email:${user.email}`]]) : [null];
  if (emailOwner === uid) keys.add(`lt:email:${user.email}`);
  if (user.email) await redis([["HDEL", "lt:waitlist", user.email]]); // the coming-soon list
  if (user.billingCustomer) keys.add(`lt:billcust:${user.billingCustomer}`);
  await redis([...[...keys].map((k) => ["DEL", k]), ["SREM", "lt:users", uid]]);
  return keys.size;
}

export async function DELETE(request) {
  const user = await signedInUser(request);
  if (!user || user.nostore) return unauthorized();
  let body = {};
  try { body = JSON.parse((await request.text()) || "{}"); } catch {}
  if (hasActiveSub(user)) {
    if (body.cancelSubscription !== true) {
      return Response.json({ error: "you have an active subscription: cancel it first, or confirm cancelling it with the account", subscription: true }, { status: 409 });
    }
    try { await cancelSubscription(user); }
    catch (e) {
      console.error("account delete: cancel", e);
      return Response.json({ error: `could not cancel the subscription: ${e instanceof BillingError ? e.message : "provider error"}. Nothing was deleted.` }, { status: 502 });
    }
  }
  const deleted = await deleteUserData(user);
  return Response.json({ ok: true, deleted }, { headers: { "set-cookie": clearCookie() } });
}
