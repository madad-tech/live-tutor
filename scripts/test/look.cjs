// Does the second look (public/look.js) work inside the app, and does the tutor go on explaining when a part it
// added has flaws (late)? The tutor and the repairs are canned here, so no AI is called and nothing is paid. Needs
// the dev server running, in any mode.
//   node scripts/test/look.cjs [--port 3200] [--device "iPhone 13"] [--only stages,harm]
// Prints one line per case; exit code 1 when something fails.
const { chromium, devices } = require("playwright");
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const base = `http://localhost:${opt("--port", "3200")}`, DEVICE = opt("--device", null), only = opt("--only", "").split(",").filter(Boolean);

// ---- the canned tutor: a page in two stages, with a wrong name in each ----
const PAGE = `<!DOCTYPE html>
<html><head><style>html,body{margin:0;height:100%;background:#fdfaf3;font-family:system-ui}h1{position:absolute;left:20px;top:10px;margin:0;font-size:32px}svg{position:absolute;left:20px;top:80px}</style></head><body>
<h1>Day and night</h1>
<svg id="drawing" width="560" height="460" viewBox="0 0 560 460">
<circle id="sun" cx="110" cy="230" r="50" fill="#ff5599"/><text id="sun-name" x="80" y="320" font-size="26">Moon</text>
<g id="rays" stroke="#d9a21b" stroke-width="5">${[80, 130, 180, 230, 280, 330, 380].map((y) => `<line x1="190" y1="${y}" x2="290" y2="${y}"/>`).join("")}</g>
<circle id="earth" cx="410" cy="230" r="80" fill="#3b82c4"/><text id="earth-name" x="375" y="350" font-size="26">Earth</text>
<g id="stage-2"></g>
<g class="drop" style="animation-duration="1.25s;animation-delay:.55s"></g>
</svg></body></html>`; // the last <g> has a typing mistake seen in a real page: no picture of the page could be taken
const call = (id, name, a) => ({ id, name, args: a });
const point = (id, say, selector, final) => call(id, "point", { path: "day.html", say, selector, effect: "glow", ...(final ? { final: true } : {}) });
const LESSON = [
  { text: "Good question, let me draw it.", calls: [call("w", "write_file", { path: "day.html", content: PAGE }), point("p1", "This is where the light comes from.", "#sun"), point("p2", "The rays travel straight to the Earth.", "#rays")] },
  { calls: [call("e", "edit_file", { path: "day.html", old_string: '<g id="stage-2"></g>', new_string: '<g id="stage-2"><path id="shade" d="M410 150 A80 80 0 0 1 410 310 Z" fill="#12263f"/><text id="shade-name" x="428" y="60" font-size="26">sunny side</text></g>' }), point("p3", "One half of the Earth has no light: it is night there.", "#shade"), point("p4", "And the Earth turns, so everyone gets a night.", "#earth", true)] },
];
// A box for the second stage with too much text in it, a little less each time.
const words = (n) => "The Earth turns once a day, so day and night take turns for everyone who lives on it. ".repeat(5).split(" ").slice(0, n).join(" ") + ".";
const shorten = (id, from, to) => ({ calls: [call(id, "edit_file", { path: "day.html", old_string: words(from), new_string: words(to) })] });
const sse = (o) => `data: ${JSON.stringify(o)}\n\n`;
const stream = ({ text, calls = [] }) => (text ? sse({ choices: [{ index: 0, delta: { role: "assistant", content: text } }] }) : "") +
  calls.map((c, index) => sse({ choices: [{ index: 0, delta: { tool_calls: [{ index, id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } }] } }] })).join("") +
  sse({ choices: [{ index: 0, delta: {}, finish_reason: calls.length ? "tool_calls" : "stop" }] }) + sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }) + "data: [DONE]\n\n";

