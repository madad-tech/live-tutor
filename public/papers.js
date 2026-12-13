// Papers: the SVG drawings the AI writes, reads, edits and looks at, plus the student's own
// ink (pen strokes and handwritten-style text) on top of them.
// They live in the browser and are shown in a sandboxed frame (see paperDoc).

const files = new Map(); // path -> content
const version = new Map(); // path -> change counter
const readAt = new Map(); // path -> version the AI last read
const inks = new Map(); // path -> the student's ink on that paper: [{ id, kind: "path"|"text", d | x,y,text, color, w }]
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

// ---------- rendering ----------

// Papers run in a sandboxed frame with no network access at all: no fetches, no external
// images, fonts or scripts. Inline CSS, SVG and JS work.
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;

// Runs inside the paper, before its own code. It records script errors and blocked loads,
// counts elements for a selector, draws pointing effects (spotlight, circle, arrow, underline,
// glow, label) over the page, and on request copies the page (canvas drawings included) into
// an SVG <foreignObject> so the parent can turn it into an image.
const HELPER = `<script>(()=>{const errs=[];
let tryingControls=false;const report=m=>{errs.push(m);if(!tryingControls)try{parent.postMessage({type:"lt-error",message:String(m).slice(0,200)},"*")}catch(_){}};
addEventListener("error",e=>{if(e.message)report((tryingControls?"When a control was used: ":"")+e.message+(e.lineno?" (line "+e.lineno+")":""))});
addEventListener("unhandledrejection",e=>report("Unhandled promise rejection: "+((e.reason&&e.reason.message)||e.reason)));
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
ov=document.createElement("div");ov.id="lt-ov";ov.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:2147483647";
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
let lay=[];if(d.type==="lt-errors"){/* layout: text that overlaps other text or leaves the board */try{const sx=1000/innerWidth,sy=600/innerHeight,vis=e=>!e.checkVisibility||e.checkVisibility({opacityProperty:true,visibilityProperty:true});
const ts=[...document.querySelectorAll("text")].filter(e=>!e.closest("defs,#lt-ink,#lt-ov,mask,clipPath,pattern,symbol,marker")&&e.textContent.trim()&&vis(e)).slice(0,150).map(e=>{const r=e.getBoundingClientRect();return{e,l:r.left*sx,t:r.top*sy,r:r.right*sx,b:r.bottom*sy,s:e.textContent.trim().replace(/\\s+/g," ")}}).filter(o=>o.r-o.l>1&&o.b-o.t>1);
const nm=o=>(o.e.id?"#"+o.e.id+" ":"")+JSON.stringify(o.s.length>28?o.s.slice(0,26)+"…":o.s);
for(const e of [...document.querySelectorAll("path")].filter(e=>!e.closest("defs,#lt-ink,#lt-ov,mask,clipPath,pattern,symbol,marker")).slice(0,300))if(!/\\d/.test(e.getAttribute("d")||"")){const w=e.closest("[id]");lay.push("a <path>"+(e.id?" #"+e.id:w&&w.id?" in #"+w.id:"")+" is empty: its d has no points, so nothing is drawn (check the loop that builds it)")}
for(const o of ts)if((o.l<-3||o.t<-3||o.r>1003||o.b>603)&&o.r>0&&o.b>0&&o.l<1000&&o.t<600)lay.push("text "+nm(o)+" goes off the board (x "+Math.round(o.l)+"–"+Math.round(o.r)+", y "+Math.round(o.t)+"–"+Math.round(o.b)+")");
for(let i=0;i<ts.length;i++)for(let j=i+1;j<ts.length;j++){const a=ts[i],b=ts[j];if(a.s===b.s||a.e.contains(b.e)||b.e.contains(a.e))continue;const w=Math.min(a.r,b.r)-Math.max(a.l,b.l),h=Math.min(a.b,b.b)-Math.max(a.t,b.t);if(w<=0||h<=0)continue;const m=Math.min((a.r-a.l)*(a.b-a.t),(b.r-b.l)*(b.b-b.t));if(w*h>0.2*m)lay.push("text "+nm(a)+" overlaps text "+nm(b)+" (around x "+Math.round(Math.max(a.l,b.l))+", y "+Math.round(Math.max(a.t,b.t))+")")}}catch(_){}lay=lay.slice(0,6)}
if(d.type==="lt-errors"&&d.exercise){/* try what the student can use: sliders at min, middle and max, choices, buttons */tryingControls=true;const fire=(el,t)=>el.dispatchEvent(new Event(t,{bubbles:true}));
for(const el of [...document.querySelectorAll("input,select")].slice(0,20)){try{if(el.type==="range"||(el.type==="number"&&el.min!==""&&el.max!=="")){const lo=+(el.min||0),hi=el.max!==""?+el.max:100,v0=el.value;for(const v of [lo,(lo+hi)/2,hi,v0]){el.value=v;fire(el,"input");fire(el,"change")}}else if(el.type==="checkbox"||el.type==="radio"){el.click();el.click()}else if(el.tagName==="SELECT"){const v0=el.value;for(const o of el.options){el.value=o.value;fire(el,"change")}el.value=v0;fire(el,"change")}}catch(_){}}
for(const b of [...document.querySelectorAll("button")].slice(0,12)){try{b.click()}catch(_){}}
await new Promise(r=>setTimeout(r,300));tryingControls=false}
if(d.type==="lt-errors")return parent.postMessage({type:"lt-result",id:d.id,errors:errs.slice(0,10),layout:lay},"*");
if(d.type==="lt-empty"){const ids=[...document.querySelectorAll("[id]")].filter(e=>!e.childElementCount&&!e.textContent.trim()&&!/^(img|canvas|input|textarea|video|audio|iframe|use|image|br|hr|stop|path|circle|rect|ellipse|line|polyline|polygon|text|tspan)$/i.test(e.tagName)&&(e.tagName.toLowerCase()==="g"||(()=>{const r=e.getBoundingClientRect();return r.width*r.height===0})())).map(e=>e.id);return parent.postMessage({type:"lt-result",id:d.id,ids},"*")}
if(d.type==="lt-count"){let n=-1;try{n=document.querySelectorAll(d.selector).length}catch(_){}return parent.postMessage({type:"lt-result",id:d.id,count:n},"*")}
const snap=()=>{const de=document.documentElement,W=de.clientWidth||1000,H=de.clientHeight||600,clone=de.cloneNode(true);
const sa=[de,...de.querySelectorAll("*")],ca=[clone,...clone.querySelectorAll("*")],kb=p=>p.replace(/[A-Z]/g,m=>"-"+m.toLowerCase());
try{for(const a of document.getAnimations()){const t=a.effect&&a.effect.target;if(!t||a.effect.pseudoElement)continue;const c=ca[sa.indexOf(t)];if(!c)continue;const cs=getComputedStyle(t),ps=new Set();for(const k of a.effect.getKeyframes())for(const p in k)if(!["offset","easing","composite","computedOffset"].includes(p))ps.add(p);for(const p of ps){const n=kb(p==="cssFloat"?"float":p);c.style.setProperty(n,cs.getPropertyValue(n))}}}catch(_){}
for(const a of document.querySelectorAll("animate,animateTransform,animateMotion,set")){try{const t=a.targetElement,c=ca[sa.indexOf(t)],nm=a.getAttribute("attributeName");if(!c)continue;
if(/^animate(Transform|Motion)$/.test(a.tagName)){const m=t.parentNode.getScreenCTM().inverse().multiply(t.getScreenCTM());c.setAttribute("transform","matrix("+[m.a,m.b,m.c,m.d,m.e,m.f].join(" ")+")")}
else if(nm){const v=t[nm]&&t[nm].animVal;if(v!=null&&typeof v==="object"&&"value" in v)c.setAttribute(nm,v.value);else if(v!=null&&typeof v!=="object")c.setAttribute(nm,v);else{const cv=getComputedStyle(t).getPropertyValue(nm);if(cv)c.style.setProperty(nm,cv)}}}catch(_){}}
ca.forEach(c=>{if(/^(animate|animateTransform|animateMotion|set)$/.test(c.tagName))c.remove()});
const st=document.createElement("style");st.textContent="*,*::before,*::after{animation:none!important;transition:none!important}";(clone.querySelector("head")||clone).append(st);
const src=[...document.querySelectorAll("canvas")],dst=[...clone.querySelectorAll("canvas")];
src.forEach((c,i)=>{try{const img=document.createElement("img");img.src=c.toDataURL();img.setAttribute("style",c.getAttribute("style")||"");img.className=c.className;img.style.width=c.offsetWidth+"px";img.style.height=c.offsetHeight+"px";dst[i].replaceWith(img)}catch(_){}});
clone.querySelectorAll("script").forEach(s=>s.remove());const ov2=clone.querySelector("#lt-ov");if(ov2)ov2.remove();
const fs=[...document.querySelectorAll("input,textarea,select")],fd=[...clone.querySelectorAll("input,textarea,select")];
fs.forEach((e,i)=>{const c=fd[i];if(!c)return;if(e.type==="checkbox"||e.type==="radio")c.toggleAttribute("checked",e.checked);else if(e.tagName==="TEXTAREA")c.textContent=e.value;else if(e.tagName==="SELECT")[...c.options].forEach((o,j)=>o.toggleAttribute("selected",j===e.selectedIndex));else c.setAttribute("value",e.value)});
const x=new XMLSerializer().serializeToString(clone);
return{W,H,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'"><foreignObject width="100%" height="100%">'+x+'</foreignObject></svg>'}};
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
let drag=null;
addEventListener("pointerdown",ev=>{const e=ev.target.closest&&ev.target.closest("[data-lt-drag]");if(!e)return;ev.preventDefault();
const[x,y,k]=getPos(e),[ux,uy]=toUser(e,ev.clientX,ev.clientY);drag={e,x,y,k,ux,uy,moved:false,ax:e.getAttribute("data-lt-drag")};try{e.setPointerCapture(ev.pointerId)}catch(_){}},true);
addEventListener("pointermove",ev=>{if(!drag)return;const d=drag,e=d.e,[ux,uy]=toUser(e,ev.clientX,ev.clientY);let x=d.x+(d.ax==="y"?0:ux-d.ux),y=d.y+(d.ax==="x"?0:uy-d.uy);
const sn=num(e,"data-lt-snap");if(sn){x=Math.round(x/sn)*sn;y=Math.round(y/sn)*sn}
const lo=(v,a,b)=>{const m=num(e,a),M=num(e,b);if(m!=null)v=Math.max(m,v);if(M!=null)v=Math.min(M,v);return v};x=lo(x,"data-lt-min-x","data-lt-max-x");y=lo(y,"data-lt-min-y","data-lt-max-y");
d.moved=true;setPos(e,x,y,d.k);d.nx=x;d.ny=y;e.dispatchEvent(new CustomEvent("lt-move",{bubbles:true,detail:{x,y}}))});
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

// ---------- the student's ink ----------

export const getInk = (p) => inks.get(normPath(p)) ?? [];
export function addInk(path, item) {
  const list = inks.get(path) ?? [];
  inks.set(path, list.filter((i) => i.id !== item.id).concat(item));
}
export function removeInk(path, ids) {
  const list = (inks.get(path) ?? []).filter((i) => !ids.includes(i.id));
  inks.set(path, list);
}
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const INK_FONT = "'Segoe Print','Bradley Hand','Comic Sans MS','Chalkboard SE',cursive";
function inkItem(i) {
  if (i.kind === "text") return `<text id="${esc(i.id)}" class="lt-ink" x="${+i.x}" y="${+i.y}" font-size="${+i.size || 30}" fill="${esc(i.color)}" style="font-family:${INK_FONT}">${esc(i.text)}</text>`;
  return `<path id="${esc(i.id)}" class="lt-ink" d="${esc(i.d)}" fill="none" stroke="${esc(i.color)}" stroke-width="${+i.w || 4}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
