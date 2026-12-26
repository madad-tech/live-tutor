// /api/admin — data and settings for the admin page (public/admin.html).
// Who may use it: a signed-in Google account listed in ADMIN_EMAILS, or anyone sending the
// ADMIN_PASSWORD as "Authorization: Bearer <password>" (a backup way in).
//   GET ?view=overview         daily costs (30 days), latest conversations, settings
//   GET ?view=session&id=...   one conversation: its owner, and every step (what was sent, what came back)
//   GET ?view=users            accounts (newest first, up to 500), with how many conversations each had
//   GET ?view=sessions&uid=... one user's conversations
//   GET ?view=settings         the admin's choices (model, thinking, voices, mic) and what can be chosen
//   GET ?view=costs&days=N     the daily costs of the last N days (up to 400), by category and model
//   POST {fillModels: true}    finds the AI models of days from before they were recorded
//   POST {settings: {...}}     save those choices
//   GET ?view=usage&days=N     visitors, people, questions of the last N days (up to 400); see _stats.js
//   GET ?view=soon             coming soon: on or off, its text, the testers, how many emails by source
//   GET ?view=waitlist         the email list as a CSV file
//   POST {soon: {on, text}} | {tester: {add | remove: email}} | {forget: email}   (each answers like ?view=soon)
import { adminOk, storeKind, days, sessions, sessionSteps, validSession, redis, voiceInfo, voiceProblems, LISTEN, listenCost, listenProblems, micSeconds, fillModels } from "./_lib.js";
import { sessionUid, getUser } from "./_auth.js";
import { getSettings, saveSettings, cleanEmail, VOICE_NAMES, adminEmails, isAdminUser, listenReady, engineKey } from "./_settings.js";
import { usage } from "./_stats.js";
import { MODELS, EFFORTS, SYSTEM } from "./chat.js";
import { waitlist, waitlistCsv, removeFromWaitlist } from "./_waitlist.js";

async function users(limit = 500) {
  const [ids] = await redis([["SMEMBERS", "lt:users"]]);
  const list = (ids ?? []).slice(0, 5000);
  const res = list.length ? await redis(list.flatMap((id) => [["HGETALL", `lt:user:${id}`], ["ZCARD", `lt:usessions:${id}`]])) : [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const flat = res[2 * i], h = {};
    for (let j = 0; j + 1 < (flat?.length ?? 0); j += 2) h[flat[j]] = flat[j + 1];
    if (!h.id) continue;
    out.push({ id: h.id, email: h.email ?? "", name: h.name ?? "", plan: h.plan || "free", created: +h.created || 0, last: +h.last || 0, conversations: +res[2 * i + 1] || 0, admin: isAdminUser(h), asked: +h.asked || 0, daysActive: +h.daysActive || 0, billingStatus: h.billingStatus || "" });
  }
  return out.sort((a, b) => b.created - a.created).slice(0, limit);
}

