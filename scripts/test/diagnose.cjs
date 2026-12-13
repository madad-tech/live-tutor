// Run real tutoring sessions in a headless browser and report what happened in each step.
// Needs the dev server running with ADMIN_PASSWORD set (the report is read from /api/admin).
//
//   node scripts/test/diagnose.cjs [sessions.json] [--port 3200] [--password adminpw] [--voice] [--out dir]
//
// sessions.json: { "name": ["first message", "follow-up", ...], ... }. Without it, a default set runs.
// A turn can also be the student's pen work on the board (coordinates in the paper's 1000 x 600 space):
//   { "ink": [ {"line": [x1, y1, x2, y2]}, {"circle": [cx, cy, r]}, {"stroke": [[x, y], ...]},
//              {"hand": "x = 4", "x": 600, "y": 300, "size": 50}, {"text": "x = 4", "x": 600, "y": 300},
//              {"color": "#1d4ed8"}, {"undo": true} ], "say": "optional words sent afterwards" }
// Without "say", it waits for the tutor's automatic reaction.
// Writes results.json and board screenshots (<name>-t<turn>-end.png, -p<n>.png while pointing) to --out.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const PORT = opt("--port", "3200");
const PASSWORD = opt("--password", "adminpw");
const OUT = opt("--out", ".");
const VOICE = args.includes("--voice");
const file = args.find((a) => a.endsWith(".json"));
const SESSIONS = file ? JSON.parse(fs.readFileSync(file, "utf8")) : {
  math: ["explain how to solve 2x + 3 = 11 step by step", "now try 5x - 4 = 2x + 8"],
  cell: ["explain the parts of a plant cell", "why is the mitochondria called the powerhouse?", "what's different in an animal cell?"],
  french: ["explique-moi le théorème de Pythagore"],
  chat: ["what's the difference between weather and climate?"],
  quiz: ["quiz me on fractions, one question at a time", "3/4", "I don't know, can you show me?"],
};
fs.mkdirSync(OUT, { recursive: true });
const shot = (name) => path.join(OUT, name);

// A tiny stroke font, to write digits and simple maths by hand with the pen. Glyphs in a 0..1 box.
const GLYPHS = {
  "0": [[[0.5, 0], [0.15, 0.2], [0.1, 0.5], [0.15, 0.8], [0.5, 1], [0.85, 0.8], [0.9, 0.5], [0.85, 0.2], [0.5, 0]]],
  "1": [[[0.3, 0.2], [0.55, 0], [0.55, 1]]],
  "2": [[[0.15, 0.25], [0.35, 0.02], [0.7, 0.05], [0.8, 0.3], [0.15, 1], [0.9, 1]]],
  "3": [[[0.15, 0.1], [0.5, 0], [0.8, 0.2], [0.45, 0.48], [0.85, 0.7], [0.55, 1], [0.15, 0.9]]],
  "4": [[[0.7, 1], [0.7, 0], [0.1, 0.7], [0.9, 0.7]]],
  "5": [[[0.85, 0], [0.2, 0], [0.15, 0.45], [0.6, 0.4], [0.85, 0.65], [0.6, 1], [0.15, 0.9]]],
  "6": [[[0.8, 0.05], [0.4, 0.1], [0.15, 0.6], [0.3, 0.95], [0.7, 0.95], [0.8, 0.65], [0.5, 0.5], [0.18, 0.65]]],
  "7": [[[0.1, 0], [0.9, 0], [0.35, 1]]],
  "8": [[[0.5, 0.48], [0.2, 0.25], [0.5, 0], [0.8, 0.25], [0.5, 0.48], [0.15, 0.75], [0.5, 1], [0.85, 0.75], [0.5, 0.48]]],
  "9": [[[0.82, 0.35], [0.5, 0.5], [0.2, 0.3], [0.5, 0], [0.82, 0.3], [0.75, 1]]],
  "x": [[[0.15, 0.35], [0.85, 1]], [[0.85, 0.35], [0.15, 1]]],
  "c": [[[0.85, 0.45], [0.55, 0.35], [0.2, 0.5], [0.15, 0.75], [0.4, 1], [0.85, 0.92]]],
  "a": [[[0.8, 0.5], [0.5, 0.35], [0.2, 0.55], [0.25, 0.95], [0.6, 0.9], [0.8, 0.5], [0.82, 1]]],
  "b": [[[0.2, 0], [0.2, 1], [0.6, 0.95], [0.8, 0.7], [0.55, 0.4], [0.2, 0.55]]],
  "y": [[[0.15, 0.35], [0.5, 0.75]], [[0.85, 0.35], [0.3, 1.2]]],
  "=": [[[0.1, 0.45], [0.9, 0.45]], [[0.1, 0.75], [0.9, 0.75]]],
  "+": [[[0.1, 0.6], [0.9, 0.6]], [[0.5, 0.25], [0.5, 0.95]]],
  "-": [[[0.15, 0.6], [0.85, 0.6]]],
  "/": [[[0.8, 0], [0.2, 1]]],
  "?": [[[0.2, 0.2], [0.5, 0], [0.8, 0.2], [0.5, 0.5], [0.5, 0.7]], [[0.5, 0.92], [0.5, 0.95]]],
};
function handStrokes(text, x, y, size) {
  const out = [];
  let cx = x;
  for (const ch of String(text)) {
    for (const g of GLYPHS[ch] ?? []) out.push(g.map(([gx, gy]) => [cx + gx * size * 0.6 + (Math.random() - 0.5) * 2, y + gy * size + (Math.random() - 0.5) * 2]));
    cx += ch === " " ? size * 0.4 : size * 0.7;
  }
  return out;
}