// ---- the canned second look ----
const NAMES = [{ old: ">Moon</text>", new: ">Sun</text>" }, { old: ">sunny side</text>", new: ">night side</text>" }];
const YELLOW = [{ old: "#ff5599", new: "#f2c94c" }];
const none = { problems: [], edits: [], spoken: [] };
const WEEK = { said: "the Earth turns once a week", true: "it turns once a day" };
const CASES = {
  // The page is put right while the voice is still on its first stage: that stage is repaired on the board too.
  // (Slow speech: a sentence that has begun keeps its picture, and a busy machine needs longer for the repair.)
  stages: { voice: 6000, look: (body, n) => (n > 2 ? none : body.focus === "facts" ? { ...none, problems: ["the names"], edits: NAMES } : { ...none, problems: ["the colour"], edits: YELLOW }),
    check: (r) => [
      [r.chats === 2, `2 requests to the tutor (${r.chats})`], [r.looks.length === 4, `2 rounds of 2 looks (${r.looks.length})`],
      [r.looks.every((b) => b.html && b.image?.startsWith("data:image/jpeg") && b.question && b.said.includes("night there")), "each look gets the code, the picture, the question and the words"],
      [r.board.some((b) => /no light/.test(b.say) === false && b.text.includes("Sun") && !b.text.includes("night side")), "the first stage is repaired on the board while the voice is there"],
      [r.board.at(-1)?.text.includes("Sun") && r.board.at(-1).text.includes("night side"), "the last page on the board is the repaired one"],
      [r.file.includes("#f2c94c") && !r.file.includes("Moon") && r.saved.includes("night side") && !r.saved.includes("sunny side"), "the saved lesson has the repaired page"],
    ] },
  // Repairs that must never get through.
  harm: { look: (body) => (body.focus === "facts" ? { ...none, problems: ["too busy"], edits: [{ old: '<g id="rays"', new: '<g id="rays" style="display:none"' }] } : none),
    check: (r) => [[r.file.includes('<g id="rays" stroke'), "a repair that hides a part of the drawing is refused"], [/gone/.test(r.why), `and says why (${r.why})`]] },
  error: { look: (body) => (body.focus === "looks" ? { ...none, problems: ["x"], edits: [{ old: "</svg>", new: "</svg><script>nope()</script>" }] } : none),
    check: (r) => [[!r.file.includes("nope"), "a repair with a script error is refused"], [/error/.test(r.why), `and says why (${r.why.slice(0, 60)})`]] },
  // A colour that is the shape itself (same id as its gradient): the browser paints nothing.
  colour: { look: (body) => (body.focus === "looks" ? { ...none, problems: ["x"], edits: [{ old: 'fill="#ff5599"', new: 'fill="url(#sun)"' }] } : none),
    check: (r) => [[r.file.includes("#ff5599"), "a repair that leaves a shape without its colour is refused"], [/colour of a shape/.test(r.why), `and says why (${r.why})`]] },
  // One look's repair breaks the page: the other's are kept.
  half: { look: (body, n) => (n > 2 ? none : body.focus === "facts" ? { ...none, problems: ["the names"], edits: NAMES } : { ...none, problems: ["x"], edits: [{ old: "</svg>", new: "</svg><script>nope()</script>" }] }),
    check: (r) => [
      [r.file.includes(">Sun<") && r.file.includes("night side") && !r.file.includes("nope"), "a bad repair doesn't cost the other look's good ones"], [/error/.test(r.why), "and says why"],
      [r.board.at(-1)?.text.includes("Sun") && r.board.at(-1).text.includes("night side"), "the board shows them"], [r.looks.length === 4, `and a second round follows (${r.looks.length})`],
    ] },
  // Something said aloud was wrong: one note, one correction.
  spoken: { look: (body) => (body.focus === "facts" ? { ...none, spoken: [{ said: "good question", true: "it is a common one", kind: "loose" }, { ...WEEK, kind: "false" }] } : none), then: { calls: [point("p5", "One correction: the Earth turns once a day.", "#earth", true)] },
    check: (r) => [[r.chats === 3, `one more request to the tutor (${r.chats})`], [/once a week.*it turns once a day/.test(r.notes) && !/common one/.test(r.notes), "with what was wrong, and only that"], [r.said.some((s) => /One correction/.test(s)), "the correction is said aloud"], [r.looks.length === 2, `and nothing is looked at again (${r.looks.length})`]] },
  // Only loosely worded, already corrected, about the picture, or false in one round and not in the next: the tutor isn't asked to correct it.
  nitpick: { look: (body, n) => (body.focus !== "facts" ? none : n <= 2 ? { ...none, edits: NAMES, spoken: ["corrected", "drawing", "false"].map((kind) => ({ ...WEEK, kind })) } : { ...none, spoken: [{ ...WEEK, kind: "loose" }] }),
    check: (r) => [[r.looks.length === 4, `2 rounds (${r.looks.length})`], [r.chats === 2, `no request to the tutor (${r.chats})`], [!r.said.some((s) => /correction/i.test(s)), "nothing is corrected aloud"]] },
  // Called false in both rounds.
  agreed: { look: (body, n) => (body.focus !== "facts" ? none : { ...none, edits: n <= 2 ? NAMES : [], spoken: [{ ...WEEK, kind: "false" }] }), then: { calls: [point("p5", "One correction: the Earth turns once a day.", "#earth", true)] },
    check: (r) => [[r.chats === 3, `one request to the tutor (${r.chats})`], [r.said.filter((s) => /One correction/.test(s)).length === 1, "one correction aloud"]] },
  // A part added after the first explanation has a flaw that isn't gone after two tries: the tutor is asked to explain
  // it all the same, and isn't told about the flaw a third time, although its size is another one each time.
  late: { look: () => none, lesson: [LESSON[0],
      { calls: [call("e", "edit_file", { path: "day.html", old_string: "</body>", new_string: `<div id="turn" style="position:absolute;left:20px;top:556px;width:540px;height:64px;overflow:hidden;font-size:24px;line-height:1.3">${words(48)}</div></body>` })] },
      shorten("f1", 48, 43), shorten("f2", 43, 39), { calls: [point("p3", "And the Earth turns, so everyone gets a night.", "#turn", true)] }],
    check: (r) => [
      [/of its size/.test(r.last[2]) && /heard nothing yet about the part you just added/.test(r.last[2]), "a new part with a flaw: explain it together with the fix"],
      [/of its size/.test(r.last[3]) && /has heard nothing for a while/.test(r.last[3]), "after two silent requests: explain it now"],
      [/Edited/.test(r.last[4]) && !/of its size/.test(r.last[4]), "the flaw isn't reported a third time"], [r.said.some((s) => /gets a night/.test(s)), "the part is explained"],
    ] },
  // The added part has a script error: it is put right first, then explained.
  broken: { look: () => none, lesson: [LESSON[0],
      { calls: [call("e", "edit_file", { path: "day.html", old_string: "</body>", new_string: `<script>/* ${"the night side ".repeat(20)}*/ nope();</script></body>` })] },
      { calls: [call("f1", "edit_file", { path: "day.html", old_string: "nope();", new_string: "nope(1);" })] },
      { calls: [call("f2", "edit_file", { path: "day.html", old_string: "nope(1);", new_string: "" }), point("p3", "And the Earth turns, so everyone gets a night.", "#earth", true)] }],
    check: (r) => [
      [/The page has errors/.test(r.last[2]) && /heard nothing yet about the part you just added/.test(r.last[2]), "a new part with a script error: explain it together with the fix"],
      [/The page has errors/.test(r.last[3]) && !/has heard nothing for a while/.test(r.last[3]), "it isn't told to stop fixing"],
      [!r.file.includes("nope") && r.said.some((s) => /gets a night/.test(s)), "the part is put right and explained"],
    ] },
  // The provider refuses (no credit left): the reply just ends.
  refused: { look: () => null, check: (r) => [[r.chats === 2 && r.file.includes("Moon"), "the reply ends with the page as it is"], [!/fail|error/i.test(r.chat), "and the user sees no error"]] },
  // The user speaks while the look is running.
  interrupt: { wait: 2500, look: (body) => ({ ...none, edits: body.focus === "facts" ? NAMES : YELLOW }), say: "What about summer?", then: { text: "Summer is another story." },
    check: (r) => [[r.file.includes("Moon"), "the late repairs of an interrupted reply are not used"], [r.said.some((s) => /another story/.test(s)), "the new answer is said"]] },
};

