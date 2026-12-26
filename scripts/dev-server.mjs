// Local dev server only (Vercel ignores this folder): serves public/ and routes POST /api/chat,
// /api/choreo, /api/search and /api/tts to the same handlers Vercel runs. Run: npm run dev   (or `npm run mock` to try the UI without a key)
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

process.env.LT_DEV ??= "1"; // keep the admin page's data (and accounts) in memory while developing
process.env.DEV_LOGIN ??= "1"; // "dev sign-in" with any email on the login page (never on Vercel)

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "..", "public");
const PORT = Number(process.env.PORT || 3000);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".txt": "text/plain", ".xml": "application/xml", ".woff2": "font/woff2" };

async function serveStatic(req, res) {
  const urlPath = new URL(req.url, "http://x").pathname;
  const file = path.normalize(path.join(PUBLIC, path.extname(urlPath) ? urlPath : urlPath + ".html"));
  if (!file.startsWith(PUBLIC)) return res.writeHead(403).end();
  try {
    const body = await fs.readFile(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    // Like Vercel: unknown paths get public/404.html with a 404 status.
    const page = await fs.readFile(path.join(PUBLIC, "404.html")).catch(() => null);
    res.writeHead(404, page ? { "content-type": "text/html" } : {}).end(page ?? "not found");
  }
}

async function bridge(POST, req, res) {
  const ac = new AbortController();
  res.on("close", () => ac.abort());
  const request = new Request(`http://localhost${req.url}`, {
    method: req.method,
    headers: req.headers,
    ...(req.method !== "GET" && req.method !== "HEAD" ? { body: Readable.toWeb(req), duplex: "half" } : {}),
    signal: ac.signal,
  });
  const response = await POST(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) return res.end();
  const nodeStream = Readable.fromWeb(response.body);
  nodeStream.on("error", () => res.end());
  res.on("close", () => nodeStream.destroy());
  nodeStream.pipe(res);
}

// /api/<name> runs api/<name>.js's handler for the method, like Vercel does. Files starting with "_" are not endpoints.
const API = path.join(here, "..", "api");
async function handler(name, method) {
  if (!/^[a-z][\w-]*$/.test(name)) return null;
  try { await fs.access(path.join(API, name + ".js")); } catch {
    // Like vercel.json's rewrites: the small account endpoints are served by api/router.js.
    const { ROUTES } = await import("../api/router.js");
    return ROUTES[name]?.[method] ?? null;
  }
  const mod = await import(`../api/${name}.js`);
  return mod[method] ?? null;
}

http
  .createServer(async (req, res) => {
    const m = new URL(req.url, "http://x").pathname.match(/^\/api\/([^/]+)\/?$/);
    if (m) {
      const fn = await handler(m[1], req.method).catch((e) => (console.error(e), null));
      if (!fn) return res.writeHead(404).end("no such endpoint");
      return bridge(fn, req, res).catch((e) => { console.error(e); res.end(); });
    }
    // Like vercel.json's rewrites: / and /app come from the server, which knows if Bayna is open.
    const page = { "/": "home", "/app": "app" }[new URL(req.url, "http://x").pathname];
    if (page && (req.method === "GET" || req.method === "HEAD")) {
      const u = new URL(req.url, "http://x");
      u.searchParams.set("route", "page"); u.searchParams.set("page", page);
      req.url = "/api/router" + u.search;
      const { GET } = await import("../api/router.js");
      return bridge(GET, req, res).catch((e) => { console.error(e); res.end(); });
    }
    if (req.method === "GET") return serveStatic(req, res);
    res.writeHead(405).end();
  })
  .listen(PORT, () => console.log(`Live Tutor on http://localhost:${PORT}${process.env.MOCK === "1" ? " (mock mode)" : ""}`));
