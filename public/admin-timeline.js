// Admin: one conversation as a live timeline graph. Four lanes (student, GPT voice, DeepSeek,
// board) on a time axis, with arrows for who triggered whom: the student's words and board
// actions start GPT responses, GPT's draw call starts DeepSeek, each DeepSeek write/edit reaches
// the board and comes back to GPT as a board update. Play replays it in real time (or faster);
// "Live" follows a conversation that is still going (new steps arrive as they are recorded).
//
// Timing comes from the records: every step has its start (t) and duration (ms). GPT's spoken
// audio is placed from its first audio for audioOut / 20 seconds (about 20 audio tokens per
// second of speech). DeepSeek's tool calls ran while it streamed; they are placed between its
// first token and its end in proportion to how much it had written (approximate).

const NS = "http://www.w3.org/2000/svg";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const usd = (x) => "$" + (x >= 1 ? x.toFixed(2) : x >= 0.01 ? x.toFixed(3) : x.toFixed(4));
const cut = (s, n) => (s = String(s ?? "").replace(/\s+/g, " ").trim()).length > n ? s.slice(0, n - 1) + "…" : s;
const AUDIO_TOKENS_PER_S = 20;

const LANES = [
  { id: "student", label: "Student", color: "#1e88e5" },
  { id: "gpt", label: "GPT voice", color: "#8e44ad" },
  { id: "ds", label: "DeepSeek", color: "#257de0" },
  { id: "board", label: "Board", color: "#d39e00" },
];
const ICON = { draw: "✏️", point: "👉", look: "👁", stay_quiet: "🤫", write_file: "📝", edit_file: "✂️", read_file: "📖", view_file: "📷" };

