// GET /api/me — who is signed in, plus what the sign-in page needs to know.
// 200 { user, plan, usage, config } when signed in, 401 { config } otherwise.
import { requireUser, publicUser, googleClientId, devLogin, authOff } from "../_auth.js";
import { planOf, planIdOf, PAYMENTS } from "../_plans.js";
import { allowance, publicUsage } from "../_usage.js";
import { isAdminUser } from "../_settings.js";

const config = () => ({ googleClientId: googleClientId(), devLogin: devLogin(), authOff: authOff(), turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || "", payments: PAYMENTS() });

export async function GET(request) {
  const user = await requireUser(request);
  if (!user) return Response.json({ user: null, config: config() }, { status: 401 });
  const plan = planOf(user);
  const id = planIdOf(user);
  return Response.json({
    user: publicUser(user),
    admin: isAdminUser(user), // admins see costs in the app
    plan: { id, name: plan.name, features: plan.features, voices: plan.voices },
    usage: publicUsage(await allowance(user)),
    config: config(),
  }, { headers: { "cache-control": "no-store" } });
}
