// Papers: the HTML pages the AI writes, reads, edits and looks at.
// They live in the browser and are shown in a sandboxed frame (see paperDoc).

const files = new Map(); // path -> content
const version = new Map(); // path -> change counter
const readAt = new Map(); // path -> version the AI last read
// Board sizes. Each paper keeps the board size it was written for ({w, h} in board pixels); new papers
// get the current one, which the app picks from the student's screen. Papers saved before sizes existed are 1000 x 600.
const sizes = new Map(); // path -> {w, h}
export const LEGACY_SIZE = { w: 1000, h: 600 };
let board = { ...LEGACY_SIZE };
export const getBoardSize = () => board;
export function setBoardSize(size) { board = { w: size.w, h: size.h }; }
// The size the AI was told in the conversation ("[Board size: ...]"). New papers get this one, not the
// size measured right now: the board area can change during a reply (the subtitle grows a line), and a
// page written for 600 x 750 but shown on a 600 x 700 board is cut off at the bottom.
let told = null;
export function setToldSize(size) { told = size ? { w: size.w, h: size.h } : null; }
export const getWriteSize = () => told ?? board;
export const paperSize = (p) => sizes.get(p) ?? LEGACY_SIZE;
const sizeText = (z) => `${z.w} x ${z.h}`;
let active = null;
let onChange = () => {};

export const listFiles = () => [...files.keys()];
export const getFile = (p) => files.get(p);
export const getActive = () => active;
// The app can capture the paper as it is on the board (with what the student moved or typed).
let boardCapture = null;
export function setBoardCapture(fn) { boardCapture = fn; }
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

