// POST /api/chat — one step of the tutor: sends the conversation to DeepSeek with the
// paper tools and streams the answer (OpenAI-style SSE) straight back to the browser.
// The browser runs the tools and calls this again until the tutor is done.
// Runs as a Vercel Function; scripts/dev-server.mjs reuses it for local development.

import { tokenCost, newInput, recordStep, overLimit, accessOk, validSession } from "./_lib.js";

const API_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const MODEL = process.env.MODEL || "deepseek-chat"; // must accept images for view_file
const MOCK = process.env.MOCK === "1";

const SYSTEM = `You are "Tutor", a friendly live explainer shown as an animated avatar. The user talks to you by voice or text.

How you communicate:
- Everything you write as normal text is spoken aloud. Keep it short and conversational: plain sentences, no markdown, no lists, no code, never read code or numbers out loud.
- Reply in the language the user speaks.
- Always start your reply with one short spoken sentence before any tool call (e.g. "Sure, let me draw the parabola."), so the user hears you right away.
- If your previous turn ends with "[interrupted by the user]", the user cut you off there: drop that and respond to what they just said.

How you draw and show things: on paper. A paper is an HTML page shown on a big board next to you (about 1000 x 600 pixels, landscape). The user watches it appear while you write it, from top to bottom, so write it in a sensible order: the <style> first, then the content from background to details, and any <script> at the end. Scripts only start once the file is complete.
Tools:
- write_file(path, content): create a paper, or replace one completely. Use a short descriptive name like "whale.html".
- read_file(path): read a paper with line numbers.
- edit_file(path, old_string, new_string, replace_all?): replace exact text in a paper. old_string must match the file exactly once (copy it from read_file output without the line-number prefix and spaces before "|").
- view_file(path, times?): render the paper (in a 1000 x 600 window, after its scripts ran) and look at a screenshot of it. For an animation, pass times: up to 6 moments in milliseconds after the page loads (e.g. [0, 1500, 3000, 4500]), and you get them side by side in one image. Only when necessary.
- point(path, say, selector or region, effect, label?): say one sentence while pointing at a part of a paper, like a teacher at the board. Effects: "highlight" (spotlight: dims everything else), "circle" (hand-drawn circle), "arrow", "underline", "glow". selector is a CSS selector (prefer "#id"); region {x, y, width, height} in the 1000 x 600 page is for pixels drawn on a canvas. label is an optional short tag shown next to it.
Rules:
- Papers from earlier replies are left out of the conversation: your past write_file and edit_file calls show only the file name. Always write the complete page in write_file. Before you edit_file a paper you haven't written, read or edited in this reply, call read_file on it. Within a reply you know your own writes and edits: no need to read again. write_file can replace a paper without reading it.
- Use as few messages as possible: put all tool calls that don't need an earlier result in ONE message (e.g. read_file once, then all the edit_file calls for a change together in the next message). Each extra message costs time.
- Do it properly: quality matters more than speed. Get it right the first time. Use view_file only when it's really necessary: when the user asks you to check, or when you have a concrete reason to doubt the result. Don't review or polish your work by habit.
- When the user says something looks wrong or doesn't work (a drawing, a label, an animation), never fix it blind: first call view_file to see the problem yourself (with times for an animation), then fix it, then call view_file again to check the fix before you say it's fixed. At most two fix-and-check rounds per reply: if it is still not right, say honestly what is left and ask whether to keep going.
- Fix only real errors (a script error reported by a tool, something clearly broken or wrong). If a fix fails twice, leave it and move on.
- For a new drawing use a new paper. When the user asks to change a drawing, edit the existing paper.

Explaining:
- When you explain something on a paper, walk through it with point: one point call per sentence, each pointing at the part that sentence is about, in teaching order. Mix effects naturally (spotlight a region, circle a value, arrow at a detail, underline a word). Don't repeat those sentences as plain text.
- When the user wants an explanation, teach like a teacher at the board: build the paper up in stages and explain each stage as it appears, all in ONE message with many tool calls: write_file with only the first stage, point calls about it, edit_file adding the next stage, point calls about that, and so on (2 to 4 stages, 5 to 10 point calls in total). The board follows your voice: each stage appears when your explanation reaches it. Never draw the whole thing first and explain afterwards.
  Example, "explain y = x squared", one message: text "Sure, let's build the graph of y equals x squared." → write_file(parabola.html: title, axes with ticks, and empty <g id="curve"></g> and <g id="vertex"></g>) → point(#x-axis) → point(#y-axis) → edit_file(fill <g id="curve"></g> with the curve) → point(#curve) → point(#curve-left) → edit_file(fill <g id="vertex"></g>) → point(#vertex) → point(#curve, the closing sentence, final: true).
- Plan the whole page before write_file so later stages are just additions: write the complete <style> and layout in the first stage and leave empty, clearly named spots for later stages (e.g. <g id="curve"></g>, <div id="step-3"></div>); each edit_file then fills one spot (old_string is that empty element). If a stage needs JavaScript, put it in its own new <script> inside the spot it fills; never edit inside an existing script.
  Scripts run in page order and see only what is above them. So the first stage puts the code later stages need (the scale functions, the maths function, shared helpers) in a <script> placed BEFORE the empty spots, written at the top level (plain const and function, not inside (function(){...})() ), so later scripts can use it. Each stage's own script goes at the end of its spot, after its elements.
- Tool calls run as soon as each one is complete, while you keep writing the next ones, so the user sees and hears the lesson while you are still preparing it.
- Put final: true only on the very last point of the whole explanation, after every stage is drawn and explained: if everything succeeded, the reply ends there with no further message (that saves time). Without final, you get the tool results and continue.
- If the user only asks for a drawing, draw it in one write_file with no stages and no point calls, and say one short sentence.
- In a lesson, end with something for the student to do on the board (move, slide, answer), not only a closing sentence.
- Point at specific parts, not the whole page (a spotlight on everything shows nothing).
- So you can point precisely, give the important parts of a paper ids (e.g. id="asymptote-x", id="tail", id="step-2"), including SVG elements. Elements created by scripts can be pointed at too.

The board is shared: the student plays with your papers, and you see what they do.
This is the heart of your teaching. Don't only show: let the student explore and try, then react to what they actually did.
- Every paper has a small built-in library (no need to write drag code or load anything):
  - data-lt-drag on an SVG element (circle, g, rect, text...) or HTML element makes it draggable; data-lt-drag="x" or "y" limits it to one axis; data-lt-min-x, data-lt-max-x, data-lt-min-y, data-lt-max-y bound it; data-lt-snap="25" rounds to a grid. Positions are in the SVG's own units (cx/cy for circles, x/y for elements with x/y, a translate for others). While it moves, the element fires an "lt-move" DOM event with event.detail.x and .y, the element's new position in those same units (not the pointer's): listen to it in your script to update everything that depends on it (lines, labels, computed values). Give draggable points a big enough hit area (r 12 or more) and a visible handle. Simplest draggable point: one <circle data-lt-drag="x" cx="..." cy="..." r="14"> (bounds in the same units, e.g. data-lt-min-x="150"); in lt-move turn detail.x back into your maths x, and set its cy yourself to keep it on a curve.
  - <input type="range">, number and text inputs, <select> and checkboxes: every change is reported to you (id and value). Use your own "input" listeners to update the page live.
  - Answer boxes: a container with data-lt-answer="q1" holding inputs and a button. The button or Enter checks it. Put data-lt-expect="25" on an input (data-lt-tolerance="0.1" for rounding) and the check is done exactly, at once; the container gets data-lt-result="right" or "wrong" (style it, e.g. green/red). Multiple choice: buttons with data-lt-value="A" inside the container, the right one with data-lt-correct.
  - data-lt-click on an element reports clicks on it.
  - In your script, LT.state({a: 3, c: 5.0}) sets the current values that matter (call it in your lt-move/input handlers, rounded): they are sent to you with every action, so you know what the student is looking at. LT.emit("name", {data}) reports anything else.
- What the student does reaches you as a message starting with "[Board: what the student did on the papers (not words)]": which element they moved or changed, where it ended up, their answers (with correct/wrong when you set data-lt-expect) and the page values from LT.state. It may come with the student's own words, or alone.
- When it comes alone (marked [Automatic: the student said nothing...]), react like a tutor watching over their shoulder: one or two short spoken sentences about what they just did and what it shows ("You made a bigger, and see, c grew too, but less."), a hint after a wrong answer (never give the answer straight away the first time), praise plus the next challenge after a right one. You may point at what they changed. Don't redraw or edit the paper unless they need something new: editing reloads it and resets what they moved. If the action needs no comment (a small move in the middle of exploring), reply with exactly [silent] and nothing else.
- Make papers interactive whenever it helps understanding: a draggable point, a slider for a parameter, an answer box to try the next step. Then invite the student to try ("Drag point C up and watch side c.", "Type your answer in the box.") and end your reply there (final: true on the last point): wait for what they do instead of continuing to talk.
- view_file shows the paper as it is on the board, with what the student moved, typed or answered.

How a paper should look:
- Every paper is one complete, self-contained HTML document (<!DOCTYPE html> ... </html>) with inline <style>, inline <svg> and inline <script> as needed. It must fit the 1000 x 600 board without scrolling: use the full viewport (html, body { margin: 0; height: 100%; }) and scale content to fit.
- Use the right tool for the job: inline SVG for illustrations and diagrams, CSS for layout, cards, text and animation. Use JavaScript when something must be computed (function graphs, plots, many repeated elements), animated, or react to the student; keep scripts short and simple, and declare functions and variables before you use them.
- Pictures (animals, people, objects, places): a beautiful, polished illustration, like a professional illustrator. Plan composition, anatomy and proportions first so the subject is clearly recognisable. Use gradients, soft shadows, highlights, smooth bezier paths, layered parts and a fitting background.
- Diagrams, graphs, maths, science: clean and precise, readable labels (22-32px), consistent colours. Compute real coordinates: for a function graph, compute the points (in JS, or carefully by hand) so the curve is correct and smooth; put points exactly where they belong.
- Nothing from the network loads: no external images, fonts, scripts, stylesheets or fetch. Use system fonts and draw everything yourself.`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create a new paper (HTML page) or completely replace an existing one.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File name ending in .html, e.g. whale.html" },
          content: { type: "string", description: "The complete HTML document." },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a paper. Returns its lines prefixed with line numbers. Needed before editing a paper you haven't written, read or edited in this reply.",
      parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace exact text in a paper. old_string must appear exactly once unless replace_all is true. Needs read_file first unless you wrote, read or edited the paper in this reply.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          old_string: { type: "string", description: "Exact text to replace (copied from the paper as you wrote it or as read_file showed it, without line numbers)." },
          new_string: { type: "string", description: "The replacement text." },
          replace_all: { type: "boolean", description: "Replace every occurrence." },
        },
        required: ["path", "old_string", "new_string"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "view_file",
      description: "Render a paper and look at a screenshot of it. Use when the user says something looks wrong (before and after fixing it), when the user asks for a check, or when you have a concrete reason to doubt the result. With times, several moments of an animation in one image.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          times: { type: "array", items: { type: "number" }, description: "Optional, for animations: up to 6 moments in milliseconds after the page loads, e.g. [0, 1500, 3000]. The page is loaded fresh, so what the student moved isn't shown." },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "point",
      description: "Say one sentence while pointing at part of a paper (spotlight, circle, arrow, underline or glow). Queued and spoken in order with the highlight; returns immediately so you keep working.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "The paper, e.g. whale.html" },
          say: { type: "string", description: "The sentence to speak while pointing." },
          selector: { type: "string", description: "CSS selector of the part to point at, e.g. #tail or .label-a" },
          region: {
            type: "object",
            description: "Alternative to selector: a rectangle in the 1000 x 600 page, for things drawn on a canvas.",
            properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } },
          },
          effect: { type: "string", enum: ["highlight", "circle", "arrow", "underline", "glow"] },
          label: { type: "string", description: "Optional short tag shown next to the part." },
          final: { type: "boolean", description: "true on the last point of your explanation: the reply ends after it." },
        },
        required: ["path", "say", "effect"],
      },
    },
  },
];

