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

// Runs inside the paper, before its own code. It records script errors and blocked loads,
// counts elements for a selector, draws pointing effects (spotlight, circle, arrow, underline,
// glow, label) over the page, and on request copies the page (canvas drawings included) into
// an SVG <foreignObject> so the parent can turn it into an image.
const HELPER = `<script>(()=>{const errs=[];
addEventListener("error",e=>{if(e.message)errs.push(e.message+(e.lineno?" (line "+e.lineno+")":""))});
addEventListener("unhandledrejection",e=>errs.push("Unhandled promise rejection: "+((e.reason&&e.reason.message)||e.reason)));
addEventListener("securitypolicyviolation",e=>errs.push("Blocked: "+(e.blockedURI||e.violatedDirective)+" (papers can't load anything from the network)"));
const NS="http://www.w3.org/2000/svg";let ov=null;
const mk=(n,a)=>{const e=document.createElementNS(NS,n);for(const k in a)e.setAttribute(k,a[k]);return e};
const clr=()=>{if(ov){ov.remove();ov=null}document.querySelectorAll("[data-lt-glow]").forEach(e=>{e.style.filter=e.dataset.ltGlow;delete e.dataset.ltGlow})};
const find=d=>{if(d.region){const r=d.region,sx=innerWidth/1000,sy=innerHeight/600;return{els:[],rs:[{left:r.x*sx,top:r.y*sy,width:r.width*sx,height:r.height*sy}]}}
let els=[];try{els=[...document.querySelectorAll(d.selector)].slice(0,30)}catch(_){}
const box=e=>{const r=e.getBoundingClientRect();return{left:r.left,top:r.top,width:r.width,height:r.height}},vis=r=>r.width>0||r.height>0;
const rs=els.map(box).filter(vis);let ps=null;
if(els.length===1){const k=[...els[0].children].filter(c=>!/^(defs|title|desc|style|script|lineargradient|radialgradient|clippath|mask|filter)$/i.test(c.tagName)).map(box).filter(vis);if(spread(k))ps=k}else if(spread(rs))ps=rs;
return{els,rs,ps}};
const spread=rs=>{if(rs.length<2||rs.length>8)return false;const l=Math.min(...rs.map(r=>r.left)),t=Math.min(...rs.map(r=>r.top)),R=Math.max(...rs.map(r=>r.left+r.width)),B=Math.max(...rs.map(r=>r.top+r.height));
return rs.reduce((s,r)=>s+r.width*r.height,0)<0.25*(R-l)*(B-t)};
const draw=(el,ms)=>{const L=el.getTotalLength?el.getTotalLength():0;if(!L)return;el.style.strokeDasharray=L;el.style.strokeDashoffset=L;el.animate([{strokeDashoffset:L},{strokeDashoffset:0}],{duration:ms,fill:"forwards",easing:"ease-out"})};
const point=d=>{clr();const{els,rs,ps}=find(d);if(!rs.length)return 0;const each=ps||rs;
const W=innerWidth,H=innerHeight,p=10,c=d.color||"#e63946",fx=d.effect||"highlight";
const U={left:Math.min(...rs.map(r=>r.left)),top:Math.min(...rs.map(r=>r.top))};U.right=Math.max(...rs.map(r=>r.left+r.width));U.bottom=Math.max(...rs.map(r=>r.top+r.height));U.width=U.right-U.left;U.height=U.bottom-U.top;
ov=document.createElement("div");ov.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:2147483647";
const svg=mk("svg",{width:W,height:H,viewBox:"0 0 "+W+" "+H});svg.style.cssText="position:absolute;inset:0;overflow:visible";ov.append(svg);document.documentElement.append(ov);
const line=(dd,w)=>{const e=mk("path",{d:dd,fill:"none",stroke:c,"stroke-width":w||5,"stroke-linecap":"round","stroke-linejoin":"round"});svg.append(e);return e};
const inside=r=>{const l=Math.max(r.left,p+2),t=Math.max(r.top,p+2),R=Math.min(r.left+r.width,W-p-2),B=Math.min(r.top+r.height,H-p-2);return{left:l,top:t,width:Math.max(0,R-l),height:Math.max(0,B-t)}};
if(fx==="highlight"){const m=mk("mask",{id:"lt-mask"});each.splice(0,each.length,...each.map(inside));m.append(mk("rect",{width:W,height:H,fill:"#fff"}));
each.forEach(r=>m.append(mk("rect",{x:r.left-p,y:r.top-p,width:r.width+2*p,height:r.height+2*p,rx:12,fill:"#000"})));
const df=mk("defs",{});df.append(m);svg.append(df);svg.append(mk("rect",{width:W,height:H,fill:"rgba(10,15,30,.5)",mask:"url(#lt-mask)"}));
each.forEach(r=>svg.append(mk("rect",{x:r.left-p,y:r.top-p,width:r.width+2*p,height:r.height+2*p,rx:12,fill:"none",stroke:"#ffd60a","stroke-width":4})));
svg.animate([{opacity:0},{opacity:1}],{duration:300})}
else if(fx==="circle"){(ps||[U]).forEach(r=>{if(r.width>W*0.55||r.height>H*0.55){const b=inside(r),x0=b.left-p,y0=b.top-p,x1=b.left+b.width+p,y1=b.top+b.height+p;
return draw(line("M"+(x0+20)+" "+y0+" L"+(x1-20)+" "+(y0+3)+" Q"+x1+" "+y0+" "+(x1-2)+" "+(y0+20)+" L"+x1+" "+(y1-20)+" Q"+(x1+2)+" "+y1+" "+(x1-20)+" "+y1+" L"+(x0+20)+" "+(y1-3)+" Q"+x0+" "+y1+" "+(x0+2)+" "+(y1-20)+" L"+x0+" "+(y0+20)+" Q"+x0+" "+y0+" "+(x0+24)+" "+(y0+2)),700)}
const cx=r.left+r.width/2,cy=r.top+r.height/2,rx=Math.max(18,r.width*0.68+p),ry=Math.max(18,r.height*0.68+p);
draw(line("M"+(cx+rx)+" "+cy+" A"+rx+" "+ry+" 0 1 1 "+(cx-rx)+" "+cy+" A"+rx+" "+ry+" 0 1 1 "+(cx+rx*0.97)+" "+(cy-ry*0.25)),600)})}
else if(fx==="underline"){each.forEach(r=>{const y=r.top+r.height+6;draw(line("M"+(r.left-4)+" "+y+" Q"+(r.left+r.width/2)+" "+(y+8)+" "+(r.left+r.width+4)+" "+(y-2)),400)})}
else if(fx==="arrow"){const L=els.length===1&&els[0].getTotalLength&&(U.width>150||U.height>150)?els[0]:null;
if(L){try{const n=60,len=L.getTotalLength(),m=L.getScreenCTM(),on=[];for(let i=0;i<=n;i++){const q=L.getPointAtLength(len*i/n),x=m.a*q.x+m.c*q.y+m.e,y=m.b*q.x+m.d*q.y+m.f;if(x>40&&x<W-40&&y>40&&y<H-40)on.push([x,y])}
if(on.length){const[x,y]=on[Math.floor(on.length*0.3)];Object.assign(U,{left:x-4,top:y-4,right:x+4,bottom:y+4,width:8,height:8})}}catch(_){}}
const sp={left:U.left,right:W-U.right,top:U.top,bottom:H-U.bottom};const side=Object.keys(sp).sort((a,b)=>sp[b]-sp[a])[0];
const mx=U.left+U.width/2,my=U.top+U.height/2,g=10,n=130;let ex,ey,sx,sy;
if(side==="right"){ex=U.right+g;ey=my;sx=ex+n;sy=ey-n*0.6}else if(side==="left"){ex=U.left-g;ey=my;sx=ex-n;sy=ey-n*0.6}else if(side==="top"){ex=mx;ey=U.top-g;sx=ex+n*0.6;sy=ey-n}else{ex=mx;ey=U.bottom+g;sx=ex+n*0.6;sy=ey+n}
const qx=(sx+ex)/2+(ey-sy)*0.25,qy=(sy+ey)/2-(ex-sx)*0.25,a=Math.atan2(ey-qy,ex-qx),h=18;
draw(line("M"+sx+" "+sy+" Q"+qx+" "+qy+" "+ex+" "+ey,6),450);
const head=line("M"+(ex-h*Math.cos(a-0.5))+" "+(ey-h*Math.sin(a-0.5))+" L"+ex+" "+ey+" L"+(ex-h*Math.cos(a+0.5))+" "+(ey-h*Math.sin(a+0.5)),6);head.style.opacity=0;head.animate([{opacity:0},{opacity:1}],{duration:150,delay:400,fill:"forwards"});
d.labelAt={x:sx,y:sy}}
else if(fx==="glow"){els.forEach(e=>{e.dataset.ltGlow=e.style.filter||"";e.style.filter="drop-shadow(0 0 6px #ffd60a) drop-shadow(0 0 14px #ffd60a)"});
if(!els.length)svg.append(mk("rect",{x:U.left-p,y:U.top-p,width:U.width+2*p,height:U.height+2*p,rx:12,fill:"rgba(255,214,10,.25)",stroke:"#ffd60a","stroke-width":3}))}
if(d.label){const t=document.createElement("div");t.textContent=d.label;
t.style.cssText="position:absolute;background:"+c+";color:#fff;font:600 18px system-ui,sans-serif;padding:4px 10px;border-radius:8px;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,.25)";ov.append(t);
const lw=t.offsetWidth,lh=t.offsetHeight;let x,y;if(d.labelAt){x=d.labelAt.x-lw/2;y=d.labelAt.y-lh-4}else{x=U.left+U.width/2-lw/2;y=U.top-lh-2*p-8;if(y<4)y=U.bottom+2*p+8}
t.style.left=Math.max(4,Math.min(W-lw-4,x))+"px";t.style.top=Math.max(4,Math.min(H-lh-4,y))+"px";t.animate([{opacity:0,transform:"translateY(6px)"},{opacity:1,transform:"none"}],{duration:250})}
return rs.length};
addEventListener("message",async e=>{const d=e.data;if(!d||!/^lt-/.test(d.type))return;
if(d.type==="lt-point")return parent.postMessage({type:"lt-result",id:d.id,count:point(d)},"*");
if(d.type==="lt-clear")return clr();
await new Promise(r=>setTimeout(r,50));
if(d.type==="lt-errors")return parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10)},"*");
if(d.type==="lt-empty"){const ids=[...document.querySelectorAll("[id]")].filter(e=>!e.childElementCount&&!e.textContent.trim()&&!/^(img|canvas|input|textarea|video|audio|iframe|use|image|br|hr|stop|path|circle|rect|ellipse|line|polyline|polygon|text|tspan)$/i.test(e.tagName)&&(e.tagName.toLowerCase()==="g"||(()=>{const r=e.getBoundingClientRect();return r.width*r.height===0})())).map(e=>e.id);return parent.postMessage({type:"lt-result",id:d.id,ids},"*")}
if(d.type==="lt-count"){let n=-1;try{n=document.querySelectorAll(d.selector).length}catch(_){}return parent.postMessage({type:"lt-result",id:d.id,count:n},"*")}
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
function inspectPage(content, type, extra = {}) {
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
    frame.onload = () => setTimeout(() => frame.contentWindow?.postMessage({ type, id, ...extra }, "*"), 700); // let scripts and animations settle
    frame.srcdoc = paperDoc(content);
    document.body.append(frame);
  });
}

// Turn a capture from the helper into a JPEG data URL.
function captureToJpeg({ svg, W, H }, type = "image/jpeg", scale = 1) {
  if (scale !== 1) svg = svg.replace(/^<svg ([^>]*?)width="\d+" height="\d+"/, `<svg $1width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}"`);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.min(W * scale, 3200);
        canvas.height = Math.min(H * scale, 3200);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL(type, 0.85));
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