// The ink layer: an SVG over the paper, in the same 1000 x 600 space. One line.
const inkLayer = (items) => `<svg id="lt-ink" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600" preserveAspectRatio="none">${(items ?? []).map(inkItem).join("")}</svg>`;

// Frame styles for an SVG paper: it fills the 1000 x 600 frame; the ink layer lies on top.
const BASE = `<meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#fff}body>svg:not(#lt-ink){display:block;width:100%;height:100%;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}#lt-ink{position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483000;pointer-events:none;overflow:visible}</style>`;

// Old lessons may still hold HTML papers: they keep working.
const isHtmlPaper = (s) => /^\s*(<!doctype html|<html|<head|<body)/i.test(s);

// The paper's scripts run once the whole drawing is there, in their order: a stage's script inside
// an early spot (<g id="curve">) may use what the main script defines, and a script at the top can
// draw into parts further down. Each is held back (type text/x-lt) and run by RUN_SCRIPTS at the end,
// with blank lines in front so error line numbers stay the paper's own. CDATA, because scripts
// inside SVG are parsed as markup by the HTML parser ("i<n" would start a tag).
function deferScripts(s) {
  return s.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, body, offset) => {
    if (/\bsrc\s*=/i.test(attrs)) return m;
    const line = s.slice(0, offset).split("\n").length;
    const code = body.replace(/^\s*<!\[CDATA\[/, (c) => " ".repeat(c.length)).replace(/\]\]>\s*$/, "");
    return `<script type="text/x-lt" data-line="${line}"><![CDATA[${code.replace(/\]\]>/g, "]]]]><![CDATA[>")}]]></script>`;
  });
}
const RUN_SCRIPTS = `<script>(()=>{const all=[...document.querySelectorAll('script[type="text/x-lt"]')],txt=all.map(o=>o.textContent.replace(/\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*|(["'\`])(?:\\\\.|(?!\\1)[^\\\\])*\\1/g," "));
const top=t=>{let d=0,o="";for(const c of t){if("{([".includes(c))d++;else if("})]".includes(c))d=Math.max(0,d-1);o+=d&&c!=="\\n"?" ":c}return o};
const decl=t=>{t=top(t);const n=new Set();for(const m of t.matchAll(/\\b(?:const|let|var|function\\*?|class)\\s+([A-Za-z_$][\\w$]*)/g))n.add(m[1]);for(const l of t.matchAll(/\\b(?:const|let|var)\\s[^;\\n]*/g))for(const m of l[0].matchAll(/,\\s*([A-Za-z_$][\\w$]*)\\s*=(?![=>])/g))n.add(m[1]);return n};
const D=txt.map(decl),U=txt.map(t=>new Set(t.match(/[A-Za-z_$][\\w$]*/g)||[]));
const needs=j=>all.map((_,i)=>i).filter(i=>i!==j&&[...D[i]].some(n=>U[j].has(n)&&!D[j].has(n)));
const order=[],state=all.map(()=>0);const visit=j=>{if(state[j])return;state[j]=1;for(const i of needs(j))if(!state[i])visit(i);state[j]=2;order.push(j)};all.forEach((_,j)=>visit(j));
for(const j of order){const o=all[j],n=document.createElement("script");n.textContent="\\n".repeat(Math.max(0,(+o.dataset.line||1)-1))+o.textContent;document.body.append(n)}})()<\/script>`;