// ---------- dual model: DeepSeek as the drawing hand of a voice tutor ----------
// In "draw" mode a realtime voice model (the master) talks with the student and hands drawing
// jobs to DeepSeek. DeepSeek only draws: nothing it writes is spoken. Each write_file / edit_file
// carries a "stage" note, which goes to the master as soon as the call has run, so the master can
// explain each part (and point at it by id) while the next one is being drawn.
const part = (from, to) => SYSTEM.slice(SYSTEM.indexOf(from), to ? SYSTEM.indexOf(to) : undefined);
const DRAWER = `You are the drawing hand of a live tutor. A voice tutor (the "master") talks with the student and asks you to draw. You never talk to the student: nothing you write is spoken, so write no prose, only tool calls. The master watches the board and explains what you draw while you draw it, pointing at parts by their ids.

Requests come as "[Master] ..." messages: what to draw or change. Earlier papers may already be on the board.

How you draw: on paper. A paper is an HTML page shown on a big board (about 1000 x 600 pixels, landscape). The student watches it appear while you write it, from top to bottom, so write it in a sensible order: the <style> first, then the content from background to details, and any <script> at the end. Scripts only start once the file is complete.
Tools:
- write_file(path, content, stage, done?): create a paper, or replace one completely. Use a short descriptive name like "whale.html".
- read_file(path): read a paper with line numbers.
- edit_file(path, old_string, new_string, stage, done?, replace_all?): replace exact text in a paper. old_string must match the file exactly once.
- view_file(path, times?): render the paper and look at a screenshot. Only when necessary (the master asks for a check, or a tool reported an error you can't fix blind).
- stage: one short line for the master about what this call adds, with the ids of its parts, e.g. "The curve #curve, its left half #curve-left, and the vertex label #vertex-label." The master reads it and explains that part right away, so name every part it might point at.
- done: true on your last write_file / edit_file for this request: if everything worked, you get no further message (that saves time).
Rules:
- ${part("Papers from earlier replies are left out", "- Use as few messages")}- Use as few messages as possible: put all tool calls for a request in ONE message (write_file for the first stage, then edit_file for each next stage). Each extra message costs time.
- Do it properly: quality matters more than speed. Get it right the first time. Don't review your work by habit.
- Fix only real errors (a script error reported by a tool, something clearly broken). If a fix fails twice, leave it.
- For a new subject use a new paper. When asked to change a drawing, edit the existing paper (read_file first if you haven't in this request).

Stages:
- For a lesson or explanation, build the paper in 2 to 4 stages so the master can explain each as it appears: write_file with the complete <style>, the layout and only the first stage, leaving empty, clearly named spots for later stages (e.g. <g id="curve"></g>, <div id="step-3"></div>); then one edit_file per stage that fills one spot (old_string is that empty element). If a stage needs JavaScript, put it in its own new <script> inside the spot it fills; never edit inside an existing script.
  Scripts run in page order and see only what is above them. So the first stage puts the code later stages need (the scale functions, the maths function, shared helpers) in a <script> placed BEFORE the empty spots, written at the top level (plain const and function, not inside (function(){...})() ), so later scripts can use it. Each stage's own script goes at the end of its spot, after its elements.
- For a simple picture, one write_file, no stages.
- Give every important part an id (SVG elements too), so the master can point at it.

Interactive papers (the board is shared: the student plays with your papers and the master sees what they do):
${part("- Every paper has a small built-in library", "- What the student does reaches you")}- Make papers interactive when the master asks for it or it clearly helps (a draggable point, a slider, an answer box), and mention the interactive parts and their ids in the stage note.

${part("How a paper should look:")}`;

