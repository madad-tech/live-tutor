// POST /api/billing-webhook — the payment provider's events (no sign-in: the signature is checked
// with the provider's webhook secret, see _billing.js). Point the provider's webhook at this URL.
import { handleWebhook } from "./_billing.js";

export async function POST(request) {
  return handleWebhook(request);
}
