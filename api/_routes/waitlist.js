// POST /api/waitlist { email, source } — "Get told when it opens" on the coming-soon page.
// The answer is the same for a new email and one already on the list. At most TRIES an hour per address (IP).
import { cleanEmail } from "../_settings.js";
import { addToWaitlist, sourceOf } from "../_waitlist.js";
import { redis, storeKind } from "../_lib.js";

const TRIES = 10;
const json = (o, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
// One home or phone has many IPv6 addresses: only their shared first half counts.
function ipOf(request) {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
  return ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
}

export async function POST(request) {
  let body;
  try { const text = await request.text(); body = text.length <= 2000 ? JSON.parse(text) : null; } catch {}
  if (!body || typeof body !== "object") return json({ error: "Something went wrong. Please try again." }, 400);
  if (!storeKind()) return json({ error: "We couldn't save your email. Please try again later." }, 503);
  try {
    const key = `lt:waitip:${ipOf(request)}:${Math.floor(Date.now() / 3600_000)}`;
    const [tries] = await redis([["INCR", key], ["EXPIRE", key, 3600]]);
    if (tries > TRIES) return json({ error: "That's a lot of tries. Please wait an hour and try again." }, 429);
    const email = typeof body.email === "string" ? cleanEmail(body.email) : "";
    if (!email) return json({ error: "Please check your email address." }, 400);
    await addToWaitlist(email, sourceOf(body.source));
  } catch (e) {
    console.error("waitlist:", e.message);
    return json({ error: "We couldn't save your email. Please try again later." }, 503);
  }
  return json({ ok: true });
}