// ---------- pictures from the web ----------
// Papers can't load anything from the network, so a picture the tutor found with web_search
// (<img src="https://...">) is downloaded by the app (through /api/search, the page can't), made smaller,
// and put into the page as a data: URL each time the page is shown. The page itself keeps the link.
const images = new Map(); // link -> data: URL
const imageFails = new Map(); // link -> why it couldn't be loaded
let fetchImage = null; // (url) -> Promise<Blob>, set by the app
export function setImageFetcher(fn) { fetchImage = fn; }
// Pictures the user showed the tutor (attach.js): kept in memory only, under a made-up link.
const ATTACHED = "https://attached.live-tutor/", ATTACHED_LINK = /https:\/\/attached\.live-tutor\/[\w.-]+/g;
const NOT_SAVED = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#f7f3ea"/><text x="200" y="155" font-family="system-ui,sans-serif" font-size="17" fill="#4f665e" text-anchor="middle">This picture was not saved with the lesson</text></svg>');
export function setAttachedPicture(link, dataUrl) { images.set(link, dataUrl); }
// Puts a page the app made (not the AI) among the papers and on the board.
export function putPaper(path, content, size) {
  sizes.set(path, { w: size.w, h: size.h });
  setFile(path, content);
}
const unescapeAttr = (u) => u.replace(/&amp;/g, "&");
// The http(s) links a page wants as pictures: <img src>, SVG <image href>, CSS url().
function imageLinks(content) {
  const out = new Set();
  const re = /<(?:img|image)\b[^>]*?\s(?:src|href|xlink:href)\s*=\s*(["'])(https?:\/\/[^"']+)\1|url\(\s*(["']?)(https?:\/\/[^"')]+)\3\s*\)/gi;
  for (const m of content.matchAll(re)) out.add(unescapeAttr(m[2] ?? m[4]));
  return [...out];
}
async function toDataUrl(blob) {
  if (blob.type === "image/svg+xml" || blob.type === "image/gif") {
    if (blob.size > 400_000) throw new Error("the image is too large");
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("unreadable")); r.readAsDataURL(blob); });
  }
  const bmp = await createImageBitmap(blob).catch(() => { throw new Error("not a picture the browser can show"); });
  const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  // Keep transparency for PNG/WebP pictures (diagrams, cut-outs); photos as JPEG.
  return blob.type === "image/png" || blob.type === "image/webp" ? c.toDataURL("image/webp", 0.85) : c.toDataURL("image/jpeg", 0.85);
}
// Download the pictures a page uses that aren't here yet. Returns a note for the tool result.
export async function loadImages(content) {
  const links = imageLinks(content);
  if (!links.length) return "";
  if (!fetchImage) return "";
  await Promise.all(links.filter((u) => !images.has(u) && !imageFails.has(u)).map(async (u) => {
    try { images.set(u, await toDataUrl(await fetchImage(u))); }
    catch (e) { imageFails.set(u, e.message || "could not be loaded"); }
  }));
  const bad = links.filter((u) => !images.has(u));
  return bad.length ? `\nPictures that could not be loaded (they show as nothing; use another picture or draw instead):\n${bad.map((u) => `- ${u}: ${imageFails.get(u) ?? "could not be loaded"}`).join("\n")}` : "";
}
// Put the downloaded pictures into a page (as written, a link may have &amp; in it).
function inlineImages(s) {
  // Pictures the user showed aren't saved: in a reopened lesson their place says so.
  if (s.includes(ATTACHED)) s = s.replace(ATTACHED_LINK, (u) => images.get(u) ?? NOT_SAVED);
  if (!images.size || !/https?:\/\//.test(s)) return s;
  for (const [u, data] of images) {
    if (s.includes(u)) s = s.split(u).join(data);
    const esc = u.replace(/&/g, "&amp;");
    if (esc !== u && s.includes(esc)) s = s.split(esc).join(data);
  }
  return s;
}

// ---------- rendering ----------

// Papers run in a sandboxed frame with no network access at all: no fetches, no external
// images, fonts or scripts. Inline CSS, SVG and JS work.
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;

// Runs inside the paper, before its own code. It records script errors and blocked loads,
// counts elements for a selector, draws pointing effects (spotlight, circle, arrow, underline,
// glow, label) over the page, and on request copies the page (canvas drawings included) into
// an SVG <foreignObject> so the parent can turn it into an image.
const HELPER = `<script>(()=>{const errs=[];let rafs=0;{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>{rafs++;return raf(f)}}
let tryingControls=false;const report=m=>{errs.push(m);if(!tryingControls)try{parent.postMessage({type:"lt-error",message:String(m).slice(0,200)},"*")}catch(_){}};
addEventListener("error",e=>{if(e.message)report((tryingControls?"When a control was used: ":"")+e.message+(e.lineno?" (line "+e.lineno+")":""))});
addEventListener("unhandledrejection",e=>report("Unhandled promise rejection: "+((e.reason&&e.reason.message)||e.reason)));
addEventListener("securitypolicyviolation",e=>errs.push("Blocked: "+(e.blockedURI||e.violatedDirective)+" (papers can't load anything from the network)"));
const NS="http://www.w3.org/2000/svg";let ov=null,lastBox=null;
const mk=(n,a)=>{const e=document.createElementNS(NS,n);for(const k in a)e.setAttribute(k,a[k]);return e};
const clr=()=>{if(ov){ov.remove();ov=null}document.querySelectorAll("[data-lt-glow]").forEach(e=>{e.style.filter=e.dataset.ltGlow;delete e.dataset.ltGlow})};
const find=d=>{/* a picture the user showed: its page zooms to the part and says where it is */if(window.LT_ZOOM){let z=null;try{z=LT_ZOOM(d)}catch(_){}if(z)return{els:[],rs:z,ps:null}}if(d.region){const r=d.region,B=window.LT_BOARD||{w:innerWidth,h:innerHeight},sx=innerWidth/B.w,sy=innerHeight/B.h;return{els:[],rs:[{left:r.x*sx,top:r.y*sy,width:r.width*sx,height:r.height*sy}]}}
let els=[];try{els=[...document.querySelectorAll(d.selector)].slice(0,30)}catch(_){}
const box=e=>{const r=e.getBoundingClientRect();return{left:r.left,top:r.top,width:r.width,height:r.height}},vis=r=>r.width>0||r.height>0;
const rs=els.map(box).filter(vis);let ps=null;
if(els.length===1){const k=[...els[0].children].filter(c=>!/^(defs|title|desc|style|script|lineargradient|radialgradient|clippath|mask|filter)$/i.test(c.tagName)).map(box).filter(vis);if(spread(k))ps=k}else if(spread(rs))ps=rs;
return{els,rs,ps}};
const spread=rs=>{if(rs.length<2||rs.length>8)return false;const l=Math.min(...rs.map(r=>r.left)),t=Math.min(...rs.map(r=>r.top)),R=Math.max(...rs.map(r=>r.left+r.width)),B=Math.max(...rs.map(r=>r.top+r.height));
return rs.reduce((s,r)=>s+r.width*r.height,0)<0.25*(R-l)*(B-t)};
const draw=(el,ms)=>{const L=el.getTotalLength?el.getTotalLength():0;if(!L)return;el.style.strokeDasharray=L;el.style.strokeDashoffset=L;el.animate([{strokeDashoffset:L},{strokeDashoffset:0}],{duration:ms,fill:"forwards",easing:"ease-out"})};
const point=d=>{clr();lastBox=null;const{els,rs,ps}=find(d);if(!rs.length)return 0;const each=ps||rs;
const W=innerWidth,H=innerHeight,p=10,c=d.color||"#e63946",fx=d.effect||"highlight";
const U={left:Math.min(...rs.map(r=>r.left)),top:Math.min(...rs.map(r=>r.top))};U.right=Math.max(...rs.map(r=>r.left+r.width));U.bottom=Math.max(...rs.map(r=>r.top+r.height));U.width=U.right-U.left;U.height=U.bottom-U.top;lastBox={x:U.left,y:U.top,w:U.width,h:U.height};
ov=document.createElement("div");ov.id="lt-ov";ov.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:2147483647";
const svg=mk("svg",{width:W,height:H,viewBox:"0 0 "+W+" "+H});/* pinned: the page's own svg rules (e.g. svg{width:620px}) would shrink and shift the effects */svg.style.cssText="position:absolute!important;left:0!important;top:0!important;width:"+W+"px!important;height:"+H+"px!important;margin:0!important;transform:none!important;overflow:visible!important";ov.append(svg);document.documentElement.append(ov);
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
if(window.LT_ZOOM&&LT_ZOOM.move){ov.animate([{opacity:0},{opacity:0,offset:.8},{opacity:1}],{duration:800})}
return rs.length};
/* fit: a page bigger than the board is shown shrunk to fit, not cut off. Text in a box that clips it (overflow hidden) gets smaller until it fits; so does a column of text that runs past the bottom, so the drawing beside it keeps its size; what is still taller or wider than the board is zoomed out. Undone and done again after each change. */
/* a stage spot with data-lt-replaces="#stage-2" hides that earlier state once it has content */const hideReplaced=()=>{for(const s of document.querySelectorAll("[data-lt-replaces]")){if(!s.childElementCount&&!s.textContent.trim())continue;for(const q of s.getAttribute("data-lt-replaces").split(",")){try{document.querySelectorAll(q.trim()).forEach(o=>{if(o!==s&&!o.contains(s)&&!s.contains(o))o.style.display="none"})}catch(_){}}}};
let fitted=null;const fit=()=>{if(window.LT_ZOOM)return null;try{if(window.LT&&LT._repair)LT._repair()}catch(_){}try{hideReplaced()}catch(_){}const b=document.body;if(!b)return null;
if(fitted){fitted.fs.slice().reverse().forEach(([e,n,v,p])=>{if(v)e.style.setProperty(n,v,p);else e.style.removeProperty(n)});if(fitted.z0)b.style.setProperty("zoom",fitted.z0[0],fitted.z0[1]);else b.style.removeProperty("zoom")}
const W=innerWidth,H=innerHeight,cs=e=>getComputedStyle(e),fs=[],keep=(e,n)=>fs.push([e,n,e.style.getPropertyValue(n),e.style.getPropertyPriority(n)]);let k=1,z=1,kc=null,q1=1,qc=null;
const shows=e=>{const s=cs(e);return s.position!=="fixed"&&s.visibility!=="hidden"&&(!/rgba\\([^)]*, 0\\)|transparent/.test(s.backgroundColor)||s.backgroundImage!=="none"||parseFloat(s.borderTopWidth)>0||parseFloat(s.borderBottomWidth)>0)};
const clips=e=>{if(e===b||e===document.documentElement||e instanceof SVGElement||/^(TEXTAREA|SELECT|INPUT)$/.test(e.tagName))return false;const s=cs(e);return s.overflowX!=="visible"||s.overflowY!=="visible"};
const over=e=>e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+2;
for(const c of b.querySelectorAll("*")){if(c.closest("svg,#lt-ov")||c.clientHeight<20||!clips(c)||!over(c))continue;
const els=[c,...c.querySelectorAll("*")].filter(e=>!(e instanceof SVGElement)&&!/^(SCRIPT|STYLE|BR)$/.test(e.tagName)),f0=els.map(e=>parseFloat(cs(e).fontSize)||16);
els.forEach(e=>keep(e,"font-size"));
const set=q=>els.forEach((e,i)=>e.style.setProperty("font-size",(f0[i]*q).toFixed(2)+"px","important"));
let lo=0.6,hi=1;set(lo);if(over(c)){set(1);continue}for(let i=0;i<6;i++){const m=(lo+hi)/2;set(m);if(over(c))hi=m;else lo=m}set(lo);if(lo<k){k=lo;kc=c}}
const z0=b.style.getPropertyValue("zoom")?[b.style.getPropertyValue("zoom"),b.style.getPropertyPriority("zoom")]:null;
const extent=(root=b,lim=H+2)=>{let r=0,bt=0;const out=[],box=(x,own)=>{const q=x.getBoundingClientRect();if(q.width*q.height>0){r=Math.max(r,q.right);bt=Math.max(bt,q.bottom);if(q.bottom>lim)out.push(own||x)}};
const clipOf=e=>{for(let x=e;x&&x!==b;x=x.parentElement)if(x instanceof SVGSVGElement||clips(x))return x;return null};
const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while((n=tw.nextNode())){if(!n.textContent.trim())continue;const e=n.parentElement;if(!e||/^(script|style|title|option|textarea|desc|metadata)$/i.test(e.tagName)||e.closest("#lt-ov")||!e.getClientRects().length||cs(e).visibility==="hidden")continue;const c=clipOf(e);if(c)box(c);else{const g=document.createRange();g.selectNodeContents(n);box(g,e)}}
for(const e of root.querySelectorAll("*")){if(e instanceof SVGElement&&!(e instanceof SVGSVGElement)||e.ownerSVGElement||/^(SCRIPT|STYLE|BR)$/.test(e.tagName)||e.closest("#lt-ov")||!e.getClientRects().length)continue;const c=clipOf(e.parentElement);if(c){box(c);continue}/* drawings, controls and boxes that show (a background or a border): cut off, they look broken */if(/^(svg|canvas|img|video|input|button|select|textarea)$/i.test(e.tagName)||shows(e))box(e)}return{r,bt,out}};
/* The column of text an element belongs to: the outermost box around it without a drawing. */
const column=o=>{let c=null;for(let x=o;x&&x!==b;x=x.parentElement){if(x instanceof SVGElement||[x,...x.querySelectorAll("svg,canvas,img,video")].some(y=>/^(svg|canvas|img|video)$/i.test(y.tagName)&&!y.closest(".katex")&&y.getBoundingClientRect().width*y.getBoundingClientRect().height>W*H*.1))break;c=x}return c};
const PROPS=["font-size","line-height","padding-top","padding-bottom","margin-top","margin-bottom","row-gap"];
for(const c of new Set(extent(b,H-4).out.map(column))){if(!c)continue;
const els=[c,...c.querySelectorAll("*")].filter(e=>!(e instanceof SVGElement)&&!/^(SCRIPT|STYLE|BR)$/.test(e.tagName)&&!(e.parentElement&&e.parentElement.closest(".katex")));
/* no animated change of size: it would be measured half way */for(const e of els){const s=cs(e);if(/[1-9]/.test(s.transitionDuration)&&/all|font|line|padding|margin|gap/.test(s.transitionProperty))e.style.setProperty("transition-property","opacity,transform","important")}
const v0=els.map(e=>{const s=cs(e);return PROPS.map(p=>parseFloat(s.getPropertyValue(p))||0)}),from=fs.length,own=shows(c)&&c.getBoundingClientRect().bottom>H+2;els.forEach(e=>PROPS.forEach(p=>keep(e,p)));
const set=q=>els.forEach((e,i)=>PROPS.forEach((p,j)=>{if(v0[i][j])e.style.setProperty(p,(v0[i][j]*q).toFixed(2)+"px","important")})),end=()=>Math.max(extent(c).bt,own?c.getBoundingClientRect().bottom:0),goal=H-10;
const now=end();if(now<=goal)continue;set(0.8);const least=end();let q=0.8;
if(least>goal&&now-least<(now-goal)/2){/* too little gained */fs.splice(from).reverse().forEach(([e,n,v,p])=>{if(v)e.style.setProperty(n,v,p);else e.style.removeProperty(n)});continue}
if(least<=goal){let hi=1;for(let i=0;i<6;i++){const m=(q+hi)/2;set(m);if(end()>goal)hi=m;else q=m}set(q)}
if(q<q1){q1=q;qc=c}}
for(let i=0;i<3;i++){const x=extent();if(x.r<=W+2&&x.bt<=H+2)break;z=Math.max(0.5,z*Math.min(W/Math.max(x.r,1),H/Math.max(x.bt,1)));b.style.setProperty("zoom",String(Math.floor(z*1000)/1000),"important")}
fitted={fs,z0,font:k,box:kc,zoom:z,text:q1,col:qc};return fitted};
addEventListener("load",()=>{fit();setTimeout(fit,400);setTimeout(fit,1500)});
/* layout check: text that overlaps other text, is hidden under something, or is cut off */
const layout=()=>{const P=[],T=[],W=innerWidth,H=innerHeight,cs=e=>getComputedStyle(e);
const vis=e=>{for(let x=e;x&&x.nodeType===1;x=x.parentNode){const s=cs(x);if(s.display==="none"||s.visibility==="hidden"||+s.opacity<0.1)return false}return true};
const name=(e,t)=>{const s=t.replace(/\\s+/g," ").trim(),i=e.closest("[id]");const r=e.getBoundingClientRect();return '"'+(s.length>40?s.slice(0,38)+"…":s)+'"'+(i?" (in #"+i.id+")":"")+" at x "+Math.round(r.left)+", y "+Math.round(r.top)};
const desc=z=>z.id?"#"+z.id:z.tagName.toLowerCase()+(z.className&&typeof z.className==="string"?"."+z.className.trim().split(/\\s+/)[0]:"")+(z.closest("[id]")?" in #"+z.closest("[id]").id:"");
const tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
while((n=tw.nextNode())&&T.length<400){if(!n.textContent.trim())continue;let e=n.parentElement;if(!e||/^(script|style|title|option|textarea|desc|metadata)$/i.test(e.tagName))continue;
const sv=e.closest("text");if(sv){if(T.some(b=>b.e===sv)||!vis(sv))continue;const r=sv.getBoundingClientRect();if(r.width*r.height>0)T.push({e:sv,t:sv.textContent,r});continue}
if(e.closest("svg")&&!e.closest("foreignObject"))continue;{const k=e.closest(".katex");if(k){/* a formula (LT.math) is one block: its glyphs are meant to touch */if(!T.some(b=>b.e===k)&&vis(k)){const r=k.getBoundingClientRect();if(r.width*r.height>0)T.push({e:k,t:k.textContent,r})}continue}}if(!vis(e))continue;const g=document.createRange();g.selectNodeContents(n);for(const r of g.getClientRects())if(r.width>2&&r.height>2)T.push({e,t:n.textContent,r})}
const area=r=>r.width*r.height,ov=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
const E=[],add=(m,e)=>{if(!P.includes(m))P.push(m);if(e&&e instanceof SVGElement&&!E.includes(e))E.push(e)};
/* a number the page's script got wrong: the shape never shows, and the browser raises no error */
for(const e of document.querySelectorAll("svg,svg *")){if(P.length>=3)break;if(e.closest("#lt-ov,.katex"))continue;const a=[...e.attributes].find(a=>/^(x|y|[xy][12]|c[xy]|r|r[xy]|d|points|width|height|viewBox|transform)$/.test(a.name)&&/\\b(NaN|undefined|Infinity)\\b/.test(a.value));if(e.dataset.ltMissing)add('the name "'+e.textContent.slice(0,40)+'" doesn\\'t show: nothing on the page matches "'+e.dataset.ltMissing+'", the part it is for');else if(a)add(desc(e)+" doesn't show: its "+a.name+' is "'+(a.value.length>40?a.value.slice(0,40)+"…":a.value)+'", so a number in the script is wrong (0 divided by 0, or a value that isn\\'t there)')}
for(let i=0;i<T.length;i++)for(let j=i+1;j<T.length;j++){const a=T[i],b=T[j];if(a.e===b.e||a.e.contains(b.e)||b.e.contains(a.e))continue;if(Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)>2&&Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)>2&&ov(a.r,b.r)>0.05*Math.min(area(a.r),area(b.r)))add("text "+name(a.e,a.t)+" overlaps text "+name(b.e,b.t),b.e)}
const paints=z=>{if(z===document.body||z===document.documentElement||/^(svg|g|text|tspan|canvas|foreignObject)$/i.test(z.tagName))return false;const s=cs(z);if(+s.opacity<0.5)return false;
if(z instanceof SVGElement)return s.fill!=="none"&&!/rgba\\(.*, 0(\\.[0-4]\\d*)?\\)$/.test(s.fill)&&+s.fillOpacity>=0.5&&+s.opacity>=0.5;
if(/^(IMG|VIDEO|INPUT|BUTTON|SELECT|TEXTAREA)$/.test(z.tagName))return true;const m=s.backgroundColor.match(/rgba?\\(([^)]+)\\)/);if(m){const p=m[1].split(",");if(p.length<4||+p[3]>=0.5)return true}return s.backgroundImage!=="none"};
for(const b of T){const r=b.r;
if(r.right>W+3||r.left<-3||r.bottom>H+3||r.top<-3){add("text "+name(b.e,b.t)+" is cut off at the "+(r.right>W+3?"right":r.left<-3?"left":r.bottom>H+3?"bottom":"top")+" edge of the board ("+W+" x "+H+")",b.e);continue}
let clip=false;for(let x=b.e instanceof SVGElement?b.e.parentElement:b.e;x&&x!==document.body&&x!==document.documentElement;x=x.parentElement){const s=cs(x);if(s.overflowX!=="visible"||s.overflowY!=="visible"){const c=x.getBoundingClientRect();if(r.right>c.right+3||r.bottom>c.bottom+3||r.left<c.left-3||r.top<c.top-3){add("text "+name(b.e,b.t)+" doesn't fit inside "+desc(x)+" and is cut off",b.e);clip=true}break}}if(clip)continue;
/* text wider or longer than the card it belongs to */if(!(b.e instanceof SVGElement)){let x=b.e;while(x&&x!==document.body&&!paints(x))x=x.parentElement;if(x&&x!==document.body){const c=x.getBoundingClientRect();if(r.right>c.right+3||r.bottom>c.bottom+3||r.left<c.left-3||r.top<c.top-3){add("text "+name(b.e,b.t)+" sticks out of its box "+desc(x)+": make the box bigger or the text shorter",b.e);continue}}}
let hid=0,tot=0,cov=null;for(const fx of [0.04,0.25,0.5,0.75,0.96]){const x=r.left+r.width*fx,y=r.top+r.height/2;const st=document.elementsFromPoint(x,y);const k=st.findIndex(z=>z===b.e||b.e.contains(z));if(k<0)continue;tot++;const c=st.slice(0,k).find(z=>!z.contains(b.e)&&paints(z));if(c){hid++;cov=c}}
if(hid)add("text "+name(b.e,b.t)+" is "+(hid*2>tot?"":"partly ")+"hidden under "+desc(cov)+" (drawn on top of it)",b.e)}
/* cards (filled boxes with text inside) that overlap each other */
{const cards=[];for(const z of document.body.querySelectorAll("*")){if(cards.length>=80)break;if((z instanceof SVGElement&&z.tagName!=="rect")||!paints(z)||/^(INPUT|BUTTON|SELECT|TEXTAREA|IMG)$/.test(z.tagName))continue;const r=z.getBoundingClientRect();if(r.width<30||r.height<16||r.width*r.height>0.3*W*H)continue;
if(T.some(b=>b.r.left>=r.left-1&&b.r.right<=r.right+1&&b.r.top>=r.top-1&&b.r.bottom<=r.bottom+1))cards.push({z,r})}
for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){const a=cards[i],c=cards[j];if(a.z.contains(c.z)||c.z.contains(a.z))continue;const ox=Math.min(a.r.right,c.r.right)-Math.max(a.r.left,c.r.left),oy=Math.min(a.r.bottom,c.r.bottom)-Math.max(a.r.top,c.r.top);
if(ox>3&&oy>3&&ox*oy<0.7*Math.min(a.r.width*a.r.height,c.r.width*c.r.height)){const tx=z=>{const t=T.find(b=>b.r.left>=z.r.left-1&&b.r.right<=z.r.right+1&&b.r.top>=z.r.top-1&&b.r.bottom<=z.r.bottom+1);return t?"the box with "+name(t.e,t.t):desc(z.z)};add(tx(a)+" overlaps "+tx(c)+" by "+Math.round(Math.min(ox,oy))+"px")}}}
/* shapes of a drawing cut off at the edge of their svg (half a moon, a box pushed outside); lines and curves may run off, backgrounds too */
{const cut=[];for(const z of document.querySelectorAll("svg circle,svg ellipse,svg rect,svg polygon,svg image")){if(cut.length>=3)break;const sv=z.ownerSVGElement;if(!sv||sv.ownerSVGElement||z.closest("defs,clipPath,mask,pattern,marker,symbol,[clip-path],#lt-ov")||cs(sv).overflowX==="visible"||!vis(z))continue;const r=z.getBoundingClientRect(),q=sv.getBoundingClientRect();if(r.width*r.height<200||r.width*r.height>0.2*q.width*q.height)continue;
const o=Math.max(r.right-q.right,q.left-r.left,r.bottom-q.bottom,q.top-r.top);if(o>Math.max(6,0.12*Math.min(r.width,r.height)))cut.push(desc(z)+" at x "+Math.round(r.left)+", y "+Math.round(r.top))}
if(cut.length)add("part of the drawing is cut off at the edge of its svg ("+cut.join("; ")+"): move it inside or make the drawing smaller")}
/* boxes (cards, panels) placed on top of drawn objects */
for(const z of document.body.querySelectorAll("*")){if(P.length>=8)break;if((z instanceof SVGElement&&z.tagName!=="rect")||z.querySelector("svg")||!paints(z)||/^(INPUT|BUTTON|SELECT|TEXTAREA|IMG)$/.test(z.tagName))continue;const r=z.getBoundingClientRect();if(r.width*r.height<(z.tagName==="rect"?3000:1500))continue;if(z.tagName==="rect"){const sr=z.ownerSVGElement.getBoundingClientRect();if(r.width*r.height>0.15*sr.width*sr.height)continue}if(!T.some(b=>b.r.left>=r.left-1&&b.r.right<=r.right+1&&b.r.top>=r.top-1&&b.r.bottom<=r.bottom+1))continue;/* only cards and panels: boxes with text in them */
const hits=new Set();for(let i=1;i<6;i++)for(let j=1;j<4;j++){const st=document.elementsFromPoint(r.left+r.width*i/6,r.top+r.height*j/4),k=st.indexOf(z);if(k<0)continue;
for(const u of st.slice(k+1)){if(!(u instanceof SVGGraphicsElement)||/^(svg|g|defs|text|tspan)$/i.test(u.tagName)||z.contains(u))continue;const sv=u.ownerSVGElement,ur=u.getBoundingClientRect(),sr=sv?sv.getBoundingClientRect():{width:W,height:H};if(ur.width*ur.height>0.15*sr.width*sr.height)continue;if(paints(u)||cs(u).stroke!=="none"){hits.add(u);break}}}
if(hits.size>=2){const l=[...hits].slice(0,3).map(desc).join(", ");if(![...P].some(m=>m.includes(desc(z))))add("the box "+desc(z)+" is on top of part of the drawing ("+l+"): move it beside the drawing")}}
return{E,V:[...new Set(T.map(b=>b.t.replace(/\\s+/g," ").trim()))],P:P.slice(0,8),B:T.filter(b=>!b.e.closest("button,input,select,textarea,label")&&!(b.e instanceof SVGElement&&/^stroke/.test(cs(b.e).paintOrder)&&cs(b.e).stroke!=="none"&&parseFloat(cs(b.e).strokeWidth)>=3)&&![b.e,b.e.parentElement].some(x=>x&&/text/.test(cs(x).backgroundClip+cs(x).webkitBackgroundClip))).slice(0,150).map(b=>({x:b.r.left,y:b.r.top,w:b.r.width,h:b.r.height,n:name(b.e,b.t),c:b.e instanceof SVGElement?cs(b.e).fill:cs(b.e).color}))}};
/* what is where on the page, for the character: elements with ids (and short text), and text boxes to keep clear of */
const boxes=()=>{const els=[],texts=[],R=e=>{const r=e.getBoundingClientRect();return{x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)}};
for(const e of document.querySelectorAll("[id]")){if(els.length>=120)break;if(/^(defs|stop|lineargradient|radialgradient|clippath|mask|filter|marker|pattern|symbol|title|desc|style|script|metadata|tspan)$/i.test(e.tagName)||e.closest("defs,#lt-ov")||e===document.body||e===document.documentElement)continue;const b=R(e);if(b.w+b.h<6||b.x>(window.LT_BOARD||{w:1e4}).w||b.y>(window.LT_BOARD||{h:1e4}).h||b.x+b.w<0||b.y+b.h<0)continue;const t=(e.textContent||"").replace(/\\s+/g," ").trim();if(e.childElementCount<4&&t&&t.length<=40)b.t=t;b.id=e.id;
/* lines and curves: 9 points along them, so the character can walk along exactly */if(e instanceof SVGGeometryElement&&(b.w>60||b.h>60)&&els.filter(x=>x.p).length<25){try{const L=e.getTotalLength(),m=e.getScreenCTM();if(L>0&&m){b.p=[];for(let i=0;i<=8;i++){const q=e.getPointAtLength(L*i/8);b.p.push([Math.round(m.a*q.x+m.c*q.y+m.e),Math.round(m.b*q.x+m.d*q.y+m.f)])}}}catch(_){}}els.push(b)}
if(window.LT_ZOOM)for(const e of document.querySelectorAll("#doc i")){const b=R(e);if(b.x<innerWidth&&b.y<innerHeight&&b.x+b.w>0&&b.y+b.h>0)texts.push(b)}
for(const e of document.body.querySelectorAll("*")){if(texts.length>=150)break;if(/^(script|style|title|desc|tspan|option)$/i.test(e.tagName))continue;if(e.closest("#lt-ov")||(e.closest(".katex")&&!e.classList.contains("katex")))continue;if(!/^text$/i.test(e.tagName)&&!e.classList.contains("katex")&&![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;const b=R(e);if(b.w*b.h>=20)texts.push(b)}
/* what the student uses: handles, controls, answer boxes */const hot=[...document.querySelectorAll("[data-lt-drag],[data-lt-click],[data-lt-answer],input,button,select,textarea")].slice(0,40).map(R).filter(b=>b.w*b.h>0);
return{els,texts,hot}};
/* what the drawing is made of, as far as it can be seen: the number of shapes and the names on it */const drawn=()=>{const seen=(e,min)=>{const b=e.getBoundingClientRect();if(b.width+b.height<min||b.right<0||b.bottom<0||b.left>innerWidth||b.top>innerHeight||getComputedStyle(e).visibility==="hidden")return false;for(let x=e;x&&x!==document.documentElement;x=x.parentElement)if(+getComputedStyle(x).opacity<.05&&!x.getAnimations().length)return false;return true};
const all=(q,min)=>[...document.querySelectorAll(q)].filter(e=>!e.closest("#lt-ov,defs,marker,clipPath,mask,pattern,symbol")&&seen(e,min));
return{shapes:all("svg path,svg circle,svg ellipse,svg rect,svg line,svg polygon,svg polyline,svg image,svg use,img,canvas",12).length,names:all("svg text",4).map(e=>e.textContent.trim()).filter(Boolean),/* shapes the browser doesn't paint: their colour is a gradient that isn't there, or another thing with the same id */bare:all("svg *",12).filter(e=>["fill","stroke"].some(k=>{const m=/^url\\("#(.+)"\\)$/.exec(getComputedStyle(e)[k]),t=m&&document.getElementById(m[1]);return m&&!(t&&/gradient|pattern/i.test(t.tagName))})).length}};
/* empty elements with an id: stage spots not filled yet, and timeline events not shown yet */const emptyIds=()=>[...document.querySelectorAll("[id]")].filter(e=>e.matches(".lt-event")&&e.style.visibility==="hidden"||!e.childElementCount&&!e.textContent.trim()&&!/^(img|canvas|input|textarea|video|audio|iframe|use|image|br|hr|stop|path|circle|rect|ellipse|line|polyline|polygon|text|tspan)$/i.test(e.tagName)&&(e.tagName.toLowerCase()==="g"||(()=>{const r=e.getBoundingClientRect();return r.width*r.height===0})())).map(e=>e.id);
addEventListener("message",async e=>{const d=e.data;if(!d||!/^lt-/.test(d.type))return;
if(d.type==="lt-point"){const count=point(d),z=window.LT_ZOOM,bx=z?boxes():null;/* where the lines are after the zoom, before it starts moving */if(z&&z.move){z.move();z.move=null}return parent.postMessage({type:"lt-result",id:d.id,count,box:lastBox,boxes:bx},"*")}
if(d.type==="lt-boxes"&&!d.snap)return parent.postMessage({type:"lt-result",id:d.id,...boxes()},"*");
if(d.type==="lt-patch"){/* a new stage fills an empty spot: add it to the running page instead of reloading it */let ok=false;try{const el=document.getElementById(d.target);if(el&&!el.innerHTML.trim()){const t=document.createElement("template");const svg=el instanceof SVGElement&&!(el instanceof SVGForeignObjectElement);t.innerHTML=svg?"<svg>"+d.html+"</svg>":d.html;const nodes=svg?[...t.content.firstChild.childNodes]:[...t.content.childNodes];el.replaceChildren(...nodes);for(const s of [...el.querySelectorAll("script")]){const n=document.createElement("script");for(const a of s.attributes)n.setAttribute(a.name,a.value);n.textContent=s.textContent;s.replaceWith(n)}if(window.LT&&LT.place)try{LT.place()}catch(_){}try{fit()}catch(_){}ok=true}}catch(_){}return parent.postMessage({type:"lt-result",id:d.id,ok},"*")}
if(d.type==="lt-clear")return clr();
await new Promise(r=>setTimeout(r,50));
const snap=(css)=>{const de=document.documentElement,W=de.clientWidth||innerWidth,H=de.clientHeight||innerHeight,clone=de.cloneNode(true);
const sa=[de,...de.querySelectorAll("*")],ca=[clone,...clone.querySelectorAll("*")],kb=p=>p.replace(/[A-Z]/g,m=>"-"+m.toLowerCase());
try{for(const a of document.getAnimations()){const t=a.effect&&a.effect.target;if(!t||a.effect.pseudoElement)continue;const c=ca[sa.indexOf(t)];if(!c)continue;const cs=getComputedStyle(t),ps=new Set();for(const k of a.effect.getKeyframes())for(const p in k)if(!["offset","easing","composite","computedOffset"].includes(p))ps.add(p);for(const p of ps){const n=kb(p==="cssFloat"?"float":p);c.style.setProperty(n,cs.getPropertyValue(n))}}}catch(_){}
for(const a of document.querySelectorAll("animate,animateTransform,animateMotion,set")){try{const t=a.targetElement,c=ca[sa.indexOf(t)],nm=a.getAttribute("attributeName");if(!c)continue;
if(/^animate(Transform|Motion)$/.test(a.tagName)){const m=t.parentNode.getScreenCTM().inverse().multiply(t.getScreenCTM());c.setAttribute("transform","matrix("+[m.a,m.b,m.c,m.d,m.e,m.f].join(" ")+")")}
else if(nm){const v=t[nm]&&t[nm].animVal;if(v!=null&&typeof v==="object"&&"value" in v)c.setAttribute(nm,v.value);else if(v!=null&&typeof v!=="object")c.setAttribute(nm,v);else{const cv=getComputedStyle(t).getPropertyValue(nm);if(cv)c.style.setProperty(nm,cv)}}}catch(_){}}
ca.forEach(c=>{if(/^(animate|animateTransform|animateMotion|set)$/.test(c.tagName))c.remove()});
const st=document.createElement("style");st.textContent="*,*::before,*::after{animation:none!important;transition:none!important}"+(css||"");(clone.querySelector("head")||clone).append(st);
const src=[...document.querySelectorAll("canvas")],dst=[...clone.querySelectorAll("canvas")];
src.forEach((c,i)=>{try{const img=document.createElement("img");img.src=c.toDataURL();img.setAttribute("style",c.getAttribute("style")||"");img.className=c.className;img.style.width=c.offsetWidth+"px";img.style.height=c.offsetHeight+"px";dst[i].replaceWith(img)}catch(_){}});
clone.querySelectorAll("script").forEach(s=>s.remove());const ov2=clone.querySelector("#lt-ov");if(ov2)ov2.remove();
const fs=[...document.querySelectorAll("input,textarea,select")],fd=[...clone.querySelectorAll("input,textarea,select")];
fs.forEach((e,i)=>{const c=fd[i];if(!c)return;if(e.type==="checkbox"||e.type==="radio")c.toggleAttribute("checked",e.checked);else if(e.tagName==="TEXTAREA")c.textContent=e.value;else if(e.tagName==="SELECT")[...c.options].forEach((o,j)=>o.toggleAttribute("selected",j===e.selectedIndex));else c.setAttribute("value",e.value)});
/* a typing mistake in a tag (style="a="b;c") makes an attribute that XML doesn't allow: no picture at all could be taken */for(const e of clone.querySelectorAll("*"))for(const a of [...e.attributes])if(!/^([A-Za-z_][\\w.-]*|(xlink|xml|xmlns):\\w+)$/.test(a.name))e.removeAttribute(a.name);
const x=new XMLSerializer().serializeToString(clone);
/* the page's own CSS also applies to this wrapper (e.g. svg{position:absolute;left:20px;top:70px} shifted the whole picture), so pin it with inline !important */const pin=';position:static!important;left:auto!important;top:auto!important;right:auto!important;bottom:auto!important;margin:0!important;padding:0!important;border:0!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;opacity:1!important;filter:none!important;clip-path:none!important;mask:none!important;overflow:visible!important;display:inline!important;visibility:visible!important;background:none!important;width:'+W+'px!important;height:'+H+'px!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;zoom:1!important';
return{W,H,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" style="'+pin+'"><foreignObject x="0" y="0" width="'+W+'" height="'+H+'" style="x:0!important;y:0!important'+pin+'">'+x+'</foreignObject></svg>'}};
if(d.type==="lt-errors"&&document.fonts)await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))]);
let fixed=[];if(d.type==="lt-errors"&&d.fix&&window.LT&&LT._fix)try{/* move labels that sit on lines or text; only ones the app can write back: with an id, or a unique <text> in the file. Undone if the check gets worse. */const pre=layout();fixed=LT._fix(t=>{if(t.id)return true;let n=0,i=-1;while((i=d.src.indexOf(">"+t.textContent+"</text>",i+1))>=0)n++;return n===1},pre.E);if(fixed.length&&layout().P.length>pre.P.length){for(const f of fixed){f.el.setAttribute("x",f.ox);f.el.setAttribute("y",f.oy)}fixed=[]}fixed=fixed.map(({el,...f})=>f)}catch(_){fixed=[]}
let fz=null;if(d.type==="lt-errors")try{fz=fit()}catch(_){}
const lay=d.type==="lt-errors"&&d.layout?layout():{P:[],B:[]};
if(fz&&d.layout){const nm=z=>z.id?"#"+z.id:z.tagName.toLowerCase()+(typeof z.className==="string"&&z.className.trim()?"."+z.className.trim().split(" ")[0]:"")+(z.closest("[id]")?" in #"+z.closest("[id]").id:"");if(fz.zoom<0.85)lay.P.push("the page is bigger than the board ("+innerWidth+" x "+innerHeight+"), so it is shown zoomed out to "+Math.round(fz.zoom*100)+"%: make the parts smaller or shorten the text so it fits");if(fz.box&&fz.font<0.8)lay.P.push("the text in "+nm(fz.box)+" doesn't fit in its box, so it is shown at "+Math.round(fz.font*100)+"% of its size: shorten it or give the box more room");if(fz.col&&fz.text<0.85)lay.P.push("the text in "+nm(fz.col)+" is too long for the board, so it is shown at "+Math.round(fz.text*100)+"% of its size: shorten it")}
if(d.type==="lt-errors"&&d.layout&&(rafs>3||document.getAnimations().length||document.querySelector("animate,animateTransform,animateMotion"))){await new Promise(r=>setTimeout(r,1600));for(const m of layout().P)if(!lay.P.includes(m))lay.P.push(m+" (a moment later, while things move)")}
/* the page with all its text hidden, to see what lies under each label */
const bare=d.type==="lt-errors"&&d.layout&&lay.B.length?snap("text,tspan{visibility:hidden!important}body *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}"):null;
if(d.type==="lt-errors"&&d.exercise){/* try what the student can use: sliders at min, middle and max, choices, buttons */tryingControls=true;const fire=(el,t)=>el.dispatchEvent(new Event(t,{bubbles:true}));
for(const el of [...document.querySelectorAll("input,select")].slice(0,20)){try{if(el.type==="range"||(el.type==="number"&&el.min!==""&&el.max!=="")){const lo=+(el.min||0),hi=el.max!==""?+el.max:100,v0=el.value;for(const v of [lo,(lo+hi)/2,hi,v0]){el.value=v;fire(el,"input");fire(el,"change")}}else if(el.type==="checkbox"||el.type==="radio"){el.click();el.click()}else if(el.tagName==="SELECT"){const v0=el.value;for(const o of el.options){el.value=o.value;fire(el,"change")}el.value=v0;fire(el,"change")}}catch(_){}}
for(const b of [...document.querySelectorAll("button")].slice(0,12)){try{b.click()}catch(_){}}
/* every handle: can it be grabbed at its centre, and does a drag move it? */for(const h of [...document.querySelectorAll("[data-lt-drag]")].slice(0,10)){try{const hn=h.id?"#"+h.id:"<"+h.tagName.toLowerCase()+">",r=h.getBoundingClientRect();if(r.width*r.height===0){lay.P.push("the draggable "+hn+" has no size, so the student can't grab it");continue}/* its centre, or the centre of a shape inside it (a group's centre may be empty space) */const pts=[[r.left+r.width/2,r.top+r.height/2],...[...h.querySelectorAll("circle,rect,ellipse,path,polygon,text")].slice(0,4).map(z=>{const q=z.getBoundingClientRect();return[q.left+q.width/2,q.top+q.height/2]})];if(pts.every(([x,y])=>x<0||y<0||x>innerWidth||y>innerHeight)){lay.P.push("the draggable "+hn+" is outside the board");continue}let cx,cy,st,why=null;for(const[x,y]of pts){const s2=document.elementsFromPoint(x,y),bar=s2.findIndex(z=>/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(z.tagName)),got=s2.find(z=>z.closest&&z.closest("[data-lt-drag]")),gi=s2.indexOf(got);if(got&&got.closest("[data-lt-drag]")===h&&!(bar>=0&&bar<gi)){cx=x;cy=y;st=s2;break}if(!why){const o=bar>=0&&(gi<0||bar<gi)?s2[bar]:got&&got.closest("[data-lt-drag]");why=o?": "+(o.id?"#"+o.id:"<"+o.tagName.toLowerCase()+">")+" is on top of it":" (it lets the pointer through)"}}if(!st){lay.P.push("the draggable "+hn+" can't be grabbed"+why);continue}const top=st[0],pe=(t,x,y)=>top.dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:7,isPrimary:true}));let moved=false;for(const[dx,dy]of[[24,24],[-24,-24]]){pe("pointerdown",cx,cy);pe("pointermove",cx+dx/2,cy+dy/2);pe("pointermove",cx+dx,cy+dy);pe("pointerup",cx+dx,cy+dy);const q=h.getBoundingClientRect();if(Math.abs(q.left-r.left)+Math.abs(q.top-r.top)>1){moved=true;break}}if(!moved)lay.P.push("dragging "+hn+" doesn't move it (check its data-lt-drag, data-lt-min/max bounds and that nothing resets its position)")}catch(_){}}
await new Promise(r=>setTimeout(r,300));tryingControls=false}
if(d.type==="lt-errors")return parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10),layout:lay.P,texts:lay.V,boxes:lay.B,bare,fixed,empty:emptyIds()},"*");
if(d.type==="lt-empty")return parent.postMessage({type:"lt-result",id:d.id,ids:emptyIds()},"*");
if(d.type==="lt-boxes")return parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10),...boxes(),...snap()},"*");
if(d.type==="lt-count"){const num=q=>{try{return document.querySelectorAll(q).length}catch(_){return -1}};return parent.postMessage({type:"lt-result",id:d.id,count:num(d.selector),counts:(d.selectors||[]).map(num),...drawn()},"*")}
if(d.type==="lt-snaps"){const caps=[];/* moments are counted from the start of the page */for(const t of d.times){const w=t-performance.now();if(w>0)await new Promise(r=>setTimeout(r,w));caps.push({...snap(),at:Math.round(performance.now())})}return parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10),caps},"*")}
parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10),...snap()},"*")})})()<\/script>`.replace(/\n/g, ""); // one line, so error line numbers match the paper

// The shared board: runs inside every finished paper, before its own code, and lets the student
// play with what the tutor built. Everything the student does is reported to the app
// ("lt-event"), which tells the tutor. In a paper:
// - data-lt-drag on an SVG or HTML element makes it draggable ("x" or "y" limits it to one axis;
//   data-lt-min-x/max-x/min-y/max-y bound it, data-lt-snap rounds to a grid). While it moves, the
//   element fires an "lt-move" DOM event with detail {x, y} (SVG user units), so the page's own
//   script can update what depends on it. The drop is reported.
// - <input>, <select> and <textarea> changes are reported (id or name, and value).
// - data-lt-answer="q1" on a container makes an answer box: its button or Enter checks it. Fields
//   with data-lt-expect="25" (data-lt-tolerance for numbers) are checked here, exactly, and the
//   container gets data-lt-result="right" or "wrong". Buttons with data-lt-value inside it are a
//   multiple choice; the right one has data-lt-correct.
// - data-lt-click on any element reports clicks on it.
// - LT.state({c: 5}) sets values sent along with every report; LT.emit(type, data) reports anything.
const LIB = `<script>(()=>{const st={};
const send=ev=>{if(Object.keys(st).length)ev.state=Object.assign({},st);try{parent.postMessage({type:"lt-event",event:ev},"*")}catch(_){}};
window.LT={emit(type,data){send(Object.assign({type:String(type)},data||{}))},state(o){Object.assign(st,o||{})}};
const nm=e=>e.id||e.getAttribute("name")||e.getAttribute("data-lt-name")||e.tagName.toLowerCase();
const r2=v=>Math.round(v*100)/100;
const css=document.createElement("style");css.textContent="[data-lt-drag]{cursor:grab;touch-action:none}[data-lt-drag]:active{cursor:grabbing}[data-lt-result=right] input{outline:3px solid #2a9d8f}[data-lt-result=wrong] input{outline:3px solid #e63946}[data-lt-value],[data-lt-click]{cursor:pointer}";
(document.head||document.documentElement).append(css);
const num=(e,a)=>{const v=e.getAttribute(a);return v==null||v===""?null:Number(v)};
const isSvg=e=>e instanceof SVGElement&&e.ownerSVGElement;
const getPos=e=>{if(isSvg(e)){const t=e.tagName.toLowerCase();if(t==="circle"||t==="ellipse")return[+e.getAttribute("cx")||0,+e.getAttribute("cy")||0,"c"];if(e.hasAttribute("x")&&t!=="g"&&t!=="svg")return[+e.getAttribute("x")||0,+e.getAttribute("y")||0,"xy"]}return[+(e.dataset.ltX||0),+(e.dataset.ltY||0),"t"]};
const setPos=(e,x,y,k)=>{if(k==="c"){e.setAttribute("cx",x);e.setAttribute("cy",y)}else if(k==="xy"){e.setAttribute("x",x);e.setAttribute("y",y)}else{e.dataset.ltX=x;e.dataset.ltY=y;if(isSvg(e))e.setAttribute("transform","translate("+x+" "+y+")");else e.style.translate=x+"px "+y+"px"}};
const toUser=(e,cx,cy)=>{if(!isSvg(e))return[cx,cy];const s=e.ownerSVGElement,m=s.getScreenCTM();if(!m)return[cx,cy];const p=s.createSVGPoint();p.x=cx;p.y=cy;const q=p.matrixTransform(m.inverse());return[q.x,q.y]};
let drag=null,busyAt=0;
/* where the student is working, so the character keeps clear */const busy=(x,y)=>{const t=Date.now();if(t-busyAt<150)return;busyAt=t;try{parent.postMessage({type:"lt-busy",x:Math.round(x),y:Math.round(y)},"*")}catch(_){}};
addEventListener("input",ev=>{const f=ev.target;if(f&&f.getBoundingClientRect&&/^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)){const r=f.getBoundingClientRect();busy(r.left+r.width/2,r.top+r.height/2)}});
/* the first handle under the pointer, so a dot or label drawn over a handle doesn't stop the drag; not through a control */const grab=ev=>{for(const z of document.elementsFromPoint(ev.clientX,ev.clientY)){if(/^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(z.tagName))return null;const h=z.closest&&z.closest("[data-lt-drag]");if(h)return h}return ev.target.closest&&ev.target.closest("[data-lt-drag]")};
addEventListener("pointerdown",ev=>{const e=grab(ev);if(!e)return;ev.preventDefault();
const[x,y,k]=getPos(e),[ux,uy]=toUser(e,ev.clientX,ev.clientY);drag={e,x,y,k,ux,uy,moved:false,ax:e.getAttribute("data-lt-drag")};busy(ev.clientX,ev.clientY);try{e.setPointerCapture(ev.pointerId)}catch(_){}},true);
addEventListener("pointermove",ev=>{if(!drag)return;const d=drag,e=d.e,[ux,uy]=toUser(e,ev.clientX,ev.clientY);let x=d.x+(d.ax==="y"?0:ux-d.ux),y=d.y+(d.ax==="x"?0:uy-d.uy);
const sn=num(e,"data-lt-snap");if(sn){x=Math.round(x/sn)*sn;y=Math.round(y/sn)*sn}
const lo=(v,a,b)=>{const m=num(e,a),M=num(e,b);if(m!=null)v=Math.max(m,v);if(M!=null)v=Math.min(M,v);return v};x=lo(x,"data-lt-min-x","data-lt-max-x");y=lo(y,"data-lt-min-y","data-lt-max-y");
d.moved=true;busy(ev.clientX,ev.clientY);setPos(e,x,y,d.k);d.nx=x;d.ny=y;e.dispatchEvent(new CustomEvent("lt-move",{bubbles:true,detail:{x,y}}))});
const up=()=>{if(!drag)return;const d=drag;drag=null;if(!d.moved)return;d.e.dispatchEvent(new CustomEvent("lt-drop",{bubbles:true,detail:{x:d.nx,y:d.ny}}));setTimeout(()=>send({type:"drag",target:nm(d.e),x:r2(d.nx),y:r2(d.ny)}),0)};
addEventListener("pointerup",up);addEventListener("pointercancel",up);
const same=(a,want,tol)=>{const n=Number(String(a).replace(",",".")),w=Number(want);if(String(a).trim()!==""&&!isNaN(n)&&!isNaN(w))return Math.abs(n-w)<=(tol==null?Math.max(1e-9,Math.abs(w)*1e-6):tol);return String(a).trim().toLowerCase()===String(want).trim().toLowerCase()};
const check=(box,pick)=>{const values={},wrong=[];let tested=0;
box.querySelectorAll("input,select,textarea").forEach(f=>{const k=nm(f),v=f.type==="checkbox"?f.checked:f.value;values[k]=v;const w=f.getAttribute("data-lt-expect");if(w!=null){tested++;if(!same(v,w,num(f,"data-lt-tolerance")))wrong.push(k+" (expected "+w+")")}});
if(pick){values.choice=pick.getAttribute("data-lt-value");if(box.querySelector("[data-lt-correct]")){tested++;if(!pick.hasAttribute("data-lt-correct")){const c=box.querySelector("[data-lt-correct]");wrong.push("choice (expected "+c.getAttribute("data-lt-value")+")")}}
box.querySelectorAll("[data-lt-value]").forEach(b=>b.toggleAttribute("data-lt-picked",b===pick))}
const ev={type:"answer",target:box.getAttribute("data-lt-answer")||nm(box),values};if(tested){ev.correct=!wrong.length;if(wrong.length)ev.wrong=wrong;box.setAttribute("data-lt-result",wrong.length?"wrong":"right")}send(ev)};
addEventListener("click",ev=>{const t=ev.target;if(!t.closest)return;const box=t.closest("[data-lt-answer]");
if(box){const pick=t.closest("[data-lt-value]");if(pick){ev.preventDefault();return check(box,pick)}const b=t.closest("button,[type=submit],[type=button]");if(b&&!b.closest("[data-lt-click]")){ev.preventDefault();return check(box)}}
const c=t.closest("[data-lt-click]");if(c)send({type:"click",target:nm(c)})});
addEventListener("keydown",ev=>{if(ev.key!=="Enter"||ev.shiftKey)return;const t=ev.target,box=t.closest&&t.closest("[data-lt-answer]");if(box&&/^(INPUT|SELECT)$/.test(t.tagName)){ev.preventDefault();check(box)}});
addEventListener("submit",ev=>{ev.preventDefault();if(ev.target.matches("[data-lt-answer]"))check(ev.target)},true);
addEventListener("change",ev=>{const f=ev.target;if(!/^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)||f.closest("[data-lt-answer]"))return;send({type:"input",target:nm(f),value:f.type==="checkbox"?f.checked:f.value})});
})()<\/script>`.replace(/\n/g, "");

// When the only change from old to new is that one empty element with an id got content (a new
// lesson stage), returns { target, html } so the page on the board can be patched instead of reloaded.
export function filledSpot(oldC, newC) {
  if (!oldC || !newC || newC.length <= oldC.length) return null;
  let p = 0;
  while (p < oldC.length && oldC[p] === newC[p]) p++;
  const open = oldC.lastIndexOf(">", p - 1) + 1;
  let q = open;
  while (q < oldC.length && /\s/.test(oldC[q])) q++;
  if (!oldC.startsWith("</", q)) return null;
  const before = oldC.slice(0, open), after = oldC.slice(q);
  if (!newC.startsWith(before) || !newC.endsWith(after)) return null;
  const tag = /<([a-zA-Z][\w:-]*)\b[^<>]*?\bid\s*=\s*["']([^"']+)["'][^<>]*>$/.exec(before);
  if (!tag || tag[0].endsWith("/>") || !after.toLowerCase().startsWith("</" + tag[1].toLowerCase())) return null;
  if (before.lastIndexOf("<script") > before.lastIndexOf("</script")) return null; // inside a script's text
  if (before.lastIndexOf("<style") > before.lastIndexOf("</style")) return null;
  const html = newC.slice(open, newC.length - after.length);
  return html.trim() ? { target: tag[2], html: inlineImages(html) } : null;
}

// While a paper is being written its scripts are off, so what they draw is still missing: empty
// containers, script-drawn SVGs and canvases show a soft striped placeholder (static: the live
// frame is redrawn every 120 ms, so an animation would restart and jitter), and a page with empty stage spots
// gets a small "drawing…" chip. Only in the live preview; the finished page never has them.
const LIVE_STYLE = `<style>:is(div,section,article,aside,main,figure,p,ul,ol,table,svg,canvas)[id]:empty:not(svg *),canvas:not(svg *){min-height:24px;border-radius:8px;
background:repeating-linear-gradient(135deg,rgba(120,130,160,.06) 0 14px,rgba(120,130,160,.13) 14px 28px)!important;outline:1.5px dashed rgba(120,130,160,.35);outline-offset:-2px}
body:has(g[id]:empty,canvas,svg[id]:empty)::after{content:"✎ drawing…";position:fixed;right:12px;bottom:10px;z-index:2147483647;font:600 15px system-ui,sans-serif;color:#1d3557;
background:rgba(255,255,255,.9);border-radius:999px;padding:4px 12px;box-shadow:0 1px 6px rgba(0,0,0,.15)}</style>`.replace(/\n/g, "");

// The drawing library (public/lt-draw.js: LT.axes, LT.triangle, LT.label, ...), loaded once and put
// on one line (block comments only in that file) so error line numbers still match the paper.
const DRAW = "<script>" + (await fetch(new URL("./lt-draw.js", import.meta.url)).then((r) => r.text()).catch(() => ""))
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\n\s*/g, " ").replace(/\s{2,}/g, " ") + "<\/script>";

