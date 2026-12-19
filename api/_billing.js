// Subscription billing: one interface, one provider chosen with BILLING_PROVIDER.
// Files in api/ that start with "_" are not deployed as their own endpoints.
//
//   configured()                     -> true when payments can be taken
//   createCheckout(user, plan, origin) -> url of the provider's hosted checkout page
//   createPortal(user, origin)       -> url of the provider's "manage billing" page
//   cancelSubscription(user)         -> cancels the user's subscription now (used when deleting the account)
//   handleWebhook(request)           -> verifies the signature, applies the event; returns a Response
//
// Env:
//   BILLING_PROVIDER      stripe | paddle | lemonsqueezy   (unset: payments off, checkout answers 501)
//   BILLING_PRICE_PLUS    the provider's price id for Plus  (Stripe: price_..., Paddle: pri_..., Lemon Squeezy: variant id)
//   BILLING_PRICE_PRO     the provider's price id for Pro
//   STRIPE_SECRET_KEY     sk_live_... / sk_test_... (or a restricted key: Checkout Sessions, Customer portal, Subscriptions write)
//   STRIPE_WEBHOOK_SECRET whsec_... of the webhook endpoint /api/billing-webhook
//   STRIPE_API_BASE       only for local tests against a fake Stripe (default https://api.stripe.com)
//
// User hash fields written here (see _auth.js): plan, periodStart, billingCustomer, billingSub, billingStatus,
// plus billingRenews (ms, end of the current period), billingCancelAtEnd ("1" when it stops at the period end),
// billingEventAt (provider time of the last applied subscription event, to ignore late out-of-order events).
// Index lt:billcust:<customerId> -> uid. Processed webhook ids: lt:billevt:<id> (3 days).

import { redis } from "./_lib.js";
import { PLANS, PAYMENTS } from "./_plans.js";
import { getUser, updateUser, userByEmail } from "./_auth.js";

const provider = () => (process.env.BILLING_PROVIDER || "").toLowerCase();
const enc = new TextEncoder();

// Paid plan whose price id is this one (from the BILLING_PRICE_* env vars), or null.
export function planForPrice(priceId) {
  if (!priceId) return null;
  for (const [id, p] of Object.entries(PLANS)) if (p.billingPriceEnv && process.env[p.billingPriceEnv] && process.env[p.billingPriceEnv] === String(priceId)) return id;
  return null;
}
export const priceForPlan = (planId) => {
  const p = PLANS[planId];
  return p?.billingPriceEnv ? process.env[p.billingPriceEnv] || null : null;
};

// A subscription in one of these states still counts as paid (past_due: the provider is retrying the card).
export const ACTIVE = new Set(["active", "trialing", "past_due"]);
export const hasActiveSub = (u) => !!(u?.billingSub && ACTIVE.has(u.billingStatus));

export class BillingError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// ---------- shared helpers ----------

