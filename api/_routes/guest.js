// POST /api/guest — starts a guest trial (the tutor on the landing page, without signing in).
// Each page load starts a new trial: GUEST.rounds questions, at most GUEST.trialUsd. Limits per IP
// and for all guests together protect the budget. Returns { rounds } or 429 { error, signIn: true }.
import { guestCookie } from "../_auth.js";
import { GUEST } from "../_plans.js";
import { getSettings, isClosed } from "../_settings.js";
import { redis, storeKind, today, overLimit } from "../_lib.js";

const DAY = 86400;
const ipOf = (request) => (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
const refuse = (error) => Response.json({ error, signIn: true }, { status: 429 });

export async function POST(request) {
  if (!storeKind()) return Response.json({ error: "the trial needs storage (Upstash Redis)" }, { status: 503 });
  if (await isClosed(null)) return Response.json({ error: "Bayna isn't open yet." }, { status: 403 });
  await getSettings(); // the admin's limits
  if (!GUEST.trialUsd) return refuse("The free trial is off. Sign in with Google, it's free.");
  if (await overLimit()) return refuse("The tutor is resting until tomorrow.");
  const d = today();
  const ipKey = `lt:guestip:${ipOf(request)}:${d}`;
  const [trials, pool] = await redis([["INCR", ipKey], ["GET", `lt:guestpool:${d}`], ["EXPIRE", ipKey, 2 * DAY]]);
  if (GUEST.trialsPerIpDay && trials > GUEST.trialsPerIpDay) return refuse("You've used today's free trials. Sign in with Google, it's free, to keep going.");
  if (GUEST.poolDailyUsd && Number(pool) >= GUEST.poolDailyUsd) return refuse("Lots of visitors are trying the tutor today, so the free trial is full. Sign in with Google, it's free.");
  const gid = crypto.randomUUID();
  await redis([["HSET", `lt:guest:${gid}`, "rounds", 0, "usd", 0, "started", Date.now()], ["EXPIRE", `lt:guest:${gid}`, DAY]]);
  return Response.json({ rounds: GUEST.rounds, percentLeft: 100 }, { headers: { "set-cookie": await guestCookie(gid, request), "cache-control": "no-store" } });
}