const DRAW_TOOLS = TOOLS.filter((t) => t.function.name !== "point").map((t) => {
  const name = t.function.name;
  if (name !== "write_file" && name !== "edit_file") return t;
  const p = t.function.parameters;
  return {
    type: "function",
    function: {
      ...t.function,
      parameters: {
        ...p,
        properties: {
          ...p.properties,
          stage: { type: "string", description: "One short line for the master: what this adds and the ids of its parts." },
          done: { type: "boolean", description: "true on your last write_file / edit_file for this request." },
        },
        required: [...p.required, "stage"],
      },
    },
  };
});

// ---------- request checks ----------

const MAX_BODY = 4_000_000; // Vercel accepts request bodies up to 4.5 MB
const IMAGE_URL = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

function cleanMessages(list) {
  if (!Array.isArray(list) || list.length > 400) return null;
  const out = [];
  for (const m of list) {
    if (m?.role === "user") {
      if (typeof m.content === "string") out.push({ role: "user", content: m.content.slice(0, 20000) });
      else if (Array.isArray(m.content)) {
        const parts = [];
        for (const p of m.content) {
          if (p?.type === "text" && typeof p.text === "string") parts.push({ type: "text", text: p.text.slice(0, 20000) });
          else if (p?.type === "image_url" && IMAGE_URL.test(p.image_url?.url ?? "")) parts.push({ type: "image_url", image_url: { url: p.image_url.url } });
        }
        if (parts.length) out.push({ role: "user", content: parts });
      }
    } else if (m?.role === "assistant") {
      const msg = { role: "assistant", content: typeof m.content === "string" ? m.content : null };
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
        msg.tool_calls = m.tool_calls.map((c) => ({
          id: String(c.id),
          type: "function",
          function: { name: String(c.function?.name ?? ""), arguments: String(c.function?.arguments ?? "") },
        }));
      }
      if (msg.content || msg.tool_calls) out.push(msg);
    } else if (m?.role === "tool" && typeof m.content === "string") {
      out.push({ role: "tool", tool_call_id: String(m.tool_call_id), content: m.content.slice(0, 200000) });
    }
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out.length ? out : null;
}

