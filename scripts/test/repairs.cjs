// What the app puts right by itself: mistakes in the tutor's pages that hide or shrink a drawing (lt-draw.js,
// papers.js), and a part added to a page that would never be explained (app.js). The pages, the tutor and the second
// look are canned here, so no AI is called and nothing is paid. Needs the dev server running, in any mode.
//   node scripts/test/repairs.cjs [--port 3200] [--only timeline,late]
// Prints one line per case; exit code 1 when something fails.
const { chromium } = require("playwright");
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const base = `http://localhost:${opt("--port", "3200")}`, only = opt("--only", "").split(",").filter(Boolean);
const words = (n) => "The Earth turns once a day, so day and night take turns for everyone who lives on it. ".repeat(9).split(" ").slice(0, n).join(" ") + ".";
const html = (body, css = "") => `<!DOCTYPE html>\n<html><head><style>html,body{margin:0;height:100%;background:#fdfaf3;font-family:system-ui}${css}</style></head><body>${body}</body></html>`;

// ---- pages: shown as on the board, then measured (in the page: box(selector), contrast(colour, colour)) ----
const SVG = '<svg id="drawing" style="position:absolute;left:20px;top:20px" width="600" height="600" viewBox="0 0 600 600">';
const PAGES = {
  // Too much text beside a drawing: only the text gets smaller, not the whole page with its drawing.
  column: { page: html(`${SVG}<circle id="sun" cx="300" cy="300" r="200" fill="#f2c94c"/></svg><div id="text" style="position:absolute;left:660px;top:20px;width:300px;font-size:24px;line-height:1.4">${words(112)}</div>`),
    look: () => ({ sun: box("#sun").width, size: parseFloat(getComputedStyle(document.getElementById("text")).fontSize), end: box("#text").bottom }),
    check: (r) => [[r.sun > 398, `the drawing keeps its size (${Math.round(r.sun)} of 400 px)`], [r.size < 24 && r.size >= 19 && r.end <= 650, `the text fits (${r.size} px)`]] },
  timeline: { page: html('<div id="line" style="position:absolute;left:30px;top:100px;width:940px;height:520px"></div><script>LT.timeline("#line",[["1914","War begins"],["1916","The Somme"],["1917","The US joins"],["1918","Armistice"]].map(function(e){return{when:e[0],title:e[1],text:"a few words here"}}))</script>'),
    look: () => ({ size: parseFloat(getComputedStyle(document.querySelector(".lt-timeline")).fontSize), out: [...document.querySelectorAll(".lt-event-card")].filter((c) => c.scrollWidth > c.clientWidth + 1 || c.getBoundingClientRect().bottom > 622).length }),
    check: (r) => [[r.size >= 22, `the text uses the room (${r.size} px)`], [!r.out, "every card fits"]] },
  // Names, a halo and a grid on a dark page.
  dark: { page: html(`${SVG}<rect width="600" height="600" fill="#0b1026"/><circle id="star" cx="300" cy="120" r="20" fill="#fff"/></svg><script>LT.label("#star","Sirius",{id:"name",color:"#1d3557"});LT.axes("#drawing",{x:[0,4],y:[0,4],box:{x:60,y:200,w:400,h:300}})</script>`),
    look: () => ({ name: contrast(getComputedStyle(document.getElementById("name")).fill, "#0b1026"), halo: contrast(getComputedStyle(document.getElementById("name")).stroke, "#0b1026"), axis: contrast(getComputedStyle(document.getElementById("x-axis")).stroke, "#0b1026") }),
    check: (r) => [[r.name >= 3, `the name can be read (${r.name.toFixed(1)}:1)`], [r.halo < 1.3, "without a white halo"], [r.axis >= 2.5, "and so can the axes"]] },
  // Shapes put into a <div>, and a part whose place is lost to its animation.
  lost: { page: html(`${SVG}<rect x="10" y="10" width="580" height="580" fill="#dbeafe"/></svg><div id="stage-2"></div><script>document.getElementById("stage-2").innerHTML='<circle id="moon" cx="300" cy="200" r="40" fill="#888"/>'</script>`),
    look: () => ({ w: box("#moon").width }), check: (r) => [[Math.round(r.w) === 80, `shapes outside the drawing are shown in it (${r.w} px)`]] },
  place: { page: html(`${SVG}<g id="whale" transform="translate(300 200)"><rect width="80" height="40" fill="#457b9d"/></g></svg>`, "@keyframes bob{50%{transform:translateY(8px)}}#whale{animation:bob 2s infinite}"),
    look: () => ({ x: box("#whale").left }), check: (r) => [[Math.abs(r.x - 320) < 2, `an animated part stays in its place (x ${Math.round(r.x)})`]] },
  tangent: { page: html(`${SVG}</svg><script>var f=function(x){return Math.exp(x)},a=LT.axes("#drawing",{x:[0,4],y:[0,60],box:{x:60,y:60,w:480,h:480}});a.plot(f);a.tangent(f,3.5,{id:"slope"})</script>`),
    look: () => ({ l: document.getElementById("slope").getTotalLength() }), check: (r) => [[r.l > 200, `a steep tangent is as long as a flat one (${Math.round(r.l)} px)`]] },
  // A name for a part that isn't there, a broken number, and a typing mistake in a tag.
  missing: { page: html(`${SVG}<circle id="sun" cx="300" cy="300" r="99" fill="#f2c94c"/></svg><script>LT.label("#nope","lost name",{id:"name"});LT.label("#sun","Sun",{id:"sun-name"})</script>`),
    look: () => ({ hidden: getComputedStyle(document.getElementById("name")).visibility === "hidden", next: !!document.getElementById("sun-name") }),
    check: (r) => [[r.hidden && r.next, "a name without its part is hidden, and the script goes on"], [/nothing on the page matches "#nope"/.test(r.problems), "the tutor is told"]] },
  number: { page: html(`${SVG}<circle id="sun" cx="300" cy="300" r="99" fill="#f2c94c"/></svg><script>document.getElementById("sun").setAttribute("r",0/0)</script>`),
    look: () => ({}), check: (r) => [[/doesn't show: its r is "NaN"/.test(r.problems), "a shape with a broken number is reported"]] },
  picture: { page: html(`${SVG}<circle cx="300" cy="300" r="99" fill="#f2c94c" style="animation-duration="1.25s;animation-delay:.55s"/></svg>`),
    look: () => ({}), check: (r) => [[r.picture.startsWith("data:image/jpeg"), `a picture can be taken in spite of a typing mistake ${r.picture.slice(0, 60)}`]] },
};

// ---- lessons: a canned tutor ----
const DAY = html(`<h1 style="position:absolute;left:20px;top:10px;margin:0;font-size:32px">Day and night</h1><svg id="drawing" style="position:absolute;left:20px;top:80px" width="560" height="460" viewBox="0 0 560 460">
<circle id="sun" cx="110" cy="230" r="50" fill="#f2c94c"/><circle id="earth" cx="410" cy="230" r="80" fill="#3b82c4"/></svg>`);
const call = (id, name, a) => ({ id, name, args: a }), edit = (id, from, to) => call(id, "edit_file", { path: "day.html", old_string: from, new_string: to });
const point = (id, say, selector, final) => call(id, "point", { path: "day.html", say, selector, effect: "glow", ...(final ? { final: true } : {}) });
const START = { text: "Good question, let me draw it.", calls: [call("w", "write_file", { path: "day.html", content: DAY }), point("p1", "This is where the light comes from.", "#sun")] };
const END = point("p2", "And the Earth turns, so everyone gets a night.", "#earth", true);
// A box at the bottom with too much text in it.
const box = (n) => `<div id="turn" style="position:absolute;left:20px;top:556px;width:540px;height:64px;overflow:hidden;font-size:24px;line-height:1.3">${words(n)}</div>`;
const EXPLAIN = /heard nothing yet about the part you just added/, SILENT = /has heard nothing for a while/;
const LESSONS = {
  // A new part with a flaw that isn't gone after two tries: the tutor is asked to explain it all the same, and isn't
  // told about the flaw a third time, although its size is another one each time.
  late: { steps: [START, { calls: [edit("e", "</body>", box(48) + "</body>")] }, { calls: [edit("f1", words(48), words(43))] }, { calls: [edit("f2", words(43), words(39))] }, { calls: [END] }],
    check: (r) => [[/of its size/.test(r.last[2]) && EXPLAIN.test(r.last[2]), "a new part with a flaw: explain it together with the fix"], [/of its size/.test(r.last[3]) && SILENT.test(r.last[3]), "after two silent requests: explain it now"],
      [/Edited/.test(r.last[4]) && !/of its size/.test(r.last[4]), "the flaw isn't reported a third time"], [r.said.some((s) => /gets a night/.test(s)), "the part is explained"]] },
  // A new part with a script error: put right first, then explained.
  broken: { steps: [START, { calls: [edit("e", "</body>", `<script>/* ${"the night side ".repeat(20)}*/ nope();</script></body>`)] }, { calls: [edit("f1", "nope();", "nope(1);")] }, { calls: [edit("f2", "nope(1);", ""), END] }],
    check: (r) => [[/The page has errors/.test(r.last[2]) && EXPLAIN.test(r.last[2]), "a new part with a script error: explain it together with the fix"], [/The page has errors/.test(r.last[3]) && !SILENT.test(r.last[3]), "it isn't told to stop fixing"],
      [!r.file.includes("nope") && r.said.some((s) => /gets a night/.test(s)), "the part is put right and explained"]] },
  // What the tutor repairs after the second look was explained already, also when it writes the whole page again.
  looked: { steps: [START, { calls: [END] }, { calls: [call("w2", "write_file", { path: "day.html", content: DAY.replace("#f2c94c", "#e0a800").replace("</body>", box(48) + "</body>") })] }, { calls: [edit("f1", words(48), "The Earth turns once a day.")] }],
    review: (n) => (n === 1 ? [{ kind: "wrong", part: "the Sun", problem: "it is too pale", fix: "" }] : []),
    check: (r) => [[/a second look at day.html/.test(r.last[2]), "the tutor gets what the second look found"], [/fix it quietly/.test(r.last[3]) && !EXPLAIN.test(r.last[3]) && !SILENT.test(r.last[3]), "it is told to fix it quietly, not to explain again"],
      [r.file.includes("#e0a800") && r.file.includes(">The Earth turns once a day.<"), "the page is repaired"], [r.said.length === 3 && r.last.length === 4, `nothing more is said (${r.said.length} sentences, ${r.last.length} requests)`]] },
};

const sse = (o) => `data: ${JSON.stringify(o)}\n\n`;
const stream = ({ text, calls = [] }) => (text ? sse({ choices: [{ index: 0, delta: { role: "assistant", content: text } }] }) : "") +
  calls.map((c, index) => sse({ choices: [{ index: 0, delta: { tool_calls: [{ index, id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } }] } }] })).join("") +
  sse({ choices: [{ index: 0, delta: {}, finish_reason: calls.length ? "tool_calls" : "stop" }] }) + sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }) + "data: [DONE]\n\n";