// Styles of LT.timeline (lt-draw.js), which is made of HTML.
const TIMELINE_STYLE = `<style>.lt-timeline,.lt-timeline *{box-sizing:border-box}
.lt-timeline{position:relative;display:grid;grid-template-rows:minmax(0,1fr) 28px minmax(0,1fr);width:100%;height:100%;font-size:18px;line-height:1.25}.lt-line{grid-row:2;grid-column:1/-1;align-self:center;height:5px;border-radius:3px;background:#8a93a5}
.lt-event{grid-row:1/3;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-width:0;padding:0 5px;--c:#2b6cb0}.lt-event.lt-below-line{grid-row:2/4;flex-direction:column-reverse}
.lt-event-card{width:100%;background:#fff;color:#1d3557;border-radius:10px;border-top:4px solid var(--c);padding:.4em .5em;margin:8px 0;box-shadow:0 1px 6px rgba(20,30,50,.14);text-align:center;overflow-wrap:break-word}.lt-when{font-weight:700;color:var(--c)}.lt-what{font-weight:600}.lt-more{font-size:.92em}
.lt-dot{flex:none;width:20px;height:20px;margin:4px 0;border-radius:50%;background:var(--c);border:3px solid #fff;box-shadow:0 0 0 2px var(--c);z-index:1}
.lt-timeline.lt-down{grid-template-rows:none;grid-auto-rows:minmax(0,1fr);grid-template-columns:28px minmax(0,1fr)}.lt-down>.lt-line{grid-row:auto;grid-column:auto;align-self:auto;width:5px;height:auto;position:absolute;top:0;bottom:0;left:11px}.lt-down>.lt-event{grid-column:1/3;grid-row:auto;flex-direction:row-reverse;justify-content:flex-end;padding:0;gap:10px}.lt-down>.lt-event>.lt-event-card{text-align:left;border-top:0;border-left:4px solid var(--c);margin:3px 0}.lt-down .lt-dot{margin:0 4px}.lt-down .lt-when,.lt-down .lt-what{display:inline}.lt-down .lt-when{margin-inline-end:.5em}
</style>`.replace(/\n/g, "");