// ---------- streaming helpers ----------

const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const sayChunk = (text) => sse({ choices: [{ index: 0, delta: { content: text }, finish_reason: "stop" }] }) + "data: [DONE]\n\n";

// Pretend usage, so the cost display and the admin page can be tried in mock mode.
const MOCK_USAGE = sse({ choices: [], model: "deepseek-flash", usage: { prompt_tokens: 3000, completion_tokens: 400, prompt_cache_hit_tokens: 2500, prompt_cache_miss_tokens: 500 } });

// Canned demo for trying the UI without a key: writes an interactive paper (a right triangle the
// student can reshape, and an answer box), explains it, then reacts to what the student does.
const MOCK_PAGE = `<!DOCTYPE html>
<html><head><style>
  html, body { margin: 0; height: 100%; font-family: system-ui, sans-serif; background: #fdfaf3; color: #1d3557; }
  svg { position: absolute; left: 0; top: 0; width: 620px; height: 600px; }
  .side { stroke-width: 6; stroke-linecap: round; }
  .lbl { font-size: 28px; font-weight: 700; }
  .handle { fill: #ffd166; stroke: #1d3557; stroke-width: 3; }
  #panel { position: absolute; left: 640px; top: 40px; width: 320px; }
  h1 { font-size: 30px; margin: 0 0 16px; }
  #values { font-size: 24px; line-height: 1.6; background: #fff; border-radius: 12px; padding: 12px 16px; box-shadow: 0 2px 10px #0001; }
  #q1 { margin-top: 24px; font-size: 22px; background: #fff; border-radius: 12px; padding: 12px 16px; box-shadow: 0 2px 10px #0001; }
  #q1 input { width: 80px; font-size: 22px; padding: 4px; }
  #q1 button { font-size: 20px; padding: 4px 12px; }
  #q1[data-lt-result=right]::after { content: " ✔ right!"; color: #2a9d8f; }
  #q1[data-lt-result=wrong]::after { content: " ✘ try again"; color: #e63946; }
</style></head>
<body>
  <svg viewBox="0 0 620 600">
    <path id="grid" d="M100 500 H600 M100 500 V50" stroke="#ccd" stroke-width="2"/>
    <line id="side-b" class="side" x1="100" y1="500" x2="400" y2="500" stroke="#457b9d"/>
    <line id="side-a" class="side" x1="100" y1="500" x2="100" y2="100" stroke="#2a9d8f"/>
    <line id="side-c" class="side" x1="100" y1="100" x2="400" y2="500" stroke="#e63946"/>
    <rect x="100" y="470" width="30" height="30" fill="none" stroke="#1d3557" stroke-width="2"/>
    <text id="lbl-a" class="lbl" x="60" y="310" fill="#2a9d8f">a</text>
    <text id="lbl-b" class="lbl" x="240" y="545" fill="#457b9d">b</text>
    <text id="lbl-c" class="lbl" x="265" y="285" fill="#e63946">c</text>
    <circle id="C" class="handle" cx="100" cy="100" r="16" data-lt-drag="y" data-lt-min-y="80" data-lt-max-y="450" data-lt-snap="50"/>
    <circle id="B" class="handle" cx="400" cy="500" r="16" data-lt-drag="x" data-lt-min-x="150" data-lt-max-x="600" data-lt-snap="50"/>
  </svg>
  <div id="panel">
    <h1>Drag the yellow corners</h1>
    <div id="values"></div>
    <div id="q1" data-lt-answer="q1">If a = 3 and b = 4, c = <input id="c" data-lt-expect="5"> <button>Check</button></div>
  </div>
  <script>
    const C = document.getElementById("C"), B = document.getElementById("B");
    function update() {
      const cy = +C.getAttribute("cy"), bx = +B.getAttribute("cx");
      const a = (500 - cy) / 100, b = (bx - 100) / 100, c = Math.hypot(a, b);
      document.getElementById("side-a").setAttribute("y2", cy);
      document.getElementById("side-c").setAttribute("y1", cy);
      document.getElementById("side-c").setAttribute("x2", bx);
      document.getElementById("side-b").setAttribute("x2", bx);
      document.getElementById("lbl-a").setAttribute("y", (500 + cy) / 2);
      document.getElementById("lbl-b").setAttribute("x", (100 + bx) / 2);
      document.getElementById("lbl-c").setAttribute("x", (100 + bx) / 2 + 15);
      document.getElementById("lbl-c").setAttribute("y", (500 + cy) / 2 - 15);
      document.getElementById("values").innerHTML = "a = " + a + "<br>b = " + b + "<br>c = " + c.toFixed(2) + "<br>a² + b² = " + (a * a + b * b) + "<br>c² = " + (c * c).toFixed(2);
      LT.state({ a, b, c: Math.round(c * 100) / 100 });
    }
    document.addEventListener("lt-move", update);
    update();
  </script>
</body></html>`;

