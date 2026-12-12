// Papers: the HTML pages the AI writes, reads, edits and looks at.
// They live in the browser and are shown in a sandboxed frame (see paperDoc).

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

// Papers run in a sandboxed frame with no network access at all: no fetches, no external
// images, fonts or scripts. Inline CSS, SVG and JS work.
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;

// Runs inside the paper, before its own code: records script errors and blocked loads, and
// on request copies the page (canvas drawings included) into an SVG <foreignObject> so the
// parent can turn it into an image.
const HELPER = `<script>(()=>{const errs=[];
addEventListener("error",e=>{if(e.message)errs.push(e.message+(e.lineno?" (line "+e.lineno+")":""))});
addEventListener("unhandledrejection",e=>errs.push("Unhandled promise rejection: "+((e.reason&&e.reason.message)||e.reason)));
addEventListener("securitypolicyviolation",e=>errs.push("Blocked: "+(e.blockedURI||e.violatedDirective)+" (papers can't load anything from the network)"));
addEventListener("message",async e=>{const d=e.data;if(!d||!/^lt-/.test(d.type))return;
await new Promise(r=>setTimeout(r,50));
if(d.type==="lt-errors")return parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10)},"*");
const de=document.documentElement,W=de.clientWidth||1000,H=de.clientHeight||600,clone=de.cloneNode(true);
const src=[...document.querySelectorAll("canvas")],dst=[...clone.querySelectorAll("canvas")];
src.forEach((c,i)=>{try{const img=document.createElement("img");img.src=c.toDataURL();img.setAttribute("style",c.getAttribute("style")||"");img.className=c.className;img.style.width=c.offsetWidth+"px";img.style.height=c.offsetHeight+"px";dst[i].replaceWith(img)}catch(_){}});
clone.querySelectorAll("script").forEach(s=>s.remove());
const x=new XMLSerializer().serializeToString(clone);
parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10),W,H,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'"><foreignObject width="100%" height="100%">'+x+'</foreignObject></svg>'},"*")})})()<\/script>`.replace(/\n/g, ""); // one line, so error line numbers match the paper

// Build the document for the frame: our security policy (and helper) go first.
export function paperDoc(content, { live = false } = {}) {
  let s = content;
  if (live) {
    const lt = s.lastIndexOf("<");
    if (lt > s.lastIndexOf(">")) s = s.slice(0, lt); // drop a half-written tag
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(s);
  const head = CSP + (live ? "" : HELPER);
  return doctype ? doctype[0] + head + s.slice(doctype[0].length) : "<!DOCTYPE html>" + head + s;
}

// Run a paper in an off-screen 1000x600 frame and ask the helper inside it for its errors
// ("lt-errors") or for a capture ("lt-snap").
function inspectPage(content, type) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.style.cssText = "position:fixed;left:-20000px;top:0;width:1000px;height:600px;border:0;pointer-events:none";
    const id = Math.random().toString(36).slice(2);
    const done = (fn, v) => { clearTimeout(timer); removeEventListener("message", onMsg); frame.remove(); fn(v); };
    const timer = setTimeout(() => done(reject, new Error("the page did not finish loading in time (is a script stuck in a loop?)")), 8000);
    const onMsg = (e) => {
      if (e.source === frame.contentWindow && e.data?.type === "lt-result" && e.data.id === id) done(resolve, e.data);
    };
    addEventListener("message", onMsg);
    frame.onload = () => setTimeout(() => frame.contentWindow?.postMessage({ type: type, id }, "*"), 700); // let scripts and animations settle
    frame.srcdoc = paperDoc(content);
    document.body.append(frame);
  });
}

// Turn a capture from the helper into a JPEG data URL.
function captureToJpeg({ svg, W, H }) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.min(W, 1600);
        canvas.height = Math.min(H, 1600);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      } catch {
        reject(new Error("this browser can't capture the page as an image"));
      }
    };
    img.onerror = () => reject(new Error("the page could not be captured"));
    // A data: URL (not blob:) keeps the canvas exportable in Chromium browsers.
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

// Problems found by running the page, as text to add to a tool result ("" when none).
async function pageProblems(content) {
  try {
    const { errors } = await inspectPage(content, "lt-errors");
    return errors.length ? `\nThe page has errors when it runs:\n- ${errors.join("\n- ")}` : "";
  } catch (e) {
    return `\nProblem: ${e.message}.`;
  }
}

// ---------- tools ----------

const withLineNumbers = (text) => text.split("\n").map((l, i) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");

const mustRead = (path) =>
  `Error: you must call read_file on "${path}" before modifying it (it changed since you last read it, or you never read it). Nothing was changed.`;

// Each tool returns { text } and, for view_file, an { image } data URL to show the model.
export const tools = {
  async write_file({ path, content }) {
    path = normPath(path);
    if (!path) return { text: "Error: path is required." };
    if (typeof content !== "string") return { text: "Error: content must be a string." };
    if (!/\.html?$/.test(path)) return { text: "Error: papers are HTML pages; use a path ending in .html." };
    if (files.has(path) && readAt.get(path) !== version.get(path)) return { text: mustRead(path) };
    if (content.length > 400_000) return { text: "Error: file too large (max 400 KB)." };
    setFile(path, content);
    readAt.set(path, version.get(path)); // it knows exactly what it just wrote
    return { text: `Wrote ${path} (${content.split("\n").length} lines).${await pageProblems(content)}` };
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
    return { text: `Edited ${path}.${await pageProblems(updated)}\nCall read_file again before your next change to this file.` };
  },

  async view_file({ path }) {
    path = normPath(path);
    if (!files.has(path)) return { text: `Error: ${path} does not exist.` };
    active = path;
    onChange();
    try {
      const result = await inspectPage(files.get(path), "lt-snap");
      const image = await captureToJpeg(result);
      const errors = result.errors.length ? `\nThe page has errors when it runs:\n- ${result.errors.join("\n- ")}` : "";
      return { text: `The screenshot of ${path} is attached in the next message.${errors}`, image };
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

// Pull a string field out of JSON that is still being written, e.g. {"path":"a.html","content":"<html ...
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
