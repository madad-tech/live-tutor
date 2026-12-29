// node play.cjs <name>-<take> [--stills 5,10,15] : the recorded lesson again, frame by frame -> out/<name>.mp4
const { chromium } = require("playwright"), fs = require("fs"), { spawn, execFileSync } = require("child_process");
const id = process.argv[2], name = id.split("-")[0], arg = (k, d) => (process.argv.includes("--" + k) ? process.argv[process.argv.indexOf("--" + k) + 1] : d);
const FPS = 30, DT = 1000 / FPS, D = __dirname, V = JSON.parse(fs.readFileSync(D + "/videos.json"))[name], SPEED = +(V.speed ?? 5), stills = arg("stills")?.split(",").map(Number);
const REC = `${D}/takes/${id}/rec.json`, take = JSON.parse(fs.existsSync(REC) ? fs.readFileSync(REC) : require("zlib").gunzipSync(fs.readFileSync(REC + ".gz"))), { rec } = take, ask = `${D}/ask/${V.ask}.mp3`, askLen = +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ask]);
// one sentence: at most 0.3 s of silence after it, and every sentence equally loud
function tidy(buf) { const n = buf.length >> 1, W = 240, r = []; for (let i = 0; i + W <= n; i += W) { let e = 0; for (let k = 0; k < W; k++) e += (buf.readInt16LE((i + k) * 2) / 32768) ** 2; r.push(Math.sqrt(e / W)); }
  let last = r.length - 1; while (last > 0 && r[last] < 0.006) last--; const len = Math.min(n, (last + 1) * W + 7200), loud = r.filter((x) => x > 0.01), g = Math.min(4, 0.07 / Math.sqrt(loud.reduce((a, x) => a + x * x, 0) / loud.length)), out = Buffer.alloc(len * 2);
  for (let i = 0; i < len; i++) out.writeInt16LE(Math.round(32767 * Math.max(-0.97, Math.min(0.97, (buf.readInt16LE(i * 2) / 32768) * g))), i * 2); return out.toString("base64"); }
