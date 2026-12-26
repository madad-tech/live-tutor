// One serverless function for the small account endpoints (Vercel's Hobby plan allows 12 functions
// per deployment). vercel.json rewrites /api/<name> to /api/router?route=<name>; the handlers live in
// api/_routes/<name>.js (folders starting with "_" are not deployed as their own functions).
// Two pages come from here too: / and /app (_routes/page.js).
// The tutor's own endpoints (chat, tts, choreo), admin and the billing webhook stay separate.
import * as login from "./_routes/login.js";
import * as logout from "./_routes/logout.js";
import * as me from "./_routes/me.js";
import * as plans from "./_routes/plans.js";
import * as checkout from "./_routes/checkout.js";
import * as portal from "./_routes/portal.js";
import * as account from "./_routes/account.js";
import * as lessons from "./_routes/lessons.js";
import * as memory from "./_routes/memory.js";
import * as guest from "./_routes/guest.js";
import * as config from "./_routes/config.js";
import * as review from "./_routes/review.js";
import * as open from "./_routes/open.js";
import * as listen from "./_routes/listen.js";
import * as waitlist from "./_routes/waitlist.js";
import * as visit from "./_routes/visit.js";
import * as page from "./_routes/page.js";

export const ROUTES = { login, logout, me, plans, checkout, portal, account, lessons, memory, guest, config, review, open, listen, waitlist, visit, page };

function routeOf(request) {
  const url = new URL(request.url);
  return url.searchParams.get("route") || url.pathname.split("/").filter(Boolean).pop();
}

async function handle(request) {
  const mod = ROUTES[routeOf(request)];
  const fn = mod?.[request.method];
  if (!mod) return Response.json({ error: "no such endpoint" }, { status: 404 });
  if (!fn) return Response.json({ error: "method not allowed" }, { status: 405 });
  return fn(request);
}

export const GET = handle, HEAD = handle, POST = handle, PUT = handle, DELETE = handle;
