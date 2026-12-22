// Plans: the single source for prices and allowances (server, pricing page via /api/plans, billing).
// Allowances are in US$ of real AI + voice cost (the server measures each request's cost);
// "lessons" is only how they are shown to people (about LESSON_USD per lesson).

export const LESSON_USD = 0.01; // a typical lesson with the browser voice, for display only
// What users see instead of money: credits. 1 credit = CREDIT_USD of measured AI + voice cost
// ($0.30 a day = 3,000 credits; a typical lesson uses about 50-150).
export const CREDIT_USD = Number(process.env.CREDIT_USD ?? 0.0001);
export const credits = (usd) => Math.max(0, Math.floor(usd / CREDIT_USD + 1e-9));

// Payments are off unless PAYMENTS=on (owner's choice, 2026-12-19: everything free when signed in for now).
// Off: everyone signed in is on the free plan with a fair-use daily allowance and all voices; no
// pricing on the site, checkout answers 501. The paid plans and billing code stay for later.
export const PAYMENTS = () => process.env.PAYMENTS === "on";
const FREE_ONLY = process.env.PAYMENTS !== "on";

// Visitors on the landing page can try the tutor without signing in: credits for about one lesson
// (GUEST_TRIAL_USD; a reload starts a new trial), optionally at most GUEST_ROUNDS questions (0 = no
// count), GUEST_TRIALS_PER_IP_DAY trials per IP a day, and GUEST_POOL_DAILY_USD for all guests
// together a day. Browser voice only.
export const GUEST = {
  name: "Guest",
  rounds: Number(process.env.GUEST_ROUNDS ?? 0),
  trialUsd: Number(process.env.GUEST_TRIAL_USD ?? 0.02), // 200 credits: one lesson
  trialsPerIpDay: Number(process.env.GUEST_TRIALS_PER_IP_DAY ?? 10),
  poolDailyUsd: Number(process.env.GUEST_POOL_DAILY_USD ?? 1),
  voices: ["browser"],
};

export const PLANS = {
  free: {
    name: "Free",
    priceMonthly: 0,
    // With payments off: a fair-use cap (about 30 lessons a day) and all voices.
    dailyUsd: Number(process.env.FREE_DAILY_USD ?? (FREE_ONLY ? 0.3 : 0.03)), // about 3 lessons a day with payments on
    monthlyUsd: null,
    voices: FREE_ONLY ? "all" : ["browser"], // natural voices are a paid feature when payments are on
    features: FREE_ONLY ? ["Free while in beta", "Natural voices", "Lessons saved to your account"] : ["About 3 lessons a day", "Browser voice", "Lessons saved to your account"],
  },
  plus: {
    name: "Plus",
    priceMonthly: 7,
    dailyUsd: null,
    monthlyUsd: Number(process.env.PLUS_MONTHLY_USD ?? 3), // about 100 lessons with natural voice, 300 with browser voice
    voices: "all",
    billingPriceEnv: "BILLING_PRICE_PLUS", // provider's price id for this plan
    features: ["About 100 lessons a month with natural voices (300 with the browser voice)", "Natural voices", "Everything in Free"],
  },
  pro: {
    name: "Pro",
    priceMonthly: 15,
    dailyUsd: null,
    monthlyUsd: Number(process.env.PRO_MONTHLY_USD ?? 8),
    voices: "all",
    billingPriceEnv: "BILLING_PRICE_PRO",
    features: ["About 3x the Plus usage", "Natural voices", "Priority for new features"],
  },
};

// The welcome credit given once at sign-up: WELCOME_CREDIT_USD in _auth.js (default $0.10, about 10 lessons).

export const planOf = (user) => (user?.guest ? GUEST : FREE_ONLY ? PLANS.free : PLANS[user?.plan] ?? PLANS.free);
// The plan id shown to the user.
export const planIdOf = (user) => (user?.guest ? "guest" : FREE_ONLY || !PLANS[user?.plan] ? "free" : user.plan);
