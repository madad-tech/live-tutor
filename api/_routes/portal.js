// POST /api/portal -> { url } of the provider's billing page (change plan, card, invoices, cancel).
import { requireUser, unauthorized } from "../_auth.js";
import { createPortal, configured, appOrigin, BillingError } from "../_billing.js";

export async function POST(request) {
  const user = await requireUser(request);
  if (!user || user.nostore) return unauthorized();
  if (!configured()) return Response.json({ error: "payments are not set up yet" }, { status: 501 });
  if (!user.billingCustomer) return Response.json({ error: "no billing account yet: choose a plan first" }, { status: 400 });
  try {
    return Response.json({ url: await createPortal(user, appOrigin(request)) });
  } catch (e) {
    if (!(e instanceof BillingError)) console.error("portal", e);
    return Response.json({ error: e instanceof BillingError ? e.message : "billing page failed" }, { status: e.status ?? 500 });
  }
}
