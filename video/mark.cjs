// node mark.cjs <film> -> out/<film>-marked.mp4: the finished film with coloured sides wherever a real video goes.
// The places are "shots" in scenes.json: pink = its place is ready, blue = suggested, the film needs a small change first.
const fs = require("fs"), { execFileSync } = require("child_process"), { chromium } = require("playwright");
const film = process.argv[2], D = __dirname + "/" + film, S = JSON.parse(fs.readFileSync(D + "/scenes.json", "utf8")), OUT = D + "/out";
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: S.width, height: S.height } }), font = fs.readFileSync(__dirname + "/lib/fonts/nunito-800.woff2").toString("base64"), pics = [];
  for (const [i, s] of S.shots.entries()) {
    const c = s.ready ? "#ff2d8a" : "#2b7fff";
    await p.setContent(`<style>@font-face{font-family:N;src:url(data:font/woff2;base64,${font})}*{margin:0}body{font:800 34px N;color:#fff}i{position:fixed;top:0;bottom:0;width:52px;background:${c}}b{position:fixed;bottom:0;left:50%;transform:translateX(-50%);white-space:nowrap;background:${c};padding:10px 34px 10px;border-radius:22px 22px 0 0}</style><i style="left:0"></i><i style="right:0"></i><b>${s.ready ? "REAL VIDEO" : "SUGGESTED REAL VIDEO"} ${i + 1}: ${s.what}</b>`);
    await p.evaluate(() => document.fonts.ready); pics.push(`${OUT}/mark-${i + 1}.png`); await p.screenshot({ path: pics[i], omitBackground: true });
  }
  await b.close();
  const f = S.shots.map((s, i) => `[${i ? "v" + i : "0:v"}][${i + 1}:v]overlay=enable='gte(t,${s.from})*lt(t,${s.to})'[v${i + 1}]`).join(";");
  execFileSync("ffmpeg", ["-nostdin", "-y", "-loglevel", "error", "-i", `${OUT}/${film}.mp4`, ...pics.flatMap((x) => ["-i", x]), "-filter_complex", f, "-map", `[v${S.shots.length}]`, "-map", "0:a", "-c:v", "libx264", "-preset", "fast", "-crf", "23", "-maxrate", "6M", "-bufsize", "12M", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "copy", "-movflags", "+faststart", `${OUT}/${film}-marked.mp4`], { stdio: "inherit" });
  console.log("done", `${OUT}/${film}-marked.mp4`);
})();