// Speech that takes its time but makes no sound.
function pretendVoice(ms) {
  if (window !== window.top) return;
  let now = null; window.heard = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.rate = 1; this.pitch = 1; } };
  const end = () => { const u = now; now = null; if (u) { clearTimeout(u.timer); u.onend?.({}); } };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak(u) { now = u; window.heard.push(u.text); setTimeout(() => u.onstart?.({}), 40); u.timer = setTimeout(end, ms); }, cancel: end, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {} } });
}

async function open(browser, name) {
  const p = await (await browser.newContext({ viewport: { width: 1400, height: 800 } })).newPage();
  for (const paid of ["chat", "review", "choreo", "memory", "tts"]) await p.route(`**/api/${paid}`, (x) => x.fulfill({ status: 503, body: "off" }));
  await p.request.post(`${base}/api/login`, { data: { dev: `repairs-${name}-${Math.random().toString(36).slice(2, 8)}@localhost` } });
  return p;
}

async function page(browser, name, c) {
  const p = await open(browser, name), size = { w: 1000, h: 650 };
  await p.goto(`${base}/app`);
  const r = await p.evaluate(async ([content, size]) => {
    const m = await import("/papers.js");
    m.putPaper("page.html", content, size);
    return { doc: m.paperDoc(content, { size }), problems: await m.checkPaper("page.html"), picture: await m.paperPicture("page.html").catch((e) => `(${e.message})`) };
  }, [c.page, size]);
  const s = await p.context().newPage(), errors = [];
  s.on("pageerror", (e) => errors.push(e.message));
  await s.setViewportSize({ width: size.w, height: size.h });
  await s.setContent(r.doc);
  await s.waitForTimeout(2200); // the page is fitted again after 1.5 s
  await s.evaluate(() => {
    const lum = (c) => { const x = document.createElement("canvas").getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0); };
    window.box = (q) => document.querySelector(q).getBoundingClientRect();
    window.contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  });
  Object.assign(r, await s.evaluate(c.look));
  await p.context().close();
  return [...c.check(r), [!errors.length, `no page errors ${errors.join(" | ").slice(0, 200)}`]];
}

