/* Live Tutor drawing library: inlined (as one line) into every paper after the board library, so it
   adds functions to window.LT. Everything is plain SVG with ids, in board pixels (LT.board: the paper's board size) or the
   SVG's own units, so the tutor can restyle it, animate it and point at it. Only block comments and
   explicit semicolons in this file: it is joined into one line so error line numbers match the paper. */
(function () {
  var NS = "http://www.w3.org/2000/svg";
  var LT = window.LT = window.LT || {};
  var labels = [];
  /* The board this paper was written for (set by the app before the page's code; the frame has that size). */
  var B = window.LT_BOARD || { w: innerWidth || 1000, h: innerHeight || 600 };
  LT.board = { w: B.w, h: B.h, upright: B.h > B.w };

  function $(t) { return typeof t === "string" ? document.querySelector(t) : t; }
  function mk(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function fmt(v) {
    var r = +(+v).toFixed(10);
    var s = String(Math.abs(r) < 1e-12 ? 0 : r);
    return s.charAt(0) === "-" ? "−" + s.slice(1) : s;
  }
  function niceStep(range, n) {
    var raw = range / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }
  function piText(k) {
    /* k = multiple of pi/2 */
    var num = k, den = 2;
    if (num % 2 === 0) { num = num / 2; den = 1; }
    if (num === 0) return "0";
    var sign = num < 0 ? "−" : "", a = Math.abs(num);
    return sign + (a === 1 ? "" : a) + "π" + (den === 2 ? "/2" : "");
  }
  /* What to draw in: svg shapes put straight into an HTML element (a <div id="drawing">) never show, and
     nothing says so. Its svg is used instead, or one that fills it is made. */
  function drawIn(t) {
    var e = $(t);
    if (!(e instanceof HTMLElement)) return e;
    for (var i = 0; i < e.children.length; i++) if (e.children[i].tagName.toLowerCase() === "svg") return e.children[i];
    var r = e.getBoundingClientRect(), v = mk("svg", null, e);
    v.style.cssText = "display:block;overflow:visible;width:" + (r.width < 20 ? LT.board.w + "px" : "100%") + ";height:" + (r.height < 20 ? Math.max(200, LT.board.h - r.top - 20) + "px" : "100%");
    return v;
  }
  /* the svg (root of the drawing) for an element or selector */
  function svgOf(t) {
    var e = drawIn(t);
    if (!e) throw new Error("LT: nothing matches " + t);
    if (e.tagName && e.tagName.toLowerCase() === "svg") return e;
    return e.ownerSVGElement || e;
  }
  /* the size of an svg in its own units */
  function svgSize(svg) {
    var vb = svg.viewBox && svg.viewBox.baseVal;
    if (vb && vb.width) return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
    var r = svg.getBoundingClientRect();
    return { x: 0, y: 0, w: +svg.getAttribute("width") || r.width || LT.board.w, h: +svg.getAttribute("height") || r.height || LT.board.h };
  }
  /* matrix from an element's own units to its svg's units */
  function toSvg(el, svg) {
    try { return svg.getScreenCTM().inverse().multiply(el.getScreenCTM()); } catch (e) { return null; }
  }
  function boxIn(el, svg) {
    var b;
    try { b = el.getBBox(); } catch (e) { return null; }
    var m = toSvg(el, svg);
    if (!m) return { x: b.x, y: b.y, w: b.width, h: b.height };
    var xs = [], ys = [];
    [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].forEach(function (p) {
      xs.push(m.a * p[0] + m.c * p[1] + m.e); ys.push(m.b * p[0] + m.d * p[1] + m.f);
    });
    var x = Math.min.apply(0, xs), y = Math.min.apply(0, ys);
    return { x: x, y: y, w: Math.max.apply(0, xs) - x, h: Math.max.apply(0, ys) - y };
  }
  /* ---------- the colour behind a drawing, so that halos, grids and names fit dark pages too ---------- */
  function rgb(c) { var m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\/\s]+([\d.]+))?/.exec(c || ""); return m && (m[4] == null || +m[4] > 0.5) ? [+m[1], +m[2], +m[3]] : null; }
  function mean(list) { return list.length ? [0, 1, 2].map(function (i) { return list.reduce(function (n, c) { return n + c[i]; }, 0) / list.length; }) : null; }
  function lum(c) { var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function css(c) { return "rgb(" + c.map(Math.round).join(",") + ")"; }
  /* the colour an svg shape is filled with; the middle of a gradient; none for a glow that fades out: there, what is behind it counts */
  function fillOf(e) {
    var f = getComputedStyle(e).fill, m = /url\(["']?#([^"')]+)/.exec(f), g = m && document.getElementById(m[1]);
    if (!g) return rgb(f);
    var stops = [].map.call(g.querySelectorAll("stop"), function (x) { var s = getComputedStyle(x); return +s.stopOpacity < 0.5 ? null : rgb(s.stopColor); });
    return stops.indexOf(null) < 0 ? mean(stops) : null;
  }
  function backOf(e) {
    var cs = getComputedStyle(e), c = rgb(cs.backgroundColor);
    return cs.backgroundImage !== "none" ? mean((cs.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(rgb).filter(Boolean)) || c : c;
  }
  /* The background of a drawing: a shape of its own that covers it, else the first element around it with a colour. */
  function behind(svg) {
    if (svg._ltBack && svg._ltBack.n === svg.childElementCount) return svg._ltBack.c;
    var size = svgSize(svg), list = svg.querySelectorAll("rect,path,circle"), out = null;
    for (var i = 0; i < Math.min(12, list.length) && !out; i++) {
      if (list[i].closest("defs,clipPath,mask,pattern,marker")) continue;
      var b = boxIn(list[i], svg);
      if (b && b.w * b.h > 0.7 * size.w * size.h) out = fillOf(list[i]);
    }
    for (var e = svg; e && !out; e = e.parentElement) out = backOf(e);
    svg._ltBack = { n: svg.childElementCount, c: out || [255, 255, 255] };
    return svg._ltBack.c;
  }
  /* The colour right behind a point of the drawing: the last filled shape drawn there, else the background. */
  function under(svg, x, y, not) {
    var list = svg.querySelectorAll("rect,path,circle,ellipse,polygon"), p = svg.createSVGPoint(), out = null, e;
    if (!isFinite(x) || !isFinite(y)) return behind(svg); /* a broken number must not stop the page's script */
    p.x = x; p.y = y;
    for (var i = Math.min(list.length, 500) - 1; i >= 0 && !out; i--) {
      e = list[i];
      if (e === not || !e.isPointInFill || e.closest("defs,clipPath,mask,pattern,marker,symbol")) continue;
      var b = boxIn(e, svg), m;
      if (!b || x < b.x || y < b.y || x > b.x + b.w || y > b.y + b.h || !(m = toSvg(e, svg))) continue;
      var cs = getComputedStyle(e);
      if (cs.fill === "none" || cs.visibility === "hidden" || cs.display === "none" || +cs.opacity * +cs.fillOpacity < 0.5) continue;
      try { if (e.isPointInFill(p.matrixTransform(m.inverse()))) out = fillOf(e); } catch (_) { }
    }
    for (e = svg; e && !out; e = e.parentElement) out = backOf(e);
    return out || [255, 255, 255];
  }
  function dark(svg) { return lum(behind(svg)) < 0.2; }
  /* A text colour that can be read on the page: moved toward white or black until it stands out. */
  function readable(svg, color, min, back) {
    back = back || behind(svg);
    var probe = mk("rect", { fill: color }, svg), c = rgb(getComputedStyle(probe).fill), to = lum(back) < 0.2 ? 255 : 0;
    probe.remove();
    if (!c || contrast(c, back) >= (min || 3)) return color;
    for (var k = 0.15; k < 1; k += 0.15) { var d = c.map(function (v) { return v + (to - v) * k; }); if (contrast(d, back) >= (min || 3)) return css(d); }
    return to ? "#ffffff" : "#111827";
  }
  function styleOf(o, d) {
    o = o || {};
    return {
      stroke: o.color || o.stroke || d.stroke, "stroke-width": o.width || d.width, fill: o.fill || d.fill || "none",
      "stroke-dasharray": o.dash || null, opacity: o.opacity, "stroke-linecap": "round", "stroke-linejoin": "round"
    };
  }
  function textEl(parent, x, y, str, o) {
    o = o || {};
    var own = parent.ownerSVGElement || parent, root = own.ownerSVGElement || own;
    var t = mk("text", {
      x: x, y: y, id: o.id, fill: o.onShape ? o.color || "#1d3557" : readable(root, o.color || (dark(root) ? "#e8eef8" : "#1d3557")), "font-size": o.size || 20, "font-weight": o.weight || null,
      "font-family": o.font || "system-ui, -apple-system, Segoe UI, sans-serif", "text-anchor": o.anchor || "middle",
      "dominant-baseline": o.baseline || "central"
    }, parent);
    t.textContent = str;
    t.setAttribute("data-lt", "");
    return t;
  }
  function arrowHead(svg, color) {
    var id = "lt-head-" + String(color).replace(/[^a-z0-9]/gi, "");
    if (!svg.querySelector("#" + id)) {
      var defs = svg.querySelector("defs") || mk("defs", {}, svg);
      var m = mk("marker", { id: id, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse", markerUnits: "strokeWidth" }, defs);
      mk("path", { d: "M0,0 L10,5 L0,10 z", fill: color }, m);
    }
    return "url(#" + id + ")";
  }

  /* ---------- layout ---------- */
  /* Boxes on the board that don't overlap: title on top, then the drawing, and the panel beside it
     (right) on a wide board or under it on an upright board. panel is its width, or its height when upright. */
  LT.layout = function (o) {
    o = o || {};
    var W = LT.board.w, H = LT.board.h, up = LT.board.upright;
    var m = o.margin == null ? 20 : o.margin, gap = o.gap == null ? 20 : o.gap;
    var th = o.title === false ? 0 : (o.title || 56), pw = o.panel === false ? 0 : (o.panel || (up ? Math.round(H * 0.3) : 320));
    var top = m + (th ? th + gap / 2 : 0), h = H - top - m;
    var out = { title: th ? { x: m, y: m, w: W - 2 * m, h: th } : null };
    if (up) {
      out.panel = pw ? { x: m, y: H - m - pw, w: W - 2 * m, h: pw } : null;
      out.drawing = { x: m, y: top, w: W - 2 * m, h: h - (pw ? pw + gap : 0) };
    } else {
      out.panel = pw ? { x: W - m - pw, y: top, w: pw, h: h } : null;
      out.drawing = { x: m, y: top, w: W - 2 * m - (pw ? pw + gap : 0), h: h };
    }
    return out;
  };
  /* An <svg> placed on a box of the board; its own units are board pixels from the box's corner. */
  LT.svg = function (box, o) {
    o = o || {};
    /* an element instead of a box: the drawing fills it */
    var host = typeof box === "string" || (box && box.nodeType) ? svgOf(box) : null;
    if (host) {
      if (o.id && host.id && host.id !== o.id) return mk("g", { id: o.id }, host);
      if (o.id) host.id = o.id;
      return host;
    }
    var parent = $(o.parent) || document.body;
    var s = mk("svg", { id: o.id, width: box.w, height: box.h, viewBox: "0 0 " + box.w + " " + box.h, style: "position:absolute;left:" + box.x + "px;top:" + box.y + "px;overflow:visible" }, null);
    parent.appendChild(s);
    return s;
  };

  /* ---------- graphs ---------- */
  /* Axes in an svg (or a box of it). x, y: [min, max]. Ticks and their labels come from the same
     scales as everything drawn with the returned object, so they always match. */
  LT.axes = function (target, o) {
    o = o || {};
    var svg = svgOf(target), size = svgSize(svg);
    var box = o.box || { x: size.x + 50, y: size.y + 20, w: size.w - 70, h: size.h - 60 };
    var X = o.x || [-5, 5], Y = o.y || [-5, 5];
    var g = mk("g", { id: o.id || "axes", "font-family": "system-ui, sans-serif" }, drawIn(target));
    var sx = function (x) { return box.x + (x - X[0]) / (X[1] - X[0]) * box.w; };
    var sy = function (y) { return box.y + box.h - (y - Y[0]) / (Y[1] - Y[0]) * box.h; };
    var ix = function (px) { return X[0] + (px - box.x) / box.w * (X[1] - X[0]); };
    var night = dark(svg), color = o.color ? readable(svg, o.color, 2.5) : night ? "#b8c4d6" : "#475569", fs = o.fontSize || 16, gridColor = o.gridColor || (night ? "rgba(255,255,255,.12)" : "rgba(71,85,105,.16)");
    var ax0 = Y[0] <= 0 && Y[1] >= 0 ? sy(0) : sy(Y[0]); /* where the x axis runs */
    var ay0 = X[0] <= 0 && X[1] >= 0 ? sx(0) : sx(X[0]);
    function ticks(range, px, step, pi) {
      var out = [];
      if (pi) { var k0 = Math.ceil(range[0] / (Math.PI / 2) - 1e-9), k1 = Math.floor(range[1] / (Math.PI / 2) + 1e-9); for (var k = k0; k <= k1; k++) out.push({ v: k * Math.PI / 2, t: piText(k) }); return out; }
      var s = step || niceStep(range[1] - range[0], px / 70);
      for (var v = Math.ceil(range[0] / s - 1e-9) * s; v <= range[1] + 1e-9; v += s) out.push({ v: +v.toFixed(10), t: o.format ? o.format(v) : fmt(v) });
      return out;
    }
    var gx = mk("g", { id: (o.id || "axes") + "-grid" }, g);
    var xt = ticks(X, box.w, o.xstep, o.pi), yt = ticks(Y, box.h, o.ystep, false);
    if (o.grid !== false) {
      xt.forEach(function (t) { mk("line", { x1: sx(t.v), y1: box.y, x2: sx(t.v), y2: box.y + box.h, stroke: gridColor, "stroke-width": 1, "data-lt-bg": "" }, gx); });
      yt.forEach(function (t) { mk("line", { x1: box.x, y1: sy(t.v), x2: box.x + box.w, y2: sy(t.v), stroke: gridColor, "stroke-width": 1, "data-lt-bg": "" }, gx); });
    }
    var head = arrowHead(svg, color);
    mk("line", { id: (o.id || "axes") === "axes" ? "x-axis" : o.id + "-x", x1: box.x, y1: ax0, x2: box.x + box.w + 12, y2: ax0, stroke: color, "stroke-width": 2, "marker-end": head }, g);
    mk("line", { id: (o.id || "axes") === "axes" ? "y-axis" : o.id + "-y", x1: ay0, y1: box.y + box.h, x2: ay0, y2: box.y - 12, stroke: color, "stroke-width": 2, "marker-end": head }, g);
    var tl = mk("g", { id: (o.id || "axes") + "-ticks", fill: color, "font-size": fs, stroke: o.background || css(under(svg, box.x - 12, box.y + box.h / 2)), "stroke-width": 4, "paint-order": "stroke" }, g);
    xt.forEach(function (t) {
      mk("line", { x1: sx(t.v), y1: ax0 - 4, x2: sx(t.v), y2: ax0 + 4, stroke: color, "stroke-width": 1.5 }, tl);
      if (Math.abs(sx(t.v) - ay0) > 2) textEl(tl, sx(t.v), ax0 + fs, t.t, { size: fs, color: color });
    });
    yt.forEach(function (t) {
      mk("line", { x1: ay0 - 4, y1: sy(t.v), x2: ay0 + 4, y2: sy(t.v), stroke: color, "stroke-width": 1.5 }, tl);
      if (Math.abs(sy(t.v) - ax0) > 2) textEl(tl, ay0 - 8, sy(t.v), t.t, { size: fs, color: color, anchor: "end" });
    });
    if (Math.abs(ay0 - sx(0)) < 1 && Math.abs(ax0 - sy(0)) < 1) textEl(tl, ay0 - 8, ax0 + fs, "0", { size: fs, color: color, anchor: "end" });
    if (o.xlabel) textEl(g, box.x + box.w + 18, ax0 - 14, o.xlabel, { size: fs + 2, color: color, anchor: "end", id: (o.id || "axes") + "-xlabel" });
    if (o.ylabel) textEl(g, ay0 + 10, box.y - 6, o.ylabel, { size: fs + 2, color: color, anchor: "start", id: (o.id || "axes") + "-ylabel" });

    var api = { el: g, svg: svg, sx: sx, sy: sy, box: box, x: X, y: Y };
    /* f(x) as a smooth path; breaks where f is undefined or jumps off the graph */
    api.plot = function (f, p) {
      p = p || {};
      var n = p.samples || 400, from = p.from == null ? X[0] : p.from, to = p.to == null ? X[1] : p.to, d = "", pen = false, lastY = null;
      for (var i = 0; i <= n; i++) {
        var x = from + (to - from) * i / n, y = f(x);
        var ok = isFinite(y) && y >= Y[0] - (Y[1] - Y[0]) && y <= Y[1] + (Y[1] - Y[0]);
        if (ok && lastY != null && Math.abs(sy(y) - sy(lastY)) > box.h * 0.9) pen = false; /* a jump (asymptote) */
        if (ok) { d += (pen ? "L" : "M") + sx(x).toFixed(2) + "," + sy(Math.max(Y[0] - 1e3, Math.min(Y[1] + 1e3, y))).toFixed(2); pen = true; lastY = y; } else { pen = false; lastY = null; }
      }
      return mk("path", Object.assign(styleOf(p, { stroke: "#e63946", width: 3 }), { id: p.id, d: d, "clip-path": clip() }), p.parent ? $(p.parent) : g);
    };
    api.point = function (x, y, p) {
      p = p || {};
      var c = mk("circle", { id: p.id, cx: sx(x), cy: sy(y), r: p.r || 6, fill: p.color || "#1d3557", stroke: "#fff", "stroke-width": 2 }, p.parent ? $(p.parent) : g);
      if (p.label) LT.label(c, p.label, { color: p.labelColor || p.color, id: p.id ? p.id + "-label" : null });
      return c;
    };
    function ticksOnTop() { if (tl.parentNode) tl.parentNode.appendChild(tl); }
    function clip() { ticksOnTop();
      var clipId = (o.id || "axes") + "-clip";
      if (!svg.querySelector("#" + clipId)) { var defs = svg.querySelector("defs") || mk("defs", {}, svg); var cp = mk("clipPath", { id: clipId }, defs); mk("rect", { x: box.x, y: box.y - 2, width: box.w, height: box.h + 4 }, cp); }
      return "url(#" + clipId + ")";
    }
    api.line = function (x1, y1, x2, y2, p) {
      p = p || {};
      return mk("line", Object.assign(styleOf(p, { stroke: "#1d3557", width: 2 }), { id: p.id, x1: sx(x1), y1: sy(y1), x2: sx(x2), y2: sy(y2), "clip-path": clip() }), p.parent ? $(p.parent) : g);
    };
    /* area between f and g (default the x axis) from a to b */
    api.area = function (f, a, b, p) {
      p = p || {};
      var g2 = p.g || function () { return 0; }, n = 200, d = "";
      for (var i = 0; i <= n; i++) { var x = a + (b - a) * i / n; d += (i ? "L" : "M") + sx(x).toFixed(2) + "," + sy(f(x)).toFixed(2); }
      for (var j = n; j >= 0; j--) { var x2 = a + (b - a) * j / n; d += "L" + sx(x2).toFixed(2) + "," + sy(g2(x2)).toFixed(2); }
      return mk("path", { id: p.id, d: d + "Z", fill: p.color || "rgba(69,123,157,.25)", stroke: "none" }, p.parent ? $(p.parent) : g);
    };
    /* the tangent to f at x0 (slope from a central difference). Its length is measured on the screen, so a steep one is
       as long as a flat one and leaves the curve; len: its length in x units when flat. */
    api.tangent = function (f, x0, p) {
      p = p || {};
      var h = 1e-5 * (X[1] - X[0]), m = (f(x0 + h) - f(x0 - h)) / (2 * h), y0 = f(x0);
      var kx = Math.abs(sx(1) - sx(0)), ky = Math.abs(sy(1) - sy(0)), px = p.len ? p.len * kx : 0.6 * Math.min(box.w, box.h);
      var dx = px / 2 / Math.sqrt(kx * kx + m * m * ky * ky);
      var l = api.line(x0 - dx, y0 - m * dx, x0 + dx, y0 + m * dx, Object.assign({ color: "#2a9d8f", width: 2.5 }, p));
      l.dataset.slope = m;
      return l;
    };
    /* a dashed asymptote: {x: 2} (vertical) or {y: 0} (horizontal) */
    api.asymptote = function (where, p) {
      p = Object.assign({ color: "#94a3b8", width: 2, dash: "8 6" }, p || {});
      return where.x != null ? api.line(where.x, Y[0], where.x, Y[1], p) : api.line(X[0], where.y, X[1], where.y, p);
    };
    api.text = function (x, y, str, p) { return textEl(p && p.parent ? $(p.parent) : g, sx(x), sy(y), str, p); };
    api.invert = ix;
    return api;
  };

  /* ---------- geometry ---------- */
  /* A triangle from 3 points [x, y] in svg units. Side i goes from vertex i to vertex i+1. */
  LT.triangle = function (target, pts, o) {
    o = o || {};
    var svg = svgOf(target), base = o.id || "tri";
    var g = mk("g", { id: base }, drawIn(target));
    mk("polygon", Object.assign(styleOf(o, { stroke: "#1d3557", width: 3, fill: o.fill || "rgba(69,123,157,.12)" }), { id: base + "-shape", points: pts.map(function (p) { return p.join(","); }).join(" ") }), g);
    var cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    var api = { el: g, points: pts };
    function side(i) { return [pts[i], pts[(i + 1) % 3]]; }
    /* unit normal of side i pointing away from the triangle */
    function outward(i) {
      var s = side(i), dx = s[1][0] - s[0][0], dy = s[1][1] - s[0][1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
      var mx = (s[0][0] + s[1][0]) / 2, my = (s[0][1] + s[1][1]) / 2;
      if ((mx + nx - cx) * (mx - cx) + (my + ny - cy) * (my - cy) < 0 || (nx * (mx - cx) + ny * (my - cy)) < 0) { nx = -nx; ny = -ny; }
      return [nx, ny, L];
    }
    if (o.names) o.names.forEach(function (n, i) {
      var dx = pts[i][0] - cx, dy = pts[i][1] - cy, L = Math.hypot(dx, dy) || 1;
      textEl(g, pts[i][0] + dx / L * 22, pts[i][1] + dy / L * 22, n, { id: base + "-" + n, size: 22, weight: 700, color: o.color });
    });
    /* the square built outward on side i (Pythagoras) */
    api.square = function (i, p) {
      p = p || {};
      var s = side(i), n = outward(i), L = n[2];
      var q = [s[0], s[1], [s[1][0] + n[0] * L, s[1][1] + n[1] * L], [s[0][0] + n[0] * L, s[0][1] + n[1] * L]];
      var sq = mk("polygon", Object.assign(styleOf(p, { stroke: p.color || "#457b9d", width: 2, fill: p.fill || "rgba(69,123,157,.18)" }), { id: p.id || base + "-sq" + i, points: q.map(function (v) { return v.join(","); }).join(" ") }), g);
      if (p.label) textEl(g, (q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, p.label, { size: p.size || 22, weight: 700, color: p.labelColor || p.color, id: (p.id || base + "-sq" + i) + "-label" });
      return sq;
    };
    /* a label just outside the middle of side i */
    api.sideLabel = function (i, text, p) {
      p = p || {};
      var s = side(i), n = outward(i), off = p.offset || 20;
      return textEl(g, (s[0][0] + s[1][0]) / 2 + n[0] * off, (s[0][1] + s[1][1]) / 2 + n[1] * off, text, Object.assign({ size: 22, weight: 700, id: p.id || base + "-side" + i }, p));
    };
    /* the angle at vertex i: an arc, or a small square for a right angle */
    api.angle = function (i, p) {
      p = p || {};
      var v = pts[i], a = pts[(i + 1) % 3], b = pts[(i + 2) % 3], r = p.r || 26;
      var ua = [(a[0] - v[0]) / Math.hypot(a[0] - v[0], a[1] - v[1]), (a[1] - v[1]) / Math.hypot(a[0] - v[0], a[1] - v[1])];
      var ub = [(b[0] - v[0]) / Math.hypot(b[0] - v[0], b[1] - v[1]), (b[1] - v[1]) / Math.hypot(b[0] - v[0], b[1] - v[1])];
      var dot = ua[0] * ub[0] + ua[1] * ub[1], right = p.right != null ? p.right : Math.abs(dot) < 0.02, el;
      if (right) {
        var s2 = r * 0.6;
        el = mk("path", { id: p.id || base + "-angle" + i, d: "M" + (v[0] + ua[0] * s2) + "," + (v[1] + ua[1] * s2) + "L" + (v[0] + (ua[0] + ub[0]) * s2) + "," + (v[1] + (ua[1] + ub[1]) * s2) + "L" + (v[0] + ub[0] * s2) + "," + (v[1] + ub[1] * s2), fill: "none", stroke: p.color || "#1d3557", "stroke-width": 2 }, g);
      } else {
        var cross = ua[0] * ub[1] - ua[1] * ub[0];
        el = mk("path", { id: p.id || base + "-angle" + i, d: "M" + (v[0] + ua[0] * r) + "," + (v[1] + ua[1] * r) + "A" + r + "," + r + " 0 0 " + (cross > 0 ? 1 : 0) + " " + (v[0] + ub[0] * r) + "," + (v[1] + ub[1] * r), fill: "none", stroke: p.color || "#1d3557", "stroke-width": 2 }, g);
      }
      if (p.label) { var bx = ua[0] + ub[0], by = ua[1] + ub[1], bl = Math.hypot(bx, by) || 1; textEl(g, v[0] + bx / bl * (r + 16), v[1] + by / bl * (r + 16), p.label, { size: p.size || 18, color: p.color, id: (p.id || base + "-angle" + i) + "-label" }); }
      return el;
    };
    api.vertex = function (i) { return pts[i]; };
    return api;
  };

  /* ---------- A timeline, made of HTML, inside a div of the page ---------- */
  function div(cls, parent, id) { var d = document.createElement("div"); d.className = cls; if (id) d.id = id; if (parent) parent.appendChild(d); return d; }
  /* HTML put in an svg stays invisible: an empty <svg id="drawing"> becomes a div with the same id, classes and
     size; one that already has a drawing gets a foreignObject over it. */
  function htmlIn(t) {
    var e = $(t), svg = e && e.namespaceURI === "http://www.w3.org/2000/svg", r, d;
    if (!svg) return e;
    if (e.tagName.toLowerCase() !== "svg" || e.children.length || e.ownerSVGElement) return mk("foreignObject", { x: 0, y: 0, width: "100%", height: "100%" }, e);
    r = e.getBoundingClientRect(); d = document.createElement("div");
    d.id = e.id; d.className = e.getAttribute("class") || ""; d.style.cssText = e.style.cssText;
    e.parentNode.replaceChild(d, e);
    if (Math.abs(d.getBoundingClientRect().width - r.width) > 2) d.style.width = r.width + "px";
    if (Math.abs(d.getBoundingClientRect().height - r.height) > 2) d.style.height = r.height + "px";
    return d;
  }
  /* Events in order along a line: [{when, title, text, id, color}]. Across a wide board (cards above and
     below the line), down an upright one. All places are kept from the start; show: n shows only the
     first n, and tl.show(n) shows more in a later stage. Ids: id-1, id-2, ... */
  LT.timeline = function (target, events, o) {
    o = o || {};
    var base = o.id || "timeline", n = events.length, host = htmlIn(target), up = o.dir ? o.dir === "down" : LT.board.upright || (host.getBoundingClientRect().width || LT.board.w) / (n + 1) < 75;
    var el = div("lt-timeline" + (up ? " lt-down" : ""), host, base), cols = ["#b8442f", "#2b6cb0", "#2f855a", "#8a5a00", "#6b46c1", "#0f766e"];
    if (!up) el.style.gridTemplateColumns = "repeat(" + (n + 1) + ",minmax(0,1fr))";
    div("lt-line", el, base + "-line");
    var items = events.map(function (e, i) {
      var c = div("lt-event" + (i % 2 ? " lt-below-line" : ""), el, e.id || base + "-" + (i + 1)), color = e.color || cols[i % cols.length];
      c.style.setProperty("--c", color);
      if (up) c.style.gridRow = i + 1; else c.style.gridColumn = i + 1 + " / span 2";
      var card = div("lt-event-card", c);
      [["when", "lt-when"], ["title", "lt-what"], ["text", "lt-more"]].forEach(function (f) { if (e[f[0]] != null && e[f[0]] !== "") div(f[1], card).textContent = e[f[0]]; });
      div("lt-dot", c);
      return c;
    });
    var api = { el: el, show: function (k) { items.forEach(function (c, i) { c.style.visibility = i < k ? "" : "hidden"; }); return api; } };
    sizeTimeline(el);
    return api.show(o.show == null ? n : o.show);
  };
  /* The text as big as the room allows, up to 24 px (26 on an upright board, which is shown smaller): every card (the
     ones not shown yet too) stays on its side of the line and no word is wider than its card. Done again by _repair,
     when the whole page is there. */
  function sizeTimeline(el) {
    el.style.removeProperty("font-size");
    var size = parseFloat(getComputedStyle(el).fontSize) || 18, H = el.clientHeight, down = el.classList.contains("lt-down"), cards = [].slice.call(el.querySelectorAll(".lt-event-card"));
    if (!H || !cards.length) return;
    var fits = function (s) {
      el.style.fontSize = s + "px";
      return el.clientHeight <= H + 1 && cards.every(function (c) { return c.offsetHeight + (down ? 12 : 20) <= (down ? c.parentNode.clientHeight : H / 2 - 14) && c.scrollWidth <= c.clientWidth + 1; });
    };
    var s = size, most = LT.board.upright ? 26 : 24;
    while (s < most && fits(s + 1)) s++;
    if (s > size) el.style.fontSize = s + "px"; else el.style.removeProperty("font-size");
  }

  /* An arrow from [x1, y1] to [x2, y2] (svg units); bend curves it (+/- pixels). */
  LT.arrow = function (target, from, to, o) {
    o = o || {};
    var svg = svgOf(target), color = o.color || "#1d3557", d;
    if (o.bend) {
      var mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2, dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy) || 1;
      d = "M" + from + "Q" + (mx - dy / L * o.bend) + "," + (my + dx / L * o.bend) + " " + to;
    } else d = "M" + from + "L" + to;
    var p = mk("path", Object.assign(styleOf(o, { stroke: color, width: 3 }), { id: o.id, d: d, "marker-end": arrowHead(svg, color), "marker-start": o.both ? arrowHead(svg, color) : null }), drawIn(target));
    if (o.label) LT.label(p, o.label, { color: color, id: o.id ? o.id + "-label" : null });
    return p;
  };
  LT.vector = LT.arrow;
  LT.circle = function (target, cx, cy, r, o) {
    o = o || {};
    var c = mk("circle", Object.assign(styleOf(o, { stroke: "#1d3557", width: 2.5 }), { id: o.id, cx: cx, cy: cy, r: r }), drawIn(target));
    if (o.label) LT.label(c, o.label, { color: o.color, id: o.id ? o.id + "-label" : null });
    return c;
  };

  /* ---------- diagrams ---------- */
  /* A rounded box with centred, wrapped text. */
  LT.box = function (target, x, y, w, h, text, o) {
    o = o || {};
    var g = mk("g", { id: o.id }, drawIn(target));
    mk("rect", { id: o.id ? o.id + "-box" : null, x: x, y: y, width: w, height: h, rx: o.r == null ? 12 : o.r, fill: o.fill || "#eef4fb", stroke: o.color || "#457b9d", "stroke-width": o.width || 2 }, g);
    var size = o.size || 18, words = String(text || "").split(/\s+/), lines = [], line = "";
    var maxChars = Math.max(4, Math.floor((w - 16) / (size * 0.55)));
    words.forEach(function (wd) { if ((line + " " + wd).trim().length > maxChars && line) { lines.push(line); line = wd; } else line = (line + " " + wd).trim(); });
    if (line) lines.push(line);
    var lh = size * 1.25, y0 = y + h / 2 - (lines.length - 1) * lh / 2;
    var ts = lines.map(function (l, i) { return textEl(g, x + w / 2, y0 + i * lh, l, { size: size, color: o.textColor || "#1d3557", weight: o.weight, onShape: true }); });
    /* a long word: shrink the text until every line fits in the box */
    var widest = 0;
    ts.forEach(function (t) { try { widest = Math.max(widest, t.getComputedTextLength()); } catch (e) {} });
    if (widest > w - 14) {
      var k = Math.max(0.5, (w - 14) / widest);
      ts.forEach(function (t, i) { t.setAttribute("font-size", size * k); t.setAttribute("y", y + h / 2 + (i - (ts.length - 1) / 2) * lh * k); });
    }
    return g;
  };
  /* Steps in a row (dir "right") or a column ("down") inside box {x, y, w, h}, joined by arrows.
     Ids: id-1, id-2, ... and id-arrow-1, ... */
  LT.flow = function (target, steps, o) {
    o = o || {};
    var svg = svgOf(target), size = svgSize(svg), box = o.box || { x: 10, y: 10, w: size.w - 20, h: size.h - 20 }, base = o.id || "flow";
    var g = mk("g", { id: base }, drawIn(target)), n = steps.length, gap = o.gap || 40, down = o.dir === "down";
    var bw = down ? box.w : (box.w - gap * (n - 1)) / n, bh = down ? (box.h - gap * (n - 1)) / n : Math.min(box.h, o.height || 90);
    var by = down ? box.y : box.y + (box.h - bh) / 2;
    steps.forEach(function (s, i) {
      var x = down ? box.x : box.x + i * (bw + gap), y = down ? box.y + i * (bh + gap) : by;
      LT.box(g, x, y, bw, bh, s, Object.assign({}, o, { id: base + "-" + (i + 1) }));
      if (i < n - 1) LT.arrow(g, down ? [x + bw / 2, y + bh + 4] : [x + bw + 4, y + bh / 2], down ? [x + bw / 2, y + bh + gap - 6] : [x + bw + gap - 6, y + bh / 2], { id: base + "-arrow-" + (i + 1), color: o.color || "#457b9d", width: 2.5 });
    });
    return g;
  };
  /* A number line from..to in box {x, y, w} with ticks every step; marks: [{v, label, color}] */
  LT.numberLine = function (target, o) {
    o = o || {};
    var svg = svgOf(target), size = svgSize(svg), box = o.box || { x: 30, y: size.h / 2, w: size.w - 60 }, base = o.id || "numberline";
    var from = o.from == null ? -5 : o.from, to = o.to == null ? 5 : o.to, step = o.step || niceStep(to - from, box.w / 60), color = o.color || "#1d3557";
    var g = mk("g", { id: base }, drawIn(target)), sx = function (v) { return box.x + (v - from) / (to - from) * box.w; };
    mk("line", { x1: box.x - 10, y1: box.y, x2: box.x + box.w + 14, y2: box.y, stroke: color, "stroke-width": 2.5, "marker-end": arrowHead(svg, color), "marker-start": arrowHead(svg, color) }, g);
    for (var v = Math.ceil(from / step - 1e-9) * step; v <= to + 1e-9; v += step) {
      mk("line", { x1: sx(v), y1: box.y - 7, x2: sx(v), y2: box.y + 7, stroke: color, "stroke-width": 2 }, g);
      textEl(g, sx(v), box.y + 24, fmt(v), { size: o.fontSize || 18, color: color });
    }
    (o.marks || []).forEach(function (m, i) {
      var c = mk("circle", { id: m.id || base + "-mark-" + (i + 1), cx: sx(m.v), cy: box.y, r: 8, fill: m.color || "#e63946" }, g);
      if (m.label) textEl(g, sx(m.v), box.y - 24, m.label, { size: 18, weight: 700, color: m.color || "#e63946", id: (m.id || base + "-mark-" + (i + 1)) + "-label" });
    });
    return { el: g, sx: sx };
  };
  /* An HTML table on a box of the board. rows[0] is the header. */
  LT.table = function (rows, o) {
    o = o || {};
    var box = o.box || (LT.board.upright ? { x: 20, y: LT.board.h - 300, w: LT.board.w - 40 } : { x: LT.board.w - 400, y: 80, w: 360 }), t = document.createElement("table");
    if (o.id) t.id = o.id;
    t.style.cssText = "position:absolute;left:" + box.x + "px;top:" + box.y + "px;width:" + box.w + "px;border-collapse:collapse;font:" + (o.size || 18) + "px system-ui,sans-serif;color:#1d3557;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.08)";
    rows.forEach(function (r, i) {
      var tr = t.insertRow();
      r.forEach(function (c, j) {
        var td = document.createElement(i === 0 && o.header !== false ? "th" : "td");
        td.textContent = c; td.style.cssText = "padding:6px 10px;border-bottom:1px solid #e5e8ef;text-align:" + (j ? "center" : "left") + (i === 0 && o.header !== false ? ";background:#eef2f7" : "");
        if (o.id) td.id = o.id + "-r" + i + "c" + j;
        tr.appendChild(td);
      });
    });
    ($(o.parent) || document.body).appendChild(t);
    return t;
  };

  /* ---------- labels ---------- */
  /* What a label must not cover, in svg units: points sampled along lines and curves, and boxes of
     texts and filled shapes. */
  function obstacles(svg, skip) {
    var pts = [], boxes = [], texts = [], segs = [], els = svg.querySelectorAll("path,line,polyline,polygon,circle,ellipse,rect,text");
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if (skip.indexOf(e) >= 0 || e.hasAttribute("data-lt-bg") || e.closest("defs,clipPath,marker,mask,pattern")) continue;
      var cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) continue;
      var tag = e.tagName.toLowerCase();
      if (tag === "text") { var tb = boxIn(e, svg); if (tb) { tb.el = e; boxes.push(tb); texts.push(tb); } continue; }
      if (e.hasAttribute("data-lt-leader")) { segs.push([+e.getAttribute("x1"), +e.getAttribute("y1"), +e.getAttribute("x2"), +e.getAttribute("y2")]); continue; }
      var filled = cs.fill && cs.fill !== "none" && !/rgba\(.*,\s*0\)$/.test(cs.fill) && +cs.fillOpacity > 0.25;
      var bb = boxIn(e, svg);
      if (!bb) continue;
      if (bb.w * bb.h > 0.6 * svgSize(svg).w * svgSize(svg).h) filled = false; /* a background */
      if (filled && (tag === "rect" || tag === "circle" || tag === "ellipse" || tag === "polygon")) { bb.el = e; bb.shape = true; boxes.push(bb); continue; }
      if (typeof e.getTotalLength === "function") {
        var L = 0;
        try { L = e.getTotalLength(); } catch (er) { L = 0; }
        var m = toSvg(e, svg), n = Math.min(400, Math.max(8, Math.ceil(L / 6)));
        var closed = /^(rect|circle|ellipse|polygon)$/.test(tag) || (tag === "path" && /z\s*$/i.test(e.getAttribute("d") || ""));
        for (var k = 0; k <= n && L; k++) {
          var p = e.getPointAtLength(L * k / n);
          var pp = m ? [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f] : [p.x, p.y];
          if (closed) pp.box = bb; /* the outline of a shape: a label inside it isn't "on" it */
          pts.push(pp);
        }
      }
    }
    return { pts: pts, boxes: boxes, texts: texts, segs: segs };
  }
  function crosses(a, b) {
    function s(p, q, r) { return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); }
    var p1 = [a[0], a[1]], p2 = [a[2], a[3]], p3 = [b[0], b[1]], p4 = [b[2], b[3]];
    return s(p1, p2, p3) * s(p1, p2, p4) < 0 && s(p3, p4, p1) * s(p3, p4, p2) < 0;
  }
  /* what a leader line from the anchor to the label would cost: crossing texts and other leaders */
  function leaderCost(r, anchor, ob) {
    var cx = anchor.x + anchor.w / 2, cy = anchor.y + anchor.h / 2;
    var lx = Math.max(r.x, Math.min(cx, r.x + r.w)), ly = Math.max(r.y, Math.min(cy, r.y + r.h));
    var seg = [cx, cy, lx, ly], c = 0;
    for (var i = 0; i < ob.segs.length; i++) if (crosses(seg, ob.segs[i])) c += 8;
    for (var j = 0; j < ob.texts.length; j++) {
      var b = ob.texts[j];
      for (var k = 1; k < 10; k++) { var x = cx + (lx - cx) * k / 10, y = cy + (ly - cy) * k / 10; if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) { c += 6; break; } }
    }
    return c;
  }
  function cost(r, ob, area) {
    var pad = 4, c = 0;
    for (var i = 0; i < ob.pts.length; i++) { var p = ob.pts[i]; if (p[0] > r.x - pad && p[0] < r.x + r.w + pad && p[1] > r.y - pad && p[1] < r.y + r.h + pad) c += 1; }
    for (var j = 0; j < ob.boxes.length; j++) {
      var b = ob.boxes[j], ox = Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x), oy = Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y);
      if (ox > -pad && oy > -pad) c += 4 + Math.max(0, ox) * Math.max(0, oy) / 20;
    }
    if (r.x < area.x || r.y < area.y || r.x + r.w > area.x + area.w || r.y + r.h > area.y + area.h) c += 1000;
    return c;
  }
  /* the part of a curve that shows: plots are clipped to their axes */
  function clipBox(el, svg) {
    var m = /#([\w-]+)/.exec(el.getAttribute("clip-path") || ""), r = m && svg.querySelector("#" + m[1] + " rect");
    return r ? { x: +r.getAttribute("x"), y: +r.getAttribute("y"), w: +r.getAttribute("width"), h: +r.getAttribute("height") } : null;
  }
  function place(l) {
    var svg = l.svg, target = $(l.target), anchor;
    if (l.at) anchor = { x: l.at[0], y: l.at[1], w: 0, h: 0 };
    else {
      /* its part isn't on the page (yet): a name in the corner would be wrong, and the page check says what is missing */
      if (!target && typeof l.target === "string") { l.el.setAttribute("data-lt-missing", l.target); l.el.setAttribute("visibility", "hidden"); }
      else if (l.el.hasAttribute("data-lt-missing")) { l.el.removeAttribute("data-lt-missing"); l.el.removeAttribute("visibility"); }
      if (!target) return;
      anchor = boxIn(target, svg); if (!anchor) return;
    }
    if (l.lead) { l.lead.remove(); l.lead = null; }
    var t = l.el;
    t.setAttribute("x", 0); t.setAttribute("y", 0); t.setAttribute("text-anchor", "start"); t.setAttribute("dominant-baseline", "text-before-edge");
    var tb = t.getBBox(), w = tb.width, h = tb.height;
    var ob = obstacles(svg, [t]), area = svgSize(svg), best = null;
    var cx = anchor.x + anchor.w / 2, cy = anchor.y + anchor.h / 2;
    var dirs = [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]];
    var tag = target && target.tagName.toLowerCase(), along = [];
    if (target && /^(path|line|polyline)$/.test(tag) && (anchor.w > 80 || anchor.h > 80) && typeof target.getTotalLength === "function") {
      /* a line or a curve: a label goes next to some point of it (preferring the far end) */
      var L = 0, m = toSvg(target, svg), seen = clipBox(target, svg);
      try { L = target.getTotalLength(); } catch (e) { L = 0; }
      for (var q = 0; q <= 24 && L; q++) {
        var pt = target.getPointAtLength(L * (0.15 + 0.8 * q / 24));
        var ap = { x: m ? m.a * pt.x + m.c * pt.y + m.e : pt.x, y: m ? m.b * pt.x + m.d * pt.y + m.f : pt.y, w: 0, h: 0, k: 24 - q };
        if (!seen || (ap.x >= seen.x && ap.x <= seen.x + seen.w && ap.y >= seen.y && ap.y <= seen.y + seen.h)) along.push(ap);
      }
    }
    along.forEach(function (a) {
      [10, 22].forEach(function (dist, di) {
        dirs.forEach(function (d, k) {
          var x = d[0] > 0 ? a.x + dist : d[0] < 0 ? a.x - dist - w : a.x - w / 2;
          var y = d[1] > 0 ? a.y + dist * 0.7 : d[1] < 0 ? a.y - dist * 0.7 - h : a.y - h / 2;
          var r = { x: x, y: y, w: w, h: h }, c = cost(r, ob, area) + di * 1.5 + k * 0.05 + a.k * 0.08;
          if (!best || c < best.c) best = { c: c, r: r, dist: dist, at: a };
        });
      });
    });
    if (l.prefer) { var pi = { right: 0, "top-right": 1, top: 2, above: 2, "top-left": 3, left: 4, "bottom-left": 5, bottom: 6, below: 6, "bottom-right": 7 }[l.prefer]; if (pi != null) dirs.unshift(dirs.splice(pi, 1)[0]); }
    /* a long line or curve: the space around its bounding box isn't next to it (a name put there seems to
       belong to something else), so that is only a last resort */
    var far = along.length ? 12 : 0;
    [8, 22, 40, 64, 96, 140].forEach(function (dist, di) {
      dirs.forEach(function (d, k) {
        var x = d[0] > 0 ? anchor.x + anchor.w + dist : d[0] < 0 ? anchor.x - dist - w : cx - w / 2;
        var y = d[1] > 0 ? anchor.y + anchor.h + dist * 0.7 : d[1] < 0 ? anchor.y - dist * 0.7 - h : cy - h / 2;
        var r = { x: x, y: y, w: w, h: h }, c = cost(r, ob, area) + di * 1.5 + k * 0.05 + far;
        if (dist >= 40 && l.leader !== false) c += leaderCost(r, anchor, ob);
        if (!best || c < best.c) best = { c: c, r: r, dist: dist, at: null };
      });
    });
    if (best.at) anchor = best.at;
    cx = anchor.x + anchor.w / 2; cy = anchor.y + anchor.h / 2;
    t.setAttribute("x", best.r.x - tb.x); t.setAttribute("y", best.r.y - tb.y);
    /* its colours suit what is right behind it */
    var back = under(svg, best.r.x + w / 2, best.r.y + h / 2, t);
    if (l.ink !== undefined) t.setAttribute("fill", readable(svg, l.ink || (lum(back) < 0.2 ? "#e8eef8" : "#1d3557"), 3, back));
    t.setAttribute("stroke", l.halo || css(back));
    if (best.dist >= 40 && l.leader !== false) {
      var lx = Math.max(best.r.x, Math.min(cx, best.r.x + w)), ly = Math.max(best.r.y, Math.min(cy, best.r.y + h));
      var tx = Math.max(anchor.x, Math.min(lx, anchor.x + anchor.w)), ty = Math.max(anchor.y, Math.min(ly, anchor.y + anchor.h));
      l.lead = mk("line", { x1: tx, y1: ty, x2: lx, y2: ly, stroke: l.color || "#64748b", "stroke-width": 1.2, "data-lt-leader": "" }, null);
      t.parentNode.insertBefore(l.lead, t);
    }
  }
  /* A label for an SVG element (or a point {at: [x, y]}), placed automatically in free space next to
     it, with a thin leader line when it had to go further away. */
  LT.label = function (target, text, o) {
    o = o || {};
    var tEl = typeof target === "string" || (target && target.nodeType) ? $(target) : null;
    var at = tEl || typeof target === "string" ? null : Array.isArray(target) ? target : target && target.at;
    var svg = svgOf(tEl || o.svg || (target && target.svg) || "svg"), parent = $(o.parent) || svg;
    /* the name of a line or curve takes its colour, so it is clear which one it names */
    var own = tEl && /^(path|line|polyline)$/i.test(tEl.tagName) && tEl.getAttribute("stroke");
    var t = textEl(parent, 0, 0, text, { id: o.id, color: o.color || (own && own !== "none" ? own : null), size: o.size || 20, weight: o.weight || 600 });
    t.setAttribute("paint-order", "stroke");
    t.setAttribute("stroke", o.halo === false ? "none" : (o.background || "#fff"));
    t.setAttribute("stroke-width", 4);
    var l = { svg: svg, target: tEl || (typeof target === "string" ? target : null), at: at, el: t, color: o.leaderColor, prefer: o.prefer, leader: o.leader, ink: o.color || (own && own !== "none" ? own : null), halo: o.halo === false ? "none" : o.background };
    labels.push(l);
    place(l);
    return t;
  };
  /* The page check's automatic fixer: moves hand-placed SVG labels that sit on lines, curves or other
     text, or stick out of their svg, to the nearest clean spot. canFix(text) says whether a move can be
     written back into the file. Returns the moves (in the text's own units). */
  LT._fix = function (canFix, flagged) {
    var moved = [], svgs = document.querySelectorAll("svg");
    for (var si = 0; si < svgs.length; si++) {
      var svg = svgs[si];
      if (svg.ownerSVGElement || svg.closest("[data-lt-drag]")) continue;
      var texts = svg.querySelectorAll("text"), ob = null, area = svgSize(svg);
      for (var i = 0; i < texts.length && moved.length < 20; i++) {
        var t = texts[i];
        if (t.hasAttribute("data-lt") || t.closest("[data-lt-drag],defs,clipPath,mask,pattern,marker,symbol,a") || !t.textContent.trim()) continue;
        if (t.hasAttribute("transform") || t.querySelector("[x],[y],[dx],[dy],textPath") || t.getAnimations && t.getAnimations().length || t.querySelector("animate,animateMotion,animateTransform")) continue;
        var ax = t.getAttribute("x"), ay = t.getAttribute("y");
        if (!/^\s*-?[\d.]+\s*$/.test(ax || "") || !/^\s*-?[\d.]+\s*$/.test(ay || "")) continue;
        if (canFix && !canFix(t)) continue;
        /* a mark on a scale means its place (0, 5, 10 or 2F, F, F, 2F): one of 3 or more numbers in a row or a column, or of 3 or more very short labels in a row, stays where it is */
        var num = /^[-−+]?[\d.,]+\s*[%°]?$/, own = t.textContent.trim(), mates = 0;
        if (num.test(own) || own.length <= 3) {
          for (var u = 0; u < texts.length; u++) {
            var other = texts[u].textContent.trim(), row = texts[u].getAttribute("y") === ay;
            if (texts[u] !== t && other && (num.test(own) && num.test(other) && (row || texts[u].getAttribute("x") === ax) || row && other.length <= 3)) mates++;
          }
          if (mates >= 2) continue;
        }
        var m = toSvg(t, svg);
        if (!m || Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6 || m.a <= 0 || m.d <= 0) continue;
        var r = boxIn(t, svg);
        if (!r || !r.w) continue;
        ob = ob || obstacles(svg, []);
        /* what this text must avoid: not itself, and not a card it sits wholly inside */
        var inside = function (b) { return b && b.x <= r.x + 1 && b.y <= r.y + 1 && b.x + b.w >= r.x + r.w - 1 && b.y + b.h >= r.y + r.h - 1; };
        var mine = {
          pts: ob.pts.filter(function (p) { return !inside(p.box); }), texts: [], segs: ob.segs,
          boxes: ob.boxes.filter(function (b) { return b.el !== t && !(b.shape && b.x <= r.x + 1 && b.y <= r.y + 1 && b.x + b.w >= r.x + r.w - 1 && b.y + b.h >= r.y + r.h - 1); })
        };
        /* only a label the check flagged, or one with a line clearly through its middle */
        var mid = 0, full = 0;
        for (var pi = 0; pi < mine.pts.length; pi++) {
          var P = mine.pts[pi];
          if (P[0] > r.x + 2 && P[0] < r.x + r.w - 2 && P[1] > r.y + r.h * 0.15 && P[1] < r.y + r.h * 0.85) { full++; if (P[1] > r.y + r.h * 0.3 && P[1] < r.y + r.h * 0.7) mid++; }
        }
        if (!(flagged && flagged.indexOf(t) >= 0) && !(mid >= 1 && full >= 3)) continue;
        var c0 = cost(r, mine, area);
        if (c0 < 3) continue;
        var best = null, dirs = [[1, 0], [0, -1], [-1, 0], [0, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]];
        /* it keeps the same background: the filled shapes under its centre stay the same */
        var under = function (q) { var cx = q.x + q.w / 2, cy = q.y + q.h / 2; return ob.boxes.filter(function (b) { return b.shape && b.el !== t && b.w >= r.w && b.h >= r.h && cx > b.x && cx < b.x + b.w && cy > b.y && cy < b.y + b.h; }).map(function (b) { return b.el; }); };
        var u0 = under(r);
        var same = function (q) { var u = under(q); return u.length === u0.length && u.every(function (e) { return u0.indexOf(e) >= 0; }); };
        /* sticking out of the svg: start from the spot pulled just inside */
        var bx = Math.max(area.x + 4, Math.min(r.x, area.x + area.w - r.w - 4)) - r.x, by = Math.max(area.y + 4, Math.min(r.y, area.y + area.h - r.h - 4)) - r.y;
        [0, 4, 8, 14, 22, 32, 46, 64].forEach(function (d) {
          dirs.forEach(function (v) {
            var q = { x: r.x + bx + v[0] * d, y: r.y + by + v[1] * d * 0.8, w: r.w, h: r.h };
            if (!same(q)) return;
            var c = cost(q, mine, area) + d * 0.02;
            if (!best || c < best.c) best = { c: c, dx: q.x - r.x, dy: q.y - r.y };
          });
        });
        if (!best || best.c > Math.min(2.5, c0 * 0.4)) continue;
        var ox = +ax, oy = +ay, nx = Math.round((ox + best.dx / m.a) * 10) / 10, ny = Math.round((oy + best.dy / m.d) * 10) / 10;
        t.setAttribute("x", nx); t.setAttribute("y", ny);
        var nb = boxIn(t, svg);
        ob.boxes.forEach(function (b) { if (b.el === t && nb) { b.x = nb.x; b.y = nb.y; } });
        moved.push({ el: t, id: t.id || null, text: t.textContent, ox: ax.trim(), oy: ay.trim(), x: nx, y: ny });
      }
    }
    return moved;
  };
  /* Mistakes in a page that hide a drawing without any error, put right each time the page is fitted:
     - shapes put into a plain <div> (a stage spot that isn't in the drawing) are never shown: they move into the drawing before it;
     - a part placed with transform="..." that also gets a CSS transform or animation jumps out of its place
       (CSS wins over the attribute): its place goes to a <g> around it. */
  var SHAPE = /^(g|path|circle|ellipse|rect|line|polyline|polygon|text|image|use|defs)$/i;
  /* svg code read as HTML: <circle/> isn't closed there, so the shapes after it end up inside it */
  function asSvg(n) {
    if (n.nodeType === 3) return n.textContent.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    if (n.nodeType !== 1) return "";
    var tag = n.tagName.toLowerCase(), kids = [].map.call(n.childNodes, asSvg).join("");
    var at = [].map.call(n.attributes, function (a) { return " " + a.name + '="' + a.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '"'; }).join("");
    return /^(path|circle|ellipse|rect|line|polyline|polygon|image|use|stop)$/.test(tag) ? "<" + tag + at + "/>" + kids : "<" + tag + at + ">" + kids + "</" + tag + ">";
  }
  LT._repair = function () {
    [].slice.call(document.querySelectorAll(".lt-timeline")).forEach(sizeTimeline);
    var i, e, list = document.body.querySelectorAll("*"), lost = [], size = function (x) { var b = x.getBoundingClientRect(); return b.width * b.height; };
    var svgs = [].slice.call(document.querySelectorAll("svg")).filter(function (x) { return !x.ownerSVGElement && !x.closest("#lt-ov,.katex"); });
    /* the drawings: not the small icons */
    var most = Math.max.apply(0, svgs.map(size).concat(1));
    svgs = svgs.filter(function (x) { return size(x) > most / 3; });
    if (!svgs.length) return;
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (SHAPE.test(e.tagName) && e.parentElement instanceof HTMLElement && !SHAPE.test(e.parentElement.tagName) && !(e instanceof HTMLElement && e.constructor !== HTMLUnknownElement)) lost.push(e);
    }
    lost.forEach(function (x) {
      var home = x.parentElement, svg = svgs.filter(function (v) { return v.compareDocumentPosition(x) & 4; }).pop() || svgs[0], g = home._ltG;
      if (!g || !g.isConnected) { g = home._ltG = mk("g", {}, svg); if (home.id && home !== document.body && [].every.call(home.children, function (c) { return SHAPE.test(c.tagName) || /^(script|style)$/i.test(c.tagName); })) { g.id = home.id; home.removeAttribute("id"); } }
      if (x instanceof SVGElement) g.appendChild(x);
      else { g.insertAdjacentHTML("beforeend", asSvg(x)); x.remove(); }
    });
    svgs.forEach(function (svg) {
      [].forEach.call(svg.querySelectorAll("[transform]"), function (x) {
        if (x.closest("defs,clipPath,mask,pattern,marker,symbol") || x.querySelector(":scope > animateTransform,:scope > animateMotion")) return;
        var had = x.getAttribute("transform"), base = x.transform && x.transform.baseVal.consolidate(), moving = (x.getAnimations ? x.getAnimations() : []).some(function (a) { try { return a.effect.getKeyframes().some(function (k) { return k.transform && k.transform !== "none" || k.translate || k.rotate || k.scale; }); } catch (er) { return false; } });
        if (!base) return;
        if (!moving) {
          /* a CSS rule with a transform of its own */
          x.removeAttribute("transform");
          var other = getComputedStyle(x).transform;
          x.setAttribute("transform", had);
          if (other === "none") return;
        }
        var w = x.parentNode;
        if (w._ltHolds !== x) { w = mk("g", {}); x.parentNode.insertBefore(w, x); w.appendChild(x); w._ltHolds = x; }
        w.setAttribute("transform", had); x.removeAttribute("transform");
      });
    });
  };
  /* Place every label again (after a new stage was drawn). */
  LT.place = function () {
    labels = labels.filter(function (l) { return l.el.isConnected; });
    labels.forEach(place);
  };
})();
