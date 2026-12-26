// Builds the drawing of pages/coming-soon.html and the share image: node scripts/shapes.mjs > shapes.svg
// Abstract on purpose (owner, 2026-12-26: general and inspirational, nothing that looks like a lesson): one bright
// point, and a fan of lines that open out from it, each to its own simple shape. No flowers or rainbows: they look childish.
// The middle (440..1160) is what a phone shows; the rest fills wide screens.
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const n = (v) => +v.toFixed(1), out = [], add = (s) => out.push(s);
const CX = 800, CY = 556;
// colors across the fan, left to right
const STOPS = ["#1f6f78", "#2b8a7d", "#7fae8c", "#f2c94c", "#f79a3e", "#e8553f", "#c23b5c", "#7a3a78", "#46407f"].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const color = (t) => { const p = Math.max(0, Math.min(.999, t)) * (STOPS.length - 1), i = Math.floor(p), f = p - i; return "#" + STOPS[i].map((v, k) => Math.round(v + (STOPS[i + 1][k] - v) * f).toString(16).padStart(2, "0")).join(""); };
add(`<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f3ea"/><stop offset="1" stop-color="#fbe3c6"/></linearGradient><radialGradient id="gl"><stop offset="0" stop-color="#ffe7a8"/><stop offset=".35" stop-color="#ffdc95" stop-opacity=".75"/><stop offset="1" stop-color="#ffdc95" stop-opacity="0"/></radialGradient></defs>`);
add(`<rect x="-900" y="-70" width="3400" height="640" fill="url(#bg)"/><circle class="f" style="--d:0s" cx="${CX}" cy="${CY}" r="380" fill="url(#gl)"/>`);

const hex = (r) => "M" + [...Array(6)].map((_, i) => { const a = (i * 60 - 70) * Math.PI / 180; return `${n(Math.cos(a) * r)} ${n(Math.sin(a) * r)}`; }).join("L") + "Z";
const shape = (kind, r, c) => kind === "dot" ? `<circle r="${r}" fill="${c}"/>`
  : kind === "ring" ? `<circle r="${r}" fill="#fbf1df" stroke="${c}" stroke-width="${n(r * .42)}"/>`
  : kind === "hex" ? `<path d="${hex(r)}" fill="${c}" stroke="${c}" stroke-width="${n(r * .35)}" stroke-linejoin="round"/>`
  : kind === "hexring" ? `<path d="${hex(r)}" fill="#fbf1df" stroke="${c}" stroke-width="${n(r * .4)}" stroke-linejoin="round"/>`
  : kind === "half" ? `<path d="M${-r} 0A${r} ${r} 0 0 1 ${r} 0Z" fill="${c}"/>`
  : `<rect x="${n(-r * .85)}" y="${n(-r * .85)}" width="${n(r * 1.7)}" height="${n(r * 1.7)}" rx="${n(r * .4)}" fill="${c}"/>`;
const KINDS = ["dot", "ring", "dot", "hex", "dot", "half", "ring", "dot", "square", "dot", "hexring"];
const N = 75, lines = [], ends = [];
for (let i = 0; i < N; i++) {
  const t = i / (N - 1), a = (-84 + 168 * t) * Math.PI / 180, side = Math.sin(a), long = [1, .62, .84, .48, .74][i % 5] * (.94 + rnd() * .12);
  // up in the middle, far out at the sides (wide screens)
  const x = CX + Math.sign(side) * Math.pow(Math.abs(side), 1.5) * 1330 * long, y = CY - Math.pow(Math.cos(a), .62) * 575 * long - 14, c = color(.5 + (x - CX) / 1500 + (rnd() - .5) * .05);
  const near = 1 - Math.min(1, Math.abs(x - CX) / 1300), big = long > .8, r = n((big ? 13 : 8) + rnd() * (big ? 12 : 6)), when = n(.25 + Math.abs(t - .5) * 1.1 + (1 - long) * .5);
  lines.push(`<path class="draw" style="--d:${when}s" pathLength="1" stroke="${c}" stroke-width="${n(3 + near * 1.6)}" d="M${n(CX + side * 26)} ${CY - 12}C${n(CX + side * 150)} ${n(CY - Math.cos(a) * 250 - 6)} ${n(x - (x - CX) * .3)} ${n(y + (CY - y) * .2)} ${n(x)} ${n(y)}"/>`);
  ends.push(`<g transform="translate(${n(x)} ${n(y)}) rotate(${n(side * 60)})"><g class="pop" style="--d:${n(when + .75)}s">${shape(KINDS[i % KINDS.length], r, c)}</g></g>`);
}
add(`<g fill="none" stroke-linecap="round">${lines.join("")}</g>`);
add(ends.join(""));
// the bright point, and the green of the box below
add(`<g class="grow"><circle cx="${CX}" cy="${CY}" r="58" fill="#f2c94c"/><circle cx="${CX}" cy="${CY}" r="38" fill="#fffdf8"/></g>`);
add(`<path fill="#1f3a33" d="M-900 ${CY}H2500V600H-900Z"/>`);
process.stdout.write(`<svg class="scene" viewBox="440 -70 720 630" preserveAspectRatio="xMidYMax meet" role="img" aria-label="Colorful lines open out from one bright point, each to its own shape">${out.join("\n")}</svg>`);
