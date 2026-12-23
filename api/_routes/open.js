// POST /api/open {url, session} — opens a link the user gave the tutor:
//   a picture or a PDF  → its bytes (the app shows it like an attached file; up to 4 MB, Vercel's limit)
//   a web page          → { url, title, text }
// Free: the page is fetched directly. Only when that gives nothing to read (a page built by scripts, a site
// that refuses servers) is it read through Tavily, when that is set up (cost counted like a search).
import { recordStep, overLimit, validSession, TAVILY_CREDIT_PRICE, searchEnabled, searchMock } from "../_lib.js";
import { requireUserOrGuest } from "../_auth.js";
import { allowance, canContinue, charge, rateLimit, tooMany } from "../_usage.js";
import { publicUrl, fetchPublic, htmlToText, decodeText } from "../_web.js";

const MAX_FILE = 4_000_000; // Vercel answers up to 4.5 MB
const MAX_TEXT = 200_000;
const ENOUGH = 300; // characters: less than this isn't a page worth explaining
const json = (o, status = 200) => Response.json(o, { status });

async function throughTavily(url) {
  const res = await fetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ urls: [url], extract_depth: "basic", format: "text", include_usage: true }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Tavily ${res.status}`);
  const d = await res.json(), r = d.results?.[0];
  return { title: String(r?.title ?? "").slice(0, 200), text: String(r?.raw_content ?? "").trim(), credits: d.usage?.credits ?? 1 };
}

export async function POST(request) {
  const user = await requireUserOrGuest(request);
  if (!user) return json({ error: "sign in required" }, 401);
  const rl = await rateLimit(user, "search");
  if (!rl.ok) return tooMany(rl);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const url = typeof body?.url === "string" && body.url.length <= 2000 ? publicUrl(body.url.trim()) : null;
  if (!url) return json({ error: "not a public web address" }, 400);
  if (!canContinue(await allowance(user))) return json({ error: "your limit is used up for now" }, 402);

  let page = null, why = "";
  try {
    const got = await fetchPublic(url.href, { max: MAX_FILE, site: new URL(request.url).origin });
    const type = got.type.split(";")[0].trim();
    if (type.startsWith("image/") || type === "application/pdf" || got.bytes.subarray(0, 5).toString("latin1") === "%PDF-") {
      return new Response(got.bytes, { headers: { "content-type": type.startsWith("image/") ? type : "application/pdf", "x-content-type-options": "nosniff", "content-disposition": "attachment", "cache-control": "private, no-store" } });
    }
    if (/^text\/(html|plain|markdown)|xhtml|^$/.test(type)) {
      const raw = decodeText(got.bytes, got.type);
      page = { url: got.url, ...(/^text\/(plain|markdown)/.test(type) ? { title: "", text: raw } : htmlToText(raw)) };
    } else return json({ error: `it leads to a file the tutor can't show (${type})` }, 415);
  } catch (e) {
    if (/public web|too large/.test(e.message)) return json({ error: e.message }, 400);
    why = e.user ? e.message : "the page could not be read";
    if (!e.user) console.error("open:", e);
  }

  if ((page?.text.length ?? 0) < ENOUGH && searchEnabled() && !searchMock() && !(await overLimit())) {
    const started = Date.now();
    try {
      const t = await throughTavily(url.href), cost = t.credits * TAVILY_CREDIT_PRICE;
      await Promise.all([
        recordStep(validSession(body?.session), { t: started, ms: Date.now() - started, model: "tavily", kind: "search", uid: user.id, input: [{ role: "user", content: `[open] ${url.hostname}` }], cost, output: { content: `(${t.text.length} characters)`, tool_calls: [] } }, request.headers.get("x-vercel-ip-country") || "").catch((e) => console.error("record:", e.message)),
        charge(user, cost).catch((e) => console.error("charge:", e.message)),
      ]);
      if (t.text.length > (page?.text.length ?? 0)) page = { ...page, url: page?.url ?? url.href, title: page?.title || t.title, text: t.text, cost };
    } catch (e) { console.error("open:", e.message); }
  }
  // Pages with little text (a video, an app): the site's own description is better than nothing.
  if (page && page.text.length < ENOUGH && page.about && !page.text.includes(page.about)) page.text = `${page.about}\n${page.text}`.trim();
  if (!page?.text) return json({ error: why || "there is no text to read on that page" }, 502);
  return json({ url: page.url, title: page.title, text: page.text.slice(0, MAX_TEXT), cost: page.cost });
}
