// The character: a small mascot that lives on the board, above the papers, and moves to what the
// tutor is explaining. It is drawn once, as a puppet with named parts (body, eyes, brows, mouth,
// arms, hand, prop slots), and moved only by settings, so it always looks the same and moves smoothly.
//
// It plays action scripts (from the choreographer, api/choreo.js):
//   {"steps": [{"sentence": 1, "at": 0, "path": "M 120 80 C ...", "duration": 2.4, "pose": "walk", "look": "#vertex"},
//              {"sentence": 2, "at": 0.5, "emote": "surprised"}]}
// and without one it follows the app: floats when idle, thinks, listens, writes beside the part being
// drawn, and goes to the target of each point. Positions are in board units (1000 x 600).

const NS = "http://www.w3.org/2000/svg";
const BOUNDS = { x0: 45, x1: 955, y0: 58, y1: 552 }; // where the character's centre may go
const MAX_SPEED = 520; // board units per second: no teleporting
const R = 40; // about half the character's size, for keeping clear of things

export const POSES = ["idle", "walk", "point", "wave", "think", "write", "cheer", "shrug", "present", "listen"];
export const EMOTES = {
  neutral: { smile: 0.35, open: 0, browUp: 0, browTilt: 0, eyeOpen: 1 },
  happy: { smile: 1, open: 0.15, browUp: 0.3, browTilt: 0, eyeOpen: 0.85 },
  surprised: { smile: 0, open: 0.85, browUp: 1, browTilt: 0, eyeOpen: 1.3 },
  thinking: { smile: 0.05, open: 0, browUp: 0.5, browTilt: 0.6, eyeOpen: 0.95 },
  curious: { smile: 0.45, open: 0.1, browUp: 0.7, browTilt: 0.4, eyeOpen: 1.12 },
  confused: { smile: -0.3, open: 0.05, browUp: 0.3, browTilt: 1, eyeOpen: 1 },
  encouraging: { smile: 0.85, open: 0.1, browUp: 0.45, browTilt: 0, eyeOpen: 1 },
  proud: { smile: 1, open: 0.05, browUp: 0.1, browTilt: 0, eyeOpen: 0.6 },
  concerned: { smile: -0.5, open: 0, browUp: 0.4, browTilt: -0.8, eyeOpen: 1 },
  listening: { smile: 0.35, open: 0, browUp: 0.35, browTilt: 0, eyeOpen: 1.15 },
};
export const GESTURES = ["nod", "jump", "shake", "wave"];

// ---------- props ----------
// Each prop is an SVG held at its grip point. Built-in props ship here; others are drawn on demand
// by the choreographer, cleaned (shapes only) and kept for the lesson.
const BUILTIN = {
  pen: { vb: [0, 0, 40, 40], grip: [20, 22], size: 30, body: `<g transform="rotate(35 20 20)"><rect x="17" y="2" width="6" height="27" rx="2" fill="#ffd166" stroke="#1d3557" stroke-width="2"/><rect x="17" y="2" width="6" height="5" rx="1" fill="#e63946" stroke="#1d3557" stroke-width="2"/><path d="M17 29 L20 37 L23 29 Z" fill="#f4e1c1" stroke="#1d3557" stroke-width="2" stroke-linejoin="round"/><path d="M19 34.5 L20 37 L21 34.5 Z" fill="#1d3557"/></g>` },
  pointer: { vb: [0, 0, 60, 60], grip: [12, 48], size: 52, body: `<path d="M8 52 L52 8" stroke="#8d5524" stroke-width="5" stroke-linecap="round"/><path d="M46 14 L53 7" stroke="#e63946" stroke-width="6" stroke-linecap="round"/><path d="M8 52 L15 45" stroke="#1d3557" stroke-width="6" stroke-linecap="round"/>` },
  magnifier: { vb: [0, 0, 40, 40], grip: [9, 33], size: 36, body: `<path d="M8 34 L17 24" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/><circle cx="24" cy="16" r="11" fill="#cfefff" fill-opacity=".55" stroke="#1d3557" stroke-width="3"/><path d="M18 11 Q21 8 25 8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>` },
};

