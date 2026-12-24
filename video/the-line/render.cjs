// node render.cjs            -> out/clips/<scene>.mp4 for every scene
// node render.cjs --only 03-silence
// node render.cjs --stills 5,13,24 -> out/stills   |  --keyframes -> out/keyframes (first/last picture of each scene, no words)
const { chromium } = require("playwright"), { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const S = JSON.parse(fs.readFileSync(path.join(__dirname, "scenes.json"))), OUT = path.join(__dirname, "out");
const arg = (n) => { const i = process.argv.indexOf("--" + n); return i < 0 ? null : process.argv[i + 1] ?? true; };
const open = async (b) => { const p = await b.newPage({ viewport: { width: S.width, height: S.height } }); p.on("pageerror", (e) => { console.error(e); process.exit(1); }); await p.goto("file://" + path.join(__dirname, "film.html")); return p; };
const shot = async (p, t, o = {}) => Buffer.from(await p.evaluate(([t, o]) => { renderFrame(t, o); return document.getElementById("c").toDataURL("image/jpeg", 0.96).split(",")[1]; }, [t, o]), "base64");
(async () => {
  const b = await chromium.launch();
  if (arg("stills")) { const p = await open(b); fs.mkdirSync(OUT + "/stills", { recursive: true }); for (const t of arg("stills").split(",")) fs.writeFileSync(`${OUT}/stills/${t.padStart(5, "0")}.jpg`, await shot(p, +t)); return b.close(); }
  if (arg("keyframes")) { const p = await open(b); fs.mkdirSync(OUT + "/keyframes", { recursive: true }); for (const s of S.scenes) { fs.writeFileSync(`${OUT}/keyframes/${s.id}-first.jpg`, await shot(p, s.from, { text: false })); fs.writeFileSync(`${OUT}/keyframes/${s.id}-last.jpg`, await shot(p, s.to - 1 / S.fps, { text: false })); } return b.close(); }
  fs.mkdirSync(OUT + "/clips", { recursive: true });
  const todo = S.scenes.filter((s) => !arg("only") || s.id === arg("only")).sort((x, y) => (y.to - y.from) - (x.to - x.from));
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
