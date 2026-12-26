// POST /api/visit { source, ref } — a page was opened (public/assets/visit.js). Counted without cookies: see _stats.js.
import { signedInUser } from "../_auth.js";
import { recordVisit } from "../_stats.js";

export async function POST(request) {
  try {
    const text = await request.text(), body = text.length <= 1000 ? JSON.parse(text) : {};
    await recordVisit(request, request.headers.get("cookie")?.includes("lt_s=") ? await signedInUser(request) : null, body ?? {});
  } catch (e) { console.error("visit:", e.message); }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } }); // counting never gets in the way
}
