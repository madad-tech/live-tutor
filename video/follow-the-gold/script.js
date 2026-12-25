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
const FACTS = [ // big: the number or the few words; sub: the rest
  { a: 5, b: 7.1, x: 110, y: 236, big: "230", count: 230, sub: ["wing beats every second"], ink: CHALKY, glow: "#122b26" },
  { a: 7.3, b: 9.3, x: 110, y: 210, size: 84, big: "Every beat spins", big2: "a whirl of air.", sub: ["The whirls help hold her up."], ink: CHALKY, glow: "#122b26" },
  { a: 5.4, b: 9.4, x: 110, y: 1010, size: 0, sub: ["The real equations of air, slowed 150 times"], small: true, ink: CHALKY, glow: "#122b26" },
  { a: 11, b: 12.4, x: 110, y: 236, big: "137.5°", sub: ["from each seed", "to the next"], ink: CHALKY },
  { a: 12.5, b: 14.3, x: 110, y: 520, big: "34", sub: ["spirals this way"], ink: "#fff3c4" },
  { a: 13, b: 14.3, x: 1810, y: 520, big: "55", sub: ["spirals that way"], ink: "#f2936c", right: true },
  { a: 16, b: 21.2, x: 110, y: 236, big: "Day 1", days: [16, 20.4], sub: ["from one seed"], ink: PAPERY },
  { a: 17.5, b: 19.4, x: 1810, y: 470, size: 84, big: "Built from air,", big2: "water and light.", ink: PAPERY, right: true },
  { a: 19.5, b: 21.4, x: 110, y: 938, size: 74, big: "Almost none", big2: "of it is soil.", ink: CHALKY },
  { a: 22.5, b: 25.4, x: 960, y: 200, big: "8 min 20 s", clock: [22.5, 24.9], sub: ["from the sun to the flower"], ink: CHALKY, mid: true },
  { a: 26.9, b: 28.7, x: 110, y: 236, big: "6,900", count: 6900, sub: ["lenses in each eye"], ink: CHALKY, glow: "#241a52" },
  { a: 29, b: 31.1, x: 110, y: 236, size: 96, big: "Ultraviolet.", sub: ["A landing target", "we can't see."], ink: CHALKY, glow: "#241a52" },
  { a: 32.1, b: 33.7, x: 110, y: 236, big: "3 million", sub: ["hairs on one bee"], ink: "#ffffff", glow: "#26330f" },
  { a: 33.8, b: 35.2, x: 110, y: 210, size: 84, big: "Flying charges her.", big2: "Pollen jumps on.", ink: "#ffffff", glow: "#26330f" },
  { a: 36.3, b: 37.9, x: 110, y: 236, size: 96, big: "1 grain,", big2: "1 seed.", ink: PAPERY },
  { a: 38, b: 39.6, x: 110, y: 236, size: 84, big: "Every apple", big2: "was a flower.", ink: PAPERY },
  { a: 39.7, b: 41.4, x: 110, y: 236, size: 96, big: "5 petals,", big2: "5 points.", sub: ["The flower is still in there."], ink: PAPERY },
  { a: 43.5, b: 45.2, x: 110, y: 190, size: 84, big: "No bees, no almonds.", ink: PAPERY },
  { a: 45.5, b: 48.7, x: 110, y: 200, size: 150, big: "3 in 4", sub: ["food crops lean", "on pollinators"], ink: PAPERY, glow: "#f7f3ea" },
  { a: 50.5, b: 52.6, x: 80, y: 152, size: 140, big: "60,000", count: 60000, sub: ["sisters, one home"], ink: CHALKY, glow: "#1a0d05" },
  { a: 54, b: 55.15, x: 1452, y: 968, plate: 52, big: "The angle says which way." },
  { a: 55.2, b: 56.2, x: 1452, y: 968, plate: 52, big: "1 second: about half a mile." },
  { a: 58, b: 59.4, x: 960, y: 180, plate: 84, big: "Circles leave gaps." },
  { a: 59.5, b: 60.9, x: 960, y: 180, plate: 84, big: "Six sides leave none." },
  { a: 61.2, b: 63.3, x: 960, y: 190, size: 84, big: "And need the least wax.", sub: ["Guessed in 36 BC. Proved in 1999."], ink: PAPERY, mid: true },
  { a: 64.2, b: 66.8, x: 960, y: 916, big: "1/12 teaspoon", size: 110, sub: ["the honey one bee makes in her whole life"], ink: CHALKY, glow: "#1a332c", mid: true },
];
const SLOGAN_TEXT = "Keep asking", NAME_TEXT = "Bayna";
const SCENES = [{"id": "01-fly", "from": 0, "to": 4.5}, {"id": "02-air", "from": 4.5, "to": 10.5}, {"id": "03-seeds", "from": 10.5, "to": 14.5}, {"id": "04-plant", "from": 14.5, "to": 21.5}, {"id": "05-light", "from": 21.5, "to": 26}, {"id": "06-see", "from": 26, "to": 31.5}, {"id": "07-land", "from": 31.5, "to": 35.5}, {"id": "08-fruit", "from": 35.5, "to": 43}, {"id": "09-food", "from": 43, "to": 49.5}, {"id": "10-home", "from": 49.5, "to": 57.5}, {"id": "11-why", "from": 57.5, "to": 63.5}, {"id": "12-divide", "from": 63.5, "to": 75}]; // the same as scenes.json
