// POST /api/logout — ends the session (clears the cookie).
import { clearCookie } from "../_auth.js";

export async function POST() {
  return Response.json({ ok: true }, { headers: { "set-cookie": clearCookie() } });
}
