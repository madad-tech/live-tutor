// GET /api/plans — the plans for the landing and pricing pages (public, no secrets, cacheable).
// Lessons are only a display unit: allowance in US$ / LESSON_USD (see _plans.js).
import { PLANS, LESSON_USD, PAYMENTS, GUEST, credits } from "../_plans.js";
import { WELCOME_CREDIT_USD } from "../_auth.js";

const lessons = (usd) => (usd == null || !Number.isFinite(usd) ? null : Math.floor(usd / LESSON_USD + 1e-9));

export function GET() {
  const plans = Object.entries(PLANS).filter(([id]) => PAYMENTS() || id === "free").map(([id, p]) => ({
    id,
    name: p.name,
    priceMonthly: p.priceMonthly,
    currency: "USD",
    features: p.features,
    lessonsPerDay: lessons(p.dailyUsd),
    lessonsPerMonth: lessons(p.monthlyUsd),
    creditsPerDay: p.dailyUsd == null ? null : credits(p.dailyUsd),
    naturalVoices: p.voices === "all",
  }));
  return Response.json(
    { plans, payments: PAYMENTS(), guestRounds: GUEST.rounds, guestCredits: credits(GUEST.trialUsd), welcomeLessons: lessons(WELCOME_CREDIT_USD()), lessonUsd: LESSON_USD },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