// The student's pen work on the visible paper, with the mouse.
async function penWork(p, ink) {
  const box = async () => p.$eval("iframe.paper.show", (f) => { const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, s: r.width / 1000 }; }).catch(() => null);
  const mode = (m) => p.click(`#penTools [data-mode=${m}]`);
  for (const it of ink) {
    if (it.color) { await p.click(`#penTools [data-color="${it.color}"]`); continue; }
    if (it.undo) { await p.click("#inkUndo"); continue; }
    if (it.text) {
      await mode("text");
      await p.waitForTimeout(300);
      const b = await box();
      await p.mouse.click(b.x + it.x * b.s, b.y + it.y * b.s);
      await p.waitForTimeout(200);
      await p.keyboard.type(it.text, { delay: 40 });
      await p.keyboard.press("Enter");
      continue;
    }
    let strokes = [];
    if (it.line) { const [a, b2, c, d] = it.line; strokes = [Array.from({ length: 12 }, (_, i) => [a + ((c - a) * i) / 11, b2 + ((d - b2) * i) / 11])]; }
    else if (it.circle) { const [cx, cy, r] = it.circle; strokes = [Array.from({ length: 33 }, (_, i) => [cx + r * Math.cos((i / 30) * 2 * Math.PI), cy + r * 0.9 * Math.sin((i / 30) * 2 * Math.PI)])]; }
    else if (it.stroke) strokes = [it.stroke];
    else if (it.hand) strokes = handStrokes(it.hand, it.x, it.y, it.size ?? 50);
    await mode("pen");
    await p.waitForTimeout(300);
    const b = await box();
    for (const st of strokes) {
      const P = ([x, y]) => [b.x + x * b.s, b.y + y * b.s];
      await p.mouse.move(...P(st[0]));
      await p.mouse.down();
      for (const pt of st.slice(1)) await p.mouse.move(...P(pt), { steps: 3 });
      await p.mouse.up();
      await p.waitForTimeout(60);
    }
  }
  await mode("use");
}