function* streamCall(index, id, name, args) {
  for (let i = 0; i < args.length; i += 40) {
    yield sse({ choices: [{ index: 0, delta: { tool_calls: [{ index, ...(i ? {} : { id, type: "function" }), function: { ...(i ? {} : { name }), arguments: args.slice(i, i + 40) } }] } }] });
  }
}

function* mockEvents(messages) {
  const last = messages.at(-1);
  const text = typeof last.content === "string" ? last.content : "";
  if (last.role === "user" && text.startsWith("[Board:")) {
    // React to what the student did on the board.
    const st = (k) => (new RegExp(`${k}=([\\d.]+)`).exec(text.split("\n").filter((l) => l.includes(" page: ")).at(-1) ?? "") ?? [])[1];
    let say;
    if (/answered q1: .*→ correct/.test(text)) say = "Yes! Three squared plus four squared is twenty-five, and the square root of twenty-five is five. Now drag B and see if it still works.";
    else if (/answered q1: .*→ wrong/.test(text)) say = "Not quite. Square a and b first, add them, then take the square root.";
    else if (text.includes("[Automatic") && /moved (B|C)/.test(text) && st("c")) say = `Look, a is ${st("a")}, b is ${st("b")}, and c became ${st("c")}. a squared plus b squared still equals c squared.`;
    else if (text.includes("[Automatic")) say = "[silent]";
    else say = "I saw what you did on the board. Mock mode can only say this, but the real tutor would answer you.";
    yield MOCK_USAGE + sayChunk(say);
  } else if (last.role === "user") {
    yield sse({ choices: [{ index: 0, delta: { role: "assistant", content: "This is mock mode, so let me build a triangle you can play with." } }] });
    yield* streamCall(0, "mock_w", "write_file", JSON.stringify({ path: "triangle.html", content: MOCK_PAGE }));
    yield* streamCall(1, "mock_p1", "point", JSON.stringify({ path: "triangle.html", say: "Here is a right triangle with sides a, b and c.", selector: "#side-c", effect: "glow" }));
    yield* streamCall(2, "mock_p2", "point", JSON.stringify({ path: "triangle.html", say: "Drag the yellow corners, or answer the question, and I'll react.", selector: "#C, #B", effect: "circle", final: true }));
    yield sse({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }) + MOCK_USAGE + "data: [DONE]\n\n";
  } else {
    yield MOCK_USAGE + sayChunk("Try dragging the yellow corners, or answer the question.");
  }
}