// The student's pen, inside every finished paper (one line, like the others). The app sets the mode
// with {type:"lt-mode", mode: "use"|"pen"|"text"|"erase", color}. In "use" the student plays with
// the paper (drag, sliders, answers). Ink goes into the #lt-ink layer and is reported to the app as
// an "lt-event" of type "ink" (the item, the parts of the paper it lies over) or "erase" (ids).
// {type:"lt-ink-remove", ids} / {type:"lt-ink-add", items} keep the layer in step with the app.
const INK_LIB = `<script>(()=>{let mode="use",color="#e63946";const NS="http://www.w3.org/2000/svg";
const layer=()=>document.getElementById("lt-ink");const de=document.documentElement;
const css=document.createElement("style");css.textContent="html[data-lt-mode=pen],html[data-lt-mode=pen] *{cursor:crosshair!important}html[data-lt-mode=text],html[data-lt-mode=text] *{cursor:text!important}html[data-lt-mode=erase],html[data-lt-mode=erase] *{cursor:cell!important}html:not([data-lt-mode=use]) body{touch-action:none;user-select:none}#lt-type{position:fixed;z-index:2147483600;font:28px ${INK_FONT.replace(/'/g, "\\'")};border:2px dashed #888;background:#fffffff0;padding:0 6px;min-width:120px;outline:none}";(document.head||de).append(css);
de.dataset.ltMode=mode;
const P=e=>[Math.round(e.clientX*1000/innerWidth*10)/10,Math.round(e.clientY*600/innerHeight*10)/10];
const nextId=()=>{let n=0;layer().querySelectorAll(".lt-ink").forEach(e=>{const m=/^ink-(\\d+)$/.exec(e.id);if(m)n=Math.max(n,+m[1])});return"ink-"+(n+1)};
const big=e=>{const r=e.getBoundingClientRect();return r.width*r.height>0.6*innerWidth*innerHeight};
const under=pts=>{const out=[],step=Math.max(1,Math.floor(pts.length/12));for(let i=0;i<pts.length;i+=step){const[x,y]=pts[i];for(const e of document.elementsFromPoint(x*innerWidth/1000,y*innerHeight/600)){if(e.closest("#lt-ink,#lt-ov,#lt-type"))continue;const t=e.closest("[id]");if(!t||t===de||t===document.body||/^lt-/.test(t.id)||big(t))continue;if(!out.includes(t.id))out.push(t.id);break}if(out.length>=5)break}return out};
const simplify=(pts,tol)=>{if(pts.length<3)return pts;const keep=new Uint8Array(pts.length);keep[0]=keep[pts.length-1]=1;const st=[[0,pts.length-1]];
while(st.length){const[a,b]=st.pop();const[x1,y1]=pts[a],[x2,y2]=pts[b],L=Math.hypot(x2-x1,y2-y1)||1;let md=0,mi=-1;for(let i=a+1;i<b;i++){const[x,y]=pts[i],d=Math.abs((x2-x1)*(y1-y)-(x1-x)*(y2-y1))/L;if(d>md){md=d;mi=i}}if(md>tol){keep[mi]=1;st.push([a,mi],[mi,b])}}return pts.filter((_,i)=>keep[i])};
const dOf=pts=>pts.map((p,i)=>(i?"L":"M")+Math.round(p[0])+" "+Math.round(p[1])).join(" ");
const send=ev=>{try{parent.postMessage({type:"lt-event",event:ev},"*")}catch(_){}};
let stroke=null,typing=null,erasing=false;
const eraseAt=(x,y)=>{const hit=[];layer().querySelectorAll(".lt-ink").forEach(e=>{if(e.tagName==="text"){const b=e.getBBox();if(x>=b.x-8&&x<=b.x+b.width+8&&y>=b.y-8&&y<=b.y+b.height+8)hit.push(e)}else{const n=(e.getAttribute("d").match(/-?[\\d.]+/g)||[]).map(Number);for(let i=0;i+1<n.length;i+=2)if(Math.hypot(n[i]-x,n[i+1]-y)<14){hit.push(e);break}}});
if(hit.length){hit.forEach(e=>e.remove());send({type:"erase",ids:hit.map(e=>e.id)})}};
const commit=()=>{if(!typing)return;const{box,x,y}=typing;typing=null;const v=box.value.trim();box.remove();if(!v)return;
const t=document.createElementNS(NS,"text"),id=nextId();Object.entries({id,class:"lt-ink",x,y:y+26,"font-size":30,fill:color,style:"font-family:${INK_FONT.replace(/'/g, "\\'")}"}).forEach(([k,v])=>t.setAttribute(k,v));t.textContent=v;layer().append(t);
send({type:"ink",item:{id,kind:"text",x,y:y+26,size:30,text:v,color},over:under([[x+5,y+15]])})};
addEventListener("pointerdown",e=>{if(mode==="use"||!layer())return;e.preventDefault();e.stopImmediatePropagation();const[x,y]=P(e);
if(mode==="pen"){const el=document.createElementNS(NS,"path");Object.entries({class:"lt-ink",fill:"none",stroke:color,"stroke-width":4,"stroke-linecap":"round","stroke-linejoin":"round",d:"M"+x+" "+y+" l0.1 0"}).forEach(([k,v])=>el.setAttribute(k,v));layer().append(el);stroke={el,pts:[[x,y]]};try{de.setPointerCapture&&e.target.setPointerCapture(e.pointerId)}catch(_){}}
else if(mode==="erase"){erasing=true;eraseAt(x,y)}
else if(mode==="text"){commit();const box=document.createElement("input");box.id="lt-type";box.style.left=e.clientX+"px";box.style.top=(e.clientY-20)+"px";box.style.color=color;box.placeholder="type…";de.append(box);typing={box,x,y:y-20};
box.addEventListener("keydown",k=>{k.stopPropagation();if(k.key==="Enter"){k.preventDefault();commit()}else if(k.key==="Escape"){typing=null;box.remove()}});box.addEventListener("blur",()=>setTimeout(commit,0));["change","input","keyup"].forEach(t=>box.addEventListener(t,k=>k.stopPropagation()));setTimeout(()=>box.focus(),0)}},true);
addEventListener("pointermove",e=>{if(stroke){e.stopImmediatePropagation();const[x,y]=P(e),l=stroke.pts.at(-1);if(Math.hypot(x-l[0],y-l[1])<1.5)return;stroke.pts.push([x,y]);stroke.el.setAttribute("d",dOf(stroke.pts))}else if(erasing){const[x,y]=P(e);eraseAt(x,y)}},true);
const up=e=>{erasing=false;if(!stroke)return;e.stopImmediatePropagation();const{el,pts}=stroke;stroke=null;let s=simplify(pts,1.2);if(s.length<2)s=[s[0],[s[0][0]+0.5,s[0][1]]];
const id=nextId(),d=dOf(s);el.id=id;el.setAttribute("d",d);const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
send({type:"ink",item:{id,kind:"path",d,color,w:4},box:[Math.round(Math.min(...xs)),Math.round(Math.min(...ys)),Math.round(Math.max(...xs)),Math.round(Math.max(...ys))],from:s[0].map(Math.round),to:s.at(-1).map(Math.round),closed:pts.length>8&&Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<Math.max(30,0.35*Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))),over:under(pts)})};
addEventListener("pointerup",up,true);addEventListener("pointercancel",up,true);
addEventListener("click",e=>{if(mode!=="use"){e.preventDefault();e.stopImmediatePropagation()}},true);
addEventListener("message",e=>{const d=e.data;if(!d)return;if(d.type==="lt-mode"){if(d.mode!=="text")commit();mode=d.mode||"use";color=d.color||color;de.dataset.ltMode=mode}
else if(d.type==="lt-ink-remove"){(d.ids||[]).forEach(i=>{const el=document.getElementById(i);if(el&&el.closest("#lt-ink"))el.remove()})}});
})()<\/script>`.replace(/\n/g, "");

