// the person asking: ElevenLabs v3. node voices.mjs name... (voice and words are in videos.json; about 1 credit a character; needs NODE_USE_ENV_PROXY=1 in the cloud)
import fs from "fs"; const V = { will: "bIHbv24MWmeRgasZH58o", jessica: "cgSgspJ2msm6clMCkdW9", chris: "iP95p4xoKVk53GoZ742B", sarah: "EXAVITQu4vr4xnSDxMaL", brian: "nPczCjzI2devNBz1zQrb" };
const L = JSON.parse(fs.readFileSync("videos.json")); fs.mkdirSync("ask", { recursive: true });
for (const k of process.argv.slice(2)) { const f = `ask/${L[k].ask}.mp3`; if (fs.existsSync(f)) { console.log(k, "is there already"); continue; }
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${V[L[k].voice]}?output_format=mp3_44100_128`, { method: "POST", headers: { "content-type": "application/json", "xi-api-key": "proxy" }, body: JSON.stringify({ text: L[k].say, model_id: "eleven_v3", seed: +L[k].ask.split("-")[1], voice_settings: { stability: 0.5 } }) });
  if (!r.ok) { console.log(k, r.status, (await r.text()).slice(0, 200)); continue; } fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); console.log(k, "ok"); }
