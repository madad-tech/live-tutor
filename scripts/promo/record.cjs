// Records a real lesson: page video + every audio buffer the app plays (with its start time).
const { chromium } = require("playwright");
const fs = require("fs");
const OUT = process.argv[2], TURNS = JSON.parse(process.argv[3]), VOICE = process.argv[4] || "el-sarah";
(async () => {
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: OUT, size: { width: 1600, height: 900 } } });
  const t0 = Date.now();
  await ctx.addInitScript(() => {
    if (window !== window.top) return;
    window.__aud = [];
    const st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, off, dur) {
      try { const ch = this.buffer.getChannelData(0); const i16 = new Int16Array(ch.length); for (let k = 0; k < ch.length; k++) i16[k] = Math.max(-1, Math.min(1, ch[k])) * 32767;
        let s = ""; const u8 = new Uint8Array(i16.buffer); for (let k = 0; k < u8.length; k += 8192) s += String.fromCharCode.apply(null, u8.subarray(k, k + 8192));
        window.__aud.push({ t: Date.now(), off: off || 0, rate: this.buffer.sampleRate, pcm: btoa(s) }); } catch (e) {}
      return st.apply(this, arguments);
    };
  });
  const p = await ctx.newPage();
  await p.goto("http://localhost:3200/");
  await p.selectOption("#voice", VOICE);
  await p.waitForTimeout(1500);
  const marks = [];
  for (const q of TURNS) {
    await p.click("#text");
    // type like a person
    marks.push({ type: Date.now() - t0, q });
    await p.type("#text", q, { delay: 45 });
    await p.press("#text", "Enter");
    const s = Date.now(); let idle = 0, nCost = (await p.$$(".msg.cost")).length, done = false;
    while (Date.now() - s < 240000) {
      await p.waitForTimeout(250);
      if (!done && (await p.$$(".msg.cost")).length > nCost) done = true;
      const st = await p.getAttribute("#avatarBox", "data-state");
      if (done && st === "idle") { if (++idle > 8) break; } else idle = 0;
    }
    marks.push({ end: Date.now() - t0, cost: await p.$$eval(".msg.cost", (e) => e.at(-1)?.textContent) });
    await p.waitForTimeout(1500);
  }
  const aud = await p.evaluate(() => window.__aud);
  await p.screenshot({ path: OUT + "/final.png" });
  const vid = await p.video().path();
  await ctx.close(); await b.close();
  fs.writeFileSync(OUT + "/audio.json", JSON.stringify(aud.map((a) => ({ ...a, t: a.t - t0 }))));
  fs.writeFileSync(OUT + "/marks.json", JSON.stringify({ vid, marks }, null, 1));
  console.log(JSON.stringify(marks), aud.length, "audio buffers", vid);
})();