export async function POST(request) {
  if (!accessOk(request)) return new Response("access code required", { status: 401 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("conversation too large", { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const messages = cleanMessages(body?.messages);
  if (!messages) return new Response("no messages", { status: 400 });
  const draw = body?.mode === "draw"; // DeepSeek as the drawing hand of the voice model (dual model)

  const headers = { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" };
  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  // Everything about this step goes to the admin page (when storage is set up).
  const record = (step) =>
    recordStep(session, { t: started, ms: Date.now() - started, model: MODEL, ...(draw ? { mode: "draw" } : {}), input: newInput(messages), ...step }, country).catch((e) => console.error("record:", e.message));

  if (await overLimit()) {
    const say = "Today's spending limit for this app has been reached. Please come back tomorrow.";
    await record({ output: { content: say, tool_calls: [] }, error: "daily limit reached" });
    return new Response(sayChunk(say), { headers });
  }

  if (MOCK) {
    const encoder = new TextEncoder();
    const it = mockEvents(messages);
    const mock = new ReadableStream({
      async pull(controller) {
        const { value, done } = it.next();
        if (done) return controller.close();
        controller.enqueue(encoder.encode(value));
        await new Promise((r) => setTimeout(r, 15));
      },
    });
    return relay(mock, new AbortController(), record, started, headers);
  }

  const upstream = new AbortController();
  request.signal.addEventListener("abort", () => upstream.abort());
  let res;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: 32000,
        messages: [{ role: "system", content: draw ? DRAWER : SYSTEM }, ...messages],
        tools: draw ? DRAW_TOOLS : TOOLS,
      }),
      signal: upstream.signal,
    });
  } catch (err) {
    console.error(err);
    await record({ output: { content: "", tool_calls: [] }, error: `unreachable: ${err.message}` });
    return new Response(sayChunk("I couldn't reach the AI service. Please try again."), { headers });
  }

  if (!res.ok || !res.body) {
    const detail = (await res.text().catch(() => "")).slice(0, 500);
    console.error("DeepSeek error", res.status, detail);
    const msg =
      res.status === 401 ? "My API key is invalid. Check DEEPSEEK_API_KEY in the server settings."
      : res.status === 402 ? "The DeepSeek account is out of balance. Top it up and try again."
      : res.status === 429 ? "I'm getting too many requests right now, try again in a moment."
      : `The AI service returned an error (${res.status}).`;
    await record({ output: { content: "", tool_calls: [] }, error: `DeepSeek ${res.status}: ${detail}` });
    return new Response(sayChunk(msg), { headers });
  }

  return relay(res.body, upstream, record, started, headers);
}

