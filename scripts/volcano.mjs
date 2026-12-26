// Builds the volcano drawing of pages/coming-soon.html and the share image: node scripts/volcano.mjs > volcano.svg
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const n = (v) => +v.toFixed(1);
const wave = (a, f, p) => (x) => a * Math.sin(x * f + p) + a * .5 * Math.sin(x * f * 2.3 + p * 1.7);
// smooth path through points (Catmull-Rom)
const curve = (pts, start = true) => { let d = start ? `M${n(pts[0][0])} ${n(pts[0][1])}` : "";
  for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`; } return d; };
const X0 = -800, X1 = 2400; const CX = 800, G = 330, TOP = 132, R = 310, r0 = 34;
// flank of layer k (0 = surface): height at distance d from the axis
const H = [198, 168, 140, 112, 84, 56, 30], RAD = [310, 292, 272, 250, 224, 192, 150];
const flank = (k, side) => { const pts = []; const w = wave(k ? 1.6 : 2.4, .045, k * 1.9 + side);
  for (let i = 0; i <= 9; i++) { const t = i / 9, d = r0 - 6 + (RAD[k] - r0 + 6) * t; pts.push([CX + side * d, G - H[k] * Math.pow(1 - t, 1.55) + (i && i < 9 ? w(d) : 0)]); } return pts; };
const layer = (k) => { const L = flank(k, -1).reverse(), Rr = flank(k, 1); return curve(L) + `L${n(Rr[0][0])} ${n(Rr[0][1])}` + curve(Rr, false) + "Z"; };
const band = (y0, a, f, p, y1 = 566) => { const w = wave(a, f, p), pts = []; for (let x = X0; x <= X1; x += 100) pts.push([x, y0 + w(x)]); return { d: curve(pts) + `V${y1}H${X0}Z`, line: curve(pts), w }; };
const out = []; const add = (s) => out.push(s);
const LAYERS = ["#5f8a63", "#e08a4f", "#a8483f", "#efb45f", "#7d3b52", "#dd7440", "#5a2f4c"];
const sky = [];
// ---- defs
add(`<defs><linearGradient id="vm" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fda030"/><stop offset=".2" stop-color="#ef5a1c"/><stop offset=".6" stop-color="#fb8a24"/><stop offset="1" stop-color="#ffc83d"/></linearGradient>
<linearGradient id="vk" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffe08a" stop-opacity="0"/><stop offset=".3" stop-color="#ffe08a" stop-opacity=".8"/><stop offset="1" stop-color="#fff0b8"/></linearGradient>
<radialGradient id="vc" cx=".5" cy=".5" r=".55"><stop offset="0" stop-color="#ffd95a"/><stop offset=".45" stop-color="#fb8a24"/><stop offset="1" stop-color="#d5301d"/></radialGradient>
<radialGradient id="vg"><stop offset="0" stop-color="#ffb347" stop-opacity=".75"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
<linearGradient id="vs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f3ea"/><stop offset="1" stop-color="#fbd9b4"/></linearGradient></defs>`);
add(`<rect x="-800" y="-70" width="3200" height="415" fill="url(#vs)" class="f" style="--d:0s"/>`);
// ---- far hills and sea of clouds
const hill = (y, a, f, p, c, d) => add(`<path class="f" style="--d:${d}s" fill="${c}" d="${band(y, a, f, p, 345).d}"/>`);
hill(268, 24, .0072, 2.2, "#f3c3a0", .1); hill(292, 16, .0105, .6, "#d99a8c", .2); hill(312, 9, .016, 3.4, "#8fae93", .3);
// ---- smoke behind the crater (soft round puffs, two tones, one path each)
const puffs = [[800, 92, 34], [772, 66, 38], [826, 56, 42], [786, 28, 44], [848, 14, 46], [906, -6, 44], [962, -22, 40], [880, 34, 30]];
const circ = ([x, y, r], dx = 0, dy = 0, s = 1) => `M${n(x + dx - r * s)} ${n(y + dy)}a${n(r * s)} ${n(r * s)} 0 1 0 ${n(2 * r * s)} 0a${n(r * s)} ${n(r * s)} 0 1 0 ${n(-2 * r * s)} 0`;
add(`<g class="smoke"><path class="f" style="--d:2.7s" fill="#8d6f86" d="${puffs.map((p) => circ(p, 6, 6)).join("")}"/><path class="f" style="--d:2.8s" fill="#bd9aa3" d="${puffs.map((p) => circ(p, -3, -3, .88)).join("")}"/><path class="f" style="--d:2.9s" fill="#e9c4b6" d="${puffs.map((p) => circ(p, -9, -9, .55)).join("")}"/></g>`);
add(`<circle class="f glow" style="--d:2.5s" cx="800" cy="128" r="120" fill="url(#vg)"/>`);
// ---- underground
const B = [[326, 3, .013, 1, "#5f8a63"], [344, 4, .012, 1.4, "#b5653f"], [382, 7, .009, 2.6, "#e2a35c"], [418, 8, .0078, .4, "#94445a"], [462, 9, .0085, 3.7, "#5b3157"], [512, 8, .0095, 1.2, "#1f3a33"]];
const lines = [];
B.forEach(([y, a, f, p, c], i) => { const b = band(y, a, f, p); add(`<path class="f" style="--d:${n(.5 + i * .16)}s" fill="${c}" d="${b.d}"/>`); if (i && i < 5) lines.push(b.w); });
// grain in the rock: short dashes and stones that follow the strata
const dash = (y, h, w, c, op, count, len) => { let d = ""; for (let i = 0; i < count; i++) { const x = X0 + rnd() * 3200, yy = y + rnd() * h + w(x); d += `M${n(x)} ${n(yy)}l${n(len * (.5 + rnd()))} ${n(rnd() * 3 - 1.5)}`; } add(`<path class="f" style="--d:1.3s" d="${d}" stroke="${c}" stroke-width="3" stroke-linecap="round" fill="none" opacity="${op}"/>`); };
dash(354, 24, lines[0], "#8b4630", .6, 80, 22); dash(394, 20, lines[1], "#c27a3c", .7, 80, 26); dash(432, 26, lines[2], "#6d2c46", .7, 80, 22); dash(474, 18, lines[3], "#7d4a77", .7, 70, 26);
let stones = ""; for (let i = 0; i < 50; i++) { const x = X0 + rnd() * 3200, y = 392 + rnd() * 16 + lines[1](x), r = 3 + rnd() * 5; stones += `M${n(x)} ${n(y)}q${n(r)} ${n(-r * 1.2)} ${n(r * 2)} 0q${n(-r)} ${n(r)} ${n(-r * 2)} 0`; }
add(`<path class="f" style="--d:1.3s" fill="#f6d394" d="${stones}"/>`);
// ---- the mountain: nested layers
const outline = curve(flank(0, -1).reverse()) + "L" + flank(0, 1)[0].map(n).join(" ") + curve(flank(0, 1), false);
LAYERS.forEach((c, k) => add(`<path class="f" style="--d:${n(.75 + k * .14)}s" fill="${c}" d="${layer(k)}"/>`));
// thin light seams between layers
add(`<path class="f" style="--d:1.8s" fill="none" stroke="#fff3dc" stroke-opacity=".38" stroke-width="2" d="${[1, 2, 3, 4, 5].map((k) => curve(flank(k, -1)) + curve(flank(k, 1))).join("")}"/>`);
// ---- magma: chamber, conduit, side vent
const conduit = (w0, w1, dx = 0) => { const L = [], Rr = [], ww = wave(3.2, .05, 1); for (let i = 0; i <= 12; i++) { const t = i / 12, y = 455 - (455 - TOP - 2) * t, w = w0 + (w1 - w0) * Math.pow(t, 3) + 10 * Math.pow(1 - t, 6); L.push([CX - w + ww(y) + dx, y]); Rr.push([CX + w + ww(y * 1.1) + dx, y]); } return curve(L) + `L${n(Rr[12][0])} ${n(Rr[12][1])}` + curve(Rr.reverse(), false) + "Z"; };
const blob = (rx, ry, wob) => { const p = []; for (let i = -1; i <= 17; i++) { const a = i / 16 * Math.PI * 2, k = 1 + wob * Math.sin(a * 3 + 1) + wob * .6 * Math.sin(a * 5), c = Math.cos(a), s = Math.sin(a), sq = (v) => Math.sign(v) * Math.pow(Math.abs(v), .86); p.push([CX + sq(c) * rx * k, 472 + sq(s) * ry * k]); } let d = `M${n(p[1][0])} ${n(p[1][1])}`; for (let i = 1; i < 17; i++) { const [p0, p1, p2, p3] = [p[i - 1], p[i], p[i + 1], p[i + 2]]; d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`; } return d + "Z"; };
const dike = "M806 291C842 284 874 268 903 243L914 247C884 281 848 298 806 309Z";
add(`<path class="f" style="--d:1.7s" fill="#3a1c33" d="${blob(192, 52, .045)}${conduit(21, 33)}M800 283C838 276 868 260 894 238L922 246C890 290 850 306 800 317Z"/>`);
add(`<g class="rise"><path fill="url(#vc)" d="${blob(176, 41, .05)}"/><path fill="url(#vm)" d="${conduit(12.5, 30)}"/><path fill="#fb8a24" d="${dike}"/><path fill="url(#vk)" d="${conduit(3.5, 13, -2)}"/></g>`);
let bub = ""; for (let i = 0; i < 16; i++) { const a = rnd() * 6.28, q = Math.sqrt(rnd()) * .8; bub += circ([CX + Math.cos(a) * 160 * q, 474 + Math.sin(a) * 34 * q, 2.5 + rnd() * 4.5]); }
add(`<path class="f" style="--d:2.4s" fill="#fff0a8" opacity=".8" d="${bub}"/>`);
// ---- eruption
// each jet is a tapered arc that ends in a drop
const jets = [[-104, 112, 8], [-62, 46, 14], [-26, 6, 26], [18, -8, 20], [58, 34, 12], [98, 104, 6], [-140, 168, 26], [138, 160, 22], [40, 78, 40], [-44, 88, 44]];
const arc = (x, y, h, w) => { const P = [800 + x * .1, 136], Q = [800 + x * .5, h - 20], E = [800 + x, y], L = [], Rr = []; for (let i = 0; i <= 5; i++) { const t = i / 5, u = 1 - t, px = u * u * P[0] + 2 * u * t * Q[0] + t * t * E[0], py = u * u * P[1] + 2 * u * t * Q[1] + t * t * E[1]; let tx = 2 * u * (Q[0] - P[0]) + 2 * t * (E[0] - Q[0]), ty = 2 * u * (Q[1] - P[1]) + 2 * t * (E[1] - Q[1]); const l = Math.hypot(tx, ty) || 1, ww = w * (1 - t * .72); L.push([px - ty / l * ww, py + tx / l * ww]); Rr.push([px + ty / l * ww, py - tx / l * ww]); } return curve(L) + `L${n(Rr[5][0])} ${n(Rr[5][1])}` + curve(Rr.reverse(), false) + "Z" + circ([E[0], E[1] + 2, w * .62]); };
const drops = [[-122, 74, 3.6], [-84, 8, 3], [-6, -34, 3.4], [40, -30, 2.6], [84, 4, 3.4], [122, 70, 3], [150, 118, 2.6], [-152, 122, 2.8]];
add(`<g class="burst"><path fill="#e23a1c" d="${jets.map(([x, y, h]) => arc(x, y, h, 7)).join("")}${drops.map(([x, y, r]) => circ([800 + x, y, r + 1.6])).join("")}"/><path fill="#fb8a24" d="${jets.map(([x, y, h]) => arc(x, y, h, 4.4)).join("")}${drops.map(([x, y, r]) => circ([800 + x, y, r])).join("")}"/><path fill="#ffe08a" d="${jets.map(([x, y, h]) => arc(x, y, h, 1.8)).join("")}"/></g>`);
// lava running down over the surface
const lava = (k, side, t1, w) => { const p = flank(0, side).slice(0, t1), q = p.map(([x, y], i) => [x, y + w * (1 - i / (t1 * 1.15)) + 3]); return curve(p.map(([x, y]) => [x, y - 4])) + `Q${n(p.at(-1)[0] + side * 9)} ${n(p.at(-1)[1] + 4)} ${n(q.at(-1)[0])} ${n(q.at(-1)[1])}` + curve(q.reverse(), false) + "Z"; };
add(`<g class="burst"><path fill="#e23a1c" d="${lava(0, -1, 6, 15)}${lava(0, 1, 5, 15)}"/><path fill="#ffb02e" d="${lava(0, -1, 4, 7)}${lava(0, 1, 3, 7)}"/><path fill="#fb8a24" d="M897 243q12 -9 24 -2q10 12 17 20q9 12 20 18q-20 1 -34 -14q-8 -12 -27 -22z"/><ellipse cx="800" cy="134" rx="33" ry="6.5" fill="#ffe08a"/></g>`);
// embers
[[742, 40, 4], [858, 22, 5], [706, 92, 4], [896, 78, 3.5], [784, 4, 3.5], [824, -8, 4], [930, 116, 3]].forEach(([x, y, r], i) => add(`<circle class="ember" style="--d:${n(3 + i * .37)}s" cx="${x}" cy="${y + 24}" r="${r}" fill="${i % 2 ? "#fb8a24" : "#e23a1c"}"/>`));
// ---- trees on the ground
const tree = (x, y, s, c, c2) => `<path fill="${c}" d="M${n(x)} ${n(y - 40 * s)}l${n(12 * s)} ${n(20 * s)}h${n(-5 * s)}l${n(9 * s)} ${n(17 * s)}h${n(-32 * s)}l${n(9 * s)} ${n(-17 * s)}h${n(-5 * s)}z"/><path stroke="${c2}" stroke-width="${n(3.4 * s)}" d="M${n(x)} ${n(y - 4 * s)}v${n(9 * s)}"/>`;
let trees = ""; const g0 = wave(3, .013, 1);
[[478, 1], [508, .75], [534, 1.05], [1182, 1.1], [1214, .8], [1290, 1.2], [1330, .85], [1420, 1], [1462, 1.25], [1540, .9], [392, 1.2], [356, .8], [290, 1.05], [214, .8], [180, 1.2], [96, .95], [40, 1.15], [-60, .9], [-110, 1.2], [-240, 1], [-290, .8], [-420, 1.15], [-560, .9], [1640, 1.1], [1690, .8], [1800, 1.2], [1910, .9], [2040, 1.1], [2160, .85]].forEach(([x, s], i) => trees += tree(x, 326 + g0(x) - 1, s, i % 3 ? "#2f5d4e" : "#3f7458", "#4a2b2b"));
add(`<g class="f" style="--d:1.5s">${trees}</g>`);
add(`<g class="f" style="--d:2.2s" transform="translate(1088 306) scale(.86)"><path d="M-31 8Q-41 13-43 24" stroke="#1f3a33" stroke-width="6" fill="none" stroke-linecap="round" transform="matrix(-1 0 0 1 0 0)"/><circle cx="43" cy="26" r="5.5" fill="#eef3ef" stroke="#1f3a33" stroke-width="2.2"/><path d="M-30 2Q-44-6-52-20" stroke="#1f3a33" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M-50-18L-62-38" stroke="#1f3a33" stroke-width="9" stroke-linecap="round"/><path d="M-50-18L-62-38" stroke="#eef3ef" stroke-width="5.5" stroke-linecap="round"/><path d="M-60.5-35.5L-62-38" stroke="#f2c94c" stroke-width="5.5" stroke-linecap="round"/><circle cx="-52" cy="-21" r="5.5" fill="#eef3ef" stroke="#1f3a33" stroke-width="2.2"/><path d="M-10 36v12M10 36v12" stroke="#1f3a33" stroke-width="6" stroke-linecap="round"/><path d="M0-38L31-21V21L0 38L-31 21V-21Z" fill="#1f3a33" stroke="#1f3a33" stroke-width="9" stroke-linejoin="round"/><path d="M-24 25L-12 31L0 23L12 31L24 25" stroke="#335a50" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/><ellipse cx="-12" cy="-6" rx="7.5" ry="8.5" fill="#eef3ef"/><ellipse cx="9" cy="-6" rx="7.5" ry="8.5" fill="#eef3ef"/><circle cx="-14.5" cy="-8" r="4" fill="#1f3a33"/><circle cx="6.5" cy="-8" r="4" fill="#1f3a33"/><path d="M-9 10Q-1.5 17 6 10" stroke="#eef3ef" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>`);
// outline drawn first, like chalk on the board
add(`<path class="draw" style="--d:.15s" pathLength="1" fill="none" stroke="#1f3a33" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" d="${outline}"/>`);
// clouds
const cloud = (x, y, s) => `M${x} ${y}h${88 * s}a${15 * s} ${15 * s} 0 0 0 0 ${-30 * s}a${24 * s} ${24 * s} 0 0 0 ${-43 * s} ${-12 * s}a${17 * s} ${17 * s} 0 0 0 ${-29 * s} ${14 * s}a${14 * s} ${14 * s} 0 0 0 ${-16 * s} ${28 * s}z`;
add(`<path class="f cloud" style="--d:.6s" fill="#fffdf8" d="${cloud(300, 150, 1.2)}${cloud(1230, 120, 1.35)}${cloud(80, 90, .9)}${cloud(1470, 200, .8)}${cloud(560, 196, .55)}${cloud(-260, 170, 1.1)}${cloud(1840, 110, 1)}${cloud(-560, 80, .9)}${cloud(2100, 190, 1.2)}"/>`);
process.stdout.write(`<svg class="scene" viewBox="440 -70 720 630" preserveAspectRatio="xMidYMax meet" role="img" aria-label="A volcano cut open: layers of rock, and glowing magma rising from a chamber deep below to the crater">${out.join("\n")}</svg>`);