async function lesson(browser, name, c) {
  const p = await open(browser, name), r = { last: [], looks: 0 }, errors = [];
  p.on("pageerror", (e) => /nope/.test(e.message) || errors.push(e.message)); // "nope": the error planted in a part
  await p.addInitScript(pretendVoice, 3000);
  await p.route("**/api/chat", (x) => { r.last.push(JSON.stringify(x.request().postDataJSON().messages.at(-1).content)); return x.fulfill({ status: 200, contentType: "text/event-stream", body: stream(c.steps[r.last.length - 1] ?? { text: "Done." }) }); });
  await p.route("**/api/review", (x) => x.fulfill({ json: { cost: 0, ms: 1, problems: c.review?.(++r.looks) ?? [], edits: [], spoken: [] } }));
  await p.goto(`${base}/app`);
  await p.evaluate(() => { const v = document.getElementById("voice"), on = document.getElementById("voiceOut"); v.value = "browser"; v.dispatchEvent(new Event("change")); on.checked = true; on.dispatchEvent(new Event("change")); });
  await p.fill("#text", "Why is it dark at night?");
  await p.press("#text", "Enter");
  await p.waitForFunction(() => window.ltTrace.some((e) => e.ev === "done") && /ready|listening/i.test(document.getElementById("status")?.textContent ?? ""), null, { timeout: 60000, polling: 500 });
  await p.waitForTimeout(1000);
  Object.assign(r, await p.evaluate(async () => ({ file: (await import("/papers.js")).getFile("day.html") ?? "", said: window.heard })));
  await p.context().close();
  return [...c.check(r), [!errors.length, `no page errors ${errors.join(" | ").slice(0, 200)}`]];
}

(async () => {
  const browser = await chromium.launch(), jobs = [...Object.entries(LESSONS).map((j) => [lesson, ...j]), ...Object.entries(PAGES).map((j) => [page, ...j])].filter(([, name]) => !only.length || only.includes(name));
  let failed = 0;
  await Promise.all([1, 2, 3].map(async () => {
    while (jobs.length) {
      const [run, name, c] = jobs.shift(), results = await run(browser, name, c).catch((e) => [[false, e.message.split("\n")[0]]]);
      failed += results.filter(([ok]) => !ok).length;
      console.log(`${results.every(([ok]) => ok) ? "✓" : "✗"} ${name}: ${results.map(([ok, what]) => (ok ? "" : "FAILED ") + what.trim()).join("; ")}`);
    }
  }));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