const PROP_TAGS = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop"]);
const PROP_ATTRS = new Set(["d", "cx", "cy", "r", "rx", "ry", "x", "y", "width", "height", "x1", "y1", "x2", "y2", "fx", "fy", "points", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity", "fill-opacity", "stroke-opacity", "fill-rule", "transform", "viewbox", "id", "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform"]);

// A prop drawn by the model, cleaned: only shapes and their styling, no scripts, links, styles,
// events or anything that could load from the network. Returns { vb, grip, size, body } or null.
export function cleanPropSvg(name, src) {
  if (typeof src !== "string" || src.length > 6000) return null;
  if (!/<svg\b[^>]*\bxmlns=/.test(src)) src = src.replace(/<svg\b/, `<svg xmlns="${NS}"`);
  let doc;
  try { doc = new DOMParser().parseFromString(src, "image/svg+xml"); } catch { return null; }
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return null;
  const pre = "p-" + String(name).replace(/[^\w-]/g, "").slice(0, 20) + "-";
  const walk = (el) => {
    for (const c of [...el.children]) {
      if (!PROP_TAGS.has(c.nodeName.toLowerCase())) { c.remove(); continue; }
      for (const a of [...c.attributes]) {
        const n = a.name.toLowerCase(), v = a.value;
        const ref = /url\(\s*#([\w-]+)\s*\)/.exec(v);
        if (!PROP_ATTRS.has(n) || /javascript|data:|@import|expression|\/\//i.test(v) || (/url\(/i.test(v) && !(ref && /^url\(\s*#[\w-]+\s*\)$/.test(v.trim())))) c.removeAttribute(a.name);
        else if (n === "id") c.setAttribute("id", pre + v.replace(/[^\w-]/g, ""));
        else if (ref) c.setAttribute(a.name, `url(#${pre}${ref[1]})`);
      }
      walk(c);
    }
  };
  walk(root);
  for (const c of [...root.childNodes]) if (c.nodeType !== 1) c.remove();
  const vb = (root.getAttribute("viewBox") || "0 0 40 40").trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) return null;
  const body = [...root.children].map((c) => new XMLSerializer().serializeToString(c)).join("").replace(/ xmlns="[^"]*"/g, "");
  if (!body) return null;
  return { vb, grip: [vb[0] + vb[2] / 2, vb[1] + vb[3] / 2], size: 30, body };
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
    if (s.emote in EMOTES) step.emote = s.emote;
    if (GESTURES.includes(s.gesture)) step.gesture = s.gesture;
    if (typeof s.look === "string" && /^#[\w-]{1,60}$/.test(s.look)) step.look = s.look;
    else if (Array.isArray(s.look) && s.look.length === 2 && s.look.every((v) => isFinite(v))) step.look = s.look.map(Number);
    if (s.prop === null || (typeof s.prop === "string" && /^[\w -]{1,40}$/.test(s.prop))) step.prop = s.prop === null ? null : s.prop.trim().toLowerCase();
    if (s.propOn === "head" || s.propOn === "hand") step.propOn = s.propOn;
    if (Object.keys(step).length > 2) steps.push(step);
  }
  return steps;
}

// ---------- helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const inBounds = ([x, y]) => [clamp(x, BOUNDS.x0, BOUNDS.x1), clamp(y, BOUNDS.y0, BOUNDS.y1)];
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const charBox = (x, y, s = 1) => ({ x: x - 34 * s, y: y - 52 * s, w: 68 * s, h: 96 * s });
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

// ---------- the puppet ----------
const PUPPET = `
<defs>
  <radialGradient id="ch-grad" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#6ee7d8"/><stop offset=".55" stop-color="#2a9d8f"/><stop offset="1" stop-color="#1f7a70"/></radialGradient>
  <filter id="ch-soft" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#000" flood-opacity=".25"/></filter>
</defs>
<g id="ch" filter="url(#ch-soft)">
  <ellipse id="ch-shadow" cx="0" cy="44" rx="24" ry="6" fill="#000" opacity=".16"/>
  <g id="ch-bob">
    <g id="ch-body">
      <path id="ch-antenna" d="M0 -32 Q3 -44 10 -49" stroke="#1d3557" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle id="ch-bulb" cx="11" cy="-50" r="5" fill="#ffd166" stroke="#1d3557" stroke-width="2"/>
      <g id="ch-armL"><path d="M0 0 Q-5 13 0 25" stroke="#1d3557" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M0 0 Q-5 13 0 25" stroke="#2a9d8f" stroke-width="4.5" fill="none" stroke-linecap="round"/><circle cx="0" cy="26" r="5.5" fill="#ffe8cc" stroke="#1d3557" stroke-width="2"/><g id="ch-slotL"></g></g>
      <g id="ch-armR"><path d="M0 0 Q5 13 0 25" stroke="#1d3557" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M0 0 Q5 13 0 25" stroke="#2a9d8f" stroke-width="4.5" fill="none" stroke-linecap="round"/><circle cx="0" cy="26" r="5.5" fill="#ffe8cc" stroke="#1d3557" stroke-width="2"/><g id="ch-slotR"></g></g>
      <ellipse rx="33.5" ry="35.5" fill="#1d3557"/>
      <ellipse rx="32" ry="34" fill="#fff"/>
      <ellipse id="ch-shape" rx="29.5" ry="31.5" fill="url(#ch-grad)"/>
      <ellipse cx="0" cy="14" rx="17" ry="11" fill="#fff" opacity=".22"/>
      <g id="ch-face">
        <circle cx="-17" cy="7" r="4.5" fill="#ff8fa3" opacity=".55"/><circle cx="17" cy="7" r="4.5" fill="#ff8fa3" opacity=".55"/>
        <g id="ch-eyes">
          <g id="ch-eyeL" transform="translate(-10.5 -5)"><ellipse rx="7.5" ry="8.5" fill="#fff" stroke="#1d3557" stroke-width="1.6"/><circle id="ch-pupL" r="4" fill="#1d3557"/><circle id="ch-glintL" cx="1.3" cy="-1.6" r="1.3" fill="#fff"/></g>
          <g id="ch-eyeR" transform="translate(10.5 -5)"><ellipse rx="7.5" ry="8.5" fill="#fff" stroke="#1d3557" stroke-width="1.6"/><circle id="ch-pupR" r="4" fill="#1d3557"/><circle id="ch-glintR" cx="1.3" cy="-1.6" r="1.3" fill="#fff"/></g>
        </g>
        <path id="ch-brows" stroke="#1d3557" stroke-width="2.6" fill="none" stroke-linecap="round"/>
        <path id="ch-mouth" fill="#7a2e3a" stroke="#1d3557" stroke-width="1.4" stroke-linejoin="round"/>
      </g>
      <g id="ch-slotHead"></g>
    </g>
  </g>
  <g id="ch-think" opacity="0"><circle cx="30" cy="-46" r="3" fill="#fff" stroke="#1d3557" stroke-width="1.5"/><circle cx="38" cy="-56" r="4" fill="#fff" stroke="#1d3557" stroke-width="1.5"/><g id="ch-dots"><ellipse cx="54" cy="-72" rx="17" ry="11" fill="#fff" stroke="#1d3557" stroke-width="1.5"/><circle cx="46" cy="-72" r="2.2" fill="#1d3557"/><circle cx="54" cy="-72" r="2.2" fill="#1d3557"/><circle cx="62" cy="-72" r="2.2" fill="#1d3557"/></g></g>
</g>`;

export function createCharacter(layer) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 1000 600");
  svg.setAttribute("width", "1000");
  svg.setAttribute("height", "600");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = PUPPET + `<path id="ch-measure" d="M0 0" fill="none" stroke="none"/>`;
  layer.append(svg);
  const $ = (id) => svg.getElementById(id);
  const el = { root: $("ch"), bob: $("ch-bob"), body: $("ch-body"), armL: $("ch-armL"), armR: $("ch-armR"), face: $("ch-face"), eyeL: $("ch-eyeL"), eyeR: $("ch-eyeR"), pupL: $("ch-pupL"), pupR: $("ch-pupR"), brows: $("ch-brows"), mouth: $("ch-mouth"), think: $("ch-think"), dots: $("ch-dots"), bulb: $("ch-bulb"), shadow: $("ch-shadow"), slotL: $("ch-slotL"), slotR: $("ch-slotR"), slotHead: $("ch-slotHead"), measure: $("ch-measure") };

  const st = {
    x: 925, y: 520, vx: 0, vy: 0,
    goal: null, path: null,
    mood: "idle", // from the app: idle, listening, thinking, speaking, writing
    pose: null, poseUntil: 0, emote: null, emoteUntil: 0, look: null, lookUntil: 0,
    talk: 0, gestures: [], timers: [],
    prop: null, propOn: "hand", planProp: false,
    boxes: { els: [], texts: [], hot: [] }, home: [925, 520], avoid: null,
    scale: 1.12, blinkAt: 0, settledAt: 0, idleSince: performance.now(), writing: null, pointSide: 1,
  };
  const props = new Map(); // drawn props, kept for the lesson
  const cur = { smile: 0.35, open: 0, browUp: 0, browTilt: 0, eyeOpen: 1, armL: 22, armR: 22, tilt: 0, faceX: 0, faceY: 0, pupX: 0, pupY: 0, think: 0, bob: 0 };

  // ---------- movement ----------
  const now = () => performance.now();
  const avoidBox = () => (st.avoid && st.avoid.until > now() ? st.avoid : null);
  // How bad a standing spot is: covering text, the student's hands, or (for pointing) the target.
  function spotCost([x, y], target) {
    const cb = charBox(x, y, st.scale);
    let c = 0;
    for (const t of st.boxes.texts) c += overlap(cb, t) * 3;
    for (const h of st.boxes.hot) c += overlap(cb, { x: h.x - 6, y: h.y - 6, w: h.w + 12, h: h.h + 12 }) * 8;
    for (const e of st.boxes.els) if (e.w * e.h < 0.25 * 1000 * 600) c += overlap(cb, e) * 0.5;
    if (target) c += overlap(cb, { x: target.x - 8, y: target.y - 8, w: target.w + 16, h: target.h + 16 }) * 12;
    const a = avoidBox();
    if (a) c += overlap(cb, a) * 20;
    return c;
  }
  function chooseHome() {
    const cands = [[925, 520], [75, 520], [925, 95], [75, 95], [500, 540], [925, 300], [75, 300]];
    st.home = cands.map((p) => [p, spotCost(p) + Math.hypot(p[0] - st.home[0], p[1] - st.home[1]) * 0.5]).sort((a, b) => a[1] - b[1])[0][0];
  }
  function goTo(p) { st.goal = inBounds(p); st.idleSince = now(); }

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

  // ---------- expression ----------
  function setPose(p, ms) { st.pose = p; st.poseUntil = now() + ms; }
  function setEmote(e, ms) { st.emote = e; st.emoteUntil = now() + ms; }
  function setLook(l, ms) { st.look = l; st.lookUntil = now() + ms; }
  function gesture(g) { st.gestures.push({ g, t0: now(), dur: g === "wave" ? 1400 : g === "jump" ? 550 : 700 }); }
  function resolveLook(l) {
    if (Array.isArray(l)) return l;
    if (typeof l === "string") { const e = st.boxes.els.find((b) => "#" + b.id === l); if (e) return centre(e); }
    return null;
  }

  // ---------- props ----------
  function propDef(name) { return BUILTIN[name] ?? props.get(name) ?? null; }
  function renderProp() {
    for (const s of [el.slotR, el.slotHead]) s.replaceChildren();
    const def = st.prop && propDef(st.prop);
    if (!def) return;
    const [vx, vy, vw, vh] = def.vb, onHead = st.propOn === "head";
    const size = onHead ? 34 : def.size, sc = size / vw;
    const gx = onHead ? vx + vw / 2 : def.grip[0], gy = onHead ? vy + vh : def.grip[1];
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", def.vb.join(" "));
    s.setAttribute("x", -(gx - vx) * sc);
    s.setAttribute("y", -(gy - vy) * sc + (onHead ? -29 : 0));
    s.setAttribute("width", size);
    s.setAttribute("height", vh * sc);
    s.setAttribute("overflow", "visible");
    s.innerHTML = def.body;
    (onHead ? el.slotHead : el.slotR).append(s);
  }
  function setProp(name, on = "hand", fromPlan = false) {
    if (name && !propDef(name)) return false;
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
      if (!st.goal && st.mood === "idle" && t - st.idleSince > 2500 && Math.hypot(st.x - st.home[0], st.y - st.home[1]) > 30) st.goal = st.home;
      const a = avoidBox();
      if (a && overlap(charBox(st.x, st.y), a) > 0) st.goal = inBounds(pushOut([st.x, st.y], a, 60));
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

    // What it shows.
    if (st.poseUntil < t) st.pose = null;
    if (st.emoteUntil < t) st.emote = null;
    if (st.lookUntil < t) st.look = null;
    const mood = st.mood;
    const pose = st.pose ?? (moving ? "walk" : mood === "thinking" ? "think" : mood === "writing" ? "write" : mood === "listening" ? "listen" : "idle");
    const emote = st.emote ?? (mood === "thinking" ? "thinking" : mood === "listening" ? "listening" : mood === "writing" ? "curious" : mood === "speaking" ? "happy" : "neutral");
    const tg = { ...EMOTES[emote] };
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
    else if (pose === "shrug") { armL = armR = 78; tg.browUp = Math.max(tg.browUp, 0.8); }
    else if (pose === "listen") { armL = 150; armR = 20; }
    let faceX = 0, faceY = 0, pupX = 0, pupY = 0;
    if (look) {
      const dx = look[0] - st.x, dy = look[1] - st.y, n = Math.hypot(dx, dy) || 1;
      faceX = (dx / n) * 4.5; faceY = (dy / n) * 3; pupX = (dx / n) * 2.7; pupY = (dy / n) * 2.7;
    } else if (moving) { faceX = clamp(vx / 120, -4, 4); pupX = clamp(vx / 150, -2.5, 2.5); }
    let bob = moving ? -Math.abs(Math.sin(phase * 11)) * 5 : Math.sin(phase * 2.2) * 2.5;
    let tilt = moving ? clamp(vx / 45, -10, 10) : emote === "curious" ? 7 : emote === "confused" ? -7 : 0;
    for (const g of st.gestures) {
      const p = (t - g.t0) / g.dur;
      if (p > 1) continue;
      if (g.g === "nod") faceY += Math.sin(p * Math.PI * 4) * 3;
      else if (g.g === "shake") faceX += Math.sin(p * Math.PI * 6) * 3.5;
      else if (g.g === "jump") bob -= Math.sin(p * Math.PI) * 24;
      else if (g.g === "wave") armR = 145 + Math.sin(p * Math.PI * 8) * 22;
    }
    st.gestures = st.gestures.filter((g) => t - g.t0 < g.dur);
    // Talking: the mouth follows the voice.
    tg.open = Math.max(tg.open, st.talk);
    // Blinks.
    if (t > st.blinkAt + 130 && Math.random() < dt / 3.5) st.blinkAt = t;
    const blink = t - st.blinkAt < 130 ? 0.1 : 1;

    const k = 1 - Math.exp(-dt * 12), kf = 1 - Math.exp(-dt * 25);
    Object.assign(tg, { armL, armR, tilt, faceX, faceY, pupX, pupY, think: mood === "thinking" ? 1 : 0, bob });
    for (const key in cur) cur[key] = lerp(cur[key], tg[key], key === "open" || key === "bob" ? kf : k);

    // Draw.
    const sc = st.scale;
    el.root.setAttribute("transform", `translate(${st.x.toFixed(1)} ${st.y.toFixed(1)}) scale(${sc.toFixed(3)})`);
    el.bob.setAttribute("transform", `translate(0 ${cur.bob.toFixed(2)})`);
    el.shadow.setAttribute("rx", (24 + cur.bob * 0.4).toFixed(1));
    const sq = 1 + Math.min(0, cur.bob) * -0.004;
    el.body.setAttribute("transform", `rotate(${cur.tilt.toFixed(2)}) scale(${(2 - sq).toFixed(3)} ${sq.toFixed(3)})`);
    el.armL.setAttribute("transform", `translate(-24 4) rotate(${cur.armL.toFixed(1)})`);
    el.armR.setAttribute("transform", `translate(24 4) rotate(${(-cur.armR).toFixed(1)})`);
    el.slotR.setAttribute("transform", `translate(0 26) rotate(${cur.armR.toFixed(1)})`);
    el.face.setAttribute("transform", `translate(${cur.faceX.toFixed(2)} ${cur.faceY.toFixed(2)})`);
    const eo = Math.max(0.08, cur.eyeOpen * blink);
    el.eyeL.setAttribute("transform", `translate(-10.5 -5) scale(1 ${eo.toFixed(3)})`);
    el.eyeR.setAttribute("transform", `translate(10.5 -5) scale(1 ${eo.toFixed(3)})`);
    for (const p of [el.pupL, el.pupR]) { p.setAttribute("cx", cur.pupX.toFixed(2)); p.setAttribute("cy", cur.pupY.toFixed(2)); }
    const by = -17 - cur.browUp * 4, bt = cur.browTilt * 2.5;
    el.brows.setAttribute("d", `M-17 ${(by + bt).toFixed(1)} Q-11 ${(by - 2.5).toFixed(1)} -5 ${(by - bt).toFixed(1)} M5 ${(by - bt).toFixed(1)} Q11 ${(by - 2.5).toFixed(1)} 17 ${(by + bt).toFixed(1)}`);
    const o = clamp(cur.open, 0, 1), sm = cur.smile, w = 8.5 - o * 2.5, cy = 11 - sm * 2.2;
    el.mouth.setAttribute("d", `M${-w} ${cy.toFixed(1)} Q0 ${(cy + sm * 2.5 - o * 1.5).toFixed(1)} ${w} ${cy.toFixed(1)} Q0 ${(cy + 1.5 + sm * 5 + o * 12).toFixed(1)} ${-w} ${cy.toFixed(1)} Z`);
    el.think.setAttribute("opacity", cur.think.toFixed(2));
    el.dots.setAttribute("transform", `translate(0 ${(Math.sin(phase * 3) * 1.5).toFixed(2)})`);
    el.bulb.setAttribute("fill", mood === "thinking" && Math.sin(phase * 6) > 0 ? "#fff3b0" : "#ffd166");
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // The pen comes out while a paper is written, unless a plan gave it something else to hold.
  function autoProp() {
    if (st.planProp) return;
    setProp(st.mood === "writing" ? "pen" : null);
  }

  return {
    // The app's state: idle, listening, thinking, speaking, writing.
    mood(m) {
      if (m === st.mood) return;
      st.mood = m;
      if (m !== "writing") st.writing = null;
      if (m === "idle") st.idleSince = now();
      autoProp();
    },
    // 0..1, how open the mouth is while talking.
    talk(v) { st.talk = clamp(v, 0, 1); },
    // On a phone the board is small: the character grows a little so it stays readable.
    setScreenScale(s) { st.scale = clamp(0.62 / (s || 1), 1.12, 1.8); },
    // The elements of the paper on the board ({id, x, y, w, h}) and its text boxes, to stand beside things.
    setBoxes(b) { st.boxes = { els: b?.els ?? [], texts: b?.texts ?? [], hot: b?.hot ?? [] }; chooseHome(); },
    // Where the student is dragging or sliding: the character keeps clear for a moment.
    avoid(x, y) {
      st.avoid = { x: x - 70, y: y - 70, w: 140, h: 140, until: now() + 2500 };
      if (st.path && overlap(charBox(st.x, st.y), st.avoid) > 0) st.path = null;
    },
    avoidArea() { return avoidBox(); },
    pos() { return { x: Math.round(st.x), y: Math.round(st.y) }; },
    // Default move for a point: stand beside the target (not on it), look at it and point.
    pointAt(box, ms = 3000) {
      if (!box || !(box.w >= 0)) return;
      const [cx, cy] = centre(box);
      const k = st.scale;
      const cands = [[box.x + box.w + 50 * k, cy], [box.x - 50 * k, cy], [cx, box.y + box.h + 58 * k], [cx, box.y - 60 * k], [box.x + box.w + 40 * k, box.y - 40 * k], [box.x - 40 * k, box.y + box.h + 40 * k]].map(inBounds);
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
      const right = region.x + region.w + 46 < BOUNDS.x1;
      goTo([right ? region.x + region.w + 46 : region.x - 46, region.y + Math.min(region.h, 300) * 0.4 + Math.sin(now() / 1500) * 25]);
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
        if (end < 0 || (at < -300 && !s.path)) continue; // already past
        const run = () => {
          if (s.path) startPath(s.path, Math.max(0.3, s.duration - Math.max(0, -at) / 1000), s.pose && s.pose !== "point" ? s.pose : "walk");
          if (s.pose && !(s.path && s.pose === "walk")) setPose(s.pose, s.path ? s.duration * 1000 + hold : hold);
          if (s.look) { const l = resolveLook(s.look); if (l) setLook(l, Math.max(hold, (s.duration ?? 0) * 1000 + 600)); }
          if (s.emote) setEmote(s.emote, Math.max(1600, hold));
          if (s.gesture) gesture(s.gesture);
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
      st.pose = st.emote = st.look = null;
      st.planProp = false;
      autoProp();
    },
    turnToStudent() { this.stop(); setEmote("listening", 2500); gesture("jump"); },
    gesture,
    hasProp: (name) => !!propDef(name),
    propNames: () => [...Object.keys(BUILTIN), ...props.keys()],
    // A prop drawn by the model: cleaned, then kept for the lesson.
    addProp(name, svgText) {
      name = String(name ?? "").trim().toLowerCase();
      if (!/^[\w -]{1,40}$/.test(name) || BUILTIN[name]) return false;
      const def = cleanPropSvg(name, svgText);
      if (!def) return false;
      props.set(name, def);
      return true;
    },
    exportProps: () => Object.fromEntries([...props].map(([k, v]) => [k, v])),
    importProps(o) {
      props.clear();
      for (const [k, v] of Object.entries(o ?? {})) if (v?.body && Array.isArray(v.vb)) props.set(k, { vb: v.vb, grip: v.grip ?? [v.vb[0] + v.vb[2] / 2, v.vb[1] + v.vb[3] / 2], size: v.size ?? 30, body: cleanPropSvg(k, `<svg xmlns="${NS}" viewBox="${v.vb.join(" ")}">${v.body}</svg>`)?.body ?? "" });
      setProp(null);
    },
    debug: () => ({ ...st, boxes: undefined, timers: st.timers.length, path: !!st.path }),
  };
}
