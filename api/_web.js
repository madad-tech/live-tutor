// Fetching what a user's link points to, from the server: public addresses only, checked again at each
// redirect. Used by /api/open; publicUrl also by /api/search.
import { lookup } from "node:dns/promises";

const privateIp = (h) => /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/.test(h) || h === "::1" || h === "::" || (h.includes(":") && /^f[cd]|^fe[89ab]|^::ffff:/i.test(h));

// http(s) only, and nothing on this machine or a private network.
export function publicUrl(u) {
  let url;
  try { url = new URL(u); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || (!h.includes(".") && !h.includes(":"))) return null;
  return privateIp(h) ? null : url;
}

const fail = (message) => Object.assign(new Error(message), { user: true });

// -> { url, type, bytes }. Throws an Error with words for the user.
export async function fetchPublic(u, { max, site, timeout = 10000 }) {
  const signal = AbortSignal.timeout(timeout);
  let url = publicUrl(u);
  for (let hop = 0; ; hop++) {
    if (!url) throw fail("not a public web address");
    // A name that leads to a private address is refused too. (A name that can't be looked up fails in fetch.)
    const ips = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true }).catch(() => []);
    if (ips.some((i) => privateIp(i.address))) throw fail("not a public web address");
    let res;
    try {
      res = await fetch(url, { redirect: "manual", signal, headers: { accept: "text/html,application/xhtml+xml,application/pdf,image/*,text/plain;q=0.9,*/*;q=0.5", "user-agent": `Mozilla/5.0 (compatible; LiveTutor/1.0; +${site})` } });
    } catch (e) { throw fail(e.name === "TimeoutError" ? "the site took too long to answer" : "the site could not be reached"); }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel();
      if (hop >= 5) throw fail("the link redirects too many times");
      try { url = publicUrl(new URL(res.headers.get("location"), url).href); } catch { url = null; }
      continue;
    }
    if (!res.ok) { await res.body?.cancel(); throw Object.assign(fail(`the site answered ${res.status}`), { status: res.status }); }
    const chunks = [];
    let n = 0;
    try {
      for await (const c of res.body ?? []) {
        n += c.length;
        if (n > max) throw fail("the file behind this link is too large: download it and attach it instead");
        chunks.push(c);
      }
    } catch (e) { throw e.user ? e : fail("the download was cut off"); }
    return { url: url.href, type: (res.headers.get("content-type") || "").toLowerCase(), bytes: Buffer.concat(chunks) };
  }
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", euro: "€", pound: "£", copy: "©", deg: "°", times: "×", laquo: "«", raquo: "»", bull: "•", middot: "·" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
});

export function decodeText(bytes, type) {
  const head = bytes.subarray(0, 2048).toString("latin1");
  const cs = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try { return new TextDecoder(cs).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

// A page's title and its words, one paragraph per line, without menus and other page furniture.
export function htmlToText(html) {
  const meta = (n) => new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*>`, "i").exec(html)?.[0].match(/content=(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean);
  const line = (s) => decode(s.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
  const title = line(meta("og:title") ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").slice(0, 200);
  let s = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|noscript|svg|template|iframe|select|button|head)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const words = (x) => line(x).length;
  const whole = words(s);
  for (const tag of ["article", "main"]) {
    const from = s.search(new RegExp(`<${tag}\\b`, "i")), to = s.toLowerCase().lastIndexOf(`</${tag}`);
    if (from >= 0 && to > from && words(s.slice(from, to)) > Math.max(300, whole * 0.25)) { s = s.slice(from, to); break; }
  }
  s = s.replace(/<(nav|footer|aside|form)\b[\s\S]*?<\/\1\s*>/gi, " ");
  s = s.replace(/<li\b[^>]*>/gi, "\n• ").replace(/<\/t[dh]\s*>/gi, " | ").replace(/<(?:br|hr)\b[^>]*>|<\/?(?:p|div|section|article|main|header|h[1-6]|ul|ol|li|tr|table|blockquote|pre|figure|figcaption|dl|dt|dd)\b[^>]*>/gi, (m) => (/^<li/i.test(m) ? m : "\n"));
  const lines = s.split("\n").map(line).map((l) => l.replace(/(\s*\|)+\s*$/, "")).filter((l) => l && l !== "•" && l !== title);
  return { title, text: lines.filter((l, i) => l !== lines[i - 1]).join("\n"), about: line(meta("og:description") ?? meta("description") ?? "") };
}