// Steps (sorted by time) → events {lane, start, end?, kind, label, text, step, cost} and links.
export function buildTimeline(steps) {
  const t0 = steps[0]?.t ?? 0;
  const ev = [], links = [];
  const drawCalls = []; // GPT draw calls, to link each "[Master]" task to its DeepSeek step
  const boardWrites = []; // DeepSeek writes, to link each board update to the GPT step that got it
  const add = (e) => (ev.push(e), e);
  steps.forEach((s, i) => {
    const at = (ms) => s.t - t0 + ms;
    const inputs = (s.input ?? []).filter((m) => m.role === "user" && typeof m.content === "string");
    if (s.kind === "master") {
      const gen = add({ lane: "gpt", start: at(0), end: at(s.ms || 300), kind: "gen", step: i, cost: s.cost || 0,
        label: s.status && !/^completed/.test(s.status) ? s.status : "", text: `GPT response · ${s.status ?? ""}${s.firstAudioMs != null ? ` · voice after ${(s.firstAudioMs / 1000).toFixed(1)} s` : ""} · ${usd(s.cost || 0)}` });
      for (const m of inputs) {
        const c = m.content;
        if (c.startsWith("[Context")) continue;
        if (c.startsWith("[Board:")) {
          const what = c.replace(/^\[Board:[^\]]*\]\n?/, "").replace(/\n\[Automatic[\s\S]*/, "").replace(/^- /gm, "");
          const e = add({ lane: "student", start: at(-150), kind: "act", label: "✋ " + what, text: "Student on the board: " + what, step: i });
          links.push({ from: e, to: gen, kind: "student" });
        } else if (c.startsWith("[Board update]")) {
          // several updates can arrive together in one message
          for (const text of c.split(/\n?\[Board update\] /).filter(Boolean)) {
            const w = boardWrites.find((b) => !b.used && text.startsWith(b.path + ": " + b.stage.slice(0, 30)));
            if (w) { w.used = true; links.push({ from: w.ev, to: gen, kind: "board" }); continue; }
            const bad = /errors|failed/.test(text) && !/no script errors/.test(text);
            add({ lane: "board", start: at(-100), kind: "note", bad, label: /^Finished/.test(text) ? (bad ? "⚠ finished with errors" : "✔ finished") : /failed/.test(text) ? "✖ failed" : "▸", text: "Board update to GPT: " + text, step: i });
          }
        } else if (c.startsWith("[Automatic")) {
          add({ lane: "gpt", start: at(0), kind: "nudge", label: "", text: "Automatic nudge: " + c, step: i });
        } else {
          const words = c.replace(/^\(spoken\) /, "");
          const e = add({ lane: "student", start: at(-200), kind: "say", label: (c.startsWith("(spoken)") ? "🎤 " : "⌨ ") + words, text: "Student: " + words, step: i });
          links.push({ from: e, to: gen, kind: "student" });
        }
      }
      if (s.said) {
        const start = at(s.firstAudioMs ?? 0);
        let dur = (s.usage?.audioOut || 0) / AUDIO_TOKENS_PER_S * 1000 || s.said.length * 65;
        if (s.status && !/^completed/.test(s.status)) dur = Math.min(dur, Math.max(300, (s.ms || 0) - (s.firstAudioMs ?? 0)));
        add({ lane: "gpt", start, end: start + dur, kind: "speak", label: "🗣 " + s.said, text: "GPT says: " + s.said, step: i });
      }
      (s.calls ?? []).forEach((c, j) => {
        let a = {};
        try { a = JSON.parse(c.arguments); } catch {}
        const what = c.name === "draw" ? a.task : c.name === "point" ? `${a.selector ?? "region"}${a.label ? " · " + a.label : ""}` : c.name === "look" ? a.path : "";
        const e = add({ lane: "gpt", start: at((s.ms || 0) - 60 * ((s.calls.length - 1 - j))), kind: "call", icon: ICON[c.name] ?? "⚙", label: c.name,
          text: `GPT calls ${c.name}${what ? ": " + what : ""}${c.result ? "\n→ " + c.result : ""}`, step: i, bad: /^Error/.test(c.result ?? "") });
        if (c.name === "draw") drawCalls.push({ ev: e, task: a.task ?? "" });
        if (c.name === "point" && a.path) {
          const b = add({ lane: "board", start: e.start + 30, kind: "point", icon: "👉", label: a.selector ?? "", text: `Pointer on ${a.path} ${a.selector ?? ""}`, step: i });
          links.push({ from: e, to: b, kind: "point" });
        }
      });
    } else {
      const draw = s.mode === "draw";
      const u = s.usage;
      const bar = add({ lane: "ds", start: at(0), end: at(s.ms || 300), first: s.firstMs != null ? at(s.firstMs) : null, kind: draw ? "dsdraw" : "dschat", step: i, cost: s.cost || 0,
        label: s.error ? "error" : "", bad: !!s.error,
        text: `DeepSeek${draw ? " (drawing)" : ""} · ${((s.ms || 0) / 1000).toFixed(1)} s${u ? ` · ${u.hit + u.miss} in (${u.hit} cached), ${u.out} out` : ""} · ${usd(s.cost || 0)}${s.error ? "\nError: " + s.error : ""}${s.output?.content ? "\n“" + cut(s.output.content, 200) + "”" : ""}` });
      for (const m of inputs) {
        const c = m.content;
        if (c.startsWith("[Master]")) {
          const d = drawCalls.find((x) => !x.used && c.slice(9).startsWith(x.task.slice(0, 40)));
          if (d) { d.used = true; links.push({ from: d.ev, to: bar, kind: "task" }); }
        } else if (!c.startsWith("[")) {
          const e = add({ lane: "student", start: at(-200), kind: "say", label: "⌨ " + c, text: "Student: " + c, step: i });
          links.push({ from: e, to: bar, kind: "student" });
        } else if (c.startsWith("[Board:")) {
          const what = c.replace(/^\[Board:[^\]]*\]\n?/, "").replace(/\n\[Automatic[\s\S]*/, "");
          const e = add({ lane: "student", start: at(-150), kind: "act", label: "✋ " + what, text: "Student on the board: " + what, step: i });
          links.push({ from: e, to: bar, kind: "student" });
        }
      }
      if (!draw && s.output?.content) add({ lane: "ds", start: at(s.firstMs ?? 0), end: at(s.ms || 0), kind: "dssay", label: "🗣 " + s.output.content, text: "DeepSeek says: " + s.output.content, step: i });
      // Calls ran while it streamed: place them by how much had been written.
      const calls = s.output?.tool_calls ?? [];
      const sizes = calls.map((c) => (c.arguments ?? c.function?.arguments ?? "").length + 40);
      const total = sizes.reduce((a, b) => a + b, (s.output?.content ?? "").length);
      let done = (s.output?.content ?? "").length;
      const from = s.firstMs ?? 0, to = s.ms || from + 100;
      calls.forEach((c, j) => {
        done += sizes[j];
        let a = {};
        try { a = JSON.parse(c.arguments ?? c.function?.arguments); } catch {}
        const name = c.function?.name ?? c.name;
        const time = at(from + (to - from) * (done / (total || 1)));
        const e = add({ lane: "ds", start: time, kind: "call", icon: ICON[name] ?? "⚙", label: name ?? "",
          text: `DeepSeek calls ${name}${a.path ? " " + a.path : ""}${a.stage ? "\nstage: " + a.stage : ""}${a.done ? "\n(done)" : ""}`, step: i });
        if ((name === "write_file" || name === "edit_file") && a.path) {
          const b = add({ lane: "board", start: time + 40, kind: "paper", icon: name === "write_file" ? "📄" : "✚", label: a.path,
            text: `${a.path} ${name === "write_file" ? "written" : "changed"}${a.stage ? ": " + a.stage : ""}`, step: i });
          links.push({ from: e, to: b, kind: "paper" });
          if (draw) boardWrites.push({ ev: b, path: a.path, stage: typeof a.stage === "string" ? a.stage.trim() : "" });
        }
      });
    }
  });
  const end = Math.max(1000, ...ev.map((e) => e.end ?? e.start));
  return { t0, end, ev, links };
}

