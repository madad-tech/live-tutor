// Public pages (landing, pricing, legal, 404): signed-in state for the CTAs, and the pricing table from /api/plans.
// The HTML already holds a static version of both, so the page works if either fetch fails.
(() => {
  const $$ = (s) => document.querySelectorAll(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const set = (sel, v) => v != null && $$(sel).forEach((el) => (el.textContent = v));

  // Where a plan's button goes. The account page starts the checkout for ?plan=<id>.
  const planHref = (id, signedIn) => {
    if (id === "free") return signedIn ? "/app" : "/login";
    const to = "/account?plan=" + encodeURIComponent(id);
    return signedIn ? to : "/login?next=" + encodeURIComponent(to);
  };

  function renderPlans(box, data, signedIn) {
    const plans = data.plans || [];
    box.innerHTML = plans.map((p) => {
      const best = p.id === "plus";
      const price = p.priceMonthly ? `$${p.priceMonthly}<small> / month</small>` : `$0<small> forever</small>`;
      const allow = p.lessonsPerDay ? `About ${p.lessonsPerDay} lessons a day` : p.lessonsPerMonth ? `Up to about ${p.lessonsPerMonth} lessons a month` : "";
      const feats = (p.features || []).filter((f) => f !== allow); // the allowance line already says it
      if (p.id === "free" && data.welcomeLessons) feats.unshift(`${data.welcomeLessons} extra lessons when you sign up`);
      const cta = p.id === "free" ? (signedIn ? "Open the tutor" : "Start free with Google") : `Choose ${p.name}`;
      return `<article class="card plan${best ? " best" : ""}" data-plan="${esc(p.id)}">
        ${best ? '<span class="tag">Recommended</span>' : ""}
        <h3>${esc(p.name)}</h3>
        <div class="price">${price}</div>
        <p class="allow">${esc(allow)}</p>
        <ul class="ticks">${feats.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
        <a class="btn${best ? " accent" : p.id === "free" ? "" : " ghost"}" href="${planHref(p.id, signedIn)}">${esc(cta)}</a>
      </article>`;
    }).join("");
  }

  const me = fetch("/api/me", { credentials: "same-origin" }).then((r) => r.ok).catch(() => false);
  const box = document.getElementById("plans");
  const plans = fetch("/api/plans").then((r) => (r.ok ? r.json() : null)).catch(() => null);

  // The tutor on the landing page: guests get the trial in the iframe; signed-in visitors see a
  // picture, and the example questions open their own tutor (/app?q=…).
  const frame = document.getElementById("tutorFrame");
  const tryBox = document.getElementById("try");
  me.then((signedIn) => {
    if (!frame) return;
    if (signedIn) { frame.remove(); document.querySelector(".try-shot")?.removeAttribute("hidden"); return; }
    frame.src = frame.dataset.src;
  });
  // An example question shows the tutor full screen; "Back to the page" or Esc returns.
  const tryFrame = document.getElementById("tryFrame"), tryClose = document.getElementById("tryClose");
  const openFull = (on) => {
    if (!tryFrame) return;
    tryFrame.classList.toggle("full", on);
    document.documentElement.classList.toggle("tutor-full", on);
    if (tryClose) tryClose.hidden = !on;
    if (!on) tryBox?.scrollIntoView({ block: "start" });
  };
  tryClose?.addEventListener("click", () => openFull(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && tryFrame?.classList.contains("full")) openFull(false); });
  // The app exposes window.ltAsk once it has loaded.
  const tutorReady = () => new Promise((resolve) => {
    const tick = (n) => (frame?.contentWindow?.ltAsk ? resolve(frame.contentWindow.ltAsk) : n > 200 ? resolve(null) : setTimeout(() => tick(n + 1), 100));
    tick(0);
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ask]");
    if (!b) return;
    const q = b.textContent.trim();
    if (await me) return location.assign("/app?q=" + encodeURIComponent(q));
    openFull(true);
    const ask = await tutorReady();
    if (ask) ask(q);
  });

  me.then((signedIn) => {
    if (!signedIn) return;
    document.documentElement.classList.add("signed-in");
    $$("[data-try]").forEach((a) => (a.hidden = true));
    $$("[data-auth-cta]").forEach((a) => { a.href = "/app"; a.textContent = "Open the tutor"; });
    $$("[data-plan] a.btn").forEach((a) => { const id = a.closest("[data-plan]").dataset.plan; a.href = planHref(id, true); if (id === "free") a.textContent = "Open the tutor"; });
  });

  Promise.all([me, plans]).then(([signedIn, data]) => {
    if (!data || !Array.isArray(data.plans) || !data.plans.length) return;
    if (box) renderPlans(box, data, signedIn);
    const free = data.plans.find((p) => p.id === "free");
    set("[data-free-day]", free?.lessonsPerDay);
    set("[data-welcome]", data.welcomeLessons);
    set("[data-guest-rounds]", data.guestRounds);
  });
})();
