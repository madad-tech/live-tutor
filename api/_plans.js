// Plans: the single source for prices and allowances (server, pricing page via /api/plans, billing).
// Allowances are in US$ of real AI + voice cost (the server measures each request's cost);
// "lessons" is only how they are shown to people (about LESSON_USD per lesson).

export const LESSON_USD = 0.01; // a typical lesson with the browser voice, for display only

export const PLANS = {
  free: {
    name: "Free",
    priceMonthly: 0,
    dailyUsd: Number(process.env.FREE_DAILY_USD ?? 0.03), // about 3 lessons a day
    monthlyUsd: null,
    voices: ["browser"], // natural voices are a paid feature
    features: ["About 3 lessons a day", "Browser voice", "Lessons saved to your account"],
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

export const planOf = (user) => PLANS[user?.plan] ?? PLANS.free;
