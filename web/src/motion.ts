// Small movements that say what just happened (2 Dec 2026). Only looks: nothing here changes what a page shows.
// Everything is skipped for people who ask their computer for less motion.
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// 1. The white pill slides to the open tab, in the top bar and in a project's tabs.
//    Each bar gets one moving pill (.pill-glide); the open link keeps its look until the pill is placed.
function placePills() {
  document.querySelectorAll<HTMLElement>(".app .tabs, .app .rail-links").forEach((bar) => {
    const on = bar.querySelector<HTMLElement>('a[aria-current="page"]:not(.tab-menu a)');
    let pill = bar.querySelector<HTMLElement>(":scope > .pill-glide");
    if (!on) { if (pill) pill.style.opacity = "0"; return; }
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "pill-glide";
      pill.setAttribute("aria-hidden", "true");
      bar.prepend(pill);
      pill.style.transition = "none";
    }
    // measured against the bar itself, so a tab inside a wrapper (Library) is placed right too
    const r = on.getBoundingClientRect(), b = bar.getBoundingClientRect();
    const x = Math.round(r.left - b.left + bar.scrollLeft - bar.clientLeft), y = Math.round(r.top - b.top - bar.clientTop);
    const w = Math.round(r.width), h = Math.round(r.height);
    if (pill.dataset.x === String(x) && pill.dataset.w === String(w)) return;
    pill.dataset.x = String(x); pill.dataset.w = String(w);
    Object.assign(pill.style, { opacity: "1", width: `${w}px`, height: `${h}px`, transform: `translate(${x}px, ${y}px)` });
    bar.classList.add("has-glide");
    if (pill.style.transition === "none") requestAnimationFrame(() => { if (pill) pill.style.transition = ""; });
  });
}

// 5. Numbers marked data-count count up from 0 when they first appear (the floor a set gives back).
function countUp(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("[data-count]:not([data-counted])").forEach((el) => {
    el.dataset.counted = "1";
    const end = Number(el.dataset.count), dp = Number(el.dataset.dp ?? 2), text = el.textContent ?? "";
    if (!Number.isFinite(end) || calm()) return;
    const t0 = performance.now(), ms = 900;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), v = end * (1 - Math.pow(1 - k, 3));
      el.textContent = k < 1 ? v.toFixed(dp) : text;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// 7. A short flash on the row that a tick, a choice or a button just changed.
function flash(e: Event) {
  const t = e.target as HTMLElement | null;
  if (!t || calm() || !t.closest(".app")) return;
  if (!t.closest("input, select, textarea, button")) return;
  if (t.closest(".rail, .tabs, dialog")) return;
  const row = t.closest<HTMLElement>("tr, li, .finding, .rf-verdict, .sheet-row") ;
  if (!row) return;
  row.classList.remove("just-changed");
  void row.offsetWidth;
  row.classList.add("just-changed");
}

// 4. Zoom a drawing into a box before going on (the room on the project's plan, before the Fit check opens).
export function zoomInto(svg: SVGSVGElement | null, box: [number, number, number, number], then: () => void) {
  if (!svg || calm()) { then(); return; }
  const from = (svg.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
  if (from.length !== 4 || from.some((n) => !Number.isFinite(n))) { then(); return; }
  const t0 = performance.now(), ms = 450;
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    svg.setAttribute("viewBox", from.map((a, i) => a + (box[i] - a) * e).join(" "));
    if (k < 1) requestAnimationFrame(step); else then();
  };
  requestAnimationFrame(step);
}

export function startMotion() {
  let queued = false;
  const tick = () => { queued = false; placePills(); countUp(document); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(tick); } })
    .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
  window.addEventListener("resize", () => { document.querySelectorAll<HTMLElement>(".pill-glide").forEach((p) => { p.dataset.x = ""; }); placePills(); });
  document.addEventListener("change", flash, true);
  document.addEventListener("click", flash, true);
  tick();
}