// Build the document for the frame: our security policy (and helpers) go first.
// KaTeX (public/vendor/katex-inline.js, 500 KB) only goes into papers that use LT.math. Fetched a little
// after startup, so it is there by the time a paper needs it.
let KATEX = null, katexLoad = null;
export function loadMath() {
  return (katexLoad ??= fetch(new URL("./vendor/katex-inline.js", import.meta.url)).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))))
    .then((t) => (KATEX = "<script>" + t + "<\/script>"))
    .catch(() => { katexLoad = null; return null; }));
}
setTimeout(loadMath, 2000);
const MATH_STUB = "<script>window.LT=window.LT||{};LT.math=function(t,x,o){o=o||{};var e=typeof t==='string'?document.querySelector(t):t,s=document.createElementNS(e instanceof SVGElement?'http://www.w3.org/2000/svg':'http://www.w3.org/1999/xhtml',e instanceof SVGElement?'text':'span');s.textContent=x;if(o.id)s.id=o.id;if(e instanceof SVGElement){s.setAttribute('x',o.x||0);s.setAttribute('y',o.y||0)}e.appendChild(s);return s}<\/script>";
export const mathLoaded = () => !!KATEX;
export const usesMath = (content) => /\bLT\.math\s*\(/.test(content);

export function paperDoc(content, { live = false, size = board } = {}) {
  let s = inlineImages(content);
  if (live) {
    const lt = s.lastIndexOf("<");
    if (lt > s.lastIndexOf(">")) s = s.slice(0, lt); // drop a half-written tag
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(s);
  const boardSize = `<script>window.LT_BOARD={w:${+size.w},h:${+size.h}}<\/script>`;
  const head = CSP + TIMELINE_STYLE + (live ? LIVE_STYLE : boardSize + HELPER + LIB + DRAW + (usesMath(s) ? KATEX ?? (loadMath(), MATH_STUB) : ""));
  return doctype ? doctype[0] + head + s.slice(doctype[0].length) : "<!DOCTYPE html>" + head + s;
}

// Run a paper in an off-screen frame of its board size and ask the helper inside it for its errors
// ("lt-errors") or for a capture ("lt-snap").
async function inspectPage(content, type, extra = {}, size = board) {
  if (usesMath(content) && !KATEX) await loadMath();
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    // Inside the viewport but invisible: browsers pause animations and requestAnimationFrame in
    // frames placed off-screen, which would freeze animated papers.
    frame.style.cssText = `position:fixed;left:0;top:0;width:${+size.w}px;height:${+size.h}px;border:0;pointer-events:none;opacity:0;z-index:-1`;
    const id = Math.random().toString(36).slice(2);
    const done = (fn, v) => { clearTimeout(timer); removeEventListener("message", onMsg); frame.remove(); fn(v); };
    const timer = setTimeout(() => done(reject, new Error("the page did not finish loading in time (is a script stuck in a loop?)")), 8000 + Math.max(0, ...(extra.times ?? [])));
    const onMsg = (e) => {
      if (e.source === frame.contentWindow && e.data?.type === "lt-result" && e.data.id === id) done(resolve, e.data);
    };
    addEventListener("message", onMsg);
    // Let scripts and animations settle first; a timed series starts at once (it waits for its own moments).
    frame.onload = () => setTimeout(() => frame.contentWindow?.postMessage({ type, id, ...extra }, "*"), type === "lt-snaps" ? 0 : 700);
    frame.srcdoc = paperDoc(content, { size });
    document.body.append(frame);
  });
}

