// GET / and GET /app (rewritten here by vercel.json). The pages live in pages/, outside public/, so nobody
// gets the app's page while Bayna is "coming soon" except admins and testers.
//   /     coming soon on: pages/coming-soon.html for everyone (it sends signed-in people to /app); off: pages/landing.html
//   /app  coming soon on: pages/app.html for admins and testers, else pages/coming-soon.html; off: pages/app.html
import fs from "node:fs/promises";
import { signedInUser } from "../_auth.js";
import { getSettings, isClosed } from "../_settings.js";
import { addToWaitlist } from "../_waitlist.js";

const files = {};
async function read(name) {
  if (!files[name] || process.env.LT_DEV === "1") files[name] = await fs.readFile(new URL(`../../pages/${name}.html`, import.meta.url), "utf8");
  return files[name];
}
// Pages that are the same for everyone stay in Vercel's cache for a moment: fast, and a switch on the admin
// page shows within about a minute.
const SHARED = "public, max-age=0, s-maxage=20, stale-while-revalidate=40", PRIVATE = "private, no-store";
const html = (body, cache) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": cache } });

const TEXT = { soon: "Coming soon", date: "January 26" };
const comingSoon = async (soon, waiting) => (await read("coming-soon")).replaceAll("{{when}}", TEXT[soon.text]).replaceAll("{{state}}", waiting ? "waiting" : "ask");

export async function GET(request) {
  const isApp = new URL(request.url).searchParams.get("page") === "app";
  const { soon } = await getSettings();
  if (!soon.on) return html(await read(isApp ? "app" : "landing"), SHARED);
  if (!isApp) return html(await comingSoon(soon, false), SHARED);
  let user = null;
  try { user = await signedInUser(request); } catch (e) { console.error("page:", e.message); } // storage down: closed
  if (user && !(await isClosed(user))) return html(await read("app"), PRIVATE);
  // "We'll email you when it is": so their email is on the list, also when they signed in long ago.
  if (user) await addToWaitlist(user.email, "sign-in").catch((e) => console.error("waitlist:", e.message));
  return html(await comingSoon(soon, !!user), PRIVATE);
}
export const HEAD = GET;