const voice = {}; try { for (const [t, f] of Object.entries(JSON.parse(fs.readFileSync(`${D}/voice/${id}.json`)))) voice[t] = tidy(fs.readFileSync(`${D}/voice/${f}`)); } catch (e) { if (e.code !== "ENOENT") throw e; }
const font = (w) => `@font-face{font-family:Reel;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(`${D}/nunito-${w}.woff2`, "base64")})}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), cap = (p, ms) => Promise.race([p, sleep(ms).then(() => "late")]);
(async () => {
  const b = await chromium.launch({ args: ["--disable-site-isolation-trials", "--disable-features=IsolateSandboxedIframes,IsolateOrigins"] });
  const p = await b.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load|Blocked script|attribute d:|net::|Refused|violates/.test(m.text())) console.log(id, m.text().slice(0, 160)); });
  await p.request.post("http://localhost:3200/api/login", { data: { dev: `replay-${id}@localhost` } });
  await p.addInitScript({ path: D + "/clock.js" }); await p.addInitScript(`if(window===window.top)window.__DATA=${JSON.stringify({ rec, voice, speed: SPEED })};`); await p.addInitScript({ path: D + "/fake.js" });
  await p.goto("http://localhost:3200/app");
  await p.addStyleTag({ content: font(500) + font(800) + fs.readFileSync(D + "/page.css", "utf8") + fs.readFileSync(D + "/reel.css", "utf8") });
  await p.addScriptTag({ path: D + "/overlay.js" });
  await p.evaluate(() => { for (const f of document.querySelectorAll("iframe.paper")) { f.setAttribute("sandbox", ""); f.srcdoc = "<!DOCTYPE html>"; } }); await sleep(400);
  // The board behind the shown one is always loaded again before it is shown: no need to animate it (a heavy drawing would be painted twice).
  const boards = await Promise.all(["frameA", "frameB"].map(async (i) => (await p.$("#" + i)).contentFrame()));
  const step = async (dt = DT) => { const show = await p.evaluate(() => ["frameA", "frameB"].map((i) => document.getElementById(i).classList.contains("show"))); await Promise.all(p.frames().filter((f) => !boards.includes(f) || show[boards.indexOf(f)]).map((f) => cap(f.evaluate((d) => window.__step?.(d), dt).catch(() => {}), 1500))); };
  for (let i = 0; i < 45; i++) { await step(); await sleep(15); }
  await p.evaluate(() => { const s = document.getElementById("voice"); if (![...s.options].some((o) => o.value === "gpt-coral")) s.append(new Option("c", "gpt-coral")); s.value = "gpt-coral"; s.dispatchEvent(new Event("change")); });
  await p.evaluate((a) => Promise.all([document.fonts.load("800 24px Reel"), document.fonts.load("500 24px Reel")]).then(() => window.__reel(a)), { q: V.q, askLen });
  const T0 = await p.evaluate(() => __now()), at = () => p.evaluate(() => __now()).then((t) => (t - T0) / 1000);
  fs.mkdirSync(D + "/out/stills", { recursive: true }); const tmp = `${D}/out/${id}.silent.mp4`;
  const ff = stills ? null : spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-threads", "2", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", tmp], { stdio: ["pipe", "inherit", "inherit"] }), closed = ff && new Promise((r) => ff.on("close", r));
  const send = askLen + 0.75; let asked = false, quiet = 0, endAt = null, t = 0, next = 0, n = 0, cut = 0; const map = []; const TOTAL = take.trace.filter((e) => e.ev === "item").length || Infinity; /* the last sentence is over: later repairs of the drawing are not shown */ const HOLD = 1.6, CARD = 2.6;
  const wall = Date.now(); for (let f = 0; f < FPS * 260; f++) { if (f % 150 === 149) console.log(id, 'frame', f, ((Date.now() - wall) / f).toFixed(0) + ' ms each');
    t = n / FPS;
    if (!asked && t >= send) { asked = true; await p.evaluate((q) => { const x = document.getElementById("text"); x.value = q; x.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("composer").requestSubmit(); }, rec.find((e) => e.url.includes("/api/chat")) ? JSON.parse(fs.readFileSync(`${D}/takes/${id}/ask.json`)) : ""); }
    const s = await p.evaluate(([t, send, endAt, total]) => { window.__ov(t, send, endAt); const said = ltTrace.filter((e) => e.ev === "item"); return { over: said.length >= total && ltTrace.some((e) => e.ev === "hush" && e.t > said.at(-1).t), done: ltTrace.some((e) => e.ev === "done"), vt: __now(), wait: window.__waiting(), st: document.getElementById("avatarBox").dataset.state, hush: ltTrace.filter((e) => e.ev === "hush").at(-1)?.t }; }, [t, send, endAt, TOTAL]);
    if (asked && t > send + 1 && !s.done && !s.over && s.wait) { cut++; await step(); await sleep(8); continue; } // the tutor works in silence: not in the video
    map.push([s.vt, t]); n++;
    if (stills ? stills[next] <= t : true) { const img = await p.screenshot({ type: "jpeg", quality: stills ? 80 : 95 }); if (stills) { fs.writeFileSync(`${D}/out/stills/${id}-${String(next).padStart(2, "0")}.jpg`, img); next++; } else if (!ff.stdin.write(img)) await new Promise((r) => ff.stdin.once("drain", r)); }
    if (stills && next >= stills.length) break;
    if (endAt == null && asked && t > send + 5 && (s.over || (s.done && s.st === "idle"))) { if (++quiet > 3) endAt = t + HOLD; } else quiet = 0;
    if (endAt != null && t >= endAt + CARD) break;
    await step();
    for (let i = 0; i < 40 && (await p.evaluate(() => [...document.querySelectorAll("iframe")].some((f) => { try { return f.contentDocument && f.contentDocument.readyState !== "complete"; } catch { return false; } }))); i++) await sleep(5);
  }
  const outAt = (v) => { let k = 0; while (k < map.length - 1 && map[k][0] < v) k++; return map[k][1]; }; const r = await p.evaluate(() => ({ plays: __plays, trace: ltTrace, asks: window.__asks })); await b.close();
  if (process.env.DBG) for (const a of r.asks ?? []) { const m = JSON.parse(a).messages; console.log("-- request", m.length); for (const x of m) if (x.role === "tool") console.log("   ", String(x.content).slice(0, 260).replace(/\n/g, " / ")); }
  const said = r.trace.filter((e) => e.ev === "item" || e.ev === "board").map((e) => `${outAt(e.t).toFixed(1)} ${e.ev === "item" ? e.text : "· board" + (e.live ? " live" : "")}`); console.log(`== ${id} ${t.toFixed(1)}s, ends ${endAt?.toFixed(1)}, ${(cut / FPS).toFixed(0)}s of waiting left out\n` + said.join("\n"));
  if (stills) return;
  ff.stdin.end(); await closed;
  // sound: the question, then each sentence where the app played it
  const N = Math.ceil((t + 0.1) * 24000), mix = new Float32Array(N); for (const x of r.plays) { const d = Buffer.from(x.pcm, "base64"), o = Math.round(outAt(x.t) * 24000), n = x.stop ? Math.min(d.length / 2, ((x.stop - x.t) / 1000) * 24000) : d.length / 2; for (let i = 0; i < n && o + i < N; i++) if (o + i >= 0) mix[o + i] += d.readInt16LE(i * 2) / 32768; }
  const pcm = Buffer.alloc(N * 4); mix.forEach((v, i) => pcm.writeFloatLE(v, i * 4)); fs.writeFileSync(`${D}/out/${id}.f32`, pcm);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-f", "f32le", "-ar", "24000", "-ac", "1", "-i", `${D}/out/${id}.f32`, "-i", ask, "-filter_complex", "[1:a]aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[v];[2:a]aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,adelay=350:all=1,apad[q];[v][q]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89,aformat=channel_layouts=stereo[a]", "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", `${D}/out/${name}.mp4`]);
  console.log("done", name);
})();
