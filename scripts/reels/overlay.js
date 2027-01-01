// The words around the board: the question being typed, then small on top; what is being said; the last card.
(() => {
  const cl = (x) => Math.min(1, Math.max(0, x)), ez = (x) => 1 - Math.pow(1 - cl(x), 3), io = (x) => ((x = cl(x)), x * x * (3 - 2 * x)), back = (x) => ((x = cl(x) - 1), 1 + 2.4 * x * x * x + 1.4 * x * x);
  let R, Q, L, K; const $ = (s) => R.querySelector(s);
  window.__reel = ({ q, askLen, hook }) => {
    Q = q; L = askLen; R = document.createElement("div"); R.id = "reel";
    R.innerHTML = `<div class="head"></div><div class="cap"></div><div class="q"><span></span><i></i><b style="visibility:hidden!important;font-weight:800"></b><div class="send"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#1F3A33" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg></div></div>
    <div class="card"><svg viewBox="0 0 100 100"><path class="l" fill="#EEF3EF" d="M12.1 33.6 L40.5 23.35 L32.6 56.1 L59.5 76.65 L30.8 87.1 L6.1 65.8 Z"/><path class="r" fill="#EEF3EF" d="M40.5 23.35 L69.2 12.9 L93.9 34.2 L87.9 66.4 L59.5 76.65 L67.4 43.9 Z"/></svg><div class="n" style="top:470px;font-size:58px">Bayna</div><div class="k" style="top:548px;font-size:30px;color:#F2C94C">Keep asking.</div><div class="s" style="top:610px;font-size:22px;font-weight:500">Coming soon</div></div>`;
    document.body.append(R); $(".head").textContent = q; const H = $(".head"); H.style.cssText += "left:50%;right:auto;width:max-content;transform:translateX(-50%)"; let s = 24; do H.style.fontSize = --s + "px"; while (H.getBoundingClientRect().width > 480 && s > 14);
    if (hook) { K = hook; R.className = "hook"; H.remove(); const S = document.createElement("div"); S.className = "shade"; S.style.background = `linear-gradient(${K.dark}66 0%,${K.dark}a8 30%,${K.dark}a0 62%,${K.dark}00 100%)`; const B = document.createElement("div"); B.className = "big"; B.innerHTML = K.html; const M = document.createElement("div"); M.className = "small"; M.innerHTML = K.html; R.prepend(S, B, M); let z = 90; do B.style.fontSize = --z + "px"; while ([...B.children].some((c) => c.offsetWidth > 456)); K.size = z; K.h = B.offsetHeight; M.style.whiteSpace = "nowrap"; M.style.left = "-200px"; M.style.right = "-200px"; let m = 24; do M.style.fontSize = --m + "px"; while ([...M.children].reduce((a, c) => a + c.offsetWidth + 6, 0) > 500 && m > 14); }
  };
  window.__waiting = () => { const p = window.__plays.at(-1), now = __now(), live = ltTrace.filter((e) => e.ev === "board" && e.live).at(-1)?.t ?? 0; return !!p && now > (p.stop ?? p.t + (atob(p.pcm).length / 48)) + (K ? 60 : 450); };
  const mix = (a, b, k) => "rgb(" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)) + ")";
  // words of the caption in their own color (red, blue)
  const words = (x) => Object.entries(K.color ?? {}).reduce((a, [w, c]) => a.replace(new RegExp(`\\b${w}\\b`, "gi"), (m) => `<span style="color:${c}">${m}</span>`), x.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
  // The opening: the drawing fills the screen, the question is big over it; then the camera steps back to the board and the question goes small on top.
  function hook(t, end) {
    const pa = document.getElementById("paperArea"), W = K.wide ?? 660, z0 = W / 480, back = io((t - K.openAt + 0.1) / 0.95), push = 1 + 0.05 * io(t / K.openAt);
    const z = (z0 * push) ** (1 - back), cx = 240, cy = K.cy ?? 330, x0 = 270 - cx * z0 * push, y0 = (K.top ?? 0) + (cy * z0) * (1 - push);
    pa.style.transform = `translate(${(x0 - 30) * (1 - back)}px,${(y0 - 226) * (1 - back)}px) scale(${z})`; pa.style.borderRadius = 22 * back + "px";
    for (const e of [document.documentElement, document.body]) e.style.setProperty("background", mix(K.dark, "#1F3A33", back), "important");
    const go = io((t - K.openAt + 0.05) / 0.3), B = $(".big"), sm = $(".small"); B.style.transform = `translateY(${-26 * go}px) scale(${1 - 0.25 * go})`; B.style.opacity = 1 - go; sm.style.opacity = cl((t - K.openAt - 0.25) / 0.3); $(".shade").style.opacity = 1 - back;
    B.querySelectorAll("[data-at]").forEach((e) => { const u = (t - +e.dataset.at) / 0.38; e.style.transform = `scale(${1 + 0.05 * Math.sin(cl(u) * Math.PI)})`; });
    pa.style.boxShadow = `0 0 0 3px rgba(238,243,239,${0.13 * back}),0 18px 50px rgba(0,0,0,${0.5 * back})`; document.getElementById("stage").style.opacity = cl((back - 0.35) / 0.4); if (K.fade) pa.style.maskImage = back >= 1 ? "" : `linear-gradient(#000 ${K.fade}%,rgba(0,0,0,${back}) 100%)`;
    // camera inside the board: [seconds after the sentence starts, x, y, zoom] in board units
    const said = ltTrace.filter((e) => e.ev === "item").map((e) => ({ t: Math.max(e.t, window.__goAt ?? 1e12) })), i = said.length - 1, now = __now(); let v = K.pre ? K.pre[0].slice(1, 4) : [300, 400, 1]; if (K.pre) for (const [at, x, y, zz, d = 0.9] of [...K.pre.slice(1), [K.openAt - 0.1, 300, 400, 1]]) { const k = io((t - at) / d); v = v.map((a, j) => a + ([x, y, zz][j] - a) * k); }
    for (let n = 1; n <= i; n++) for (const [dt, x, y, zz, d = 0.55] of K.cam?.[n] ?? []) { const k = io((now - said[n].t - dt * 1000) / (d * 1000)); v = v.map((a, j) => a + ([x, y, zz][j] - a) * k); }
    const f = v[2], lim = (a, m) => Math.min(0, Math.max(m - m * f, a)), X = lim(240 - f * 0.8 * v[0], 480), Y = lim(320 - f * 0.8 * v[1], 640);
    for (const e of pa.querySelectorAll(".paper,#stage")) { e.style.setProperty("translate", `${X}px ${Y}px`); e.style.setProperty("scale", f); }
    const c = $(".cap"), text = t < K.openAt - 0.03 ? "" : t < K.H - 0.02 ? K.opening : document.getElementById("subtitle").textContent || (end == null ? K.last ?? "" : K.last); if (text !== K.last || !c.innerHTML) c.innerHTML = `<div>${words(text)}</div>`; K.last = text; c.style.opacity = cl((t - K.openAt - 0.05) / 0.2); c.style.fontSize = (text.length > 95 ? 20 : text.length > 62 ? 24 : 28) + "px";
  }
  window.__ov = (t, send, end) => {
    if (K) hook(t, end); else {
    const box = $(".q"), n = Math.ceil(cl((t + 0.12) / (L + 0.25)) * Q.length); $(".q span").textContent = Q.slice(0, n); $(".q b").textContent = Q.slice(n);
    $(".q i").style.opacity = n < Q.length || Math.floor(t / 0.25) % 2 === 0 ? 1 : 0;
    const go = io((t - send) / 0.55), h = box.offsetHeight, s = (0.9 + 0.1 * back((t + 0.2) / 0.45)) * (1 - 0.55 * go), y = (430 - h / 2) * (1 - go) + 70 * go; box.style.transform = `translate(${270 - 220 * s}px,${y}px) scale(${s})`; box.style.opacity = 1 - cl((go - 0.55) / 0.4);
    $(".send").style.transform = `scale(${(n >= Q.length ? 1 : 0.86) * (1 - 0.18 * Math.sin(cl((t - send + 0.22) / 0.22) * Math.PI))})`; $(".send").style.filter = n >= Q.length ? "" : "saturate(.35) brightness(1.05)";
    $(".head").style.opacity = cl((go - 0.6) / 0.4);
    const pa = document.getElementById("paperArea"), k = ez((t - send - 0.1) / 0.6); pa.style.transform = `translateY(${(1 - k) * 800}px)`;
    $(".cap").textContent = document.getElementById("subtitle").textContent || (end == null ? "" : $(".cap").textContent); const capLen = $(".cap").textContent.length; $(".cap").style.fontSize = (capLen > 95 ? 17 : capLen > 72 ? 20 : 23) + "px";
    }
    const c = end == null ? 0 : io((t - end) / 0.4), u = end == null ? 0 : t - end; $(".card").style.opacity = c; const m = 26 * (1 - back((u - 0.15) / 0.6));
    $(".l").setAttribute("transform", `translate(${-m} ${m * 0.4})`); $(".r").setAttribute("transform", `translate(${m} ${-m * 0.4})`);
    for (const [q, a] of [[".n", 0.55], [".k", 0.85], [".s", 1.15]]) { const x = ez((u - a) / 0.4); $(q).style.opacity = x; $(q).style.transform = `translateY(${(1 - x) * 16}px)`; }
  };
})();
