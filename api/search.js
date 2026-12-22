// POST /api/search — the tutor's web tools, through Tavily (TAVILY_API_KEY stays on the server):
//   {tool: "web_search", query, images?}  → up to 5 results (title, link, short extract), and images if asked
//   {tool: "read_page", url, question?}   → the parts of one page that answer the question
//   {tool: "image", url}                  → the bytes of one image (papers can't load from the network,
//                                           so the app fetches pictures through here and inlines them)
// Search and page costs are counted (Tavily credits) and recorded for the admin page and the daily limit.
// Without the key the tools aren't offered (see chat.js).

import { recordStep, overLimit, validSession, TAVILY_CREDIT_PRICE, searchEnabled, searchMock as MOCK } from "./_lib.js";
import { requireUserOrGuest } from "./_auth.js";
import { allowance, canContinue, charge, rateLimit, tooMany } from "./_usage.js";

const TAVILY = "https://api.tavily.com";
const MAX_RESULTS = 5;
const MAX_IMAGE = 4_000_000; // bytes (Vercel answers up to 4.5 MB)

const cut = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const json = (obj, status = 200) => Response.json(obj, { status });

async function tavily(path, body) {
  const res = await fetch(TAVILY + path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ ...body, include_usage: true }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    const err = new Error(res.status === 401 || res.status === 403 ? "the search key is invalid" : res.status === 429 || res.status === 432 || res.status === 433 ? "the search plan's limit is reached" : `the search service returned ${res.status}`);
    err.detail = `Tavily ${res.status}: ${detail}`;
    throw err;
  }
  return res.json();
}

// Canned answers for trying the tools without a key (MOCK or SEARCH_MOCK): they say they are not real.
function mockAnswer(tool, a) {
  if (tool === "web_search") return {
    results: [1, 2, 3].map((i) => ({ title: `Test result ${i} for "${cut(a.query, 60)}"`, url: `https://example.com/result-${i}`, text: `(Not a real result: search is in test mode.) A page about ${cut(a.query, 80)}.` })),
    images: a.images ? [{ url: "https://example.com/picture.png", about: "(test image, not real)" }] : undefined,
    credits: 0,
  };
  return { url: a.url, text: "(Test mode: this is not the real page.) The page would be read here.", credits: 0 };
}

// Images: http(s) only, and nothing on this machine or a private network.
function publicUrl(u) {
  let url;
  try { url = new URL(u); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".") && !h.includes(":")) return null;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h === "::1" || /^f[cd]|^fe80/i.test(h) && h.includes(":")) return null;
  return url;
}

// Wikimedia refuses full-size originals to servers ("use thumbnail images"): ask for the 960 px one.
function wikimediaThumb(url) {
  if (url.hostname !== "upload.wikimedia.org") return url;
  const m = /^\/wikipedia\/([^/]+)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/.exec(url.pathname);
  if (!m) return url;
  const name = m[4];
  return new URL(`https://upload.wikimedia.org/wikipedia/${m[1]}/thumb/${m[2]}/${m[3]}/${name}/960px-${name}${/\.svg$/i.test(name) ? ".png" : ""}`);
}

async function image(u, site) {
  let url = publicUrl(u);
  if (!url) return json({ error: "not a public http(s) address" }, 400);
  url = wikimediaThumb(url);
  let res;
  try {
    // Sites such as Wikimedia want a user agent that says who is fetching.
    res = await fetch(url, { headers: { accept: "image/*", "user-agent": `LiveTutor/1.0 (educational tutor; +${site})` }, redirect: "follow", signal: AbortSignal.timeout(10000) });
  } catch (e) {
    return json({ error: `could not be downloaded (${e.name === "TimeoutError" ? "too slow" : "unreachable"})` }, 502);
  }
  const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!res.ok) return json({ error: `the site answered ${res.status}` }, 502);
  if (!type.startsWith("image/")) return json({ error: `not an image (${type || "unknown type"})` }, 415);
  if (+res.headers.get("content-length") > MAX_IMAGE) return json({ error: "the image is too large" }, 413);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_IMAGE) return json({ error: "the image is too large" }, 413);
  return new Response(bytes, { headers: { "content-type": type, "cache-control": "private, max-age=86400" } });
}

