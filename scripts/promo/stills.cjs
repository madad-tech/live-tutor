const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const ts = process.argv.slice(2).map(Number);
const clips = {}; for (const c of fs.readdirSync("frames")) clips[c] = fs.readdirSync(path.join("frames", c)).length;
const env = JSON.parse(fs.readFileSync("vo/env.json"));
(async () => { const b = await chromium.launch({ args: ["--allow-file-access-from-files"] }); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.addInitScript(([c, e]) => { window.CLIPS = c; window.ENV = e; }, [clips, env]);
  await p.goto("file://" + path.resolve("anim.html")); await p.evaluate(() => document.fonts.ready);
  for (const t of ts) { await p.evaluate((t) => window.seek(t), t); await p.screenshot({ path: `test/${t}.jpg`, type: "jpeg", quality: 80 }); }
  console.log(errs.slice(0, 5)); await b.close(); })();
