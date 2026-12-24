// One humpback whale, three materials. The same bent 3D body is lit like a real one (WebGL), or turned into
// its true outline on screen (whaleShape), which the films draw as vector shapes or as chalk.
const WL = 14; // length; nose at +x, up is +y, its left side is +z
const curve = (ks) => (u) => { let i = 1; while (i < ks.length - 1 && u > ks[i][0]) i++; const p = ks[Math.max(0, i - 2)], a = ks[i - 1], b = ks[i], q = ks[Math.min(ks.length - 1, i + 1)], h = b[0] - a[0], k = clamp((u - a[0]) / h), m0 = ((b[1] - p[1]) / (b[0] - p[0] || 1)) * h, m1 = ((q[1] - a[1]) / (q[0] - a[0] || 1)) * h, k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * a[1] + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * b[1] + (k3 - k2) * m1; };
const topH = curve([[0, 0.03], [0.02, 0.2], [0.07, 0.42], [0.15, 0.72], [0.24, 1.04], [0.35, 1.27], [0.47, 1.27], [0.6, 1.08], [0.72, 0.78], [0.84, 0.48], [0.93, 0.29], [1, 0.16]]);
const botH = curve([[0, 0.05], [0.02, 0.36], [0.07, 0.74], [0.15, 1.18], [0.25, 1.5], [0.35, 1.52], [0.47, 1.26], [0.6, 0.92], [0.72, 0.62], [0.84, 0.4], [0.93, 0.26], [1, 0.14]]);
const widH = curve([[0, 0.04], [0.02, 0.34], [0.07, 0.72], [0.15, 1.08], [0.25, 1.36], [0.35, 1.42], [0.47, 1.22], [0.6, 0.88], [0.72, 0.55], [0.84, 0.3], [0.93, 0.17], [1, 0.09]]);
const bodyPt = (u, a, k = 1) => { const s = Math.sin(a), c = Math.cos(a); return [(0.5 - u) * WL, (s > 0 ? topH(u) : botH(u)) * s * k, widH(u) * Math.sign(c) * Math.pow(Math.abs(c), 0.86) * k]; };
const EYE = [0.212, -0.2];
const mouthAngle = curve([[0, 0.1], [0.05, 0.16], [0.12, 0.2], [0.18, 0.08], [0.215, -0.24], [0.235, -0.5]]); // the lip line dips below the eye

// fins: s along the span 0..1, front and back edge
const PEC = { root: 0.285, a: -0.5, len: 5, lead: (s) => 0.55 - 0.1 * s - 0.5 * s * s + 0.05 * Math.sin(s * 34) * (1 - s * 0.6), trail: (s) => -0.62 + 0.42 * s - 0.34 * s ** 4 + 0.22 * Math.sin(s * Math.PI) * -1 };
const FLUKE = { len: 2.55, lead: (s) => 0.42 - 1.75 * Math.pow(s, 1.25), trail: (s) => -0.5 - 0.62 * Math.sin(clamp(s / 0.55) * Math.PI / 2) - 0.21 * clamp((s - 0.55) / 0.45) ** 2 + 0.025 * Math.sin(s * 40) * s };
const DORSAL = { x0: (0.5 - 0.6) * WL, h: 0.52, lead: (s) => -1.0 * Math.pow(s, 0.8), trail: (s) => -1.35 + 0.42 * Math.sin(s * Math.PI * 0.5) * 0.7 };
function finPt(part, s, c, th) { // c: 0 front .. 1 back; th: thickness side -1..1
  if (part < 3) { const e = clamp((s - 0.72) / 0.28); c = 0.62 + (c - 0.62) * Math.sqrt(1 - e * e * 0.985); } // round tips
  if (part === 1 || part === 2) { // pectorals
    const side = part === 1 ? 1 : -1, r = bodyPt(PEC.root, PEC.a, 0.55), x = mix(PEC.lead(s), PEC.trail(s), c), d = s * PEC.len, tk = 0.17 * (1 - 0.75 * s) * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.pow(c, 0.62)))) * th;
    return [r[0] + x * 0.93 - d * 0.5, r[1] - d * 0.34 + tk * 0.9 - x * 0.1, side * (r[2] + d * 0.79 + x * 0.36 + tk * 0.4)];
  }
  if (part === 3 || part === 4) { const side = part === 3 ? 1 : -1, x = mix(FLUKE.lead(s), FLUKE.trail(s), c), tk = 0.11 * (1 - 0.7 * s) * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.pow(c, 0.65)))) * th; return [-WL / 2 + x, tk + 0.12 * s * s, side * s * FLUKE.len]; }
  const x = mix(DORSAL.lead(s), DORSAL.trail(s), c); return [DORSAL.x0 + x, topH(0.6 - x / WL) * 0.9 + s * DORSAL.h, 0.1 * (1 - 0.8 * s) * Math.sqrt(Math.max(0, Math.sin(Math.PI * c))) * th];
}

