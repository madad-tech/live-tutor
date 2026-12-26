// node render.cjs the-song   -> the-song/out/clips/<scene>.mp4 for every scene
// --only 03-silence,04-listening   some scenes
// --over [scenes]   -> out/over/<scene>.mov: the words and marks alone, to lay over a real video (scenes marked "real")
// --stills 5,13,24 -> out/stills   |  --keyframes -> out/keyframes (first/last picture of each scene, no words)
const { chromium } = require("playwright"), { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const DIR = path.join(__dirname, process.argv[2]), S = JSON.parse(fs.readFileSync(path.join(DIR, "scenes.json"))), OUT = path.join(DIR, "out");
const arg = (n) => { const i = process.argv.indexOf("--" + n); return i < 0 ? null : process.argv[i + 1] ?? true; };
const open = async (b) => { const p = await b.newPage({ viewport: { width: S.width, height: S.height } }); p.on("pageerror", (e) => { console.error(e); process.exit(1); }); await p.goto("file://" + path.join(DIR, "film.html")); await p.evaluate(() => Promise.all([document.fonts.ready, window.ready]).then(() => 0)); return p; };
// a tall film draws the real shots itself: out/real/<scene>/0000.jpg ... (real.py)
const real = async (p, t) => { const s = S.scenes.find((s) => t < s.to - 1e-6) ?? S.scenes.at(-1), d = `${OUT}/real/${s.id}`; if (!fs.existsSync(OUT + "/real")) return; const f = s.real && `${d}/${String(Math.min(fs.readdirSync(d).length - 1, Math.round((t - s.from) * S.fps))).padStart(4, "0")}.jpg`; await p.evaluate((u) => TALL.setReal(u), f ? "data:image/jpeg;base64," + fs.readFileSync(f, "base64") : null); };
const shot = async (p, t, o = {}) => (await real(p, t), Buffer.from(await p.evaluate(([t, o]) => { renderFrame(t, o); return document.getElementById("c").toDataURL("image/jpeg", 0.96).split(",")[1]; }, [t, o]), "base64"));
(async () => {
  const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  if (arg("stills")) { const p = await open(b); fs.mkdirSync(OUT + "/stills", { recursive: true }); for (const t of arg("stills").split(",")) fs.writeFileSync(`${OUT}/stills/${(+t).toFixed(2).padStart(6, "0")}.jpg`, await shot(p, +t)); return b.close(); }
  if (arg("keyframes")) { const p = await open(b); fs.mkdirSync(OUT + "/keyframes", { recursive: true }); for (const s of S.scenes) { fs.writeFileSync(`${OUT}/keyframes/${s.id}-first.jpg`, await shot(p, s.from, { text: false })); fs.writeFileSync(`${OUT}/keyframes/${s.id}-last.jpg`, await shot(p, s.to - 1 / S.fps, { text: false })); } return b.close(); }
  if (arg("over")) { const p = await open(b), want = typeof arg("over") === "string" && !arg("over").startsWith("--") ? arg("over").split(",") : S.scenes.filter((s) => s.real).map((s) => s.id); fs.mkdirSync(OUT + "/over", { recursive: true });
    for (const s of S.scenes.filter((s) => want.includes(s.id))) { const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "png", "-r", String(S.fps), "-i", "-", "-c:v", "qtrle", `${OUT}/over/${s.id}.mov`], { stdio: ["pipe", "inherit", "inherit"] }), done = new Promise((ok) => ff.on("close", ok)); for (let f = Math.round(s.from * S.fps); f < Math.round(s.to * S.fps); f++) { const d = await p.evaluate((t) => { renderFrame(t, { layer: "over" }); return document.getElementById("c").toDataURL("image/png").split(",")[1]; }, f / S.fps); if (!ff.stdin.write(Buffer.from(d, "base64"))) await new Promise((r) => ff.stdin.once("drain", r)); } ff.stdin.end(); await done; console.log("over", s.id); } return b.close(); }
  fs.mkdirSync(OUT + "/clips", { recursive: true });
  const todo = S.scenes.filter((s) => !arg("only") || arg("only").split(",").includes(s.id)).sort((x, y) => (y.to - y.from) - (x.to - x.from));
  await Promise.all(Array.from({ length: 4 }, async () => {
    const p = await open(b);
    for (let s; (s = todo.shift());) {
      const tmp = `${OUT}/clips/${s.id}.part.mp4`, ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(S.fps), "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", tmp], { stdio: ["pipe", "inherit", "inherit"] });
      const done = new Promise((ok, no) => ff.on("close", (c) => (c ? no(new Error("ffmpeg " + c)) : ok())));
      for (let f = Math.round(s.from * S.fps); f < Math.round(s.to * S.fps); f++) if (!ff.stdin.write(await shot(p, f / S.fps))) await new Promise((r) => ff.stdin.once("drain", r));
      ff.stdin.end(); await done; fs.renameSync(tmp, tmp.replace(".part", "")); console.log("done", s.id);
    }
  }));
  await b.close();
})();
