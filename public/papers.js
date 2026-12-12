// Papers: the SVG files the AI writes, reads, edits and looks at.
// They live in the browser. Each one is shown on the board as an <img>, which keeps it
// fully isolated: an SVG inside <img> can't run scripts or load anything from the network.

const files = new Map(); // path -> content
const version = new Map(); // path -> change counter
const readAt = new Map(); // path -> version the AI last read
let active = null;
let onChange = () => {};

export const listFiles = () => [...files.keys()];
export const getFile = (p) => files.get(p);
export const getActive = () => active;
export function onPapersChange(fn) { onChange = fn; }
export function setActive(p) {
  if (files.has(p)) { active = p; onChange(); }
}

const normPath = (p) => String(p ?? "").trim().replace(/^\.?\/+/, "");

function setFile(path, content) {
  files.set(path, content);
  version.set(path, (version.get(path) ?? 0) + 1);
  active = path;
  onChange();
}

// ---------- rendering ----------

// Make any SVG text safe to load as an image: add the namespace if it's missing.
function asImageSvg(text) {
  let s = text.trim();
  const i = s.search(/<svg[\s>]/i);
  if (i < 0) return null;
  s = s.slice(i);
  if (!/^<svg[^>]*\sxmlns=/i.test(s)) s = s.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return s;
}

// Close whatever is still open in an SVG that is being written, so it can be shown live.
export function closePartialSvg(text) {
  let s = text;
  const lt = s.lastIndexOf("<");
  if (lt > s.lastIndexOf(">")) s = s.slice(0, lt); // drop a half-written tag
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m;
  while ((m = re.exec(s))) {
    const [, closing, name, , selfClosing] = m;
    if (selfClosing) continue;
    if (closing) {
      const k = stack.lastIndexOf(name);
      if (k >= 0) stack.length = k;
    } else stack.push(name);
  }
  // Text cut mid-entity would break the parser.
  s = s.replace(/&[#\w]*$/, "");
  return s + stack.reverse().map((n) => `</${n}>`).join("");
}

export function svgToUrl(text) {
  const svg = asImageSvg(text);
  if (!svg) return null;
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}

// Load SVG text into an Image; rejects if the browser can't render it.
export function loadSvgImage(text) {
  const url = svgToUrl(text);
  if (!url) return Promise.reject(new Error("no <svg> element found"));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("the SVG is not valid XML, so it can't be displayed")); };
    img.src = url;
  });
}

// Render a paper to a JPEG data URL, so the AI can look at it.
async function snapshot(text) {
  const { img, url } = await loadSvgImage(text);
  try {
    const w = 1000;
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalHeight / img.naturalWidth : 0.6;
    const h = Math.round(Math.min(1400, Math.max(200, w * ratio)));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- tools ----------

const withLineNumbers = (text) => text.split("\n").map((l, i) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");

const mustRead = (path) =>
  `Error: you must call read_file on "${path}" before modifying it (it changed since you last read it, or you never read it). Nothing was changed.`;

async function validity(content) {
  try {
    const { url } = await loadSvgImage(content);
    URL.revokeObjectURL(url);
    return "";
  } catch (e) {
    return ` Warning: ${e.message}. Fix it.`;
  }
}

// Each tool returns { text } and, for view_file, an { image } data URL to show the model.
export const tools = {
  async write_file({ path, content }) {
    path = normPath(path);
    if (!path) return { text: "Error: path is required." };
    if (typeof content !== "string") return { text: "Error: content must be a string." };
    if (!path.endsWith(".svg")) return { text: "Error: papers are SVG files; use a path ending in .svg." };
    if (files.has(path) && readAt.get(path) !== version.get(path)) return { text: mustRead(path) };
    if (content.length > 400_000) return { text: "Error: file too large (max 400 KB)." };
    setFile(path, content);
    readAt.set(path, version.get(path)); // it knows exactly what it just wrote
    return { text: `Wrote ${path} (${content.split("\n").length} lines).${await validity(content)}` };
  },

  async read_file({ path }) {
    path = normPath(path);
    if (!files.has(path)) return { text: `Error: ${path} does not exist. Files: ${listFiles().join(", ") || "none"}.` };
    readAt.set(path, version.get(path));
    active = path;
    onChange();
    return { text: withLineNumbers(files.get(path)) };
  },

  async edit_file({ path, old_string, new_string, replace_all }) {
    path = normPath(path);
    if (!files.has(path)) return { text: `Error: ${path} does not exist.` };
    if (readAt.get(path) !== version.get(path)) return { text: mustRead(path) };
    if (typeof old_string !== "string" || typeof new_string !== "string" || !old_string) return { text: "Error: old_string and new_string are required." };
    if (old_string === new_string) return { text: "Error: old_string and new_string are the same." };
    const text = files.get(path);
    const count = text.split(old_string).length - 1;
    if (count === 0) return { text: "Error: old_string was not found. Copy it exactly from read_file output, without the line-number prefix." };
    if (count > 1 && !replace_all) return { text: `Error: old_string appears ${count} times. Add more surrounding text to make it unique, or set replace_all.` };
    const updated = replace_all ? text.split(old_string).join(new_string) : text.replace(old_string, () => new_string);
    setFile(path, updated);
    return { text: `Edited ${path}.${await validity(updated)} Call read_file again before your next change to this file.` };
  },

  async view_file({ path }) {
    path = normPath(path);
    if (!files.has(path)) return { text: `Error: ${path} does not exist.` };
    active = path;
    onChange();
    try {
      const image = await snapshot(files.get(path));
      return { text: `The rendered image of ${path} is attached in the next message.`, image };
    } catch (e) {
      return { text: `Error: ${e.message}.` };
    }
  },
};

export async function runTool(name, args) {
  const fn = tools[name];
  if (!fn) return { text: `Error: unknown tool ${name}.` };
  try {
    return await fn(args ?? {});
  } catch (e) {
    return { text: `Error: ${e.message}` };
  }
}

// ---------- reading tool arguments while they stream ----------

// Pull a string field out of JSON that is still being written, e.g. {"path":"a.svg","content":"<svg ...
export function partialJsonString(json, key) {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(json);
  if (!m) return null;
  let out = "";
  for (let i = m.index + m[0].length; i < json.length; i++) {
    const c = json[i];
    if (c === '"') return out;
    if (c !== "\\") { out += c; continue; }
    const n = json[i + 1];
    if (n === undefined) return out;
    if (n === "u") {
      const hex = json.slice(i + 2, i + 6);
      if (hex.length < 4) return out;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
    } else {
      out += { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" }[n] ?? n;
      i += 1;
    }
  }
  return out;
}