// swimming: a slow wave that grows toward the tail. ph is the phase of the stroke
const AMP = 0.62;
const wav = (u, ph) => AMP * (0.1 + 1.25 * u * u) * Math.sin(ph - u * 3.1) - AMP * 0.1 * Math.sin(ph);
const slope = (u, ph) => (wav(u - 0.01, ph) - wav(u + 0.01, ph)) / (0.02 * WL); // dy/dx
function bend(p, part, ph) {
  let [x, y, z] = p;
  if (part === 1 || part === 2) { const side = part === 1 ? 1 : -1, r = bodyPt(PEC.root, PEC.a, 0.8), f = (0.1 + 0.2 * Math.sin(ph * 0.5 + 0.6)) * side, dy = y - r[1], dz = z - side * r[2]; y = r[1] + dy * Math.cos(f) + dz * Math.sin(f); z = side * r[2] - dy * Math.sin(f) + dz * Math.cos(f); return [x, y + wav(PEC.root, ph), z]; }
  if (part === 3 || part === 4) { const a = Math.atan(slope(1, ph)) + 0.32 * Math.cos(ph - 3.5), dx = x + WL / 2; return [-WL / 2 + dx * Math.cos(a) - y * Math.sin(a), wav(1, ph) + dx * Math.sin(a) + y * Math.cos(a), z]; }
  return [x, y + wav(0.5 - x / WL, ph), z];
}

// where the whale is and how it is seen: view(p) -> [screen x, screen y, depth]
const rot = (p, yaw, pitch, roll) => { let [x, y, z] = p, a = Math.cos(roll), b = Math.sin(roll); [y, z] = [y * a - z * b, y * b + z * a]; a = Math.cos(pitch); b = Math.sin(pitch); [x, y] = [x * a - y * b, x * b + y * a]; a = Math.cos(yaw); b = Math.sin(yaw); return [x * a + z * b, y, -x * b + z * a]; };
const flat = (x, y, size, o = {}) => (p) => { let q = rot(p, o.yaw ?? 0, o.pitch ?? 0, o.roll ?? 0); const k = (size / WL) * (40 / (40 - q[2])), a = o.angle ?? 0, X = q[0] * k * (o.flip ? -1 : 1), Y = -q[1] * k; return [x + X * Math.cos(a) - Y * Math.sin(a), y + X * Math.sin(a) + Y * Math.cos(a), q[2]]; };
const shotView = (s) => { // a camera in the sea looking along -z
  const f = H / 2 / Math.tan(s.fov / 2), cy = Math.cos(s.cyaw ?? 0), sy = Math.sin(s.cyaw ?? 0), cp = Math.cos(s.cpitch ?? 0), sp = Math.sin(s.cpitch ?? 0);
  const v = (p) => { const q = rot(p, s.yaw, s.pitch ?? 0, s.roll ?? 0); let x = q[0] + s.x, y = q[1] + s.y, z = q[2] + s.z; [x, z] = [x * cy + z * sy, -x * sy + z * cy]; [y, z] = [y * cp - z * sp, y * sp + z * cp]; return [CX + (x * f) / -z, CY - (y * f) / -z, z]; };
  return v;
};