// Labels that are hard to read: drawn over lines and shapes, or too close in colour to what's
// behind them. Judged from a capture of the page with all its text hidden.
async function legibility(bare, boxes) {
  const { svg, W, H } = bare;
  const img = new Image();
  await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0);
  const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const out = [], seen = new Set();
  for (const b of boxes) {
    const x = Math.max(0, Math.round(b.x)), y = Math.max(0, Math.round(b.y));
    const w = Math.min(W - x, Math.round(b.w)), h = Math.min(H - y, Math.round(b.h));
    if (w < 4 || h < 4 || seen.has(b.n)) continue;
    const px = ctx.getImageData(x, y, w, h).data;
    // The most common colour under the label is its background.
    const bins = new Map();
    for (let i = 0; i < px.length; i += 4) { const k = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4; bins.set(k, (bins.get(k) ?? 0) + 1); }
    const top = [...bins].sort((p, q) => q[1] - p[1])[0][0];
    let n = 0, sum = [0, 0, 0], other = 0;
    for (let i = 0; i < px.length; i += 4) {
      const k = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4;
      if (k === top) { sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; n++; }
    }
    const bg = sum.map((v) => v / n);
    for (let i = 0; i < px.length; i += 4) if (Math.hypot(px[i] - bg[0], px[i + 1] - bg[1], px[i + 2] - bg[2]) > 70) other++;
    const busy = other / (px.length / 4);
    // A line running through the middle of the label, like a strike-through: most columns cross it.
    let crossed = 0;
    const y0 = Math.floor(h * 0.25), y1 = Math.ceil(h * 0.75);
    for (let xx = 0; xx < w; xx++) for (let yy = y0; yy < y1; yy++) {
      const i = (yy * w + xx) * 4;
      if (Math.hypot(px[i] - bg[0], px[i + 1] - bg[1], px[i + 2] - bg[2]) > 70) { crossed++; break; }
    }
    const m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(b.c ?? "");
    // Contrast against the background of each part of the label (about one letter-height wide): one part may lie on a lighter shape.
    let ratio = null;
    if (m && (m[4] == null || +m[4] > 0.5)) {
      const parts = Math.max(1, Math.min(8, Math.round(w / h)));
      for (let part = 0; part < parts; part++) {
        const x0 = Math.floor((part * w) / parts), x1 = Math.floor(((part + 1) * w) / parts), cnt = new Map();
        for (let yy = 0; yy < h; yy++) for (let xx = x0; xx < x1; xx++) {
          const i = (yy * w + xx) * 4, k = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4;
          const c = cnt.get(k) ?? [0, 0, 0, 0];
          c[0]++; c[1] += px[i]; c[2] += px[i + 1]; c[3] += px[i + 2];
          cnt.set(k, c);
        }
        const best = [...cnt.values()].sort((p, q) => q[0] - p[0])[0];
        if (!best) continue;
        const r = contrast([+m[1], +m[2], +m[3]], [best[1] / best[0], best[2] / best[0], best[3] / best[0]]);
        ratio = ratio == null ? r : Math.min(ratio, r);
      }
    }
    if (crossed / w > 0.6 && busy <= 0.18) { out.push(`text ${b.n} has a line running through it: move the text or the line so they don't cross`); seen.add(b.n); }
    else if (busy > 0.18) { out.push(`text ${b.n} is drawn over lines or shapes (${Math.round(busy * 100)}% of it), so it's hard to read: move it to a clear spot`); seen.add(b.n); }
    else if (ratio != null && ratio < 2.2) { out.push(`text ${b.n} is hard to read: its colour is too close to the background behind it (contrast ${ratio.toFixed(1)}:1)`); seen.add(b.n); }
    if (out.length >= 6) break;
  }
  return out;
}

