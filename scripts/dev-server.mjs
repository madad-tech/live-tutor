// Local dev server only (Vercel ignores this folder): serves public/ and routes POST /api/chat,
// /api/choreo, /api/fix, /api/search and /api/tts to the same handlers Vercel runs. Run: npm run dev   (or `npm run mock` to try the UI without a key)
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { POST as chatPOST } from "../api/chat.js";
import { POST as ttsPOST } from "../api/tts.js";
import { POST as choreoPOST } from "../api/choreo.js";
import { POST as searchPOST } from "../api/search.js";
import { POST as fixPOST } from "../api/fix.js";
import { GET as adminGET } from "../api/admin.js";

process.env.LT_DEV ??= "1"; // keep the admin page's data in memory while developing

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "..", "public");
const PORT = Number(process.env.PORT || 3000);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

async function serveStatic(req, res) {
  const urlPath = new URL(req.url, "http://x").pathname;
  const file = path.normalize(path.join(PUBLIC, urlPath === "/" ? "index.html" : path.extname(urlPath) ? urlPath : urlPath + ".html"));
  if (!file.startsWith(PUBLIC)) return res.writeHead(403).end();
  try {
    const body = await fs.readFile(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}

async function bridge(POST, req, res) {
  const ac = new AbortController();
  res.on("close", () => ac.abort());
  const request = new Request(`http://localhost${req.url}`, {
    method: req.method,
    headers: req.headers,
    ...(req.method === "POST" ? { body: Readable.toWeb(req), duplex: "half" } : {}),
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

http
  .createServer((req, res) => {
    if (req.method === "POST" && req.url === "/api/chat") return bridge(chatPOST, req, res).catch(() => res.end());
    if (req.method === "POST" && req.url === "/api/choreo") return bridge(choreoPOST, req, res).catch(() => res.end());
    if (req.method === "POST" && req.url === "/api/fix") return bridge(fixPOST, req, res).catch(() => res.end());
    if (req.method === "POST" && req.url === "/api/search") return bridge(searchPOST, req, res).catch(() => res.end());
    if (req.method === "POST" && req.url === "/api/tts") return bridge(ttsPOST, req, res).catch(() => res.end());
    if (req.method === "GET" && req.url.startsWith("/api/admin")) return bridge(adminGET, req, res).catch(() => res.end());
    if (req.method === "GET") return serveStatic(req, res);
    res.writeHead(405).end();
  })
  .listen(PORT, () => console.log(`Live Tutor on http://localhost:${PORT}${process.env.MOCK === "1" ? " (mock mode)" : ""}`));