// Build the document for the frame: our security policy (and helpers) go first, all on line 1,
// so line numbers in script errors are the paper's own.
export function paperDoc(content, { live = false, ink = null } = {}) {
  let s = content;
  if (live) {
    const lt = s.lastIndexOf("<");
    if (lt > s.lastIndexOf(">")) s = s.slice(0, lt); // drop a half-written tag
  }
  const tools = live ? "" : HELPER + INK_LIB + LIB; // the pen first: in pen mode it stops drags and clicks
  if (isHtmlPaper(s)) {
    const doctype = /^\s*<!doctype[^>]*>/i.exec(s);
    const head = CSP + tools;
    return doctype ? doctype[0] + head + s.slice(doctype[0].length) : "<!DOCTYPE html>" + head + s;
  }
  s = s.replace(/^\s*<\?xml[^>]*\?>/, "").replace(/^\s*<!doctype[^>]*>/i, "");
  // A drawing without a viewBox still fills the board in the 1000 x 600 space.
  s = s.replace(/<svg\b(?![^>]*viewBox)/i, '<svg viewBox="0 0 1000 600"');
  if (live) return `<!DOCTYPE html><html><head>${CSP}${BASE}</head><body>${inkLayer(ink)}` + s;
  return `<!DOCTYPE html><html><head>${CSP}${BASE}${tools}</head><body>${inkLayer(ink)}` + deferScripts(s) + RUN_SCRIPTS;
}

