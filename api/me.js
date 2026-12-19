// GET /api/me — who is signed in, plus what the sign-in page needs to know.
// 200 { user } when signed in, 401 { config } otherwise.
import { requireUser, publicUser, googleClientId, devLogin, authOff } from "./_auth.js";

const config = () => ({ googleClientId: googleClientId(), devLogin: devLogin(), authOff: authOff() });

export async function GET(request) {
  const user = await requireUser(request);
  if (!user) return Response.json({ user: null, config: config() }, { status: 401 });
  return Response.json({ user: publicUser(user), config: config() });
}