// the outline on screen: 16 stations along the body, the real extreme point on each side of each one
const ST = [0, 0.015, 0.05, 0.1, 0.17, 0.25, 0.34, 0.44, 0.54, 0.64, 0.74, 0.84, 0.92, 0.985];
function whaleShape(view, ph) {
  const P = (p, part = 0) => view(bend(p, part, ph)), up = [], lo = [];
  const axis = ST.map((u) => P([(0.5 - u) * WL, 0, 0]));
  ST.forEach((u, i) => {
    const a = axis[Math.max(0, i - 1)], b = axis[Math.min(ST.length - 1, i + 1)], nx = -(b[1] - a[1]), ny = b[0] - a[0]; let hi = -1e9, lw = 1e9, ph1, pl1;
    for (let k = 0; k < 28; k++) { const q = P(bodyPt(u, (k / 28) * TAU)), d = q[0] * nx + q[1] * ny; if (d > hi) { hi = d; ph1 = q; } if (d < lw) { lw = d; pl1 = q; } }
    const top = P(bodyPt(u, Math.PI / 2)), flip = top[0] * nx + top[1] * ny < (hi + lw) / 2; up.push(flip ? pl1 : ph1); lo.push(flip ? ph1 : pl1);
  });
  const near = P(bodyPt(0.3, 0))[2] > P(bodyPt(0.3, Math.PI))[2] ? 1 : -1; // which flank faces us
  const flank = (u, a) => P(bodyPt(u, near > 0 ? a : Math.PI - a));
  const fin = (part, k = 5) => { const ps = []; for (let i = 0; i <= k; i++) ps.push(P(finPt(part, i / k, 0, 0), part)); for (let i = k - 1; i >= 0; i--) ps.push(P(finPt(part, i / k, 1, 0), part)); return ps; };
  const ln = (a, b, f, k = 9) => Array.from({ length: k }, (_, i) => { const u = mix(a, b, i / (k - 1)); return flank(u, f(u)); });
  return { up, lo, near, body: [...up, ...lo.slice(1).reverse()], nearFin: fin(near > 0 ? 1 : 2), farFin: fin(near > 0 ? 2 : 1), fluke: [...fin(3), ...[]], fluke2: fin(4), dorsal: fin(5, 5),
    belly: [...ln(0.02, 0.62, (u) => -0.36 - 0.5 * clamp((u - 0.4) / 0.25) - 0.25 * Math.sin(u * 9), 10), ...lo.filter((_, i) => ST[i] <= 0.62 && i > 0).reverse()],
    pleats: [-0.62, -0.84, -1.06, -1.28].map((a, i) => ln(0.045 + i * 0.01, 0.5 - i * 0.02, () => a)), mouth: ln(0.004, 0.232, mouthAngle, 10), eye: flank(...EYE), nose: up[0] };
}