async function run(browser, name, turns) {
  const p = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/`);
  if (!VOICE) await p.uncheck("#voiceOut");
  const out = [];
  for (const [ti, q] of turns.entries()) {
    const nCost = (await p.$$(".msg.cost")).length, nTutor = (await p.$$(".msg.tutor")).length;
    const t0 = Date.now();
    let firstText = null, workDone = null, shots = 0, lastShot = 0, idle = 0;
    if (typeof q === "string") {
      await p.fill("#text", q);
      await p.press("#text", "Enter");
    } else {
      await penWork(p, q.ink ?? []);
      await p.locator("#boardWrap").screenshot({ path: shot(`${name}-t${ti}-ink.png`) });
      if (q.say) { await p.fill("#text", q.say); await p.press("#text", "Enter"); }
    }
    while (Date.now() - t0 < 240000) {
      await p.waitForTimeout(250);
      if (!firstText && (await p.$$(".msg.tutor")).length > nTutor) firstText = Date.now() - t0;
      if (!workDone && (await p.$$(".msg.cost")).length > nCost) workDone = Date.now() - t0;
      if (shots < 3 && Date.now() - lastShot > 3000) {
        for (const f of p.frames()) {
          try {
            if (await f.evaluate(() => !!document.querySelector('div[style*="2147483647"]'))) {
              await p.locator("#paperArea").screenshot({ path: shot(`${name}-t${ti}-p${shots++}.png`) });
              lastShot = Date.now();
              break;
            }
          } catch {}
        }
      }
      const st = await p.getAttribute("#avatarBox", "data-state");
      if (workDone && st === "idle") { if (++idle > 8) break; } else idle = 0;
    }
    await p.locator("#boardWrap").screenshot({ path: shot(`${name}-t${ti}-end.png`) });
    out.push({ q: typeof q === "string" ? q : `[pen] ${JSON.stringify(q.ink).slice(0, 120)}${q.say ? " + says: " + q.say : ""}`, firstText, workDone, total: Date.now() - t0 - 2000, cost: await p.$$eval(".msg.cost", (e) => e.at(-1)?.textContent), said: (await p.$$eval(".msg.tutor", (e) => e.at(-1).textContent)).slice(0, 300), student: await p.$$eval(".msg.student", (e) => e.slice(-4).map((x) => x.textContent)) });
  }
  const id = await p.evaluate(() => JSON.parse(localStorage.getItem("lt-lesson")).id);
  await p.close();
  return { name, id, turns: out, errs };
}

(async () => {
  const browser = await chromium.launch(VOICE ? { args: ["--autoplay-policy=no-user-gesture-required"] } : {});
  const results = await Promise.all(Object.entries(SESSIONS).map(([n, t]) => run(browser, n, t)));
  await browser.close();
  for (const r of results) {
    const res = await fetch(`http://localhost:${PORT}/api/admin?view=session&id=${r.id}`, { headers: { authorization: "Bearer " + PASSWORD } });
    r.steps = res.ok ? (await res.json()).steps : [];
  }
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 1));

  const s = (v) => (v ? (v / 1000).toFixed(1) + "s" : "-");
  for (const r of results) {
    console.log(`\n===== ${r.name}${r.errs.length ? "  PAGE ERRORS: " + r.errs.join(" | ") : ""}`);
    for (const t of r.turns) console.log(` Q: ${t.q}${t.q.startsWith("[pen]") ? "\n   board: " + t.student.join(" | ") : ""}\n   first text ${s(t.firstText)} | work done ${s(t.workDone)} | all spoken ${s(t.total)} | ${t.cost}\n   said: ${t.said.slice(0, 200)}`);
    const results = new Map();
    for (const st of r.steps) for (const m of st.input ?? []) if (m.role === "tool") results.set(m.id, m.content);
    r.steps.forEach((st, i) => {
      const u = st.usage ?? {};
      console.log(`  step ${i + 1}: in ${(u.hit ?? 0) + (u.miss ?? 0)} (cached ${u.hit ?? 0}) out ${u.out ?? 0} ${st.finish ?? ""}${st.interrupted ? " INTERRUPTED" : ""}${st.error ? " ERROR " + st.error : ""}`);
      for (const c of st.output?.tool_calls ?? []) {
        let a = {};
        try { a = JSON.parse(c.arguments); } catch {}
        const res = results.get(c.id) ?? "";
        const bad = /^Error|errors when it runs|Problem:|Not finished/.test(res);
        const tiny = c.name === "write_file" && String(a.content ?? "").length < 200 ? `  ⚠ content ${JSON.stringify(String(a.content ?? "").slice(0, 60))}` : "";
        console.log(`      ${c.name}${c.name === "point" ? `[${a.effect} ${a.selector ?? JSON.stringify(a.region)}${a.final ? " final" : ""}]` : `(${a.path ?? ""})`}${tiny}${bad ? "  ✗ " + res.slice(0, 120) : ""}`);
      }
    });
  }
})();