// Turn a capture from the helper into a JPEG data URL.
function captureToJpeg({ svg, W, H }, type = "image/jpeg", scale = 1) {
  // Scaled by the canvas, never by the svg's own size: that is the viewport for the page's vw/vh, so a
  // full-screen drawing (100vw x 100vh) came out half its size in a corner at scale 0.5, and cut off at 2.
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(Math.min(W * scale, 3200));
        canvas.height = Math.round(Math.min(H * scale, 3200));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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

// Several captures of an animation, side by side in one image, each labelled with its time.
function composeFrames(caps, times) {
  const cols = caps.length <= 2 ? caps.length : caps.length <= 4 ? 2 : 3, rows = Math.ceil(caps.length / cols);
  // Each moment keeps the paper's shape: 500 px on its long side.
  const { W = 1000, H = 600 } = caps[0] ?? {}, k = 500 / Math.max(W, H), cw = Math.round(W * k), ch = Math.round(H * k), lh = 26;
  return Promise.all(caps.map(({ svg }) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("the page could not be captured"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }))).then((imgs) => {
    const canvas = document.createElement("canvas");
    canvas.width = cols * cw + (cols - 1) * 6;
    canvas.height = rows * (ch + lh) + (rows - 1) * 6;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#888";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    imgs.forEach((img, i) => {
      const x = (i % cols) * (cw + 6), y = Math.floor(i / cols) * (ch + lh + 6);
      ctx.fillStyle = "#1d3557";
      ctx.fillRect(x, y, cw, lh);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 16px sans-serif";
      ctx.fillText(`${i + 1}. t = ${(times[i] / 1000).toFixed(1)} s`, x + 8, y + 18);
      ctx.fillStyle = "#fff";
      ctx.fillRect(x, y + lh, cw, ch);
      ctx.drawImage(img, x, y + lh, cw, ch);
    });
    return canvas.toDataURL("image/jpeg", 0.85);
  });
}