// How many elements match a CSS selector in a paper: -1 if the selector is invalid.
// Checks the file as written first, then the page after its scripts ran.
export async function countMatches(path, selector) {
  const content = files.get(normPath(path));
  if (content == null) return 0;
  let n;
  try {
    n = new DOMParser().parseFromString(content, "text/html").querySelectorAll(selector).length;
  } catch {
    return -1;
  }
  if (n) return n;
  try {
    return (await inspectPage(content, "lt-count", { selector })).count;
  } catch {
    return 0;
  }
}

// ---------- saving, new lesson, download ----------

// At the start of each reply: older file contents are dropped from the conversation, so the
// AI has to read a paper again before editing it.
export function forgetReads() { readAt.clear(); }
export const exportPapers = () => ({ files: [...files], active });
export function importPapers(data) {
  files.clear(); version.clear(); readAt.clear();
  for (const [p, c] of data?.files ?? []) { files.set(p, c); version.set(p, 1); }
  active = files.has(data?.active) ? data.active : (listFiles().at(-1) ?? null);
  onChange();
}
// A picture of a paper (after its scripts ran), as a PNG data URL at 2x.
export async function paperImage(path) {
  const content = files.get(path);
  if (content == null) throw new Error("no such paper");
  return captureToJpeg(await inspectPage(content, "lt-snap"), "image/png", 2);
}

