// node timing.mjs  -> timing.js and timing.json: when every spoken word starts in the film. Line starts are in scenes.json ("say").
// Words are heard back from the recordings (ElevenLabs speech to text, kept in voices/<id>.words.json).
import fs from "fs";
const D = new URL("./", import.meta.url).pathname, S = JSON.parse(fs.readFileSync(D + "scenes.json")), L = JSON.parse(fs.readFileSync(D + "voices/lines.json")).lines, V = [];
for (const l of L) { const p = D + "voices/" + l.id + ".words.json"; let w;
  if (fs.existsSync(p)) w = JSON.parse(fs.readFileSync(p)); else { const f = new FormData(); f.append("model_id", "scribe_v1"); f.append("file", new Blob([fs.readFileSync(D + "voices/" + l.id + ".mp3")]), "a.mp3"); const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "proxy" }, body: f }); const j = await r.json(); if (!j.words) throw new Error(JSON.stringify(j)); w = j.words.filter((x) => x.type === "word").map((x) => [x.text, x.start, x.end]); fs.writeFileSync(p, JSON.stringify(w)); }
  const t0 = S.say[l.id]; const said = l.text.replace(/\[.*?\]\s*/g, "").replace(/\.\.\./g, "").split(/\s+/); if (said.length !== w.length) throw new Error(l.id + ": words differ: " + w.map((x) => x[0]).join(" "));
  V.push({ id: l.id, who: l.who, t: t0, end: t0 + w.at(-1)[2], words: w.map(([, a, b], i) => [said[i], +(t0 + a).toFixed(2), +(t0 + b).toFixed(2)]) }); }
fs.writeFileSync(D + "timing.js", "window.VOICE = " + JSON.stringify(V) + ";\n"); fs.writeFileSync(D + "timing.json", JSON.stringify(V));
for (const v of V) console.log(v.id, v.t, "-", v.end.toFixed(2), v.words.map((w) => w[0] + "@" + w[1]).join(" "));