export async function POST(request) {
  const user = await requireUserOrGuest(request);
  if (!user) return json({ error: "sign in required" }, 401);
  const rl = await rateLimit(user, "search");
  if (!rl.ok) return tooMany(rl);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const tool = body?.tool;
  if (!searchEnabled()) return json({ error: "web search is not set up on this server (TAVILY_API_KEY)" }, 501);
  if (tool === "image") return typeof body.url === "string" ? image(body.url, new URL(request.url).origin) : json({ error: "no url" }, 400);
  if (tool !== "web_search" && tool !== "read_page") return json({ error: "unknown tool" }, 400);

  const a = tool === "web_search"
    ? { query: cut(body.query, 300), images: body.images === true }
    : { url: typeof body.url === "string" ? body.url.trim().slice(0, 500) : "", question: cut(body.question, 300) };
  if (tool === "web_search" && !a.query) return json({ error: "no query" }, 400);
  if (tool === "read_page" && !/^https?:\/\/\S+$/.test(a.url)) return json({ error: "url must be a full http(s) address" }, 400);

  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  const asked = tool === "web_search" ? `[web_search] ${a.query}${a.images ? " (+images)" : ""}` : `[read_page] ${a.url}${a.question ? ` — ${a.question}` : ""}`;
  const record = (step) => Promise.all([
    recordStep(session, { t: started, ms: Date.now() - started, model: "tavily", kind: "search", uid: user.id, input: [{ role: "user", content: asked }], ...step }, country).catch((e) => console.error("record:", e.message)),
    step.cost ? charge(user, step.cost).catch((e) => console.error("charge:", e.message)) : null,
  ]);

  if (await overLimit()) {
    await record({ output: { content: "", tool_calls: [] }, error: "daily limit reached" });
    return json({ error: "today's spending limit is reached" }, 429);
  }
  // Searching is part of a reply: the same small overdraft applies as for its steps.
  if (!canContinue(await allowance(user))) return json({ error: "allowance used up" }, 402);

  let out;
  try {
    if (MOCK()) out = mockAnswer(tool, a);
    else if (tool === "web_search") {
      const d = await tavily("/search", {
        query: a.query, search_depth: "basic", max_results: MAX_RESULTS,
        ...(a.images ? { include_images: true, include_image_descriptions: true } : {}),
      });
      out = {
        results: (d.results ?? []).slice(0, MAX_RESULTS).map((r) => ({ title: cut(r.title, 120), url: String(r.url ?? ""), text: cut(r.content, 400) })).filter((r) => /^https?:\/\//.test(r.url)),
        images: a.images ? (d.images ?? []).slice(0, 6).map((im) => (typeof im === "string" ? { url: im } : { url: String(im.url ?? ""), about: cut(im.description || im.title, 160) || undefined })).filter((im) => /^https?:\/\//.test(im.url)) : undefined,
        credits: d.usage?.credits ?? 1,
      };
    } else {
      const d = await tavily("/extract", { urls: [a.url], extract_depth: "basic", format: "text", ...(a.question ? { query: a.question, chunks_per_source: 3 } : {}) });
      const r = d.results?.[0];
      if (!r) throw Object.assign(new Error("the page could not be read"), { detail: `Tavily extract failed: ${JSON.stringify(d.failed_results ?? []).slice(0, 300)}` });
      const text = String(r.raw_content ?? "").replace(/\n{3,}/g, "\n\n").trim();
      out = { url: r.url ?? a.url, text: text.length > 4000 ? text.slice(0, 4000) + " …(cut)" : text, credits: d.usage?.credits ?? 1 };
    }
  } catch (e) {
    await record({ output: { content: "", tool_calls: [] }, error: e.detail ?? e.message });
    return json({ error: e.message.startsWith("the ") ? e.message : "the search service could not be reached" }, 502);
  }
  const cost = (out.credits || 0) * TAVILY_CREDIT_PRICE;
  const shown = out.results
    ? out.results.map((r, i) => `${i + 1}. ${r.title} — ${r.url}\n${r.text}`).join("\n\n") + (out.images?.length ? "\n\nImages:\n" + out.images.map((im) => `${im.url}${im.about ? " — " + im.about : ""}`).join("\n") : "")
    : out.text;
  await record({ cost, output: { content: shown || "(nothing found)", tool_calls: [] } });
  return json({ ...out, cost, mock: MOCK() || undefined });
}
