// GET /api/config — what the app may know about the admin's settings: the voices users may pick
// (by name) and the default one. The AI model is never sent to the browser.
import { publicConfig } from "../_settings.js";

export async function GET() {
  return Response.json(await publicConfig(), { headers: { "cache-control": "no-store" } });
}
