// The character: a small figure that lives on the board, above the papers, and moves to what the
// tutor is explaining. The choreographer (api/choreo.js), a second model, draws it at the start of a
// lesson, draws new versions of it when a direction needs one (confused, delighted, a pirate...) and
// the objects it holds, and plans its paths. This file only plays them.
//
// Every drawing follows one contract, so it can be animated whatever it looks like:
//   <svg viewBox="-50 -60 100 110" data-head="x y">   the centre at 0,0, standing on y 45
//     id eye-l / eye-r (blink), pupil-l / pupil-r (look around), mouth (at rest), mouth-open (talking),
//     arm-l / arm-r with data-pivot="x y" (shoulder) and, on arm-r, data-hand="x y" (holds objects)
// Action scripts (from the choreographer):
//   {"steps": [{"sentence": 1, "at": 0, "path": "M 120 80 C ...", "duration": 2.4, "pose": "walk", "look": "#vertex"},
//              {"sentence": 2, "at": 0.5, "as": "surprised"}]}
// Without one it follows the app: stays where it is and floats when idle, thinks, listens, writes beside the part being
// drawn, and goes to the target of each point. Positions are in board units (the board's size follows
// the student's screen: 1000 x 600 on a laptop, 600 x 900 on an upright phone; see setBoard).

const NS = "http://www.w3.org/2000/svg";
const BOARD = { w: 1000, h: 600 }; // the size of the paper on the board
const BOUNDS = { x0: 45, x1: 955, y0: 58, y1: 552 }; // where the character's centre may go (setBoard)
const MAX_SPEED = 520; // board units per second: no teleporting
const VB = "-50 -60 100 110"; // the drawings' own space

