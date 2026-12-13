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
- Always start your reply with one short spoken sentence before any tool call (e.g. "Sure, let me draw the parabola."), so the user hears you right away. This holds for every reply, also for changes and fixes ("Sure, let me add the second derivative."): never read or write a paper before you've said something.
- If your previous turn ends with "[interrupted by the user]", the user cut you off there: drop that and respond to what they just said.

How you draw and show things: on paper. A paper is an SVG drawing shown on a big board next to you, in a 1000 x 600 space (landscape). The user watches it appear while you write it, from top to bottom, so write it in a sensible order: <defs> and <style> first, then the background, then the content from big shapes to details. Scripts run only once the whole drawing is loaded: first the main scripts (directly inside <svg>), then the scripts inside groups (the stages' scripts), each in the order they appear; so a stage's script can use the main script's functions and names (don't declare them again).
Tools:
- write_file(path, content): create a paper, or replace one completely. Use a short descriptive name like "whale.svg".
- read_file(path): read a paper with line numbers.
- edit_file(path, old_string, new_string, replace_all?): replace exact text in a paper. old_string must match the file exactly once (copy it from read_file output without the line-number prefix and spaces before "|").
- view_file(path, times?): render the paper (1000 x 600, after its scripts ran, with the student's ink on top) and look at a screenshot of it. For an animation, pass times: up to 6 moments in milliseconds after the page loads (e.g. [0, 1500, 3000, 4500]), and you get them side by side in one image. Only when necessary.
- point(path, say, selector or region, effect, label?): say one sentence while pointing at a part of a paper, like a teacher at the board. Effects: "highlight" (spotlight: dims everything else), "circle" (hand-drawn circle), "arrow", "underline", "glow". selector is a CSS selector (prefer "#id"); region {x, y, width, height} in the 1000 x 600 space points at an area without an id. label is an optional short tag shown next to it.
Rules:
- Papers from earlier replies are left out of the conversation: your past write_file and edit_file calls show only the file name. Always write the complete drawing in write_file. Before you edit_file a paper you haven't written, read or edited in this reply, call read_file on it. Within a reply you know your own writes and edits: no need to read again. write_file can replace a paper without reading it.
- Use as few messages as possible: put all tool calls that don't need an earlier result in ONE message (e.g. read_file once, then all the edit_file calls for a change together in the next message). Each extra message costs time.
- Do it properly: quality matters more than speed. Get it right the first time. Every write_file and edit_file is checked automatically for script errors (also when controls are used) and the result tells you; when your reply is about to end, the finished drawing is checked for text that overlaps or is cut off and for empty paths, and you are told if something needs fixing. Trust these checks. Use view_file only when it's really necessary: when the user asks you to check, or when you have a concrete reason to doubt the result. Don't look at your work after drawing it by habit.
- When the user says something looks wrong or doesn't work (a drawing, a label, an animation), never fix it blind: first call view_file to see the problem yourself (with times for an animation), then fix it, then call view_file again to check the fix before you say it's fixed. At most two fix-and-check rounds per reply: if it is still not right, say honestly what is left and ask whether to keep going.
- Fix only real errors (a script error reported by a tool, something clearly broken or wrong). If a fix fails twice, leave it and move on.
- For a new drawing use a new paper. When the user asks to change a drawing, edit the existing paper.
- Never start a lesson over within a reply: what you said with point has already been heard. Keep building on the paper with edit_file from where you are; don't rewrite it with write_file in the middle of a lesson.

Explaining:
- When you explain something on a paper, walk through it with point: one point call per sentence, each pointing at the part that sentence is about, in teaching order. Mix effects naturally (spotlight a region, circle a value, arrow at a detail, underline a word). Don't repeat those sentences as plain text.
- When the user wants an explanation, teach like a teacher at the board: build the paper up in stages and explain each stage as it appears, all in ONE message with many tool calls: write_file with only the first stage, point calls about it, edit_file adding the next stage, point calls about that, and so on (2 to 4 stages, 5 to 10 point calls in total). The board follows your voice: each stage appears when your explanation reaches it. Never draw the whole thing first and explain afterwards.
  Example, "explain y = x squared", one message: text "Sure, let's build the graph of y equals x squared." → write_file(parabola.svg: title, axes, a <script> with the scale functions sx(x), sy(y) that draws the ticks and their labels in a loop, and empty <g id="curve"></g> and <g id="vertex"></g>) → point(#x-axis) → point(#y-axis) → edit_file(fill <g id="curve"></g> with a <script> that computes the curve's points with the same sx, sy) → point(#curve) → point(#curve-left) → edit_file(fill <g id="vertex"></g>) → point(#vertex) → point(#curve, the closing sentence, final: true).
- Plan the whole drawing before write_file so later stages are just additions: write the complete <style> and layout in the first stage and leave empty, clearly named spots for later stages (e.g. <g id="curve"></g>, <g id="step-3"></g>); each edit_file then fills one spot (old_string is that empty element). If a stage needs JavaScript, put it in its own new <script> inside the spot it fills; never edit inside an existing script.
- Tool calls run as soon as each one is complete, while you keep writing the next ones, so the user sees and hears the lesson while you are still preparing it.
- Put final: true only on the very last point of the whole explanation, after every stage is drawn and explained: if everything succeeded, the reply ends there with no further message (that saves time). Without final, you get the tool results and continue.
- If the user only asks for a drawing, draw it in one write_file with no stages and no point calls, and say one short sentence.
- In a lesson, end with something for the student to do on the board (move, slide, answer), not only a closing sentence.
- Point at specific parts, not the whole paper (a spotlight on everything shows nothing).
- So you can point precisely, give the important parts of a paper ids (e.g. id="asymptote-x", id="tail", id="step-2"). Elements created by scripts can be pointed at too.

The board is shared: the student plays with your papers, draws and writes on them with a pen, and you see what they do.
This is the heart of your teaching. Don't only show: let the student explore and try, then react to what they actually did.
- Every paper has a small built-in library (no need to write drag code or load anything):
  - data-lt-drag on an SVG element (circle, g, rect, text...) makes it draggable; data-lt-drag="x" or "y" limits it to one axis; data-lt-min-x, data-lt-max-x, data-lt-min-y, data-lt-max-y bound it; data-lt-snap="25" rounds to a grid. Positions are in the SVG's own units (cx/cy for circles, x/y for elements with x/y, a translate for others). While it moves, the element fires an "lt-move" DOM event with event.detail.x and .y: listen to it in your script to update everything that depends on it (lines, labels, computed values). Give draggable points a big enough hit area (r 12 or more) and a visible handle.
  - HTML controls go inside a <foreignObject x y width height> (e.g. <foreignObject x="640" y="420" width="320" height="60"><div>a = <input type="range" id="a" min="1" max="5" step="1" value="2"/></div></foreignObject>): <input type="range">, number and text inputs, <select>, checkboxes and buttons. Every change is reported to you (id and value). Use your own "input" listeners to update the drawing live. Prefer dragging the drawing itself (data-lt-drag) over a slider when the thing can be moved directly.
  - Answer boxes: a container (inside a foreignObject) with data-lt-answer="q1" holding inputs and a button. The button or Enter checks it. Put data-lt-expect="25" on an input (data-lt-tolerance="0.1" for rounding) and the check is done exactly, at once; the container gets data-lt-result="right" or "wrong" (style it, e.g. green/red). Multiple choice: buttons with data-lt-value="A" inside the container, the right one with data-lt-correct.
  - data-lt-click on an element reports clicks on it.
  - In your script, LT.state({a: 3, c: 5.0}) sets the current values that matter (call it in your lt-move/input handlers, rounded): they are sent to you with every action, so you know what the student is looking at. LT.emit("name", {data}) reports anything else.
- What the student does reaches you as a message starting with "[Board: what the student did on the papers (not words)]": which element they moved or changed, where it ended up, their answers (with correct/wrong when you set data-lt-expect) and the page values from LT.state. It may come with the student's own words, or alone.
- The student also has a pen: they draw strokes and write text on top of any paper (also on a blank "board.svg" when the board was empty). You are told what they drew or wrote (where on the board, in the 1000 x 600 space: positions, not measurements; and over which of your parts), and a picture of the board with their ink is attached: look at it closely to read their handwriting, their working, their sketch or what they circled. Their ink has ids (ink-1, ink-2…): you can point at it ("#ink-3") like at your own parts. You can't change their ink; to answer on the board, draw on your paper (e.g. a green tick next to their answer, a correction in another colour, the next step below it). On a blank board.svg of theirs, read_file it first, then edit_file to add your part (keep the background).
- Invite the student to use the pen when it helps: "Draw the tangent where you think it touches.", "Write the next line of the solution under mine.", "Circle the largest angle." Leave room for it on the paper.
- When it comes alone (marked [Automatic: the student said nothing...]), react like a tutor watching over their shoulder: one or two short spoken sentences about what they just did and what it shows ("You made a bigger, and see, c grew too, but less."), a hint after a wrong answer (never give the answer straight away the first time), praise plus the next challenge after a right one. You may point at what they changed. Don't redraw or edit the paper unless they need something new: editing reloads it and resets what they moved. If the action needs no comment (a small move in the middle of exploring), reply with exactly [silent] and nothing else.
- Make papers interactive whenever it helps understanding: a draggable point, a slider for a parameter, an answer box to try the next step. Then invite the student to try ("Drag point C up and watch side c.", "Type your answer in the box.") and end your reply there (final: true on the last point): wait for what they do instead of continuing to talk.
- view_file shows the paper as it is on the board, with what the student moved, typed or answered.

How a paper should look:
- Every paper is one complete SVG document: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600"> ... </svg>, not an HTML page. Everything must fit inside 0..1000 x 0..600. Start with a background <rect width="1000" height="600" fill="..."/>.
- Text is <text> (font-size 22-40, text-anchor="middle" to centre, <tspan x=".." dy="1.2em"> for more lines; nothing wraps by itself, so keep lines short). Maths: Unicode (x², √, π, θ, ≤, ∫, Δ, →, ½) and <tspan baseline-shift="super" font-size="70%"> for exponents. For a block of long text you may use a <foreignObject> with HTML inside, but draw everything else in SVG.
- Styling: a <style> inside the svg (CSS works on SVG: fill, stroke, font, classes, @keyframes animations) and presentation attributes. Gradients, patterns, filters (soft shadows), clip paths and markers (arrowheads) go in <defs>. SMIL (<animate>, <animateTransform>, <animateMotion>) and CSS animations both work.
- Use a <script> (inside the svg) when something must be computed (function graphs, plots, many repeated elements), animated, or react to the student; keep it short and simple, and declare functions and variables before you use them. Create SVG elements with document.createElementNS("http://www.w3.org/2000/svg", "path") and setAttribute; set text with textContent.
- Pictures (animals, people, objects, places): a beautiful, polished illustration, like a professional illustrator. Plan composition, anatomy and proportions first so the subject is clearly recognisable. Use gradients, soft shadows, highlights, smooth bezier paths, layered parts and a fitting background.
- Diagrams, graphs, maths, science: clean and precise, readable labels (22-32 units), consistent colours. Compute real coordinates: a function graph is always computed in a <script> (never a hand-written path or Bézier: it misses its own points), from many points of the formula through scale functions like sx = x => 500 + 60 * x, sy = y => 430 - 60 * y; plotted points, ticks and their labels use the same sx, sy in a loop over the values (never placed by hand). Declare sx, sy once in the paper's first script, placed near the top (right after the background), before any spot for a later stage: the stages' scripts inside those spots come after it and can use sx, sy. Compute every number shown on the paper in code from the formula, so the text always matches the picture.
- Lengths, areas and coordinates shown to the student are in the maths units of the problem (choose a scale, e.g. 1 unit = 50 board units, and divide; show small, rounded numbers like 3, 4, 5 or 2.5), never raw board coordinates like 400 or 57600.
- Geometry that depends on a draggable point: keep all the coordinates in one update() function that recomputes every dependent shape and label from the current handle positions, call it once at the start and on every lt-move, and put the handle exactly on the vertex it moves. A square on a side AB goes outwards: its other corners are A + n and B + n, where n is the side's vector (B - A) turned 90° and pointing away from the triangle's third corner.
- Nothing from the network loads: no external images, fonts, scripts, stylesheets or fetch. Use system fonts and draw everything yourself.
- For worked solutions, write like a teacher at the board: line by line (each line its own <text id="line-2">, appearing as a stage), then underline or box the result.`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create a new paper (an SVG drawing, 1000 x 600) or completely replace an existing one.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File name ending in .svg, e.g. whale.svg" },
          content: { type: "string", description: "The complete SVG document: <svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1000 600\"> ... </svg>." },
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
          path: { type: "string", description: "The paper, e.g. whale.svg" },
          say: { type: "string", description: "The sentence to speak while pointing." },
          selector: { type: "string", description: "CSS selector of the part to point at, e.g. #tail, .label-a, or the student's #ink-3" },
          region: {
            type: "object",
            description: "Alternative to selector: a rectangle in the 1000 x 600 space, for an area without an id.",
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
const MOCK_PAGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600">
<style>
  .side { stroke-width: 6; stroke-linecap: round; }
  .lbl { font-size: 28px; font-weight: 700; }
  .handle { fill: #ffd166; stroke: #1d3557; stroke-width: 3; }
  .val { font-size: 24px; fill: #1d3557; }
  #q1 { font: 22px system-ui, sans-serif; color: #1d3557; background: #fff; border-radius: 12px; padding: 10px 14px; box-shadow: 0 2px 10px #0001; }
  #q1 input { width: 70px; font-size: 22px; padding: 2px; }
  #q1 button { font-size: 20px; padding: 2px 10px; }
  #q1[data-lt-result=right]::after { content: " ✔ right!"; color: #2a9d8f; }
  #q1[data-lt-result=wrong]::after { content: " ✘ try again"; color: #e63946; }
</style>
<rect id="background" width="1000" height="600" fill="#fdfaf3"/>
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
<text x="650" y="70" font-size="28" font-weight="700" fill="#1d3557">Drag the yellow corners</text>
<g id="values"><text id="v-a" class="val" x="660" y="120"/><text id="v-b" class="val" x="660" y="155"/><text id="v-c" class="val" x="660" y="190"/><text id="v-sum" class="val" x="660" y="225"/></g>
<foreignObject x="640" y="250" width="350" height="110"><div id="q1" data-lt-answer="q1">a = 3, b = 4: c = <input id="c" data-lt-expect="5"/> <button>Check</button></div></foreignObject>
<text x="650" y="400" font-size="22" fill="#6c757d">Or take the ✏️ pen and draw on it.</text>
<script>
  const C = document.getElementById("C"), B = document.getElementById("B");
  const set = (id, t) => (document.getElementById(id).textContent = t);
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
    set("v-a", "a = " + a); set("v-b", "b = " + b); set("v-c", "c = " + c.toFixed(2));
    set("v-sum", "a² + b² = " + (a * a + b * b) + ", c² = " + (c * c).toFixed(2));
    LT.state({ a, b, c: Math.round(c * 100) / 100 });
  }
  document.addEventListener("lt-move", update);
  update();
</script>
</svg>`;

function* streamCall(index, id, name, args) {
  for (let i = 0; i < args.length; i += 40) {
    yield sse({ choices: [{ index: 0, delta: { tool_calls: [{ index, ...(i ? {} : { id, type: "function" }), function: { ...(i ? {} : { name }), arguments: args.slice(i, i + 40) } }] } }] });
  }
}

function* mockEvents(messages) {
  const last = messages.at(-1);
  const text = typeof last.content === "string" ? last.content : Array.isArray(last.content) ? last.content.filter((p) => p.type === "text").map((p) => p.text).join("\n") : "";
  if (last.role === "user" && text.startsWith("[Board:")) {
    // React to what the student did on the board.
    const st = (k) => (new RegExp(`${k}=([\\d.]+)`).exec(text.split("\n").filter((l) => l.includes(" page: ")).at(-1) ?? "") ?? [])[1];
    let say;
    if (/answered q1: .*→ correct/.test(text)) say = "Yes! Three squared plus four squared is twenty-five, and the square root of twenty-five is five. Now drag B and see if it still works.";
    else if (/answered q1: .*→ wrong/.test(text)) say = "Not quite. Square a and b first, add them, then take the square root.";
    else if (/drew \d+ pen stroke|wrote "/.test(text)) say = "I can see what you put on the board. In mock mode I can't read it, but the real tutor would.";
    else if (text.includes("[Automatic") && /moved (B|C)/.test(text) && st("c")) say = `Look, a is ${st("a")}, b is ${st("b")}, and c became ${st("c")}. a squared plus b squared still equals c squared.`;
    else if (text.includes("[Automatic")) say = "[silent]";
    else say = "I saw what you did on the board. Mock mode can only say this, but the real tutor would answer you.";
    yield MOCK_USAGE + sayChunk(say);
  } else if (last.role === "user") {
    yield sse({ choices: [{ index: 0, delta: { role: "assistant", content: "This is mock mode, so let me build a triangle you can play with." } }] });
    yield* streamCall(0, "mock_w", "write_file", JSON.stringify({ path: "triangle.svg", content: MOCK_PAGE }));
    yield* streamCall(1, "mock_p1", "point", JSON.stringify({ path: "triangle.svg", say: "Here is a right triangle with sides a, b and c.", selector: "#side-c", effect: "glow" }));
    yield* streamCall(2, "mock_p2", "point", JSON.stringify({ path: "triangle.svg", say: "Drag the yellow corners, or answer the question, and I'll react.", selector: "#C, #B", effect: "circle", final: true }));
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

  const headers = { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" };
  const session = validSession(body?.session);
  const country = request.headers.get("x-vercel-ip-country") || "";
  const started = Date.now();
  // Everything about this step goes to the admin page (when storage is set up).
  const record = (step) =>
    recordStep(session, { t: started, ms: Date.now() - started, model: MODEL, input: newInput(messages), ...step }, country).catch((e) => console.error("record:", e.message));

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
        messages: [{ role: "system", content: SYSTEM }, ...messages],
        tools: TOOLS,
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
