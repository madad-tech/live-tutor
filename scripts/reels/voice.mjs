// node voice.mjs <take>... : every sentence of the lesson through the app's own voice route, OpenAI gpt-4o-mini-tts "coral" (nothing else is used if it fails)
import fs from "fs"; import crypto from "crypto"; import zlib from "zlib";
fs.mkdirSync("voice", { recursive: true }); const U = "http://localhost:3200";
const login = await fetch(U + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dev: "reel-voice@localhost" }) }), cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
let usd = 0;
for (const id of process.argv.slice(2)) { const f = `takes/${id}/rec.json`, r = JSON.parse(fs.existsSync(f) ? fs.readFileSync(f) : zlib.gunzipSync(fs.readFileSync(f + ".gz"))), map = {};
  for (const t of new Set(r.trace.filter((e) => e.ev === "item").map((e) => e.text))) { const f = crypto.createHash("sha1").update("coral" + t).digest("hex").slice(0, 12) + ".pcm";
    if (!fs.existsSync("voice/" + f)) { const a = await fetch(U + "/api/tts", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ text: t, voice: "gpt-coral" }) }); if (!a.ok) { console.log("voice refused:", a.status, await a.text()); process.exit(1); } usd += +a.headers.get("x-cost") || 0; fs.writeFileSync("voice/" + f, Buffer.from(await a.arrayBuffer())); }
    map[t] = f; }
  fs.writeFileSync(`voice/${id}.json`, JSON.stringify(map, null, 1)); console.log(id, Object.keys(map).length, "sentences"); }
console.log("$" + usd.toFixed(4));
