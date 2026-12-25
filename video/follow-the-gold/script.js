// Every word on screen, and when (seconds). Music: 120 beats a minute, so everything lands on a half second.
const ASKS = [ // typed from "a", sent at "send": the drawing answers on that beat
  { text: "How does she fly?", a: 0.9, send: 3 },
  { text: "Where is she going?", a: 9, send: 10.5 },
  { text: "Where did it come from?", a: 13, send: 14.5 },
  { text: "What does she see?", a: 24.5, send: 26 },
  { text: "What does the flower get?", a: 33.9, send: 35.5 },
  { text: "Who else needs her?", a: 41.5, send: 43 },
  { text: "How do the others find it?", a: 52, send: 53.5 },
  { text: "Why six sides?", a: 56.2, send: 57.5 },
];
const PAPERY = "#1f3a33", CHALKY = "#f4f7f4";
const SHOW_FACTS = false; // the owner's choice (2026-12-25): the film shows only the typed questions, the slogan and the name
const FACTS = [ // big: the number or the few words; sub: the rest
  { a: 5, b: 7.1, x: 110, y: 236, big: "230", count: 230, sub: ["wing beats every second"], ink: CHALKY, glow: "#122b26" },
  { a: 7.3, b: 9.3, x: 110, y: 210, size: 84, big: "Every beat spins", big2: "a whirl of air.", sub: ["The whirls help hold her up."], ink: CHALKY, glow: "#122b26" },
  { a: 5.4, b: 8.95, x: 110, y: 1010, size: 0, sub: ["The real equations of air, slowed 150 times"], small: true, ink: CHALKY, glow: "#122b26" },
  { a: 10.9, b: 12.2, x: 110, y: 236, big: "137.5°", sub: ["from each seed", "to the next"], ink: CHALKY },
  { a: 12.2, b: 13.7, x: 110, y: 520, big: "34", sub: ["spirals this way"], ink: "#fff3c4" },
  { a: 12.6, b: 13.7, x: 1810, y: 520, big: "55", sub: ["spirals that way"], ink: "#f2936c", right: true },
  { a: 16, b: 21, x: 110, y: 236, big: "Day 1", days: [16, 20.4], sub: ["from one seed"], ink: PAPERY },
  { a: 17.5, b: 19.4, x: 110, y: 500, size: 78, big: "Built from air,", big2: "water and light.", ink: PAPERY },
  { a: 19.5, b: 21.1, x: 110, y: 950, size: 66, big: "Almost none", big2: "of it is soil.", ink: CHALKY },
  { a: 22.5, b: 25.4, x: 960, y: 200, big: "8 min 20 s", clock: [22.5, 24.9], sub: ["from the sun to the flower"], ink: CHALKY, mid: true },
  { a: 26.9, b: 28.7, x: 110, y: 236, big: "6,900", count: 6900, sub: ["lenses in each eye"], ink: CHALKY, glow: "#241a52" },
  { a: 29, b: 31.1, x: 110, y: 236, size: 96, big: "Ultraviolet.", sub: ["A landing target", "we can't see."], ink: CHALKY, glow: "#241a52" },
  { a: 32.1, b: 33.7, x: 110, y: 236, big: "3 million", sub: ["hairs on one bee"], ink: "#ffffff", glow: "#26330f" },
  { a: 33.8, b: 35.2, x: 110, y: 210, size: 84, big: "Flying charges her.", big2: "Pollen jumps on.", ink: "#ffffff", glow: "#26330f" },
  { a: 36.3, b: 37.9, x: 110, y: 236, size: 96, big: "1 grain,", big2: "1 seed.", ink: PAPERY },
  { a: 38, b: 39.6, x: 110, y: 236, size: 84, big: "Every apple", big2: "was a flower.", ink: PAPERY },
  { a: 39.7, b: 41.4, x: 110, y: 236, size: 96, big: "5 petals,", big2: "5 points.", sub: ["The flower is still in there."], ink: PAPERY },
  { a: 43.5, b: 45.2, x: 110, y: 190, size: 84, big: "No bees, no almonds.", ink: PAPERY },
  { a: 45.5, b: 48.3, x: 110, y: 200, size: 150, big: "3 in 4", sub: ["food crops lean", "on pollinators"], ink: PAPERY, glow: "#f7f3ea" },
  { a: 50.5, b: 52.6, x: 80, y: 152, size: 140, big: "60,000", count: 60000, sub: ["sisters, one home"], ink: CHALKY, glow: "#1a0d05" },
  { a: 54, b: 55.15, x: 1452, y: 968, plate: 52, big: "The angle says which way." },
  { a: 55.2, b: 56.2, x: 1452, y: 968, plate: 52, big: "1 second: about half a mile." },
  { a: 58, b: 59.4, x: 960, y: 180, plate: 84, big: "Circles leave gaps." },
  { a: 59.5, b: 60.9, x: 960, y: 180, plate: 84, big: "Six sides leave none." },
  { a: 61.2, b: 62.95, x: 960, y: 190, size: 84, big: "And need the least wax.", sub: ["Guessed in 36 BC. Proved in 1999."], ink: PAPERY, mid: true },
  { a: 64.2, b: 66.8, x: 960, y: 916, big: "1/12 teaspoon", size: 110, sub: ["the honey one bee makes in her whole life"], ink: CHALKY, glow: "#1a332c", mid: true },
];
const SLOGAN_TEXT = "Keep asking", NAME_TEXT = "Bayna";
// Film second -> second of the pictures. All times above and in 1-fly.js to 6-divide.js are seconds of the pictures; scenes.json and the music are in film seconds.
const STORY = [[0, 0], [27.5, 27.5], [29, 30.5], [49, 50.5], [51.5, 52], [60, 60.5], [60, 62.5], [72.5, 75]]; // the violet flower waits less, the real dance longer; from the six-sided cells straight to the chalk
const story = (t) => { for (let i = 1; i < STORY.length; i++) { const [a, p] = STORY[i - 1], [b, q] = STORY[i]; if (b > a && t < b - 1e-6) return p + ((t - a) * (q - p)) / (b - a); } return STORY[STORY.length - 1][1]; };
const SCENES = [["01-fly", 4.5], ["02-air", 10.5], ["03-seeds", 14.5], ["04-plant", 21.5], ["05-light", 26], ["06-see", 31.5], ["07-land", 35.5], ["08-fruit", 43], ["09-food", 49.5], ["10a-home", 50.5], ["10b-dance", 53.5], ["10c-map", 57.5], ["11-why", 63.5], ["12-divide", 75]].map(([id, to]) => ({ id, to })); // where each picture ends
