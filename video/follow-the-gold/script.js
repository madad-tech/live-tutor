// Every word on screen, and when (seconds). Music: 120 beats a minute, so everything lands on a half second.
const ASKS = [ // typed from "a", sent at "send": the drawing answers on that beat
  { text: "Have you ever asked how she flies?", a: 0.6, send: 3 },
  { text: "Where is she going?", a: 9, send: 10.5 },
  { text: "What feeds it?", a: 19, send: 20.5 },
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
const STORY = [[0, 0], [5, 5], [13, 9], [16, 12], [16, 17], [26.5, 27.5], [28, 30.5], [47.5, 50], [50.5, 52], [59, 60.5], [59, 62.5], [71.5, 75]]; // 5 to 9 takes twice as long: the forces that carry her (1-forces.js, which counts in film seconds); 12 to 17 is left over from the plant that grew here; the violet flower waits less, the real dance longer; from the six-sided cells straight to the chalk
const story = (t) => { for (let i = 1; i < STORY.length; i++) { const [a, p] = STORY[i - 1], [b, q] = STORY[i]; if (b > a && t < b - 1e-6) return p + ((t - a) * (q - p)) / (b - a); } return STORY[STORY.length - 1][1]; };
const filmAt = (s) => { for (let i = 1; i < STORY.length; i++) { const [a, p] = STORY[i - 1], [b, q] = STORY[i]; if (b > a && s < q - 1e-6) return a + (Math.max(0, s - p) * (b - a)) / (q - p); } return STORY[STORY.length - 1][0]; }; // and back
const SCENES = [["01-fly", 5], ["02-air", 10.5], ["03-go", 20.5], ["05-light", 26], ["06-see", 31.5], ["07-land", 35.5], ["08-fruit", 43], ["09-food", 50], ["10b-dance", 53], ["10c-map", 57.5], ["11-why", 63.5], ["12-divide", 75]].map(([id, to]) => ({ id, to })); // where each picture ends
