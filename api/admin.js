// GET /api/admin — data for the admin page (public/admin.html).
// Needs the ADMIN_PASSWORD environment variable, sent as "Authorization: Bearer <password>".
//   ?view=overview         daily costs (30 days), latest conversations, settings
//   ?view=session&id=...   every step of one conversation: what was sent, what the AI answered
import { adminOk, storeKind, days, sessions, sessionSteps, validSession } from "./_lib.js";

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
    return json({
      store: storeKind(),
      settings: {
        model: process.env.MODEL || "deepseek-chat",
        dailyLimit: Number(process.env.DAILY_LIMIT_USD) || null,
        accessCode: !!process.env.ACCESS_CODE,
        mock: process.env.MOCK === "1",
        master: !!process.env.OPENAI_API_KEY,
        masterModel: process.env.REALTIME_MODEL || "gpt-realtime",
      },
      days: await days(30),
      sessions: await sessions(100),
    });
  } catch (e) {
    return json({ error: `Storage error: ${e.message}` }, 500);
  }
}