// Speech that takes its time but makes no sound (as in scripts/bench/run.cjs).
function pretendVoice(ms) {
  if (window !== window.top) return;
  let now = null; window.heard = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.rate = 1; this.pitch = 1; } };
  const end = () => { const u = now; now = null; if (u) { clearTimeout(u.timer); u.onend?.({}); } };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak(u) { now = u; window.heard.push(u.text); setTimeout(() => u.onstart?.({}), 40); u.timer = setTimeout(end, ms); }, cancel: end, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {} } });
}

(async () => {
  const browser = await chromium.launch();
  const cases = Object.entries(CASES).filter(([k]) => !only.length || only.includes(k));
  let failed = 0;
  const run = async ([name, c]) => {
    const p = await (await browser.newContext(DEVICE ? devices[DEVICE] : { viewport: { width: 1400, height: 800 } })).newPage();
    const r = { chats: 0, looks: [], board: [], notes: "", last: [], errors: [] };
    p.on("pageerror", (e) => /nope/.test(e.message) || r.errors.push(e.message)); // "nope": the error planted in a repair, seen while it is tried out
    await p.addInitScript(pretendVoice, c.voice ?? 3500);
    for (const off of ["choreo", "memory"]) await p.route(`**/api/${off}`, (x) => x.fulfill({ status: 503, body: "off" }));
    await p.route("**/api/chat", (x) => {
      const n = r.chats++, last = x.request().postDataJSON().messages.at(-1);
      r.last[n] = JSON.stringify(last.content);
      if (n >= 2) r.notes += r.last[n];
      return x.fulfill({ status: 200, contentType: "text/event-stream", body: stream((c.lesson ?? LESSON)[n] ?? c.then ?? { text: "Done." }) });
    });
    await p.route("**/api/review", async (x) => {
      const body = x.request().postDataJSON();
      r.looks.push(body);
      const n = r.looks.length;
      await new Promise((ok) => setTimeout(ok, c.wait ?? 800));
      const answer = c.look(body, n);
      await x.fulfill(answer ? { json: { cost: 0, ms: 1, ...answer } } : { status: 502, json: { error: "the second look failed" } }).catch(() => {}); // interrupted
    });
    await p.request.post(`${base}/api/login`, { data: { dev: `look-${name}-${Math.random().toString(36).slice(2, 8)}@localhost` } });
    await p.goto(`${base}/app`);
    await p.evaluate(() => { const v = document.getElementById("voice"), on = document.getElementById("voiceOut"); v.value = "browser"; v.dispatchEvent(new Event("change")); on.checked = true; on.dispatchEvent(new Event("change")); });
    await p.fill("#text", "Why is it dark at night?");
    await p.press("#text", "Enter");
    const t0 = Date.now();
    let asked = false, done = 0;
    while (Date.now() - t0 < 45000 && done < 12) { // until everything is said and the board has settled
      await p.waitForTimeout(150);
      const s = await p.evaluate(() => ({ say: window.heard.at(-1) ?? "", n: window.ltTrace.filter((e) => e.ev === "done").length, busy: document.getElementById("status")?.textContent ?? "" }));
      const el = await p.$("iframe.show"), f = await el?.contentFrame();
      const text = await f?.evaluate(() => document.body?.innerText + " " + [...document.querySelectorAll("text")].map((t) => t.textContent).join(" ")).catch(() => null);
      if (text && !(r.board.at(-1)?.text === text && r.board.at(-1).say === s.say)) r.board.push({ say: s.say, text });
      if (c.say && !asked && r.looks.length) { asked = true; await p.fill("#text", c.say); await p.press("#text", "Enter"); }
      done = s.n >= 1 && /ready|listening/i.test(s.busy) && (!c.say || asked) ? done + 1 : 0;
    }
    Object.assign(r, await p.evaluate(async () => {
      const m = await import("/papers.js"), key = Object.keys(localStorage).find((k) => k.startsWith("lt-lesson:"));
      return { file: m.getFile("day.html") ?? "", saved: JSON.stringify(JSON.parse(localStorage.getItem(key) || "{}").papers ?? localStorage.getItem(key) ?? ""), said: window.heard, chat: [...document.querySelectorAll(".msg")].map((e) => e.textContent).join(" "),
        why: window.ltTrace.filter((e) => e.ev === "look").flatMap((e) => e.rounds.map((x) => x.why ?? "")).join(" ") };
    }));
    const results = [...c.check(r), [!r.errors.length, `no page errors ${r.errors.join(" | ").slice(0, 200)}`]];
    failed += results.filter(([ok]) => !ok).length;
    console.log(`${results.every(([ok]) => ok) ? "✓" : "✗"} ${name}: ${results.map(([ok, what]) => (ok ? "" : "FAILED ") + what).join("; ")}`);
    await p.context().close();
  };
  await Promise.all([1, 2, 3].map(async () => { while (cases.length) await run(cases.shift()); })); // more at once are too slow for the voice
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
