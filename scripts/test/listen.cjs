// Test the live mic (public/listen.js) with real speech: a pretend microphone plays recordings into the app,
// and the report says what was sent to the tutor, when, and how many seconds of audio were paid for.
// Needs fake-scribe.mjs and a dev server started with its address (see fake-scribe.mjs).
//
//   node scripts/test/listen.cjs --audio dir [--port 3200] [--password adminpw] [--version scribe-v3|scribe-v2|google-1] [--voice el-sarah] [--only question,barge] [--out dir]
//
// dir: <name>.pcm files, 16-bit mono 24 kHz: q1 (a question), yes ("Yes."), barge (an interruption), pause1 +
// pause2 (one sentence with a pause), fr, ar. --voice: the tutor speaks with it, and 30% of its sound leaks
// into the microphone (no echo cancelling), which must not come back as the user's words.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const PORT = opt("--port", "3200"), PASSWORD = opt("--password", "adminpw"), VERSION = opt("--version", "scribe-v3"), VOICE = opt("--voice", null), OUT = opt("--out", "."), AUDIO = opt("--audio", "audio"), FAKE = opt("--fake", "3299");
const ONLY = opt("--only", "").split(",").filter(Boolean); // question, leak, barge, yes, pause, long, fr, ar, off
const want = (k) => !ONLY.length || ONLY.includes(k);
const base = `http://localhost:${PORT}`;
const admin = { authorization: "Bearer " + PASSWORD, "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = async () => (await fetch(`http://localhost:${FAKE}/stats`)).json();

(async () => {
  const saved = await fetch(`${base}/api/admin`, { method: "POST", headers: admin, body: JSON.stringify({ settings: { listen: VERSION } }) });
  console.log(`version ${(await saved.json()).settings?.listen}`);
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const p = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  p.on("console", (m) => { if (/listen/.test(m.text())) console.log("  console:", m.text().slice(0, 200)); });
  await p.request.post(`${base}/api/login`, { data: { dev: `test-mic-${VERSION}@localhost` } });
  await p.addInitScript(() => {
    if (window !== window.top) return;
    // The pretend microphone: quiet room noise + whatever window.micSay plays + the tutor's own sound, leaking.
    const real = AnalyserNode.prototype.connect;
    AnalyserNode.prototype.connect = function (to) { real.call(this, to); if (window.micLeak) { const g = this.context.createGain(); g.gain.value = 0.3; real.call(this, g); const d = this.context.createMediaStreamDestination(); g.connect(d); window.leakStream = d.stream; } return to; };
    navigator.mediaDevices.getUserMedia = async () => {
      const c = new AudioContext(), out = c.createMediaStreamDestination();
      const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), ch = noise.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * 0.0025;
      const n = c.createBufferSource(); n.buffer = noise; n.loop = true; n.connect(out); n.start();
      if (window.leakStream) c.createMediaStreamSource(window.leakStream).connect(out);
      window.micSay = (b64) => new Promise((done) => {
        const raw = Uint8Array.from(atob(b64), (x) => x.charCodeAt(0)), v = new DataView(raw.buffer), b = c.createBuffer(1, raw.length >> 1, 24000), d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = v.getInt16(i * 2, true) / 32768;
        const s = c.createBufferSource(); s.buffer = b; s.connect(out); s.onended = done; s.start();
      });
      return out.stream;
    };
  });
  if (VOICE) await p.addInitScript(() => { window.micLeak = true; });
  await p.goto(`${base}/app`);
  await sleep(1500);
  await p.evaluate((v) => { const s = document.getElementById("voice"); if (v) { if (![...s.options].some((o) => o.value === v)) s.append(new Option(v, v)); s.value = v; s.dispatchEvent(new Event("change")); } else { const c = document.getElementById("voiceOut"); c.checked = false; c.dispatchEvent(new Event("change")); } }, VOICE);
  await p.mouse.click(700, 5); // a click unlocks sound
  const say = (name) => p.evaluate((b) => window.micSay(b), fs.readFileSync(path.join(AUDIO, name + ".pcm")).toString("base64"));
  const now = () => p.evaluate(() => Math.round(performance.now()));
  const trace = (from) => p.evaluate((t) => window.ltTrace.filter((e) => e.t >= t), from);
  const sentTexts = () => p.$$eval(".msg.user:not(.interim)", (e) => e.map((x) => x.textContent.trim()));

  const first = (await stats()).seconds;
  await p.click("#mic");
  await sleep(2500);
  console.log("status after mic on:", await p.textContent("#status"), "| audio sent while silent:", ((await stats()).seconds - first).toFixed(1), "s");

  async function round(key, label, speak, wait = 9000) {
    if (!want(key)) return;
    const before = (await sentTexts()).length, s0 = await stats(), t0 = await now();
    await speak();
    const tEnd = await now();
    await sleep(wait);
    const all = (await sentTexts()).slice(before), tr = await trace(t0), s1 = await stats();
    const at = (f) => { const e = tr.find(f); return e ? ((e.t - tEnd) / 1000).toFixed(1) + " s" : "-"; };
    console.log(`\n${label}\n  sent to the tutor: ${JSON.stringify(all)}\n  first words shown ${at((e) => e.ev === "mic")}, final ${at((e) => e.ev === "mic" && e.final)}, sent ${at((e) => e.ev === "ask")} (after the end of the speech)\n  audio paid for: ${(s1.seconds - s0.seconds).toFixed(1)} s, sessions opened: ${s1.sessions - s0.sessions}`);
    if (VOICE) console.log("  the tutor said meanwhile:", JSON.stringify(tr.filter((e) => e.ev === "item" && e.text).map((e) => e.text).join(" ").slice(0, 300)));
    return all;
  }
  await round("question", "a question", () => say("q1"), 5000);
  await p.screenshot({ path: path.join(OUT, `mic-${VERSION}.png`) });
  if (VOICE) {
    // Let the tutor talk with its sound leaking into the mic, and say nothing.
    await round("leak", "the tutor talks, its voice leaks into the mic, the user is silent", () => sleep(12000), 1000);
  }
  const busy = await p.evaluate(() => document.getElementById("avatarBox").dataset.state);
  const t = await now();
  await round("barge", `interrupting (the tutor was: ${busy})`, () => say("barge"), 4000);
  if (want("barge")) console.log("  the tutor stopped:", (await trace(t)).filter((e) => ["mic", "hush", "ask"].includes(e.ev)).map((e) => `${e.ev} ${((e.t - t) / 1000).toFixed(1)}s`).slice(0, 4).join(", "));
  await p.keyboard.press("Escape");
  await sleep(1500);
  await round("yes", "a one-word answer", () => say("yes"), 6000);
  await p.keyboard.press("Escape");
  await round("pause", "a pause of 0.7 s in the middle", async () => { await say("pause1"); await sleep(700); await say("pause2"); }, 6000);
  await p.keyboard.press("Escape");
  await round("pause", "a pause of 1.3 s in the middle", async () => { await say("pause1"); await sleep(1300); await say("pause2"); }, 6000);
  await p.keyboard.press("Escape");
  if (want("long")) await sleep(14000); // long enough for the session to be closed
  await round("fr", "French, after a long silence", () => say("fr"), 6000);
  await p.keyboard.press("Escape");
  await round("ar", "Arabic", () => say("ar"), 6000);
  await p.keyboard.press("Escape");
  await p.click("#mic");
  await sleep(1500);
  const off = (await stats()).seconds;
  await round("off", "mic off", () => say("q1"), 2500);
  const s = await stats();
  console.log("\naudio sent with the mic off:", (s.seconds - off).toFixed(1), "s");
  const id = await p.evaluate(() => { const k = Object.keys(localStorage).find((k) => k.startsWith("lt-lesson")); return JSON.parse(localStorage.getItem(k)).id; });
  const d = await (await fetch(`${base}/api/admin?view=session&id=${id}`, { headers: admin })).json();
  console.log("admin says:", JSON.stringify(d.mic), "| the service received:", (s.seconds - first).toFixed(2), "s | closed for silence by the service:", s.closedIdle, "| errors:", JSON.stringify(s.errors));
  await browser.close();
})();