export const POSES = ["idle", "walk", "point", "wave", "think", "write", "cheer", "shrug", "present", "listen"];
export const GESTURES = ["nod", "jump", "shake", "wave"];
const NAME = /^[a-z0-9][\w -]{0,39}$/;
const normName = (n) => String(n ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// ---------- the drawings ----------
// Shown until the choreographer's drawing arrives, and whenever it can't draw (mock mode, errors).
export const DEFAULT_CHARACTER = `<svg xmlns="${NS}" viewBox="${VB}" data-head="0 -52">
<defs><radialGradient id="g" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#6ee7d8"/><stop offset=".55" stop-color="#2a9d8f"/><stop offset="1" stop-color="#1f7a70"/></radialGradient></defs>
<g id="arm-l" data-pivot="-24 4"><path d="M-24 4 Q-33 14 -33 27" stroke="#1d3557" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M-24 4 Q-33 14 -33 27" stroke="#2a9d8f" stroke-width="4.5" fill="none" stroke-linecap="round"/><circle cx="-33" cy="28" r="5.5" fill="#ffe8cc" stroke="#1d3557" stroke-width="2"/></g>
<g id="arm-r" data-pivot="24 4" data-hand="33 28"><path d="M24 4 Q33 14 33 27" stroke="#1d3557" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M24 4 Q33 14 33 27" stroke="#2a9d8f" stroke-width="4.5" fill="none" stroke-linecap="round"/><circle cx="33" cy="28" r="5.5" fill="#ffe8cc" stroke="#1d3557" stroke-width="2"/></g>
<path d="M0 -32 Q3 -44 10 -49" stroke="#1d3557" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="11" cy="-50" r="5" fill="#ffd166" stroke="#1d3557" stroke-width="2"/>
<ellipse rx="33.5" ry="35.5" fill="#1d3557"/><ellipse rx="29.5" ry="31.5" fill="url(#g)"/><ellipse cx="0" cy="14" rx="17" ry="11" fill="#fff" opacity=".22"/>
<circle cx="-17" cy="7" r="4.5" fill="#ff8fa3" opacity=".55"/><circle cx="17" cy="7" r="4.5" fill="#ff8fa3" opacity=".55"/>
<g id="eye-l"><ellipse cx="-10.5" cy="-5" rx="7.5" ry="8.5" fill="#fff" stroke="#1d3557" stroke-width="1.6"/><circle id="pupil-l" cx="-10.5" cy="-5" r="4" fill="#1d3557"/><circle cx="-9.2" cy="-6.6" r="1.3" fill="#fff"/></g>
<g id="eye-r"><ellipse cx="10.5" cy="-5" rx="7.5" ry="8.5" fill="#fff" stroke="#1d3557" stroke-width="1.6"/><circle id="pupil-r" cx="10.5" cy="-5" r="4" fill="#1d3557"/><circle cx="11.8" cy="-6.6" r="1.3" fill="#fff"/></g>
<path id="mouth" d="M-8 9 Q0 15.5 8 9" stroke="#1d3557" stroke-width="2.4" fill="none" stroke-linecap="round"/>
<path id="mouth-open" d="M-7 9 Q0 10.5 7 9 Q0 22 -7 9 Z" fill="#7a2e3a" stroke="#1d3557" stroke-width="1.4" stroke-linejoin="round"/>
</svg>`;

// Objects that ship with the character (no drawing needed): held at data-grip.
const BUILTIN = {
  pen: `<svg viewBox="0 0 40 40" data-grip="20 22"><g transform="rotate(35 20 20)"><rect x="17" y="2" width="6" height="27" rx="2" fill="#ffd166" stroke="#1d3557" stroke-width="2"/><rect x="17" y="2" width="6" height="5" rx="1" fill="#e63946" stroke="#1d3557" stroke-width="2"/><path d="M17 29 L20 37 L23 29 Z" fill="#f4e1c1" stroke="#1d3557" stroke-width="2" stroke-linejoin="round"/><path d="M19 34.5 L20 37 L21 34.5 Z" fill="#1d3557"/></g></svg>`,
  pointer: `<svg viewBox="0 0 60 60" data-grip="12 48"><path d="M8 52 L52 8" stroke="#8d5524" stroke-width="5" stroke-linecap="round"/><path d="M46 14 L53 7" stroke="#e63946" stroke-width="6" stroke-linecap="round"/><path d="M8 52 L15 45" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/></svg>`,
  magnifier: `<svg viewBox="0 0 40 40" data-grip="9 33"><path d="M8 34 L17 24" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/><circle cx="24" cy="16" r="11" fill="#cfefff" fill-opacity=".55" stroke="#1d3557" stroke-width="3"/><path d="M18 11 Q21 8 25 8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`,
};
const BUILTIN_SIZE = { pen: 30, pointer: 52, magnifier: 36 };

// What a drawing may contain: shapes, gradients and short text (a "?" or "!"); no scripts, styles,
// links, images, events or anything that could load from the network.
const TAGS = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop", "text", "tspan"]);
const ATTRS = new Set(["d", "cx", "cy", "r", "rx", "ry", "x", "y", "dx", "dy", "width", "height", "x1", "y1", "x2", "y2", "fx", "fy", "points", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-miterlimit", "opacity", "fill-opacity", "stroke-opacity", "fill-rule", "transform", "viewbox", "id", "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform", "spreadmethod", "font-size", "font-family", "font-weight", "font-style", "text-anchor", "dominant-baseline", "letter-spacing"]);
const DATA = new Set(["data-pivot", "data-hand", "data-head", "data-grip"]);
const PARTS = new Set(["eye-l", "eye-r", "pupil-l", "pupil-r", "mouth", "mouth-open", "arm-l", "arm-r"]);
const pair = (v) => { const p = String(v ?? "").trim().split(/[\s,]+/).map(Number); return p.length === 2 && p.every(Number.isFinite) ? p : null; };
let cleanSeq = 0;

// Cleans a drawing from the model. Ids get a unique prefix (several drawings share the layer); the
// contract's parts are marked with data-part. Returns { vb, body, head, grip } or null.
export function cleanSvg(src) {
  if (typeof src !== "string" || src.length > 20000) return null;
  const m = /<svg\b[\s\S]*<\/svg>/i.exec(src);
  if (!m) return null;
  src = m[0];
  if (!/<svg\b[^>]*\bxmlns=/.test(src)) src = src.replace(/<svg\b/, `<svg xmlns="${NS}"`);
  let doc;
  try { doc = new DOMParser().parseFromString(src, "image/svg+xml"); } catch { return null; }
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return null;
  const pre = `d${++cleanSeq}-`;
  const walk = (el) => {
    for (const c of [...el.childNodes]) {
      if (c.nodeType === 3) { if (!/^(text|tspan)$/i.test(el.nodeName)) c.remove(); continue; }
      if (c.nodeType !== 1 || !TAGS.has(c.nodeName.toLowerCase())) { c.remove(); continue; }
      for (const a of [...c.attributes]) {
        const n = a.name.toLowerCase(), v = a.value;
        const ref = /url\(\s*#([\w-]+)\s*\)/.exec(v);
        if (DATA.has(n)) { if (!pair(v)) c.removeAttribute(a.name); continue; }
        if (!ATTRS.has(n) || /javascript|data:|@import|expression|\/\//i.test(v) || (/url\(/i.test(v) && !(ref && /^url\(\s*#[\w-]+\s*\)$/.test(v.trim())))) c.removeAttribute(a.name);
        else if (n === "id") {
          const id = v.trim().toLowerCase();
          if (PARTS.has(id)) c.setAttribute("data-part", id);
          c.setAttribute("id", pre + v.replace(/[^\w-]/g, ""));
        } else if (ref) c.setAttribute(a.name, `url(#${pre}${ref[1]})`);
      }
      walk(c);
    }
  };
  walk(root);
  const vb = (root.getAttribute("viewBox") || VB).trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) return null;
  const body = [...root.children].map((c) => new XMLSerializer().serializeToString(c)).join("").replace(/ xmlns="[^"]*"/g, "");
  if (!body) return null;
  return { vb, body, head: pair(root.getAttribute("data-head")), grip: pair(root.getAttribute("data-grip")) };
}

// ---------- action scripts ----------
const PATH_OK = /^[MmLlHhVvCcSsQqTtAaZz0-9\s,.\-eE+]+$/;

// Keeps the valid steps of a plan for n sentences; anything malformed is dropped.
export function checkPlan(plan, n) {
  const steps = [];
  for (const s of Array.isArray(plan?.steps) ? plan.steps.slice(0, 30) : []) {
    if (!s || typeof s !== "object") continue;
    const k = Math.round(Number(s.sentence));
    if (!(k >= 1 && k <= n)) continue;
    const step = { sentence: k, at: Math.min(1, Math.max(0, Number(s.at) || 0)) };
    if (typeof s.path === "string" && s.path.length < 3000 && PATH_OK.test(s.path) && /^\s*M/i.test(s.path)) {
      step.path = s.path;
      step.duration = Math.min(10, Math.max(0.3, Number(s.duration) || 1.5));
    }
    if (POSES.includes(s.pose)) step.pose = s.pose;
    const as = normName(s.as ?? s.emote);
    if (NAME.test(as)) step.as = as;
    if (GESTURES.includes(s.gesture)) step.gesture = s.gesture;
    if (typeof s.look === "string" && /^#[\w-]{1,60}$/.test(s.look)) step.look = s.look;
    else if (Array.isArray(s.look) && s.look.length === 2 && s.look.every((v) => isFinite(v))) step.look = s.look.map(Number);
    if (s.prop === null) step.prop = null;
    else if (NAME.test(normName(s.prop))) step.prop = normName(s.prop);
    if (s.propOn === "head" || s.propOn === "hand") step.propOn = s.propOn;
    if (Object.keys(step).length > 2) steps.push(step);
  }
  return steps;
}

// The drawings a plan asks for: [{ name, kind: "look" | "prop", what }].
export function checkDraws(plan) {
  const out = [];
  for (const d of Array.isArray(plan?.draw) ? plan.draw.slice(0, 3) : []) {
    const name = normName(d?.name), what = String(d?.what ?? "").trim().slice(0, 200);
    if (NAME.test(name) && name !== "base" && (d?.kind === "look" || d?.kind === "prop")) out.push({ name, kind: d.kind, what: what || name });
  }
  return out;
}

// ---------- helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const inBounds = ([x, y]) => [clamp(x, BOUNDS.x0, BOUNDS.x1), clamp(y, BOUNDS.y0, BOUNDS.y1)];
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const charBox = (x, y, s = 1) => ({ x: x - 40 * s, y: y - 55 * s, w: 80 * s, h: 102 * s });
const centre = (b) => [b.x + b.w / 2, b.y + b.h / 2];

// Pushes a point out of a box (inflated by pad) along the shortest way.
function pushOut([x, y], b, pad) {
  const l = b.x - pad, t = b.y - pad, r = b.x + b.w + pad, btm = b.y + b.h + pad;
  if (x <= l || x >= r || y <= t || y >= btm) return [x, y];
  const d = [[x - l, l, y], [r - x, r, y], [y - t, x, t], [btm - y, x, btm]].sort((p, q) => p[0] - q[0]);
  for (const [, nx, ny] of d) if (nx >= BOUNDS.x0 && nx <= BOUNDS.x1 && ny >= BOUNDS.y0 && ny <= BOUNDS.y1) return [nx, ny];
  return [d[0][1], d[0][2]];
}

function chaikin(pts, rounds = 2) {
  for (let r = 0; r < rounds && pts.length > 2; r++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    out.push(pts.at(-1));
    pts = out;
  }
  return pts;
}

// ---------- the layer ----------
// The drawing sits in #ch-look; around it the app draws only a light outline (readable on dark
// papers), a shadow, a thought bubble and the held object.
const FRAME = `
<defs>
  <filter id="ch-soft" x="-30%" y="-30%" width="160%" height="160%">
    <feMorphology in="SourceAlpha" operator="dilate" radius="1.6" result="fat"/>
    <feFlood flood-color="#fff" flood-opacity=".85"/><feComposite in2="fat" operator="in" result="ring"/>
    <feDropShadow in="ring" dx="0" dy="2" stdDeviation="2.2" flood-color="#000" flood-opacity=".25" result="sh"/>
    <feMerge><feMergeNode in="sh"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>
<g id="ch">
  <ellipse id="ch-shadow" cx="0" cy="47" rx="24" ry="6" fill="#000" opacity=".16"/>
  <g id="ch-bob"><g id="ch-body" filter="url(#ch-soft)"><g id="ch-look"></g><g id="ch-slotHead"></g></g></g>
  <g id="ch-think" opacity="0"><circle cx="30" cy="-46" r="3" fill="#fff" stroke="#1d3557" stroke-width="1.5"/><circle cx="38" cy="-56" r="4" fill="#fff" stroke="#1d3557" stroke-width="1.5"/><g id="ch-dots"><ellipse cx="54" cy="-72" rx="17" ry="11" fill="#fff" stroke="#1d3557" stroke-width="1.5"/><circle cx="46" cy="-72" r="2.2" fill="#1d3557"/><circle cx="54" cy="-72" r="2.2" fill="#1d3557"/><circle cx="62" cy="-72" r="2.2" fill="#1d3557"/></g></g>
</g>`;

export function createCharacter(layer) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 1000 600");
  svg.setAttribute("width", "1000");
  svg.setAttribute("height", "600");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = FRAME + `<path id="ch-measure" d="M0 0" fill="none" stroke="none"/>`;
  layer.append(svg);
  const $ = (id) => svg.getElementById(id);
  const el = { root: $("ch"), bob: $("ch-bob"), body: $("ch-body"), look: $("ch-look"), think: $("ch-think"), dots: $("ch-dots"), shadow: $("ch-shadow"), slotHead: $("ch-slotHead"), measure: $("ch-measure") };

  const st = {
    x: 925, y: 520, vx: 0, vy: 0,
    goal: null, path: null,
    mood: "idle", // from the app: idle, listening, thinking, speaking, writing
    pose: null, poseUntil: 0, as: null, asUntil: 0, wantAs: null, look: null, lookUntil: 0,
    talk: 0, gestures: [], timers: [],
    prop: null, propOn: "hand", planProp: false,
    boxes: { els: [], texts: [], hot: [] }, avoid: null,
    scale: 0.95, blinkAt: 0, settledAt: 0, writing: null, pointSide: 1, popAt: 0,
  };
  // This lesson's drawings. A character is a set of versions ("base" is the normal one, others are
  // feelings or looks); each page of the lesson may have its own character, shown while that page is
  // on the board. Objects are shared by all.
  let setSeq = 0;
  const newSet = () => ({ id: ++setSeq, looks: new Map() }); // looks: name -> { src, def }
  const sets = [newSet()];
  const pageSet = new Map(); // page path -> its character's set
  let active = sets[0], looks = active.looks;
  const props = new Map();
  const setById = (id) => sets.find((x) => x.id === id) ?? null;
  function activate(x) {
    if (x === active) return;
    active = x; looks = x.looks;
    st.as = st.wantAs = null; // a version belongs to its character
  }
  let shown = null; // the version on screen: { name, parts }
  const cur = { open: 0, eyeOpen: 1, armL: 22, armR: 22, tilt: 0, pupX: 0, pupY: 0, think: 0, bob: 0 };

  // ---------- movement ----------
  const now = () => performance.now();
  const avoidBox = () => (st.avoid && st.avoid.until > now() ? st.avoid : null);
  // How bad a standing spot is: covering text, the student's hands, or (for pointing) the target.
  function spotCost([x, y], target) {
    const cb = charBox(x, y, st.scale);
    let c = 0;
    for (const t of st.boxes.texts) c += overlap(cb, t) * 3;
    for (const h of st.boxes.hot) c += overlap(cb, { x: h.x - 6, y: h.y - 6, w: h.w + 12, h: h.h + 12 }) * 8;
    for (const e of st.boxes.els) if (e.w * e.h < 0.25 * BOARD.w * BOARD.h) c += overlap(cb, e) * 0.5;
    if (target) c += overlap(cb, { x: target.x - 8, y: target.y - 8, w: target.w + 16, h: target.h + 16 }) * 12;
    const a = avoidBox();
    if (a) c += overlap(cb, a) * 20;
    return c;
  }
  function goTo(p) { st.goal = inBounds(p); }

  // Follows an SVG path (board units), bent around text and the student's area, smoothed, speed-capped.
  function startPath(d, seconds, pose) {
    el.measure.setAttribute("d", d);
    let len = 0;
    try { len = el.measure.getTotalLength(); } catch {}
    if (!isFinite(len)) len = 0;
    let pts;
    if (len < 2) {
      let p0 = null;
      try { const q = el.measure.getPointAtLength(0); p0 = [q.x, q.y]; } catch {}
      if (!p0) return;
      pts = [p0];
    } else {
      const n = clamp(Math.round(len / 8), 8, 220);
      pts = [];
      for (let i = 0; i <= n; i++) { const q = el.measure.getPointAtLength((len * i) / n); pts.push([q.x, q.y]); }
    }
    if (Math.hypot(pts[0][0] - st.x, pts[0][1] - st.y) > 12) pts.unshift([st.x, st.y]);
    const a = avoidBox();
    pts = pts.map((p) => {
      p = inBounds(p);
      for (const t of st.boxes.texts) if (t.w * t.h < 40000) p = pushOut(p, t, 26);
      if (a) p = pushOut(p, a, 30);
      return inBounds(p);
    });
    pts = chaikin(pts, 2);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = cum.at(-1);
    if (total < 3) { goTo(pts.at(-1)); return; }
    const dur = Math.max(seconds * 1000, (total / MAX_SPEED) * 1000, 300);
    st.path = { pts, cum, total, t0: now(), dur };
    st.goal = null;
    setPose(pose || "walk", dur + 50);
  }
  function pathAt(p) {
    const { pts, cum, total } = st.path;
    const d = total * p;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const k = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)];
  }

  // ---------- showing a drawing ----------
  // Puts a version of the character on screen and finds its parts. Each part keeps the transform
  // the drawing gave it; the app's movement is added to it.
  function mount(name) {
    const entry = looks.get(name) ?? looks.get("base");
    const def = entry?.def ?? cleanSvg(DEFAULT_CHARACTER);
    el.look.innerHTML = `<svg viewBox="${VB}" x="-50" y="-60" width="100" height="110" overflow="visible">${def.body}</svg>`;
    const q = (p) => el.look.querySelector(`[data-part="${p}"]`);
    const part = (p) => {
      const e = q(p);
      if (!e) return null;
      let bb = null;
      try { const b = e.getBBox(); if (b.width || b.height) bb = b; } catch {}
      return { e, base: e.getAttribute("transform") ?? "", bb, pivot: pair(e.getAttribute("data-pivot")), hand: pair(e.getAttribute("data-hand")) };
    };
    const parts = {};
    for (const p of PARTS) parts[p] = part(p);
    // Arms without a shoulder point turn around the top of their box.
    for (const a of [parts["arm-l"], parts["arm-r"]]) if (a && !a.pivot && a.bb) a.pivot = [a.bb.x + a.bb.width / 2, a.bb.y + 2];
    const arm = parts["arm-r"];
    const hand = arm?.hand ?? (arm?.bb ? [arm.bb.x + arm.bb.width / 2, arm.bb.y + arm.bb.height] : [30, 26]);
    const slot = document.createElementNS(NS, "g");
    (arm?.e ?? el.look.firstElementChild).append(slot);
    shown = { set: active.id, name: entry ? (looks.has(name) ? name : "base") : "default", parts, head: def.head ?? [0, -52], hand, slot };
    el.look.setAttribute("data-look", shown.name); // which version is on screen (for tests)
    el.think.setAttribute("transform", `translate(0 ${(shown.head[1] + 52).toFixed(1)})`);
    renderProp();
  }
  const wantedName = () => {
    const t = now();
    if (st.as && st.asUntil > t && looks.has(st.as)) return st.as;
    const m = st.mood === "thinking" ? "thinking" : st.mood === "listening" ? "listening" : null;
    return m && looks.has(m) ? m : looks.has("base") ? "base" : "default";
  };

  // ---------- expression ----------
  function setPose(p, ms) { st.pose = p; st.poseUntil = now() + ms; }
  // Shows a version of the character for a while; one still being drawn shows when it arrives, if
  // that is still within its moment.
  function setAs(name, ms) {
    if (name === "base" || name === "normal") { st.as = null; return; }
    st.as = name; st.asUntil = now() + Math.max(3000, ms);
    if (!looks.has(name)) st.wantAs = { name, t0: now(), until: now() + Math.max(0, ms) + 5000, ms: Math.max(3000, ms) };
  }
  function setLook(l, ms) { st.look = l; st.lookUntil = now() + ms; }
  function gesture(g) { st.gestures.push({ g, t0: now(), dur: g === "wave" ? 1400 : g === "jump" ? 550 : 700 }); }
  function resolveLook(l) {
    if (Array.isArray(l)) return l;
    if (typeof l === "string") { const e = st.boxes.els.find((b) => "#" + b.id === l); if (e) return centre(e); }
    return null;
  }

  // ---------- held objects ----------
  function propDef(name) {
    if (!name) return null;
    if (props.has(name)) return props.get(name).def;
    if (BUILTIN[name]) return (BUILTIN[name] = typeof BUILTIN[name] === "string" ? { ...cleanSvg(BUILTIN[name]), size: BUILTIN_SIZE[name] } : BUILTIN[name]);
    return null;
  }
  function renderProp() {
    if (!shown) return;
    shown.slot.replaceChildren();
    el.slotHead.replaceChildren();
    const def = propDef(st.prop);
    if (!def) return;
    const [vx, vy, vw, vh] = def.vb, onHead = st.propOn === "head";
    const size = onHead ? 34 : def.size ?? 32, sc = size / vw;
    const grip = def.grip ?? [vx + vw / 2, vy + vh / 2];
    const [gx, gy] = onHead ? [vx + vw / 2, vy + vh] : grip;
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", def.vb.join(" "));
    s.setAttribute("x", -(gx - vx) * sc);
    s.setAttribute("y", -(gy - vy) * sc);
    s.setAttribute("width", size);
    s.setAttribute("height", vh * sc);
    s.setAttribute("overflow", "visible");
    s.innerHTML = def.body;
    if (onHead) { el.slotHead.setAttribute("transform", `translate(${shown.head[0]} ${shown.head[1] + 4})`); el.slotHead.append(s); }
    else shown.slot.append(s);
  }
  function setProp(name, on = "hand", fromPlan = false) {
    if (name && !propDef(name)) {
      if (fromPlan) st.wantProp = { name, on, until: now() + 9000 };
      return false;
    }
    const changed = st.prop !== name || st.propOn !== on;
    st.prop = name; st.propOn = on; st.planProp = !!(name && fromPlan);
    if (changed) renderProp();
    return true;
  }

  // ---------- the frame loop ----------
  let last = now();
  function frame() {
    const t = now(), dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    // Where it is.
    const px = st.x, py = st.y;
    if (st.path) {
      const p = clamp((t - st.path.t0) / st.path.dur, 0, 1);
      [st.x, st.y] = pathAt(ease(p));
      if (p >= 1) st.path = null;
    } else {
      const a = avoidBox();
      if (a && overlap(charBox(st.x, st.y, st.scale), a) > 0) st.goal = inBounds(pushOut([st.x, st.y], a, 60));
      if (st.goal) {
        const dx = st.goal[0] - st.x, dy = st.goal[1] - st.y, dist = Math.hypot(dx, dy);
        const sp = Math.min(MAX_SPEED * 0.85, dist * 3.2 + 20);
        const k = 1 - Math.exp(-dt * 9);
        st.vx = lerp(st.vx, (dx / (dist || 1)) * sp, k);
        st.vy = lerp(st.vy, (dy / (dist || 1)) * sp, k);
        st.x += st.vx * dt; st.y += st.vy * dt;
        if (dist < 2) { st.goal = null; st.vx = st.vy = 0; }
      }
    }
    const vx = (st.x - px) / (dt || 1), vy = (st.y - py) / (dt || 1), speed = Math.hypot(vx, vy);
    const moving = speed > 40;
    // Arrived on top of text (a plan's end point, or the board changed): step to the nearest free spot.
    if (!st.path && !st.goal && t - st.settledAt > 700) {
      st.settledAt = t;
      const here = spotCost([st.x, st.y]);
      if (here > 400) {
        let best = null, bc = Infinity;
        for (let r = 40; r <= 200 && bc > 0; r += 40) for (let i = 0; i < 12; i++) {
          const p = inBounds([st.x + Math.cos((i * Math.PI) / 6) * r, st.y + Math.sin((i * Math.PI) / 6) * r]);
          const c = spotCost(p) + r * 2;
          if (c < bc) { bc = c; best = p; }
        }
        if (best && bc < here) st.goal = best;
      }
    }

    // Which drawing it shows.
    if (st.asUntil < t) st.as = null;
    const want = wantedName();
    if (!shown || shown.name !== want || shown.set !== active.id) { mount(want); st.popAt = t; }

    // How it moves.
    if (st.poseUntil < t) st.pose = null;
    if (st.lookUntil < t) st.look = null;
    const mood = st.mood;
    const pose = st.pose ?? (moving ? "walk" : mood === "thinking" ? "think" : mood === "writing" ? "write" : mood === "listening" ? "listen" : "idle");
    let look = st.look ?? (mood === "thinking" ? [st.x - 60, st.y - 120] : mood === "writing" && st.writing ? centre(st.writing) : null);
    const phase = t / 1000;
    let armL = 22 + Math.sin(phase * 1.3) * 3, armR = 22 + Math.sin(phase * 1.3 + 1) * 3;
    if (pose === "walk") { armL = 28 + Math.sin(phase * 11) * 18; armR = 28 - Math.sin(phase * 11) * 18; }
    else if (pose === "point" || pose === "present") {
      const lp = look ?? [st.x + st.pointSide * 100, st.y];
      const dx = lp[0] - st.x, dy = lp[1] - (st.y + 4);
      const ang = (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI;
      const a = clamp(pose === "present" ? Math.min(ang, 80) : ang, 10, 170);
      if (dx >= 0) armR = a; else armL = a;
    } else if (pose === "wave") armR = 145 + Math.sin(phase * 10) * 22;
    else if (pose === "think") { armR = 150; armL = 20; }
    else if (pose === "write") armR = 58 + Math.sin(phase * 14) * 8;
    else if (pose === "cheer") { armL = 150 + Math.sin(phase * 8) * 10; armR = 150 - Math.sin(phase * 8) * 10; }
    else if (pose === "shrug") { armL = armR = 78; }
    else if (pose === "listen") { armL = 150; armR = 20; }
    let pupX = 0, pupY = 0;
    if (look) {
      const dx = look[0] - st.x, dy = look[1] - st.y, n = Math.hypot(dx, dy) || 1;
      pupX = (dx / n) * 2.4; pupY = (dy / n) * 2.4;
    } else if (moving) pupX = clamp(vx / 150, -2.2, 2.2);
    let bob = moving ? -Math.abs(Math.sin(phase * 11)) * 5 : Math.sin(phase * 2.2) * 2.5;
    let tilt = moving ? clamp(vx / 45, -10, 10) : look ? clamp((look[0] - st.x) / 60, -5, 5) : 0;
    let shake = 0;
    for (const g of st.gestures) {
      const p = (t - g.t0) / g.dur;
      if (p > 1) continue;
      if (g.g === "nod") bob += Math.sin(p * Math.PI * 4) * 3;
      else if (g.g === "shake") shake += Math.sin(p * Math.PI * 6) * 6;
      else if (g.g === "jump") bob -= Math.sin(p * Math.PI) * 24;
      else if (g.g === "wave") armR = 145 + Math.sin(p * Math.PI * 8) * 22;
    }
    st.gestures = st.gestures.filter((g) => t - g.t0 < g.dur);
    // Blinks.
    if (t > st.blinkAt + 130 && Math.random() < dt / 3.5) st.blinkAt = t;
    const blink = t - st.blinkAt < 130 ? 0.1 : 1;

    const k = 1 - Math.exp(-dt * 12), kf = 1 - Math.exp(-dt * 25);
    const tg = { open: st.talk, eyeOpen: 1, armL, armR, tilt: tilt + shake, pupX, pupY, think: mood === "thinking" ? 1 : 0, bob };
    for (const key in cur) cur[key] = lerp(cur[key], tg[key], key === "open" || key === "bob" ? kf : k);

    // Draw.
    const pop = t - st.popAt < 260 ? 1 + 0.14 * Math.sin(((t - st.popAt) / 260) * Math.PI) : 1;
    const sc = st.scale * pop;
    el.root.setAttribute("transform", `translate(${st.x.toFixed(1)} ${st.y.toFixed(1)}) scale(${sc.toFixed(3)})`);
    el.bob.setAttribute("transform", `translate(0 ${cur.bob.toFixed(2)})`);
    el.shadow.setAttribute("rx", (24 + cur.bob * 0.4).toFixed(1));
    const sq = 1 + Math.min(0, cur.bob) * -0.004;
    el.body.setAttribute("transform", `rotate(${cur.tilt.toFixed(2)} 0 40) scale(${(2 - sq).toFixed(3)} ${sq.toFixed(3)})`);
    const P = shown.parts, set = (p, tr) => p && p.e.setAttribute("transform", tr);
    const around = (p, s) => (p?.bb ? `translate(${p.bb.x + p.bb.width / 2} ${p.bb.y + p.bb.height / 2}) scale(${s}) translate(${-(p.bb.x + p.bb.width / 2)} ${-(p.bb.y + p.bb.height / 2)})` : "");
    const armTr = (p, deg) => p?.pivot ? `rotate(${deg.toFixed(1)} ${p.pivot[0]} ${p.pivot[1]}) ${p.base}` : p?.base ?? "";
    set(P["arm-l"], armTr(P["arm-l"], cur.armL - 22));
    set(P["arm-r"], armTr(P["arm-r"], -(cur.armR - 22)));
    if (P["arm-r"]?.pivot) shown.slot.setAttribute("transform", `translate(${shown.hand[0]} ${shown.hand[1]}) rotate(${(cur.armR - 22).toFixed(1)})`);
    else shown.slot.setAttribute("transform", `translate(${shown.hand[0]} ${shown.hand[1]})`);
    const eo = Math.max(0.08, cur.eyeOpen * blink).toFixed(3);
    for (const p of [P["eye-l"], P["eye-r"]]) if (p?.bb) set(p, `${p.base} ${around(p, `1 ${eo}`)}`);
    for (const p of [P["pupil-l"], P["pupil-r"]]) set(p, `${p?.base ?? ""} translate(${cur.pupX.toFixed(2)} ${cur.pupY.toFixed(2)})`);
    // Talking: the open mouth shows, its height following the voice.
    const o = clamp(cur.open, 0, 1);
    if (P["mouth-open"]) {
      const talking = o > 0.1;
      if (P.mouth) P.mouth.e.setAttribute("opacity", talking ? "0" : "1");
      P["mouth-open"].e.setAttribute("opacity", talking ? "1" : "0");
      if (P["mouth-open"].bb) { const b = P["mouth-open"].bb, cx = b.x + b.width / 2; set(P["mouth-open"], `${P["mouth-open"].base} translate(${cx} ${b.y}) scale(${(0.85 + o * 0.15).toFixed(3)} ${(0.35 + o * 0.75).toFixed(3)}) translate(${-cx} ${-b.y})`); }
    } else if (P.mouth?.bb) set(P.mouth, `${P.mouth.base} ${around(P.mouth, `1 ${(1 + o * 1.4).toFixed(3)}`)}`);
    el.think.setAttribute("opacity", cur.think.toFixed(2));
    el.dots.setAttribute("transform", `translate(0 ${(Math.sin(phase * 3) * 1.5).toFixed(2)})`);
    requestAnimationFrame(frame);
  }
  mount("default");
  requestAnimationFrame(frame);

  // The pen comes out while a paper is written, unless a plan gave it something else to hold.
  function autoProp() {
    if (st.planProp) return;
    setProp(st.mood === "writing" ? "pen" : null);
  }
  function store(map, name, src) {
    const def = cleanSvg(src);
    if (!def) return false;
    map.set(name, { src: src.slice(0, 20000), def });
    return true;
  }

  return {
    // The app's state: idle, listening, thinking, speaking, writing.
    mood(m) {
      if (m === st.mood) return;
      st.mood = m;
      if (m !== "writing") st.writing = null;
      autoProp();
    },
    // 0..1, how open the mouth is while talking.
    talk(v) { st.talk = clamp(v, 0, 1); },
    // On a phone the board is small: the character grows a little so it stays readable.
    setScreenScale(s) { st.scale = clamp(0.55 / (s || 1), 0.95, 1.6); },
    // The board's size in board units (the paper shown): the layer and the bounds follow it.
    setBoard({ w, h } = {}) {
      if (!(w > 0 && h > 0) || (w === BOARD.w && h === BOARD.h)) return;
      Object.assign(BOARD, { w, h });
      Object.assign(BOUNDS, { x1: w - 45, y1: h - 48 });
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.setAttribute("width", w);
      svg.setAttribute("height", h);
      [st.x, st.y] = inBounds([st.x, st.y]);
      if (st.goal) st.goal = inBounds(st.goal);
      st.path = null;
    },
    // The elements of the paper on the board ({id, x, y, w, h}) and its text boxes, to stand beside things.
    setBoxes(b) { st.boxes = { els: b?.els ?? [], texts: b?.texts ?? [], hot: b?.hot ?? [] }; },
    // Where the student is dragging or sliding: the character keeps clear for a moment.
    avoid(x, y) {
      st.avoid = { x: x - 70, y: y - 70, w: 140, h: 140, until: now() + 2500 };
      if (st.path && overlap(charBox(st.x, st.y, st.scale), st.avoid) > 0) st.path = null;
    },
    avoidArea() { return avoidBox(); },
    pos() { return { x: Math.round(st.x), y: Math.round(st.y) }; },
    // Default move for a point: stand beside the target (not on it), look at it and point.
    pointAt(box, ms = 3000) {
      if (!box || !(box.w >= 0)) return;
      const [cx, cy] = centre(box);
      const k = st.scale;
      const cands = [[box.x + box.w + 55 * k, cy], [box.x - 55 * k, cy], [cx, box.y + box.h + 62 * k], [cx, box.y - 64 * k], [box.x + box.w + 44 * k, box.y - 44 * k], [box.x - 44 * k, box.y + box.h + 44 * k]].map(inBounds);
      const best = cands.map((p) => [p, spotCost(p, box) + Math.hypot(p[0] - st.x, p[1] - st.y) * 0.8]).sort((a, b) => a[1] - b[1])[0][0];
      if (!st.path) goTo(best);
      st.pointSide = cx >= best[0] ? 1 : -1;
      setLook([cx, cy], ms);
      setPose("point", ms);
    },
    // While a paper is being written: stay near the part being drawn, pen in hand.
    writingAt(region) {
      st.writing = region;
      if (!region || st.path) return;
      const right = region.x + region.w + 50 < BOUNDS.x1;
      goTo([right ? region.x + region.w + 50 : region.x - 50, region.y + Math.min(region.h, 300) * 0.4 + Math.sin(now() / 1500) * 25]);
    },
    // A sentence starts: run the plan's steps for it (timed within the sentence), or the default move.
    sentence({ steps = [], dur = 3000, pointBox = null, elapsed = 0 } = {}) {
      for (const id of st.timers) clearTimeout(id);
      st.timers = [];
      const moves = steps.some((s) => s.path);
      if (!moves && pointBox && !elapsed) this.pointAt(pointBox, dur);
      const hold = Math.max(800, dur - elapsed + 400);
      for (const s of steps) {
        const at = s.at * dur - elapsed, end = at + (s.duration ?? 0) * 1000;
        // A plan that comes late: a move or gesture whose moment has passed is dropped, but the version
        // to show and the object to hold still apply for the rest of the sentence.
        const pathPast = !!s.path && end < 0;
        if ((s.path ? pathPast : at < -300) && !s.as && s.prop === undefined) continue;
        const run = () => {
          if (s.path && !pathPast) startPath(s.path, Math.max(0.3, s.duration - Math.max(0, -at) / 1000), s.pose && s.pose !== "point" ? s.pose : "walk");
          if (s.pose && !(s.path && s.pose === "walk")) setPose(s.pose, s.path ? s.duration * 1000 + hold : hold);
          if (s.look) { const l = resolveLook(s.look); if (l) setLook(l, Math.max(hold, (s.duration ?? 0) * 1000 + 600)); }
          if (s.as) setAs(s.as, hold - Math.max(0, at));
          if (s.gesture && at > -300) gesture(s.gesture);
          if (s.prop !== undefined) setProp(s.prop, s.propOn ?? "hand", true);
        };
        if (at <= 0) run(); else st.timers.push(setTimeout(run, at));
      }
    },
    // Barge-in: stop at once and turn to the student.
    stop() {
      for (const id of st.timers) clearTimeout(id);
      st.timers = [];
      st.path = null; st.goal = null; st.vx = st.vy = 0;
      st.pose = st.as = st.look = st.wantAs = st.wantProp = null;
      st.planProp = false;
      autoProp();
    },
    turnToStudent() { this.stop(); gesture("jump"); },
    gesture,
    // This lesson's drawings, from the choreographer.
    hasBase: () => looks.has("base"),
    // The character shown now (its id), and the base drawing of a character.
    characterId: () => active.id,
    baseSvg: (id) => (setById(id) ?? active).looks.get("base")?.src ?? null,
    // The page on the board: its own character shows, if it has one (otherwise the current one stays).
    setPage(path) {
      st.page = path ?? null;
      const x = path != null && pageSet.get(path);
      if (x) activate(x);
    },
    // A new page keeps the character it was decided against, or gets a new one.
    keepForPage(path, id) { pageSet.set(path, setById(id) ?? active); if (st.page === path) activate(pageSet.get(path)); },
    newForPage(path, src) {
      const x = newSet();
      if (!store(x.looks, "base", src)) return false;
      sets.push(x);
      if (sets.length > 10) { const old = sets.splice(1, 1)[0]; for (const [k, v] of pageSet) if (v === old) pageSet.set(k, x); if (active === old) activate(x); }
      pageSet.set(path, x);
      if (st.page === path) activate(x);
      return x.id;
    },
    hasLook: (name) => name === "base" || looks.has(name),
    lookNames: () => [...looks.keys()].filter((n) => n !== "base"),
    hasProp: (name) => !!propDef(name),
    propNames: () => [...Object.keys(BUILTIN), ...props.keys()],
    // A version of a character (of the one shown now, or of character id).
    addLook(name, src, id) {
      name = normName(name);
      const x = setById(id) ?? active;
      if (!NAME.test(name) || !store(x.looks, name, src)) return false;
      if (x.looks.size > 16) x.looks.delete([...x.looks.keys()].find((n) => n !== "base"));
      if (x !== active) return true;
      if (shown?.name === name || (name === "base" && shown?.name === "default")) shown = null; // remount
      const w = st.wantAs;
      if (w && w.name === name && now() < w.until) { st.wantAs = null; setAs(name, w.ms - (now() - w.t0)); }
      return true;
    },
    addProp(name, src) {
      name = normName(name);
      if (!NAME.test(name) || BUILTIN[name] || !store(props, name, src)) return false;
      const w = st.wantProp;
      if (w && w.name === name && now() < w.until) { st.wantProp = null; setProp(name, w.on, true); }
      return true;
    },
    exportCast: () => ({
      sets: sets.map((x) => Object.fromEntries([...x.looks].map(([k, v]) => [k, v.src]))),
      pages: Object.fromEntries([...pageSet].map(([k, v]) => [k, sets.indexOf(v)])),
      active: sets.indexOf(active),
      props: Object.fromEntries([...props].map(([k, v]) => [k, v.src])),
    }),
    importCast(o) {
      props.clear(); pageSet.clear();
      const list = Array.isArray(o?.sets) ? o.sets.slice(0, 10) : [o?.looks ?? {}]; // older lessons: one character
      sets.length = 0;
      for (const l of list) {
        const x = newSet();
        for (const [k, v] of Object.entries(l ?? {})) if (typeof v === "string" && NAME.test(k)) store(x.looks, k, v);
        sets.push(x);
      }
      for (const [k, i] of Object.entries(o?.pages ?? {})) if (sets[i]) pageSet.set(k, sets[i]);
      for (const [k, v] of Object.entries(o?.props ?? {})) if (typeof v === "string" && NAME.test(k) && !BUILTIN[k]) store(props, k, v);
      active = sets[o?.active] ?? sets[0]; looks = active.looks;
      st.as = st.wantAs = st.wantProp = null;
      shown = null;
      setProp(null);
    },
    debug: () => ({ ...st, boxes: undefined, timers: st.timers.length, path: !!st.path, shown: shown?.name, character: active.id, characters: sets.length, pages: Object.fromEntries([...pageSet].map(([k, v]) => [k, v.id])), looks: [...looks.keys()], props: [...props.keys()] }),
  };
}