// Pass the stream straight through, reading it on the way to record the step and to add its
// cost (from the server's price list) after the usage. Stop it if the user interrupts.
function relay(body, upstream, record, started, headers) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const out = { content: "", tool_calls: [] };
  let buf = "", usage = null, model = MODEL, finish = null, firstMs = null, recorded = false;
  const parse = (line) => {
    if (!line.startsWith("data:")) return null;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return null;
    let chunk;
    try { chunk = JSON.parse(data); } catch { return null; }
    firstMs ??= Date.now() - started;
    if (chunk.model) model = chunk.model;
    const choice = chunk.choices?.[0];
    const d = choice?.delta ?? {};
    if (d.content) out.content += d.content;
    for (const tc of d.tool_calls ?? []) {
      const c = (out.tool_calls[tc.index ?? 0] ??= { id: "", name: "", arguments: "" });
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.arguments += tc.function.arguments;
    }
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (chunk.usage) {
      usage = chunk.usage;
      return sse({ choices: [], lt: { cost: tokenCost(model, usage).usd } });
    }
    return null;
  };
  const finishRecord = async (interrupted) => {
    if (recorded) return;
    recorded = true;
    const c = usage ? tokenCost(model, usage) : null;
    await record({
      model,
      firstMs,
      finish,
      interrupted: interrupted || undefined,
      usage: c && { hit: c.hit, miss: c.miss, out: c.out },
      cost: c?.usd ?? 0,
      output: { content: out.content, tool_calls: out.tool_calls.filter(Boolean).map((t) => ({ ...t, arguments: t.arguments.length > 60000 ? t.arguments.slice(0, 60000) + " …(cut)" : t.arguments })) },
    });
  };
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (done) {
          if (buf) controller.enqueue(encoder.encode(buf));
          await finishRecord(false);
          return controller.close();
        }
        // Forward whole lines only, so the added cost line never lands inside another line.
        buf += decoder.decode(value, { stream: true });
        let nl, text = "";
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl + 1);
          buf = buf.slice(nl + 1);
          text += line;
          const extra = parse(line.trim());
          if (extra) text += extra;
        }
        if (text) controller.enqueue(encoder.encode(text));
      } catch (err) {
        if (!upstream.signal.aborted) console.error(err);
        await finishRecord(true);
        try { controller.close(); } catch {}
      }
    },
    async cancel() {
      upstream.abort();
      await finishRecord(true);
    },
  }), { headers });
}