// Empty placeholders left in a paper (an empty <g id="..."> or an empty, zero-size element with
// an id, after its scripts ran): stages the AI announced but hasn't drawn.
export async function emptySpots(path) {
  const content = files.get(normPath(path));
  if (content == null) return [];
  try {
    return (await inspectPage(content, "lt-empty")).ids ?? [];
  } catch {
    return [];
  }
}

// ---------- tools ----------

const withLineNumbers = (text) => text.split("\n").map((l, i) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");

const mustRead = (path) =>
  `Error: call read_file on "${path}" first: you haven't read or written it in this reply (older contents are left out of the conversation). Nothing was changed.`;

// Each tool returns { text } and, for view_file, an { image } data URL to show the model.
export const tools = {
  async write_file({ path, content }) {
    path = normPath(path);
    if (!path) return { text: "Error: path is required." };
    if (typeof content !== "string") return { text: "Error: content must be a string." };
    if (!/\.html?$/.test(path)) return { text: "Error: papers are HTML pages; use a path ending in .html." };
    if (content.trim().length < 80 || !/<[a-z!]/i.test(content)) return { text: "Error: content must be the complete HTML page, written out in full. (Pages from earlier replies are not shown in the conversation to save space; that doesn't mean they can be referred to.) Nothing was written." };
    if (content.length > 400_000) return { text: "Error: file too large (max 400 KB)." };
    setFile(path, content);
    readAt.set(path, version.get(path)); // it knows exactly what it just wrote
    const problems = await pageProblems(content);
    return { text: `Wrote ${path} (${content.split("\n").length} lines).${problems}`, ok: !problems };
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
    readAt.set(path, version.get(path)); // it knows its own edit
    const problems = await pageProblems(updated);
    return { text: `Edited ${path}.${problems}`, ok: !problems };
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