// ---- the real one ----
const sea = (() => {
  if (window.noWhale) return null; const c = document.createElement("canvas"); c.width = W; c.height = H;
  const gl = c.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true }); if (!gl) return null;
  const NU = 380, NA = 300, pos = [], tex = [], idx = [], part = []; const r = rnd(12);
  // knobs on the head, like a humpback's
  const knobs = Array.from({ length: 46 }, (_, i) => { const u = 0.012 + r() * 0.17, side = i % 2 ? 1 : -1, low = r() < 0.45; let a = low ? mouthAngle(u) - 0.16 - r() * 0.22 : mouthAngle(u) + 0.22 + r() * 0.5; if (r() < 0.2) a = Math.PI / 2; const q = bodyPt(u, a); return [q[0], q[1], q[2] * side, 0.05 + r() * 0.045]; });
  const eye = bodyPt(...EYE);
  const disp = (u, a, p) => {
    const s = Math.sin(a), a2 = Math.abs(Math.cos(a)) < 1e-9 ? (s > 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(s, Math.abs(Math.cos(a))); let d = 0;
    const g = clamp((-0.42 - a2) / 0.12) * clamp((u - 0.02) / 0.03) * clamp((0.56 + a2 * 0.06 - u) / 0.09); if (g > 0) d -= 0.05 * g * Math.pow(Math.abs(Math.sin(a2 * 15)), 0.5) - 0.03 * g;
    if (u < 0.235) { const m = (a2 - mouthAngle(u)) * widH(u) * 1.1; d -= 0.075 * Math.exp(-((m / 0.035) ** 2)) * clamp((0.235 - u) / 0.02); d += 0.05 * Math.exp(-(((m + 0.12) / 0.09) ** 2)) * clamp((0.235 - u) / 0.03); }
    for (const k of knobs) { const q = (p[0] - k[0]) ** 2 + (p[1] - k[1]) ** 2 + (p[2] - k[2]) ** 2; if (q < 0.09) d += k[3] * 1.05 * Math.exp(-q / (k[3] * k[3] * 1.6)); }
    const e = Math.hypot(p[0] - eye[0], (p[1] - eye[1]) * 1.25, Math.abs(p[2]) - eye[2]); if (e < 0.7) d += 0.06 * Math.exp(-(((e - 0.165) / 0.05) ** 2)) + 0.025 * Math.exp(-(((e - 0.3) / 0.04) ** 2)) - 0.1 * Math.exp(-((e / 0.11) ** 2)) + 0.004 * Math.sin(e * 55) * Math.exp(-(((e - 0.32) / 0.13) ** 2));
    const spine = Math.abs(a2 - Math.PI / 2); if (u > 0.62) d += 0.05 * Math.exp(-((spine / 0.16) ** 2)) * (0.6 + 0.4 * Math.sin(u * 170)) * clamp((u - 0.62) / 0.05) * clamp((0.97 - u) / 0.05);
    return d;
  };
  const grid = (nu, na, f, prt, wrap) => { const o = pos.length / 3; for (let i = 0; i < nu; i++) for (let j = 0; j < na; j++) { const [p, t] = f(i / (nu - 1), j / (wrap ? na : na - 1)); pos.push(...p); tex.push(...t); part.push(prt); } for (let i = 0; i < nu - 1; i++) for (let j = 0; j < (wrap ? na : na - 1); j++) { const a = o + i * na + j, b = o + i * na + ((j + 1) % na), d = a + na, e = b + na; idx.push(a, d, b, b, d, e); } };
  grid(NU, NA, (v, w) => { const u = 0.0005 + 0.9985 * Math.pow(v, 1.35), a = w * TAU, p = bodyPt(u, a), d = disp(u, a, p), l = Math.hypot(p[1], p[2]) || 1; return [[p[0], p[1] + (p[1] / l) * d, p[2] + (p[2] / l) * d], [u, a > Math.PI * 1.5 ? a - TAU : a, 0]]; }, 0, true);
  for (const k of [1, 2, 3, 4, 5]) grid(60, 40, (s, w) => { const th = w < 0.5 ? 1 : -1, c = w < 0.5 ? w * 2 : 2 - w * 2; return [finPt(k, s, c, th), [s, c, k < 3 ? 1 : k < 5 ? 2 : 3]]; }, k, true);
  for (const s of [1, -1]) grid(14, 20, (v, w) => { const a = v * Math.PI, b = w * TAU, q = 0.105; return [[eye[0] + q * Math.cos(b) * Math.sin(a), eye[1] + q * 0.85 * Math.sin(b) * Math.sin(a), s * (eye[2] - 0.115 + q * Math.cos(a))], [v, w, 4]]; }, 0, true);
  const nV = part.length, P0 = new Float32Array(pos), Pb = new Float32Array(nV * 3), Nb = new Float32Array(nV * 3), I = new Uint32Array(idx);
  const VS = `#version 300 es
  in vec3 p,n,t,r; uniform mat4 M,V; uniform mat3 R; out vec3 wn,wp,uv,rp; void main(){ vec4 w=M*vec4(p,1.); wp=w.xyz; wn=R*n; uv=t; rp=r; gl_Position=V*w; }`;
  const WATER = `precision highp float; uniform float T; uniform vec2 L; uniform float K;
  float h(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fb(vec3 p){ return ns(p)*.5+ns(p*2.1)*.27+ns(p*4.3)*.15+ns(p*8.7)*.08; }
  vec3 water(vec2 s){ float y=s.y; vec3 c=mix(vec3(.001,.005,.012),vec3(.004,.040,.068),smoothstep(-.5,.62,y)); c=mix(c,vec3(.022,.15,.20),smoothstep(.45,1.3,y)); vec2 d=s-L; float g=exp(-dot(d*vec2(.75,.9),d*vec2(.75,.9))*1.5); return c+vec3(.04,.20,.24)*g; }
  float rays(vec2 s){ vec2 d=s-L-vec2(0.,.55); float a=d.x/(-d.y+.12); float q=ns(vec3(a*5.,T*.11,1.))*.6+ns(vec3(a*13.,T*.17,4.))*.4; return pow(smoothstep(.40,.80,q),1.5)*exp(d.y*1.15)*smoothstep(2.4,.2,length(d)); }`;
  const FS = `#version 300 es
  ${WATER} in vec3 wn,wp,uv,rp; out vec4 o; uniform vec2 S; uniform float F;
  void main(){ vec2 s=gl_FragCoord.xy/S; vec2 sc=vec2(s.x,s.y); vec3 N=normalize(wn); vec3 V=normalize(-wp); if(dot(N,V)<0.) N=-N;
    float e=.018; vec3 q=rp*3.2; float b0=fb(q*2.2)+.35*fb(q*9.); vec3 bg=vec3(fb((q+vec3(e,0,0))*2.2)+.35*fb((q+vec3(e,0,0))*9.)-b0,fb((q+vec3(0,e,0))*2.2)+.35*fb((q+vec3(0,e,0))*9.)-b0,fb((q+vec3(0,0,e))*2.2)+.35*fb((q+vec3(0,0,e))*9.)-b0)/e;
    N=normalize(N-bg*.055);
    float m=uv.z; float n1=fb(rp*1.3+3.), n2=fb(rp*5.+9.);
    vec3 dark=mix(vec3(.030,.040,.048),vec3(.085,.105,.118),n1*n1*1.7); vec3 pale=mix(vec3(.50,.55,.55),vec3(.80,.83,.80),n2);
    float w=0.; if(m<.5){ float a=uv.y>1.5708?3.14159-uv.y:uv.y; w=smoothstep(-.42,-.95,a+(n1-.45)*1.5+(n2-.5)*.5)*smoothstep(.70,.40,uv.x+(n1-.5)*.35); w*=.9; float g=smoothstep(-.42,-.54,a)*smoothstep(.02,.05,uv.x)*smoothstep(.56,.48,uv.x); float cr=1.-pow(abs(sin(a*15.)),.45); w*=1.-.0*g; dark*=1.-.45*g*smoothstep(.45,.9,cr); pale*=1.-.72*g*smoothstep(.45,.95,cr); }
    else if(m<1.5) w=smoothstep(.42,.62,n1+.22*smoothstep(.3,.0,uv.y)+(rp.y<-1.?.0:.0)+.12*n2)*.5; else if(m<2.5) w=smoothstep(.55,.7,n1+.1*n2)*step(0.,-N.y+.1)*.8;
    vec3 al=mix(dark,pale,w);
    float sc1=smoothstep(.028,.0,abs(ns(rp*vec3(.9,3.4,2.2)+7.)-.5))*smoothstep(.5,.7,ns(rp*.8+2.)); al=mix(al,vec3(.32,.36,.37),sc1*.45*(1.-w));
    float ba=smoothstep(.73,.8,ns(rp*11.))*smoothstep(.58,.75,ns(rp*1.7+5.))*smoothstep(.34,.1,m<.5?uv.x:1.); al=mix(al,vec3(.55,.57,.52),ba*.75);
    vec3 Ld=normalize(vec3(.12,1.,.34)); float up=N.y*.5+.5; float df=max(0.,dot(N,Ld));
    vec2 cp=rp.xz*.85+rp.y*.35+vec2(T*.16,T*.05); float c1=abs(ns(vec3(cp*1.5,T*.33))-.5),c2=abs(ns(vec3(cp*2.3+4.,T*.41+3.))-.5); float ca=pow(1.-min(1.,(c1+c2)*2.1),5.);
    vec3 lit=vec3(.33,.80,.88)*(df*1.75+pow(df,2.)*ca*3.2)+vec3(.03,.13,.18)*(.35+up*1.1)+vec3(.05,.17,.22)*pow(1.-max(0.,dot(N,V)),3.)*up*1.6;
    vec3 col=al*lit*K; float sp=pow(max(0.,dot(reflect(-Ld,N),V)),26.); col+=vec3(.16,.34,.38)*sp*.28*(.4+n2)*K;
    if(m>3.5){ vec3 M=normalize(wn); float f=pow(1.-max(0.,dot(M,V)),2.); col=vec3(.006,.008,.010)+vec3(.05,.16,.2)*f*.5; float pu=length(uv.x); col+=vec3(.05,.04,.02)*smoothstep(.62,.5,uv.x)*smoothstep(.30,.36,uv.x)*.0; col+=vec3(.75,.95,1.)*pow(max(0.,dot(reflect(-normalize(vec3(.1,.85,.75)),M),V)),190.)*1.6*K; }
    float d=length(wp)*(m>3.5?.35:1.); vec3 ab=exp(-d*vec3(.050,.022,.017)); vec2 ss=vec2((s.x-.5)*S.x/S.y*2.,s.y*2.-1.); col=mix(water(ss),col*mix(vec3(1.),ab*1.5,.6),exp(-d*F)); col+=vec3(.05,.20,.23)*rays(ss)*.8*K;
    o=vec4(pow(col*1.25/(1.+col*.55),vec3(1./2.2)),1.); }`;
  const BV = `#version 300 es
  in vec3 p; void main(){ gl_Position=vec4(p.xy,.9999,1.); }`, BF = `#version 300 es
  ${WATER} uniform vec2 S; out vec4 o; void main(){ vec2 s=vec2((gl_FragCoord.x/S.x-.5)*S.x/S.y*2.,gl_FragCoord.y/S.y*2.-1.); vec3 c=water(s)*(.86+.28*fb(vec3(s*1.6,T*.05)))+vec3(.07,.27,.31)*rays(s)*K; o=vec4(pow(c*1.25/(1.+c*.55),vec3(1./2.2)),1.); }`;
  const prog = (v, f) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } ["p", "n", "t", "r"].forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); return p; };
  const pw = prog(VS, FS), pb = prog(BV, BF), U = (p, n) => gl.getUniformLocation(p, n);
  const buf = (d, i, dyn) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); return b; };
  const va = gl.createVertexArray(); gl.bindVertexArray(va); const bp = buf(Pb, 0, 1), bn = buf(Nb, 1, 1); buf(new Float32Array(tex), 2); buf(P0, 3); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
  const vb = gl.createVertexArray(); gl.bindVertexArray(vb); buf(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 0);
  return (t, s) => {
    for (let i = 0; i < nV; i++) { const q = bend([P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]], part[i], s.ph); Pb[i * 3] = q[0]; Pb[i * 3 + 1] = q[1]; Pb[i * 3 + 2] = q[2]; }
    Nb.fill(0); // smooth normals from the bent triangles
    for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3, x1 = Pb[b] - Pb[a], y1 = Pb[b + 1] - Pb[a + 1], z1 = Pb[b + 2] - Pb[a + 2], x2 = Pb[d] - Pb[a], y2 = Pb[d + 1] - Pb[a + 1], z2 = Pb[d + 2] - Pb[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; for (const k of [a, b, d]) { Nb[k] += x; Nb[k + 1] += y; Nb[k + 2] += z; } }
    gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.bufferSubData(gl.ARRAY_BUFFER, 0, Pb); gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferSubData(gl.ARRAY_BUFFER, 0, Nb);
    const cy = Math.cos(s.cyaw ?? 0), sy = Math.sin(s.cyaw ?? 0), cp = Math.cos(s.cpitch ?? 0), sp = Math.sin(s.cpitch ?? 0), cam3 = ([x, y, z]) => { [x, z] = [x * cy + z * sy, -x * sy + z * cy]; [y, z] = [y * cp - z * sp, y * sp + z * cp]; return [x, y, z]; };
    const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => cam3(rot(e, s.yaw, s.pitch ?? 0, s.roll ?? 0))), o = cam3([s.x, s.y, s.z]), M = [...ax[0], 0, ...ax[1], 0, ...ax[2], 0, ...o, 1], f = 1 / Math.tan(s.fov / 2), n = 0.3, fr = 200;
    gl.viewport(0, 0, W, H); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    for (const [p, v] of [[pb, vb], [pw, va]]) {
      gl.useProgram(p); gl.bindVertexArray(v); gl.uniform1f(U(p, "T"), t); gl.uniform2f(U(p, "S"), W, H); gl.uniform2f(U(p, "L"), ...(s.light ?? [0.3, 1.3])); gl.uniform1f(U(p, "K"), s.key ?? 1);
      if (p === pb) { gl.disable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); continue; }
      gl.uniform1f(U(p, "F"), s.fog ?? 0.045); gl.uniformMatrix4fv(U(p, "M"), false, M); gl.uniformMatrix3fv(U(p, "R"), false, ax.flat()); gl.uniformMatrix4fv(U(p, "V"), false, [(f * H) / W, 0, 0, 0, 0, f, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, (2 * fr * n) / (n - fr), 0]);
      gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_INT, 0);
    }
    return c;
  };
})();
