// node render.cjs <from> <to> [step] [outdir] : screenshots of anim.html at 30 fps
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const [from, to, step = 1, out = "out"] = process.argv.slice(2).map((x, i) => i < 3 ? Number(x) : x);
const W = Number(process.env.WORKERS || 3);
const clips = {}; for (const c of fs.existsSync("frames") ? fs.readdirSync("frames") : []) { const d = path.join("frames", c); if (fs.statSync(d).isDirectory()) clips[c] = fs.readdirSync(d).length; }
const env = fs.existsSync("vo/env.json") ? JSON.parse(fs.readFileSync("vo/env.json")) : [];
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const frames = []; for (let f = from; f <= to; f += step) frames.push(f);
  let next = 0; const t0 = Date.now();
  await Promise.all([...Array(W)].map(async () => {
    const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await p.addInitScript(([c, e]) => { window.CLIPS = c; window.ENV = e; }, [clips, env]);
    await p.goto("file://" + path.resolve("anim.html")); await p.evaluate(() => document.fonts.ready);
    while (next < frames.length) { const f = frames[next++]; await p.evaluate((t) => window.seek(t), f / 30); await p.screenshot({ path: `${out}/${String(f).padStart(5, "0")}.jpg`, type: "jpeg", quality: 93 }); }
  }));
  await b.close(); console.log(frames.length, "frames in", ((Date.now() - t0) / 1000).toFixed(1), "s");
})();
