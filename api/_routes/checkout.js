// POST /api/checkout { plan: "plus" | "pro" } -> { url } of the payment provider's checkout page.
// Signed-in users only. 501 { error: "payments are not set up yet" } until BILLING_PROVIDER and its keys are set.
import { requireUser, unauthorized } from "../_auth.js";
import { createCheckout, configured, hasActiveSub, appOrigin, BillingError } from "../_billing.js";
import { PLANS } from "../_plans.js";

export async function POST(request) {
  const user = await requireUser(request);
  if (!user || user.nostore) return unauthorized();
  let body = {};
  try { body = JSON.parse((await request.text()) || "{}"); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const plan = String(body.plan ?? "");
  if (!PLANS[plan]?.billingPriceEnv) return Response.json({ error: "unknown plan" }, { status: 400 });
  if (!configured()) return Response.json({ error: "payments are not set up yet" }, { status: 501 });
  // One subscription per person: changes of plan go through the billing portal.
  if (hasActiveSub(user)) return Response.json({ error: "you already have a subscription: use Manage billing to change it", portal: true }, { status: 409 });
  try {
    return Response.json({ url: await createCheckout(user, plan, appOrigin(request)) });
  } catch (e) {
    if (!(e instanceof BillingError)) console.error("checkout", e);
    return Response.json({ error: e instanceof BillingError ? e.message : "checkout failed" }, { status: e.status ?? 500 });
  }
}
