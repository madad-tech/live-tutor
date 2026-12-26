// Puts the two drawings (shapes.mjs, volcano.mjs) into pages/coming-soon.html, between its "drawings" comments.
// Run it after changing a drawing: node scripts/coming-soon.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const svg = (name) => execFileSync(process.execPath, [at(`./${name}.mjs`)], { encoding: "utf8" }).trim();
const file = at("../pages/coming-soon.html"), page = readFileSync(file, "utf8");
const parts = page.split(/(<!-- drawings -->|<!-- \/drawings -->)/);
if (parts.length !== 5) throw new Error("coming-soon.html: the two drawings comments are missing");
parts[2] = `\n${svg("shapes")}\n<template id="other">${svg("volcano")}</template>\n`;
writeFileSync(file, parts.join(""));