// Emails of the owners of these conversations (one round trip).
async function withOwners(list) {
  const uids = [...new Set(list.map((s) => s.uid).filter(Boolean))];
  if (!uids.length) return list;
  const res = await redis(uids.map((u) => ["HGET", `lt:user:${u}`, "email"]));
  const email = Object.fromEntries(uids.map((u, i) => [u, res[i] ?? ""]));
  return list.map((s) => ({ ...s, email: s.uid?.startsWith("guest_") ? "guest" : email[s.uid] ?? "" }));
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// true, or the reason it is refused.
async function allowed(request) {
  if (adminOk(request)) return true;
  if (!process.env.ADMIN_PASSWORD && !adminEmails().length) return "Set ADMIN_EMAILS (your Google address) or ADMIN_PASSWORD in Vercel to use the admin page.";
  if (request.headers.get("authorization")) return "Wrong password.";
  const uid = await sessionUid(request).catch(() => null);
  const user = uid ? await getUser(uid) : null;
  if (!user) return "";
  return isAdminUser(user) || `${user.email} is not an admin account.`;
}
const refused = (why) => json({ error: why }, 401);

const settingsView = async () => ({
  settings: await getSettings(),
  models: Object.keys(MODELS),
  efforts: EFFORTS,
  // Every voice engine a profile can use: who makes it, its price, the key it needs and its last problem.
  voices: await engineList(),
  listen: await listenView(),
  system: SYSTEM,
});

async function soonView() {
  const [s, list] = await Promise.all([getSettings({ fresh: true }), waitlist()]);
  const sources = { instagram: 0, tiktok: 0, youtube: 0, facebook: 0 };
  for (const p of list) sources[p.source] = (sources[p.source] ?? 0) + 1;
  return { soon: s.soon, testers: s.testers, emails: list.length, sources };
}

async function engineList() {
  const ids = Object.keys(VOICE_NAMES).filter((id) => id !== "browser"), problems = await voiceProblems(ids);
  return ids.map((id) => ({ id, name: VOICE_NAMES[id], ...voiceInfo(id), needs: process.env[engineKey(id)] ? "" : engineKey(id), problem: problems[id] ?? null }));
}

// Seconds of speech by version -> what the admin page shows: version, seconds, cost.
const micList = (seconds) => Object.entries(seconds).map(([id, s]) => ({ id, name: LISTEN[id].name, seconds: s, usd: listenCost(id, s) }));
// The mic's versions with their price, and what each was used for in the last 30 days.
async function listenView() {
  const used = {}, problems = await listenProblems();
  for (const d of await days(30)) for (const [id, s] of Object.entries(d.micSeconds)) used[id] = (used[id] ?? 0) + s;
  return Object.entries(LISTEN).map(([id, l]) => ({ id, name: l.name, version: l.version, provider: l.provider, model: l.model ?? "", usdPerHour: l.usdPerHour, usedSeconds: used[id] ?? 0, usedUsd: listenCost(id, used[id] ?? 0), needs: listenReady(id) ? "" : l.key, problem: problems[id] ?? null }));
}

export async function GET(request) {
  const ok = await allowed(request);
  if (ok !== true) return refused(ok);
  const url = new URL(request.url);
  const view = url.searchParams.get("view");
  try {
    if (view === "session") {
      const id = validSession(url.searchParams.get("id"));
      if (!id) return json({ error: "bad id" }, 400);
      const [steps, [flat]] = await Promise.all([sessionSteps(id), redis([["HGETALL", `lt:session:${id}`]])]);
      const h = {}; for (let j = 0; j + 1 < (flat?.length ?? 0); j += 2) h[flat[j]] = flat[j + 1];
      const uid = h.uid || steps.find((s) => s.uid)?.uid || "";
      const owner = uid.startsWith("guest_") ? { id: uid, email: "guest (landing page trial)" } : uid ? await getUser(uid) : null;
      return json({ steps, title: h.title ?? "", voice: +h.voice || 0, mic: micList(micSeconds(h)), owner: owner && { id: owner.id, email: owner.email ?? "", name: owner.name ?? "" } });
    }
    if (view === "costs") return json({ days: await days(Math.min(400, Math.max(1, Math.floor(+url.searchParams.get("days")) || 30))) });
    if (view === "usage") return json(await usage(Math.min(400, Math.max(1, Math.floor(+url.searchParams.get("days")) || 30))));
    if (view === "users") return json({ users: await users() });
    if (view === "sessions") return json({ sessions: await withOwners(await sessions(200, url.searchParams.get("uid") || null)) });
    if (view === "soon") return json(await soonView());
    if (view === "waitlist") return new Response(waitlistCsv(await waitlist()), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=bayna-emails.csv", "cache-control": "no-store" } });
    if (view === "settings") return json(await settingsView());
    return json({
      who: adminOk(request) ? "" : (await getUser(await sessionUid(request)))?.email ?? "", // "" = the password
      store: storeKind(),
      settings: {
        ...(await getSettings()),
        dailyLimit: Number(process.env.DAILY_LIMIT_USD) || null,
        mock: process.env.MOCK === "1",
        admins: adminEmails().length,
      },
      days: await days(30),
      sessions: await withOwners(await sessions(100)),
    });
  } catch (e) {
    return json({ error: `Storage error: ${e.message}` }, 500);
  }
}

export async function POST(request) {
  const ok = await allowed(request);
  if (ok !== true) return refused(ok);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  if (body?.fillModels) {
    try { return json({ filled: await fillModels() }); } catch (e) { console.error("fill models:", e.message); return json({ error: e.message }, 500); }
  }
  if (!storeKind()) return json({ error: "No storage: settings can't be saved." }, 503);
  try {
    if (body?.soon) {
      if (typeof body.soon.on !== "boolean" || !["soon", "date"].includes(body.soon.text)) return json({ error: "nothing to save" }, 400);
      await saveSettings({ soon: { on: body.soon.on, text: body.soon.text } });
      return json(await soonView());
    }
    if (body?.tester || body?.forget) {
      const email = cleanEmail(body.tester?.add ?? body.tester?.remove ?? body.forget);
      if (!email) return json({ error: "That is not an email address." }, 400);
      if (body.forget) { if (!(await removeFromWaitlist(email))) return json({ error: `${email} is not on the list.` }, 404); }
      else {
        const { testers } = await getSettings({ fresh: true });
        await saveSettings({ testers: body.tester.add ? [...testers, email] : testers.filter((t) => t !== email) });
      }
      return json(await soonView());
    }
    if (!body?.settings) return json({ error: "nothing to save" }, 400);
    const { soon, testers, ...settings } = body.settings; // those two have their own requests
    return json({ settings: await saveSettings(settings, Object.keys(MODELS), EFFORTS) });
  } catch (e) { return json({ error: `Storage error, nothing was saved: ${e.message}` }, 500); }
}
