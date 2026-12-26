// Counts that a page was opened: no cookie, nothing kept in the browser (see api/_stats.js and the privacy page).
(() => {
  if (window.top !== window) return; // the tutor inside the landing page is the same visit
  const send = () => {
    let ref = "";
    try { const h = new URL(document.referrer).hostname; if (h !== location.hostname) ref = h; } catch {}
    const source = new URLSearchParams(location.search).get("utm_source") || "";
    fetch("/api/visit", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ source, ref }) }).catch(() => {});
  };
  if (document.prerendering) document.addEventListener("prerenderingchange", send, { once: true }); // loaded ahead, maybe never seen
  else send();
})();
