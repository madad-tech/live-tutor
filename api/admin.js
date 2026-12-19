// GET /api/admin — data for the admin page (public/admin.html).
// Needs the ADMIN_PASSWORD environment variable, sent as "Authorization: Bearer <password>".
//   ?view=overview         daily costs (30 days), latest conversations, settings
//   ?view=session&id=...   every step of one conversation: what was sent, what the AI answered
//   ?view=users            accounts (newest first, up to 500): email, plan, created, billing status
import { adminOk, storeKind, days, sessions, sessionSteps, validSession, redis } from "./_lib.js";

async function users(limit = 500) {
  const [ids] = await redis([["SMEMBERS", "lt:users"]]);
  const list = (ids ?? []).slice(0, 5000);
  const res = list.length ? await redis(list.map((id) => ["HGETALL", `lt:user:${id}`])) : [];
  return res.map((flat) => { const h = {}; for (let i = 0; i + 1 < (flat?.length ?? 0); i += 2) h[flat[i]] = flat[i + 1]; return h; })
    .filter((h) => h.id)
    .map((h) => ({ id: h.id, email: h.email ?? "", plan: h.plan || "free", created: +h.created || 0, last: +h.last || 0, billingStatus: h.billingStatus || "", renews: +h.billingRenews || 0 }))
    .sort((a, b) => b.created - a.created)
    .slice(0, limit);
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function GET(request) {
  if (!process.env.ADMIN_PASSWORD) return json({ error: "Set the ADMIN_PASSWORD environment variable to use the admin page." }, 503);
  if (!adminOk(request)) return json({ error: "Wrong password." }, 401);
  const url = new URL(request.url);
  try {
    if (url.searchParams.get("view") === "session") {
      const id = validSession(url.searchParams.get("id"));
      if (!id) return json({ error: "bad id" }, 400);
      return json({ steps: await sessionSteps(id) });
    }
    if (url.searchParams.get("view") === "users") return json({ users: await users() });
    return json({
      store: storeKind(),
      settings: {
        model: process.env.MODEL || "deepseek-chat",
        dailyLimit: Number(process.env.DAILY_LIMIT_USD) || null,
        accessCode: !!process.env.ACCESS_CODE,
        mock: process.env.MOCK === "1",
      },
      days: await days(30),
      sessions: await sessions(100),
    });
  } catch (e) {
    return json({ error: `Storage error: ${e.message}` }, 500);
  }
}
