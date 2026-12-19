// POST /api/login — sign in. Body: { credential } (the ID token from Google's sign-in button),
// or { dev: "email" } when DEV_LOGIN=1 (local only). Sets the session cookie.

import { verifyGoogleToken, upsertUser, sessionCookie, devLogin, publicUser } from "./_auth.js";
import { storeKind } from "./_lib.js";

export async function POST(request) {
  let body;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  if (!storeKind()) return Response.json({ error: "accounts need storage (Upstash Redis)" }, { status: 503 });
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
  // Hook for the free-tier abuse checks (sign-ups per IP, bot check): see _plans.js.
  const user = await upsertUser(profile);
  return Response.json({ user: publicUser(user) }, { headers: { "set-cookie": await sessionCookie(user.id, request) } });
}