// Problems found by running the page, as text to add to a tool result ("" when none).
// Writes the fixer's label moves back into the page: the <text> tag's x and y in the markup, or for a
// text made by a script, a small script at the end that moves it after the others ran.
function applyFixes(content, fixed) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const setXY = (tag, f) => tag.replace(/\bx\s*=\s*(["'])[^"']*\1/, `x="${f.x}"`).replace(/\by\s*=\s*(["'])[^"']*\1/, `y="${f.y}"`);
  const late = [], done = [];
  for (const f of fixed) {
    const re = f.id ? new RegExp(`<text\\b[^>]*\\bid\\s*=\\s*["']${esc(f.id)}["'][^>]*>`, "g") : new RegExp(`<text\\b[^>]*>(?=${esc(f.text)}</text>)`, "g");
    const hits = [...content.matchAll(re)];
    const tag = hits.length === 1 && hits[0][0];
    if (tag && new RegExp(`\\bx\\s*=\\s*["']${esc(f.ox)}["']`).test(tag) && new RegExp(`\\by\\s*=\\s*["']${esc(f.oy)}["']`).test(tag)) {
      content = content.slice(0, hits[0].index) + setXY(tag, f) + content.slice(hits[0].index + tag.length);
      done.push(f);
    } else if (f.id && !tag) { late.push(f); done.push(f); }
  }
  if (late.length) {
    const old = /<script data-lt-fix>([\s\S]*?)<\/script>/.exec(content);
    const prev = old ? JSON.parse(old[1].match(/^\/\*(.*)\*\//)?.[1] ?? "[]") : [];
    const all = [...prev.filter((p) => !late.some((f) => f.id === p[0])), ...late.map((f) => [f.id, f.x, f.y])];
    const code = `<script data-lt-fix>/*${JSON.stringify(all)}*/for(const [i,x,y] of ${JSON.stringify(all)}){const e=document.getElementById(i);if(e){e.setAttribute("x",x);e.setAttribute("y",y)}}</script>`;
    content = old ? content.replace(old[0], () => code) : /<\/body>/i.test(content) ? content.replace(/<\/body>/i, (m) => code + m) : content + code;
  }
  return { content, done };
}

// Saves the fixer's version of a page, unless the page changed meanwhile. The tool result tells the
// model exactly what moved, so it still knows the file.
const fixer = (path) => {
  const v = version.get(path);
  return { save: (content) => { if (version.get(path) !== v) return; setFile(path, content); readAt.set(path, version.get(path)); } };
};

// Layout problems that don't stop the student from reading the page. While a new page with stages
// still to come hasn't been explained yet, they wait for a later check (the next stage's edit), so the
// tutor starts explaining instead of polishing in silence.
const MINOR = /has a line running through it|is drawn over lines or shapes|is hard to read: its colour|is on top of part of the drawing|so it is shown at \d+%/;
let deferMinor = () => false;
export function setDeferMinor(fn) { deferMinor = fn; }
// The page moves things with its own pointer code: those drags never reach the tutor.
const ownDragCode = (content) => !/data-lt-drag/.test(content) && /addEventListener\(\s*["'](pointerdown|mousedown|touchstart)["']|\bon(pointerdown|mousedown|touchstart)\s*=/i.test(content);

// What a page showed after the last write or edit of this reply. The AI sometimes "fixed" an overlap by
// deleting or hiding half the lesson (1916-18 of a timeline, the parallel circuit); then every check
// passed. It is told what disappeared, twice per page and reply at most.
const shown = new Map(), lostSaid = new Map();
const wordsOf = (t) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
function lostText(path, content, texts, broken) {
  const before = shown.get(path);
  if (broken) return ""; // a script stopped: its drawings are missing for that reason, and that is reported
  shown.set(path, { texts, replaces: content.split("data-lt-replaces").length });
  if (!before || content.split("data-lt-replaces").length > before.replaces) return "";
  const now = new Set(texts.flatMap(wordsOf));
  const lost = before.texts.filter((t) => { const w = wordsOf(t).filter((x) => x.length > 2); return w.length && w.filter((x) => now.has(x)).length < w.length / 2; });
  if (lost.flatMap(wordsOf).length < 5) return "";
  const n = lostSaid.get(path) ?? 0;
  if (n >= 2) return "";
  lostSaid.set(path, n + 1);
  return `\nThis change took these off the board: ${lost.slice(0, 8).map((t) => `"${t.length > 60 ? t.slice(0, 58) + "…" : t}"`).join(", ")}. If the explanation needs them, put them back now: solve layout problems by moving, resizing or shortening, never by deleting or hiding content. If you replaced them on purpose, carry on.`;
}

async function pageProblems(content, { all = false, fix = false, size = board, path = null } = {}) {
  try {
    const { errors, layout = [], boxes = [], bare, fixed = [], empty = [], texts = [] } = await inspectPage(content, "lt-errors", { exercise: true, layout: true, fix: !!fix, src: fix ? content : undefined }, size);
    let note = "";
    if (fixed.length && fix) {
      const r = applyFixes(content, fixed);
      if (r.done.length) {
        note = `\nMoved ${r.done.length} label${r.done.length > 1 ? "s" : ""} automatically to clear spots (the file is updated): ` +
          r.done.map((f) => `${f.id ? "#" + f.id : `"${f.text}"`} x="${f.ox}" y="${f.oy}" → x="${f.x}" y="${f.y}"`).join("; ") + ".";
        fix.save(r.content);
      }
    }
    if (bare) layout.push(...(await legibility(bare, boxes).catch(() => [])).filter((m) => !layout.some((l) => l.startsWith(m.split(" is ")[0]))));
    const raw = texts.find((t) => /&(gt|lt|amp|nbsp|quot|#\d+);/.test(t));
    if (raw) layout.push(`text "${raw.trim().slice(0, 40)}" shows a raw HTML code to the reader: in a script's strings write the character itself (>, <, &)`);
    if (ownDragCode(content)) layout.push("the page moves things with its own pointerdown/mousedown code, so the student's drags never reach you and the check can't test them: use data-lt-drag on each handle and listen to its lt-move event instead");
    if (path && !all && empty.length && deferMinor(path)) layout.splice(0, layout.length, ...layout.filter((m) => !MINOR.test(m)));
    const gone = path && !all ? lostText(path, content, texts, errors.length > 0) : "";
    let out = note + gone + (errors.length ? `\nThe page has errors when it runs:\n- ${errors.join("\n- ")}` : "");
    // "var top = {x, y}" outside a function is the browser window, not the page's variable: the error never says so.
    const taken = errors.length && /from 'Window'|cross-origin frame|has already been declared|Cannot read properties of undefined/.test(errors.join()) && /\b(?:var|let|const)\s[^;()]*?\b(top|parent|location|window|document)\s*=(?!=)/.exec(content);
    if (taken) out += `\nThe cause is probably the variable name "${taken[1]}": the browser keeps it for the window itself, so the script can't use it. Rename it everywhere in the script (for example ${taken[1]}Pt).`;
    // The same flaw is reported twice at most, also when it has another size or place each time ("shown at 74% of its size").
    const fresh = layout.filter((m) => { const key = m.replace(/ at x -?\d+, y -?\d+| by \d+px|\d+%|contrast [\d.]+/g, ""); const n = (reported.get(key) ?? 0) + 1; reported.set(key, n); return all || n <= 2; });
    if (fresh.length) out += `\nLayout problems (move or resize things so nothing overlaps or is cut off; positions in board pixels, ${sizeText(size)}):\n- ${fresh.join("\n- ")}`;
    // Two parts drawn in the same place: often the next state of the same thing (an equation's next
    // step) drawn over the previous one. The model covered the old state with boxes instead.
    const pair = fresh.map((m) => / overlaps /.test(m) && [...new Set([...m.matchAll(/in #([\w-]+)/g)].map((x) => x[1]))]).find((ids) => ids && ids.length > 1);
    if (pair) out += `\nIf one of these is a newer state of the same thing (the next step), don't draw it over the old one or cover the old one with a box: put data-lt-replaces="#${pair[0]}" on the spot of the newer state (#${pair[1]}), which hides the old state when the new one appears, or give each step its own row.`;
    return out;
  } catch (e) {
    return `\nProblem: ${e.message}.`;
  }
}

// How many elements match a CSS selector in a paper: -1 if the selector is invalid.
// Checks the file as written first, then the page after its scripts ran.
// What the automatic checks find in a paper now ("" when nothing): script errors and layout problems.
export async function checkPaper(path) {
  path = normPath(path);
  const content = files.get(path);
  return content == null ? "" : (await pageProblems(content, { all: true, size: paperSize(path) })).trim();
}

export async function countMatches(path, selector) {
  path = normPath(path);
  const content = files.get(path);
  if (content == null) return 0;
  let n;
  try {
    n = new DOMParser().parseFromString(content, "text/html").querySelectorAll(selector).length;
  } catch {
    return -1;
  }
  if (n) return n;
  try {
    return (await inspectPage(content, "lt-count", { selector }, paperSize(path))).count;
  } catch {
    return 0;
  }
}

// ---------- repairs from the second look (public/look.js) ----------

// Put exact repairs into a page: each piece of code is replaced where it stands, if it is there exactly once
// (spaces at the ends of its lines aside). The others are left out: an earlier stage of the page, for
// example, doesn't have the parts drawn later.
export function applyEdits(content, edits) {
  let done = 0;
  for (const { old, new: now } of edits) {
    const n = content.split(old).length - 1;
    const piece = n === 1 ? old : n ? null : looseFind(content, old);
    if (!piece || piece === "many") continue;
    content = content.replace(piece, () => now);
    done++;
  }
  return { content, done };
}

export const graveProblems = (found) => (found.match(/^- .*/gm) ?? []).filter((m) => !MINOR.test(m)).length;
const broken = (found) => /The page has errors when it runs|^Problem/m.test(found);

// What a repair must never do: take a part of the drawing away. Seen in a test: a boat with its forces was finished,
// and the repair hid all of it "so the zig-zag is clear". Of 89 repaired pages only that one lost more than a
// tenth of its shapes, or three names.
const wordsIn = (names) => new Set(names.flatMap(wordsOf));
function lostPart(had, has) {
  if (!had || !has) return "";
  if (had.shapes - has.shapes >= 3 && has.shapes < had.shapes * 0.8) return `${had.shapes - has.shapes} of ${had.shapes} shapes`;
  // Seen once: a glow was moved in front of its gradient, which has the same id, and was no longer painted.
  if (has.bare > had.bare) return "the colour of a shape";
  const now = wordsIn(has.names), lost = had.names.filter((t) => { const w = wordsOf(t); return w.length && w.filter((x) => now.has(x)).length < w.length / 2; });
  return lost.length >= 3 ? `the names ${lost.slice(0, 5).join(", ")}` : "";
}

// Repair a finished page and keep the result only if the page still works: no new script error, not more than
// `slack` new overlaps or cut-off parts (found: what checkPaper said before; the next look puts right what is left),
// the whole drawing still there, with everything the voice still has to point at (selectors). Labels that got into
// the way are moved to a clear spot, as after the tutor's own edits.
// Returns { done: how many repairs, found: the new check } or { done: 0, why }.
export async function repairPaper(path, edits, { found = "", selectors = [], slack = 0 } = {}) {
  path = normPath(path);
  const content = files.get(path), v = version.get(path), size = paperSize(path);
  if (content == null) return { done: 0, why: "no such page" };
  const next = applyEdits(content, edits);
  if (!next.done) return { done: 0, why: "no repair fits the page" };
  let result = next.content;
  selectors = [...new Set(selectors)];
  const count = (html) => inspectPage(html, "lt-count", { selectors }, size).catch(() => null);
  const [check, had, has] = await Promise.all([pageProblems(next.content, { all: true, size, fix: { save: (moved) => { result = moved; } } }), count(content), count(next.content)]);
  const now = check.trim(), gone = selectors.filter((_, i) => had?.counts[i] > 0 && has?.counts[i] === 0), lost = lostPart(had, has);
  if (broken(now) && !broken(found)) return { done: 0, why: `the repaired page has an error: ${now.slice(0, 200)}` };
  if (graveProblems(now) > graveProblems(found) + slack) return { done: 0, why: `the repaired page has more problems: ${now.slice(0, 300)}` };
  if (gone.length || lost) return { done: 0, why: `${gone.join(", ") || lost} would be gone` };
  if (version.get(path) !== v) return { done: 0, why: "the page changed meanwhile" };
  files.set(path, result); // not setFile: the board stays on the page it shows
  version.set(path, v + 1);
  onChange();
  return { done: next.done, found: now };
}

// Whether a version of a page runs without a script error.
export async function runsWell(content, size) {
  return !(await inspectPage(content, "lt-errors", {}, size).catch(() => ({ errors: ["?"] }))).errors.length;
}

// ---------- saving, new lesson, download ----------

// At the start of each reply: older file contents are dropped from the conversation, so the
// AI has to read a paper again before editing it.
export function forgetReads() { readAt.clear(); reported.clear(); shown.clear(); lostSaid.clear(); }
// How often each layout problem was reported in this reply: after two reports it's dropped, so the AI
// doesn't spend the whole reply on one label it can't place.
const reported = new Map();
export function exportPapers() {
  const used = new Set([...files.values()].flatMap(imageLinks));
  return { files: [...files], active, sizes: [...sizes], images: [...images].filter(([u]) => used.has(u) && !u.startsWith(ATTACHED)) };
}
export function importPapers(data) {
  files.clear(); version.clear(); readAt.clear(); sizes.clear(); images.clear(); imageFails.clear();
  for (const [p, c] of data?.files ?? []) { files.set(p, c); version.set(p, 1); }
  for (const [u, d] of data?.images ?? []) if (typeof u === "string" && typeof d === "string" && d.startsWith("data:image/")) images.set(u, d);
  for (const [p, z] of data?.sizes ?? []) if (files.has(p) && z?.w > 0 && z?.h > 0) sizes.set(p, { w: +z.w, h: +z.h });
  active = files.has(data?.active) ? data.active : (listFiles().at(-1) ?? null);
  onChange();
}
// A picture of a paper (after its scripts ran), as a PNG data URL at 2x.
export async function paperImage(path) {
  const content = files.get(path);
  if (content == null) throw new Error("no such paper");
  return captureToJpeg(await inspectPage(content, "lt-snap", {}, paperSize(path)), "image/png", 2);
}

// The paper as the student sees it, for the second look (and for the tutor when it has to fix something).
export async function paperPicture(path) {
  path = normPath(path);
  return captureToJpeg(await inspectPage(files.get(path), "lt-snap", {}, paperSize(path)));
}

// What the character's choreographer sees of a paper: a small picture (500 on its long side, enough to follow a
// curve, and few tokens) and the boxes of its elements with ids and of its text. Kept per version, so
// the same picture is sent again for the same page (DeepSeek bills a repeated start at the cached price).
const views = new Map();
export function paperView(content, size = LEGACY_SIZE) {
  const key = size.w + "x" + size.h + ":" + content;
  if (!views.has(key)) {
    const p = inspectPage(content, "lt-boxes", { snap: true }, size).then(async (r) => ({ size, els: r.els ?? [], texts: r.texts ?? [], image: await captureToJpeg(r, "image/jpeg", 500 / Math.max(r.W || size.w, r.H || size.h)) }));
    views.set(key, p);
    p.catch(() => views.delete(key));
    if (views.size > 12) views.delete(views.keys().next().value);
  }
  return views.get(key);
}

// Empty placeholders left in a paper (an empty <g id="..."> or an empty, zero-size element with
// an id, after its scripts ran): stages the AI announced but hasn't drawn.
export async function emptySpots(path) {
  path = normPath(path);
  const content = files.get(path);
  if (content == null) return [];
  try {
    return (await inspectPage(content, "lt-empty", {}, paperSize(path))).ids ?? [];
  } catch {
    return [];
  }
}

// ---------- tools ----------

const withLineNumbers = (text) => text.split("\n").map((l, i) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");

const mustRead = (path) =>
  `Error: call read_file on "${path}" first: you haven't read or written it in this reply (older contents are left out of the conversation). Nothing was changed.`;

// Each tool returns { text } and, for view_file, an { image } data URL to show the model.
// The one place where old's lines appear in text with only leading/trailing spaces different:
// the exact text found there, "many" if there are several, or null.
function looseFind(text, old) {
  const lines = text.split("\n");
  const want = old.split("\n").map((l) => l.trim());
  while (want.length && !want.at(-1)) want.pop();
  while (want.length && !want[0]) want.shift();
  if (!want.length) return null;
  const hits = [];
  for (let i = 0; i + want.length <= lines.length; i++) {
    if (want.every((w, k) => lines[i + k].trim() === w)) hits.push(i);
    if (hits.length > 1) return "many";
  }
  if (!hits.length) return null;
  const found = lines.slice(hits[0], hits[0] + want.length).join("\n");
  return text.split(found).length === 2 ? found : "many";
}

export const tools = {
  async write_file({ path, content }) {
    path = normPath(path);
    if (!path) return { text: "Error: path is required." };
    if (typeof content !== "string") return { text: content == null ? "Error: write_file got no content. Send the path and the whole HTML page as content in the same call. Nothing was written." : "Error: content must be a string (the whole HTML page). Nothing was written." };
    if (!/\.html?$/.test(path)) return { text: "Error: papers are HTML pages; use a path ending in .html." };
    if (content.trim().length < 80 || !/<[a-z!]/i.test(content)) return { text: "Error: content must be the complete HTML page, written out in full. (Pages from earlier replies are not shown in the conversation to save space; that doesn't mean they can be referred to.) Nothing was written." };
    if (content.length > 400_000) return { text: "Error: file too large (max 400 KB)." };
    const size = { ...getWriteSize() }; // written for the board the AI was told about
    sizes.set(path, size);
    setFile(path, content);
    readAt.set(path, version.get(path)); // it knows exactly what it just wrote
    const pics = await loadImages(content); // before the check: the board shows the page once it's checked
    const problems = await pageProblems(content, { fix: fixer(path), size, path });
    return { text: `Wrote ${path} (${content.split("\n").length} lines).${problems}${pics}`, ok: !problems && !pics };
  },

  async read_file({ path }) {
    path = normPath(path);
    if (!files.has(path)) return { text: `Error: ${path} does not exist. Files: ${listFiles().join(", ") || "none"}.` };
    readAt.set(path, version.get(path));
    active = path;
    onChange();
    // A paper written for another board size keeps it (it is scaled to fit): say so, so edits match it.
    const z = paperSize(path), now = getWriteSize(), other = z.w !== now.w || z.h !== now.h;
    return { text: (other ? `(This paper was made for a ${sizeText(z)} board and keeps that size; the board is now ${sizeText(now)}.)\n` : "") + withLineNumbers(files.get(path)) };
  },

  async edit_file({ path, old_string, new_string, replace_all }) {
    path = normPath(path);
    if (!files.has(path)) return { text: `Error: ${path} does not exist.` };
    if (readAt.get(path) !== version.get(path)) return { text: mustRead(path) };
    if (typeof old_string !== "string" || typeof new_string !== "string" || !old_string) return { text: "Error: old_string and new_string are required." };
    if (old_string === new_string) return { text: "Error: old_string and new_string are the same." };
    let text = files.get(path);
    let count = text.split(old_string).length - 1;
    if (count === 0) {
      // Like coding agents do: accept a match that differs only in spaces at the start or end of lines.
      const loose = looseFind(text, old_string);
      if (loose === null) return { text: "Error: old_string was not found. Copy it exactly from read_file output, without the line-number prefix." };
      if (loose === "many") return { text: "Error: old_string was not found exactly, and it matches several places when spaces are ignored. Copy it exactly from read_file output." };
      old_string = loose;
      count = 1;
    }
    if (count > 1 && !replace_all) return { text: `Error: old_string appears ${count} times. Add more surrounding text to make it unique, or set replace_all.` };
    const updated = replace_all ? text.split(old_string).join(new_string) : text.replace(old_string, () => new_string);
    setFile(path, updated);
    readAt.set(path, version.get(path)); // it knows its own edit
    const pics = await loadImages(updated);
    const problems = await pageProblems(updated, { fix: fixer(path), size: paperSize(path), path });
    return { text: `Edited ${path}.${problems}${pics}`, ok: !problems && !pics };
  },

  async view_file({ path, times }) {
    path = normPath(path);
    if (!files.has(path)) return { text: `Error: ${path} does not exist.` };
    active = path;
    onChange();
    if (times != null) {
      if (!Array.isArray(times) || !times.length || times.length > 6 || !times.every((t) => typeof t === "number" && t >= 0 && t <= 20000))
        return { text: "Error: times must be 1 to 6 numbers of milliseconds after the page loads, each from 0 to 20000, e.g. [0, 1500, 3000]." };
      times = [...times].sort((a, b) => a - b);
      try {
        const result = await inspectPage(files.get(path), "lt-snaps", { times }, paperSize(path));
        const taken = result.caps.map((c, i) => c.at ?? times[i]); // when each one was really taken
        const image = await composeFrames(result.caps, taken);
        const errors = result.errors.length ? `\nThe page has errors when it runs:\n- ${result.errors.join("\n- ")}` : "";
        return { text: `${times.length} moments of ${path} (a fresh load, at ${taken.map((t) => (t / 1000).toFixed(1) + " s").join(", ")}) are attached in the next message as one image, numbered left to right, top to bottom.${errors}`, image };
      } catch (e) {
        return { text: `Error: ${e.message}.` };
      }
    }
    try {
      const onBoard = await boardCapture?.(path, files.get(path)).catch(() => null);
      const result = onBoard ?? (await inspectPage(files.get(path), "lt-snap", {}, paperSize(path)));
      const image = await captureToJpeg(result);
      const errors = result.errors.length ? `\nThe page has errors when it runs:\n- ${result.errors.join("\n- ")}` : "";
      const where = onBoard ? " It shows the paper as it is on the board now, with what the student moved, typed or answered." : "";
      return { text: `The screenshot of ${path} is attached in the next message.${where}${errors}`, image };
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