// The view: controls, the "now" panel, and the SVG. Keeps its state (zoom, play position,
// follow) across re-renders of the same conversation.
export function createTimeline(root, { onPick }) {
  const st = { id: null, data: null, at: 0, playing: false, speed: 1, pxs: null, follow: false, last: 0 };
  root.innerHTML = `
    <div class="cardHead"><h2>Timeline</h2><span class="muted" id="tlInfo"></span><div class="spacer"></div>
      <button type="button" class="ghost" id="tlPlay" title="Replay the conversation">▶ Play</button>
      <select id="tlSpeed" title="Replay speed"><option value="1">1×</option><option value="2">2×</option><option value="5">5×</option><option value="10">10×</option></select>
      <button type="button" class="ghost" id="tlStart" title="Back to the start">⏮</button>
      <label class="auto" title="Follow a conversation that is still going: new steps show up as they are recorded"><input type="checkbox" id="tlLive"> Follow live</label>
      <button type="button" class="ghost" id="tlOut" title="Zoom out">−</button><button type="button" class="ghost" id="tlIn" title="Zoom in">+</button>
    </div>
    <div class="tlNow" id="tlNow"></div>
    <div class="tlWrap"><div class="tlLabels" id="tlLabels"></div><div class="tlScroll" id="tlScroll"><svg id="tlSvg"></svg></div></div>
    <div class="tlKey"><span><i class="k say"></i>student words</span><span><i class="k act"></i>student on the board</span><span><i class="k gen"></i>GPT working</span><span><i class="k speak"></i>GPT speaking</span><span><i class="k ds"></i>DeepSeek request</span><span><i class="k paper"></i>paper written / changed</span><span>arrows: who triggered whom · click anything to open its step below</span></div>`;
  const $ = (id) => root.querySelector("#" + id);
  const svg = $("tlSvg"), scroll = $("tlScroll"), tip = document.getElementById("tip");
  const LH = 54, TOP = 24;

  $("tlPlay").onclick = () => {
    st.follow = false; $("tlLive").checked = false;
    if (st.at >= st.data.end) st.at = 0;
    st.playing = !st.playing;
    st.last = performance.now();
    $("tlPlay").textContent = st.playing ? "⏸ Pause" : "▶ Play";
    if (st.playing) requestAnimationFrame(tick);
  };
  $("tlSpeed").onchange = (e) => (st.speed = +e.target.value);
  $("tlStart").onclick = () => { st.at = 0; paint(); scroll.scrollLeft = 0; };
  $("tlLive").onchange = (e) => { st.follow = e.target.checked; if (st.follow) { st.playing = false; $("tlPlay").textContent = "▶ Play"; requestAnimationFrame(tick); } else paint(); };
  $("tlIn").onclick = () => zoom(2);
  $("tlOut").onclick = () => zoom(0.5);
  svg.addEventListener("click", (e) => {
    const g = e.target.closest("[data-step]");
    if (g) onPick(+g.dataset.step);
    else if (st.data) { // click on empty space: move the play position there
      const r = svg.getBoundingClientRect();
      st.at = Math.max(0, (e.clientX - r.left) / st.pxs * 1000);
      paint();
    }
  });
  svg.addEventListener("mousemove", (e) => {
    const g = e.target.closest("[data-tip]");
    if (!g) return void (tip.hidden = true);
    tip.hidden = false;
    tip.innerHTML = esc(g.dataset.tip).replace(/\n/g, "<br>");
    tip.style.left = Math.min(e.clientX + 14, innerWidth - 380) + "px";
    tip.style.top = e.clientY + 14 + "px";
    tip.style.maxWidth = "360px";
  });
  svg.addEventListener("mouseleave", () => (tip.hidden = true));

  function zoom(f) {
    const centre = (scroll.scrollLeft + scroll.clientWidth / 2) / st.pxs;
    st.pxs = Math.max(2, Math.min(400, st.pxs * f));
    draw();
    scroll.scrollLeft = centre * st.pxs - scroll.clientWidth / 2;
  }

  function tick(now) {
    if (!st.data) return;
    if (st.follow) {
      st.at = Date.now() - st.data.t0;
      paint(true);
      return void requestAnimationFrame(tick);
    }
    if (!st.playing) return;
    st.at += (now - st.last) * st.speed;
    st.last = now;
    if (st.at >= st.data.end) { st.at = st.data.end; st.playing = false; $("tlPlay").textContent = "▶ Play"; }
    paint(true);
    if (st.playing) requestAnimationFrame(tick);
  }

  // Draw everything once; paint() then only moves the play line and fades what hasn't happened yet.
  function draw() {
    const { ev, links } = st.data;
    const end = Math.max(st.data.end, st.follow ? st.at : 0) + Math.max(3000, 120_000 / st.pxs); // room ahead (>= 120 px)
    const W = Math.max(scroll.clientWidth, end / 1000 * st.pxs), H = TOP + LANES.length * LH + 6;
    svg.setAttribute("width", W); svg.setAttribute("height", H);
    const x = (ms) => ms / 1000 * st.pxs;
    const y = (lane) => TOP + LANES.findIndex((l) => l.id === lane) * LH;
    let h = "";
    // time axis: a tick every 1, 5, 10, 30 or 60 s depending on zoom
    const stepS = [1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * st.pxs >= 60) ?? 300;
    for (let s = 0; s * 1000 <= end; s += stepS) h += `<line class="tlGrid" x1="${x(s * 1000)}" x2="${x(s * 1000)}" y1="${TOP - 6}" y2="${H}"/><text class="tlAxis" x="${x(s * 1000) + 3}" y="12">${s >= 60 ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") : s + " s"}</text>`;
    LANES.forEach((l, i) => (h += `<rect x="0" y="${TOP + i * LH}" width="${W}" height="${LH}" fill="${i % 2 ? "#fafbfd" : "#fff"}"/>`));
    // links under the events
    for (const k of links) {
      const x1 = x(k.from.start), y1 = y(k.from.lane) + LH / 2, x2 = x(k.to.start), y2 = y(k.to.lane) + LH / 2;
      const mx = (x1 + x2) / 2;
      h += `<path class="tlLink ${k.kind}" data-at="${Math.max(k.from.start, k.to.start)}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" marker-end="url(#tlArrow)"/>`;
    }
    const order = { gen: 0, dsdraw: 0, dschat: 0, speak: 1, dssay: 1, say: 2, act: 2, note: 3, nudge: 3, call: 4, point: 4, paper: 4 };
    const lastLabel = {}; // x of the last icon label in each lane, so labels don't pile up
    for (const e of [...ev].sort((a, b) => (order[a.kind] ?? 5) - (order[b.kind] ?? 5) || a.start - b.start)) {
      const ly = y(e.lane), x1 = x(e.start);
      const attrs = `class="tlEv ${e.kind}${e.bad ? " bad" : ""}" data-at="${e.start}" data-step="${e.step}" data-tip="${esc(e.text)}"`;
      if (e.kind === "gen" || e.kind === "dsdraw" || e.kind === "dschat") {
        const w = Math.max(3, x(e.end) - x1);
        h += `<g ${attrs}><rect x="${x1}" y="${ly + 8}" width="${w}" height="${LH - 16}" rx="5"/>` +
          (e.first != null ? `<line class="first" x1="${x(e.first)}" x2="${x(e.first)}" y1="${ly + 8}" y2="${ly + LH - 8}"/>` : "") +
          (e.label && w > 40 ? `<text x="${x1 + 4}" y="${ly + LH - 11}" class="tlSmall">${esc(cut(e.label, w / 6))}</text>` : "") + `</g>`;
      } else if (e.kind === "speak" || e.kind === "dssay") {
        const w = Math.max(3, x(e.end) - x1);
        h += `<g ${attrs}><rect x="${x1}" y="${ly + 14}" width="${w}" height="${LH - 28}" rx="4"/>${w > 30 ? `<text x="${x1 + 4}" y="${ly + LH / 2 + 4}">${esc(cut(e.label, w / 6.2))}</text>` : ""}</g>`;
      } else if (e.kind === "say" || e.kind === "act") {
        const w = Math.min(260, Math.max(60, e.label.length * 6.2 + 12));
        h += `<g ${attrs}><rect x="${x1}" y="${ly + 12}" width="${w}" height="${LH - 24}" rx="9"/><text x="${x1 + 6}" y="${ly + LH / 2 + 4}">${esc(cut(e.label, (w - 10) / 6.2))}</text></g>`;
      } else if (e.kind === "nudge") {
        h += `<g ${attrs}><circle cx="${x1}" cy="${ly + 6}" r="3"/></g>`;
      } else if (e.kind === "note") {
        h += `<g ${attrs}><rect x="${x1 - 3}" y="${ly + 14}" width="${e.label.length * 7 + 10}" height="${LH - 28}" rx="4"/><text x="${x1 + 2}" y="${ly + LH / 2 + 4}">${esc(e.label)}</text></g>`;
      } else {
        // a tool call or something happening on a paper: an icon, with its name above
        h += `<g ${attrs}><circle cx="${x1}" cy="${ly + LH / 2}" r="11"/><text x="${x1}" y="${ly + LH / 2 + 5}" text-anchor="middle" class="tlIcon">${e.icon ?? "•"}</text>` +
          (x1 - (lastLabel[e.lane] ?? -1e9) > 70 ? ((lastLabel[e.lane] = x1), `<text x="${x1}" y="${ly + 9}" text-anchor="middle" class="tlSmall">${esc(cut(e.label, 14))}</text>`) : "") + `</g>`;
      }
    }
    h += `<line id="tlHead" class="tlHead" y1="${TOP - 8}" y2="${H}"/>`;
    svg.innerHTML = `<defs><marker id="tlArrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#8a94a6"/></marker></defs>` + h;
    $("tlLabels").innerHTML = `<div style="height:${TOP}px"></div>` + LANES.map((l) => `<div class="tlLane" style="height:${LH}px;border-left:4px solid ${l.color}">${l.label}</div>`).join("");
    paint();
  }

  // Move the play line to st.at, fade the future, and show what is happening at that moment.
  function paint(keepInView) {
    const { ev } = st.data;
    const at = st.at, px = at / 1000 * st.pxs;
    const head = svg.querySelector("#tlHead");
    head.setAttribute("x1", px); head.setAttribute("x2", px);
    if (st.follow && px > svg.width.baseVal.value - 40) return draw();
    svg.querySelectorAll("[data-at]").forEach((n) => n.classList.toggle("future", +n.dataset.at > at));
    if (keepInView && (px < scroll.scrollLeft || px > scroll.scrollLeft + scroll.clientWidth - 60)) scroll.scrollLeft = px - scroll.clientWidth * 0.3;
    // the latest thing started in each lane, and whether it is still going
    const now = LANES.map((l) => {
      const e = ev.filter((v) => v.lane === l.id && v.start <= at && v.kind !== "nudge").sort((a, b) => b.start - a.start)[0];
      if (!e) return `<div><b style="color:${l.color}">${l.label}</b> <span class="muted">—</span></div>`;
      const live = e.end != null ? at <= e.end : at - e.start < 2500;
      return `<div class="${live ? "live" : ""}"><b style="color:${l.color}">${l.label}</b> ${esc(cut(e.text, 220))}</div>`;
    }).join("");
    const spent = ev.filter((e) => e.cost && e.start <= at).reduce((a, e) => a + e.cost, 0);
    $("tlNow").innerHTML = `<div class="tlClock">${(at / 1000).toFixed(1)} s · ${usd(spent)} so far</div>` + now;
  }

  return {
    show(id, steps, { live } = {}) {
      const data = buildTimeline(steps);
      const fresh = id !== st.id;
      st.data = data;
      if (fresh) {
        st.id = id;
        st.playing = false;
        $("tlPlay").textContent = "▶ Play";
        st.follow = !!live;
        $("tlLive").checked = st.follow;
        st.pxs = Math.max(4, Math.min(60, (scroll.clientWidth || 900) / Math.max(10, data.end / 1000 + 3)));
        st.at = st.follow ? Date.now() - data.t0 : data.end;
      }
      const ds = steps.filter((s) => s.kind !== "master").length;
      $("tlInfo").textContent = `${steps.length - ds} GPT responses · ${ds} DeepSeek requests · ${(data.end / 1000).toFixed(0)} s`;
      root.hidden = false;
      draw();
      if (st.follow) requestAnimationFrame(tick);
    },
    following: () => st.follow,
  };
}