async function hmacHex(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", key, enc.encode(data))).toString("hex");
}
function sameStr(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Returns true the first time an event id is seen (kept 3 days), false for a replay.
async function firstTime(id) {
  const [r] = await redis([["SET", `lt:billevt:${id}`, "1", "EX", 3 * 86400, "NX"]]);
  return r === "OK";
}
const forget = (id) => redis([["DEL", `lt:billevt:${id}`]]);

// The user an event is about: our uid in the metadata, else the provider's customer id, else the email.
async function findUser({ uid, customer, email }) {
  if (uid) { const u = await getUser(uid); if (u) return u; }
  if (customer) {
    const [id] = await redis([["GET", `lt:billcust:${customer}`]]);
    if (id) { const u = await getUser(id); if (u) return u; }
  }
  if (email) return userByEmail(email);
  return null;
}

async function linkCustomer(uid, customer) {
  if (!customer) return;
  await updateUser(uid, { billingCustomer: customer });
  await redis([["SET", `lt:billcust:${customer}`, uid]]);
}

// Applies a subscription's state to the user: plan, status, period. `at` is the provider's event time (s).
async function applySubscription(user, s, at) {
  if (at && user.billingEventAt && +user.billingEventAt > at) return { ignored: "older than the last applied event" };
  // A different subscription than the one we know, while the known one is still paid: don't let the
  // end of an old subscription downgrade someone who has a newer one.
  if (user.billingSub && s.id !== user.billingSub && hasActiveSub(user) && !ACTIVE.has(s.status)) return { ignored: "not the current subscription" };
  const paid = s.status === "active" || s.status === "trialing" || s.status === "past_due";
  const planFromPrice = planForPrice(s.price);
  let plan;
  if (paid) plan = planFromPrice ?? user.plan; // unknown price id: keep what they have (check BILLING_PRICE_*)
  else if (s.status === "incomplete") plan = user.plan; // first payment not done yet
  else plan = "free"; // canceled, unpaid, incomplete_expired, paused, ended
  const fields = {
    plan,
    billingSub: s.id,
    billingStatus: s.status,
    billingRenews: s.periodEnd ? s.periodEnd * 1000 : "",
    billingCancelAtEnd: s.cancelAtEnd ? "1" : "",
    ...(at ? { billingEventAt: at } : {}),
  };
  // periodStart: the start of the current paid period; the monthly allowance counts from it.
  if (paid && s.periodStart && s.periodStart * 1000 > (user.periodStart || 0)) fields.periodStart = s.periodStart * 1000;
  if (plan === "free" && user.plan !== "free") fields.periodStart = "";
  await updateUser(user.id, fields);
  if (s.customer && s.customer !== user.billingCustomer) await linkCustomer(user.id, s.customer);
  return { plan, status: s.status, unknownPrice: paid && !planFromPrice ? s.price : undefined };
}

const notImplemented = (name, todo) => async () => { throw new BillingError(`${name}: not implemented yet (${todo})`, 501); };

// ======================================================================================
// Stripe (implemented) — plain fetch, form-encoded, no SDK.
// ======================================================================================

const stripeBase = () => process.env.STRIPE_API_BASE || "https://api.stripe.com";

// Stripe's form encoding: nested objects as a[b][c]=v, arrays as a[0][b]=v.
export function stripeForm(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") stripeForm(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function stripe(method, path, params) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new BillingError("payments are not set up yet", 501);
  const body = params ? stripeForm(params).toString() : undefined;
  const res = await fetch(`${stripeBase()}/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}), "stripe-version": process.env.STRIPE_API_VERSION || "2024-06-20" },
    body,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new BillingError(`Stripe: ${j.error?.message || res.status}`, 502);
  return j;
}

// The parts of a Stripe subscription we use. Handles both the older API shape (period on the
// subscription) and the 2025+ shape (period on each subscription item).
function stripeSub(s) {
  const item = s.items?.data?.[0];
  return {
    id: s.id,
    status: s.status,
    customer: typeof s.customer === "string" ? s.customer : s.customer?.id,
    price: item?.price?.id ?? s.plan?.id,
    periodStart: s.current_period_start ?? item?.current_period_start,
    periodEnd: s.current_period_end ?? item?.current_period_end,
    cancelAtEnd: !!s.cancel_at_period_end || !!s.cancel_at,
    uid: s.metadata?.uid,
  };
}

export function stripeCheckoutParams(user, planId, origin) {
  const price = priceForPlan(planId);
  if (!price) throw new BillingError(`no price id for plan "${planId}" (set ${PLANS[planId]?.billingPriceEnv ?? "BILLING_PRICE_*"})`, 501);
  return {
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    client_reference_id: user.id,
    ...(user.billingCustomer ? { customer: user.billingCustomer } : { customer_email: user.email || undefined }),
    metadata: { uid: user.id, plan: planId },
    subscription_data: { metadata: { uid: user.id, plan: planId } }, // so subscription events carry the uid too
    allow_promotion_codes: true,
    success_url: `${origin}/account?upgraded=1`,
    cancel_url: `${origin}/account`,
  };
}

const stripeProvider = {
  configured: () => !!process.env.STRIPE_SECRET_KEY,

  async createCheckout(user, planId, origin) {
    const session = await stripe("POST", "checkout/sessions", stripeCheckoutParams(user, planId, origin));
    return session.url;
  },

  async createPortal(user, origin) {
    if (!user.billingCustomer) throw new BillingError("no billing account yet", 400);
    const s = await stripe("POST", "billing_portal/sessions", { customer: user.billingCustomer, return_url: `${origin}/account` });
    return s.url;
  },

  async cancelSubscription(user) {
    if (!user.billingSub) return;
    await stripe("DELETE", `subscriptions/${encodeURIComponent(user.billingSub)}`);
  },

  async verify(request, raw) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new BillingError("STRIPE_WEBHOOK_SECRET is not set", 500);
    const header = request.headers.get("stripe-signature") || "";
    const parts = header.split(",").map((p) => p.trim().split("="));
    const t = Number(parts.find(([k]) => k === "t")?.[1]);
    const v1 = parts.filter(([k]) => k === "v1").map(([, v]) => v);
    if (!t || !v1.length) throw new BillingError("missing signature", 400);
    if (Math.abs(Date.now() / 1000 - t) > 300) throw new BillingError("signature too old", 400);
    const expected = await hmacHex(secret, `${t}.${raw}`);
    if (!v1.some((s) => sameStr(s, expected))) throw new BillingError("bad signature", 400);
    return JSON.parse(raw);
  },

  async apply(event) {
    const o = event.data?.object ?? {};
    const at = event.created;
    switch (event.type) {
      case "checkout.session.completed": {
        if (o.mode && o.mode !== "subscription") return { ignored: "not a subscription checkout" };
        const user = await findUser({ uid: o.metadata?.uid || o.client_reference_id, customer: o.customer, email: o.customer_details?.email || o.customer_email });
        if (!user) return { ignored: "no such user" };
        await linkCustomer(user.id, o.customer);
        const subId = typeof o.subscription === "string" ? o.subscription : o.subscription?.id;
        if (!subId) return { linked: true };
        // The session doesn't say which price: read the subscription (needs the key). Without the key the
        // customer.subscription.created/updated events that Stripe sends as well set the plan.
        if (process.env.STRIPE_SECRET_KEY) {
          const s = stripeSub(await stripe("GET", `subscriptions/${encodeURIComponent(subId)}`));
          return applySubscription(await getUser(user.id), s, 0);
        }
        await updateUser(user.id, { billingSub: subId });
        return { linked: true };
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const s = stripeSub(o);
        if (event.type === "customer.subscription.deleted" && s.status !== "canceled") s.status = "canceled";
        const user = await findUser({ uid: s.uid, customer: s.customer });
        if (!user) return { ignored: "no such user" };
        return applySubscription(user, s, at);
      }
      case "invoice.paid": {
        // A paid invoice opens a new billing period: periodStart = the start of the period it pays for.
        const subId = o.subscription ?? o.parent?.subscription_details?.subscription;
        const user = await findUser({ uid: o.subscription_details?.metadata?.uid ?? o.parent?.subscription_details?.metadata?.uid, customer: o.customer, email: o.customer_email });
        if (!user || !subId) return { ignored: user ? "not a subscription invoice" : "no such user" };
        if (user.billingSub && user.billingSub !== subId) return { ignored: "not the current subscription" };
        const line = o.lines?.data?.find((l) => l.period?.start) ?? null;
        const start = line?.period?.start;
        const fields = { billingSub: subId };
        if (start && start * 1000 > (user.periodStart || 0) && user.plan !== "free") fields.periodStart = start * 1000;
        if (line?.period?.end) fields.billingRenews = line.period.end * 1000;
        if (user.billingStatus === "past_due") fields.billingStatus = "active";
        await updateUser(user.id, fields);
        await linkCustomer(user.id, o.customer);
        return { periodStart: fields.periodStart ?? user.periodStart };
      }
      case "invoice.payment_failed": {
        // Stripe retries the card (Smart Retries); the subscription goes past_due, then canceled/unpaid
        // (which customer.subscription.updated/deleted applies). Here we only flag it for the account page.
        const user = await findUser({ customer: o.customer, email: o.customer_email });
        if (!user) return { ignored: "no such user" };
        await updateUser(user.id, { billingStatus: "past_due" });
        return { status: "past_due" };
      }
      default:
        return { ignored: `event ${event.type} not used` };
    }
  },
};

// ======================================================================================
// Paddle Billing (skeleton) — same interface. Docs: developer.paddle.com
// ======================================================================================
// TODO (check each against developer.paddle.com before turning it on):
//  - API: https://api.paddle.com (sandbox: https://sandbox-api.paddle.com), header "Authorization: Bearer <PADDLE_API_KEY>", JSON bodies.
//  - Checkout: POST /transactions { items: [{ price_id: BILLING_PRICE_*, quantity: 1 }], customer_id?, custom_data: { uid } }
//    -> data.checkout.url (needs a "default payment link" set in Paddle > Checkout settings, pointing at a page
//    that loads Paddle.js; or open Paddle.js overlay checkout in the browser with the price id + customData.uid instead).
//  - Portal: POST /customers/{customer_id}/portal-sessions { subscription_ids: [sub] } -> data.urls.general.overview
//  - Cancel: POST /subscriptions/{id}/cancel { effective_from: "immediately" }
//  - Webhook: header "Paddle-Signature: ts=<unix>;h1=<hex>", h1 = HMAC-SHA256(PADDLE_WEBHOOK_SECRET, `${ts}:${rawBody}`)
//    (the endpoint's secret key from Notifications), reject old ts (5 s by default in their SDKs; use a few minutes).
//    Event id: event_id. Events: subscription.created | subscription.updated | subscription.canceled
//    (data.status active/trialing/past_due/paused/canceled, data.items[0].price.id, data.current_billing_period.starts_at (ISO),
//    data.custom_data.uid, data.customer_id), transaction.completed (new period).
//    Map to applySubscription(user, { id, status, customer, price, periodStart, periodEnd, cancelAtEnd: !!data.scheduled_change }, at).
const paddleProvider = {
  configured: () => !!process.env.PADDLE_API_KEY && false, // flip once implemented
  createCheckout: notImplemented("Paddle checkout", "POST /transactions"),
  createPortal: notImplemented("Paddle portal", "POST /customers/{id}/portal-sessions"),
  cancelSubscription: notImplemented("Paddle cancel", "POST /subscriptions/{id}/cancel"),
  verify: notImplemented("Paddle webhook", "Paddle-Signature ts/h1 HMAC-SHA256 of ts:body"),
  apply: notImplemented("Paddle webhook", "subscription.* / transaction.completed"),
};

// ======================================================================================
// Lemon Squeezy (skeleton) — same interface. Docs: docs.lemonsqueezy.com/api
// ======================================================================================
// TODO (check each against docs.lemonsqueezy.com before turning it on):
//  - API: https://api.lemonsqueezy.com/v1, headers "Authorization: Bearer <LEMONSQUEEZY_API_KEY>",
//    "Accept: application/vnd.api+json", "Content-Type: application/vnd.api+json" (JSON:API bodies).
//  - Checkout: POST /v1/checkouts { data: { type: "checkouts", attributes: { checkout_data: { email, custom: { uid } },
//    product_options: { redirect_url: origin + "/account?upgraded=1" } }, relationships: { store: { data: { type: "stores",
//    id: LEMONSQUEEZY_STORE_ID } }, variant: { data: { type: "variants", id: BILLING_PRICE_* } } } } } -> data.attributes.url
//  - Portal: GET /v1/subscriptions/{id} -> data.attributes.urls.customer_portal (a signed link valid 24 h; fetch it each time)
//  - Cancel: DELETE /v1/subscriptions/{id} (cancels at the period end; status becomes "cancelled", then "expired")
//  - Webhook: header "X-Signature" = hex HMAC-SHA256(LEMONSQUEEZY_WEBHOOK_SECRET, rawBody). No timestamp in the
//    signature: use meta.event_name + data.id + data.attributes.updated_at as the replay id.
//    Events: subscription_created | subscription_updated | subscription_cancelled | subscription_expired |
//    subscription_payment_success | subscription_payment_failed. meta.custom_data.uid, data.attributes.status
//    (on_trial/active/past_due/unpaid/cancelled/expired/paused), data.attributes.variant_id, customer_id, renews_at, ends_at.
//    Note: Lemon Squeezy gives no period start: use the subscription_payment_success event time as periodStart.
const lemonProvider = {
  configured: () => !!process.env.LEMONSQUEEZY_API_KEY && false, // flip once implemented
  createCheckout: notImplemented("Lemon Squeezy checkout", "POST /v1/checkouts"),
  createPortal: notImplemented("Lemon Squeezy portal", "GET /v1/subscriptions/{id} -> urls.customer_portal"),
  cancelSubscription: notImplemented("Lemon Squeezy cancel", "DELETE /v1/subscriptions/{id}"),
  verify: notImplemented("Lemon Squeezy webhook", "X-Signature hex HMAC-SHA256 of the body"),
  apply: notImplemented("Lemon Squeezy webhook", "subscription_* events"),
};

const PROVIDERS = { stripe: stripeProvider, paddle: paddleProvider, lemonsqueezy: lemonProvider };
const current = () => PROVIDERS[provider()] ?? null;

// ---------- the interface ----------

// Where the provider sends people back to (APP_URL if set, e.g. https://livetutor.app).
export function appOrigin(request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  // The local dev server builds request URLs without the port: use the Host header there.
  if (process.env.LT_DEV === "1" && request.headers.get("host")) return `http://${request.headers.get("host")}`;
  return new URL(request.url).origin;
}

export const providerName = () => (current() ? provider() : null);
export const configured = () => PAYMENTS() && !!current()?.configured();

function need() {
  const p = current();
  if (!p || !p.configured() || !PAYMENTS()) throw new BillingError("payments are not set up yet", 501);
  return p;
}

export async function createCheckout(user, planId, origin) {
  if (!PLANS[planId]?.billingPriceEnv) throw new BillingError("unknown plan", 400);
  return need().createCheckout(user, planId, origin);
}
export const createPortal = (user, origin) => need().createPortal(user, origin);
export const cancelSubscription = (user) => need().cancelSubscription(user);

// Verifies and applies a webhook. Always answers quickly; 2xx tells the provider not to retry.
export async function handleWebhook(request) {
  const p = current();
  if (!p) return Response.json({ error: "payments are not set up" }, { status: 501 });
  const raw = await request.text();
  let event;
  try { event = await p.verify(request, raw); }
  catch (e) { return Response.json({ error: e.message }, { status: e.status ?? 400 }); }
  const id = event?.id;
  if (!id) return Response.json({ error: "no event id" }, { status: 400 });
  if (!(await firstTime(id))) return Response.json({ received: true, duplicate: true });
  try {
    const result = await p.apply(event);
    if (result?.unknownPrice) console.warn(`billing: price ${result.unknownPrice} matches no BILLING_PRICE_* env var`);
    return Response.json({ received: true, type: event.type, result });
  } catch (e) {
    await forget(id).catch(() => {}); // let the provider retry it
    console.error("billing webhook", event.type, e);
    return Response.json({ error: e.message }, { status: 500 });
  }
}