export const blankPaper = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600">
<rect id="background" width="1000" height="600" fill="#fffdf7"/>
</svg>`;
// A blank paper for the student to draw on when the board is empty.
export function newBlankPaper() {
  let n = 1, path = "board.svg";
  while (files.has(path)) path = `board-${++n}.svg`;
  setFile(path, blankPaper);
  return path;
}

// Run a paper in an off-screen 1000x600 frame and ask the helper inside it for its errors
// ("lt-errors") or for a capture ("lt-snap").
function inspectPage(content, type, extra = {}, ink = null) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    // Inside the viewport but invisible: browsers pause animations and requestAnimationFrame in
    // frames placed off-screen, which would freeze animated papers.
    frame.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px;border:0;pointer-events:none;opacity:0;z-index:-1";
    const id = Math.random().toString(36).slice(2);
    const done = (fn, v) => { clearTimeout(timer); removeEventListener("message", onMsg); frame.remove(); fn(v); };
    const timer = setTimeout(() => done(reject, new Error("the page did not finish loading in time (is a script stuck in a loop?)")), 8000 + Math.max(0, ...(extra.times ?? [])));
    const onMsg = (e) => {
      if (e.source === frame.contentWindow && e.data?.type === "lt-result" && e.data.id === id) done(resolve, e.data);
    };
    addEventListener("message", onMsg);
    // Let scripts and animations settle first; a timed series starts at once (it waits for its own moments).
    frame.onload = () => setTimeout(() => frame.contentWindow?.postMessage({ type, id, ...extra }, "*"), type === "lt-snaps" ? 0 : 700);
    frame.srcdoc = paperDoc(content, { ink });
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

// Several captures of an animation, side by side in one image, each labelled with its time.
function composeFrames(caps, times) {
  const cols = caps.length <= 2 ? caps.length : caps.length <= 4 ? 2 : 3, rows = Math.ceil(caps.length / cols);
  const cw = 500, ch = 300, lh = 26;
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

// Script errors found by running the paper (also when its controls are used), as text to add to a
// tool result ("" when none). The model then needs no screenshot to check its work.
async function pageProblems(content) {
  try {
    const { errors } = await inspectPage(content, "lt-errors", { exercise: true });
    return errors.length ? `\nThe paper has errors when it runs:\n- ${errors.join("\n- ")}` : "";
  } catch (e) {
    return `\nProblem: ${e.message}.`;
  }
}
const CHECKED = " Checked automatically: scripts and controls run without errors.";

// Drawing problems in a finished paper: text that overlaps other text or is cut off at the edge,
// and empty paths. Checked once, when the reply is about to end (reporting them after every staged
// edit made the model chase them for 20 steps and break the lesson).
export async function drawingProblems(path) {
  const content = files.get(normPath(path));
  if (content == null) return [];
  try {
    return (await inspectPage(content, "lt-errors", {}, getInk(path))).layout ?? [];
  } catch {
    return [];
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
    return (await inspectPage(content, "lt-count", { selector }, getInk(path))).count;
  } catch {
    return 0;
  }
}

// ---------- saving, new lesson, download ----------

// At the start of each reply: older file contents are dropped from the conversation, so the
// AI has to read a paper again before editing it.
export function forgetReads() { readAt.clear(); }
export const exportPapers = () => ({ files: [...files], active, inks: [...inks] });
export function importPapers(data) {
  files.clear(); version.clear(); readAt.clear(); inks.clear();
  for (const [p, c] of data?.files ?? []) { files.set(p, c); version.set(p, 1); }
  for (const [p, list] of data?.inks ?? []) if (Array.isArray(list)) inks.set(p, list);
  active = files.has(data?.active) ? data.active : (listFiles().at(-1) ?? null);
  onChange();
}
// A picture of a paper (after its scripts ran), as a PNG data URL at 2x.
export async function paperImage(path) {
  const content = files.get(path);
  if (content == null) throw new Error("no such paper");
  return captureToJpeg(await inspectPage(content, "lt-snap", {}, getInk(path)), "image/png", 2);
}

// A picture of the paper as it is on the board now (with what the student drew, moved or typed),
// for the tutor: a JPEG data URL, or null.
export async function boardPicture(path) {
  try {
    const shot = (await boardCapture?.(path, files.get(path)).catch(() => null)) ?? (await inspectPage(files.get(path), "lt-snap", {}, getInk(path)));
    return await captureToJpeg(shot);
  } catch {
    return null;
  }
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
    if (!/\.svg$/.test(path)) return { text: "Error: papers are SVG drawings; use a path ending in .svg." };
    if (isHtmlPaper(content)) return { text: "Error: papers are SVG, not HTML pages: start with <svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1000 600\">. (HTML goes only inside a <foreignObject>.) Nothing was written." };
    if (content.trim().length < 60 || !/<svg\b/i.test(content)) return { text: "Error: content must be the complete SVG drawing (<svg ...> ... </svg>), written out in full. (Papers from earlier replies are not shown in the conversation to save space; that doesn't mean they can be referred to.) Nothing was written." };
    if (content.length > 400_000) return { text: "Error: file too large (max 400 KB)." };
    setFile(path, content);
    readAt.set(path, version.get(path)); // it knows exactly what it just wrote
    const problems = await pageProblems(content);
    return { text: `Wrote ${path} (${content.split("\n").length} lines).${problems || CHECKED}`, ok: !problems };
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
    return { text: `Edited ${path}.${problems || CHECKED}`, ok: !problems };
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
        const result = await inspectPage(files.get(path), "lt-snaps", { times }, getInk(path));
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
      const result = onBoard ?? (await inspectPage(files.get(path), "lt-snap", {}, getInk(path)));
      const image = await captureToJpeg(result);
      const errors = result.errors.length ? `\nThe page has errors when it runs:\n- ${result.errors.join("\n- ")}` : "";
      const ink = getInk(path).length ? " The student's own ink (pen strokes and writing, ids ink-…) is on top of it." : "";
      const where = (onBoard ? " It shows the paper as it is on the board now, with what the student moved, typed or answered." : "") + ink;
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
