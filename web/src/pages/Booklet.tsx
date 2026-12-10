// The pump passport as a booklet (spec/features/pump_passport.md §8), what a pump's record address opens. Viewing only:
// entering and confirming stay in the detailed view, so no form lives inside the page-turning library. React writes each
// page once, in .bk-source, which is also what prints; the library gets copies of those pages to move about, so it never
// touches what React owns.
import { useEffect, useMemo, useRef, useState } from "react";
import { PageFlip, type Point } from "page-flip/dist/js/page-flip.module.js";
import "../booklet.css";
import { go } from "../api";
import { booklet, LOGO, type Book, type BookPage, type Stamp } from "../booklet";
import type { HandoverOne } from "../../worker/handover_rules";

const HEIGHT = 560;
const LAST = 7; // cover 0, pages 1 to 6, back cover 7

// path: this passport's own address, on the back cover's QR code
export function Booklet({ record, list, path, details }: { record: HandoverOne; list: string; path: string; details: string }) {
  const book = useMemo(() => booklet(record), [record]);
  const back = <a className="back" href={list} onClick={go(list)}>All approved pumps</a>;
  if (!book) {
    return (
      <div className="screen narrow ho">
        {back}
        <p className="sheet ho-pad">
          {record.approved ? "The passport is not available yet." : "This pump is not approved now, so it has no passport booklet."}
        </p>
        <a className="bk-details" href={details} onClick={go(details)}>Detailed view</a>
      </div>
    );
  }
  return (
    <div className="screen bk">
      {back}
      {book.warnings.map((w) => <p key={w} className="ho-warn">{w}</p>)}
      <Flip book={book} path={path} details={details} />
    </div>
  );
}

// the width of the stage, which decides between two pages side by side and one
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

function useQr(path: string) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    import("qrcode").then((q) => q.toDataURL(`${window.location.origin}${path}`, { margin: 1, width: 360, color: { dark: "#0E3B2E", light: "#ffffff" } }))
      .then(setSrc, () => setSrc(""));
  }, [path]);
  return src;
}

function Flip({ book, path, details }: { book: Book; path: string; details: string }) {
  const [stage, width] = useWidth();
  const source = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), desk = useRef<HTMLDivElement>(null);
  const turner = useRef<(dir: 1 | -1) => void>(() => {});
  const [at, setAt] = useState(0);
  const kept = useRef(0); // the page open, kept when the width changes
  const qr = useQr(path);

  const portrait = width < 720;
  const w = width ? Math.floor(portrait ? Math.min(380, width - 10) : Math.min(400, (width - 40) / 2)) : 0;

  useEffect(() => {
    if (!w || qr === null) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const block = document.createElement("div");
    block.className = "bk-book";
    for (const page of source.current!.children) block.appendChild(page.cloneNode(true));
    host.current!.appendChild(block);
    const flip = new PageFlip(block, {
      width: w, height: HEIGHT, size: "fixed", showCover: true, usePortrait: true, autoSize: false, startPage: kept.current,
      flippingTime: 800, maxShadowOpacity: 0.45, drawShadow: true, mobileScrollSupport: true,
      useMouseEvents: !calm, showPageCorners: !calm, swipeDistance: 30,
    });
    block.style.width = `${portrait ? w : w * 2}px`;
    block.style.height = `${HEIGHT}px`;
    // the lower outer corners: a finger that starts there turns the page, even upwards
    for (const el of block.querySelectorAll(".bk-in")) el.insertAdjacentHTML("beforeend", '<span class="bk-grip l" aria-hidden="true"></span><span class="bk-grip r" aria-hidden="true"></span>');
    flip.loadFromHTML(block.querySelectorAll<HTMLElement>(".bk-page"));
    for (const i of [0, LAST]) flip.getPage(i).setDensity("soft"); // the covers curl like the pages

    const table = desk.current!;
    const show = (index: number) => {
      kept.current = index;
      setAt(index);
      table.classList.toggle("cover-front", index === 0);
      table.classList.toggle("cover-back", index >= LAST);
    };
    flip.on("flip", (e) => show(e.data as number));
    // as soon as the cover starts to move, the book slides to the middle
    flip.on("changeState", (e) => {
      const first = flip.getCurrentPageIndex() === 0;
      table.classList.toggle("opening", e.data !== "read" && first);
      if (e.data === "flipping" && first) table.classList.remove("cover-front");
      if (e.data === "read") show(flip.getCurrentPageIndex());
    });
    show(kept.current);

    let fading = 0;
    const turn = (dir: 1 | -1) => {
      const index = flip.getCurrentPageIndex();
      if (dir < 0 ? index === 0 : index >= LAST) return;
      if (!calm) return dir > 0 ? flip.flipNext("bottom") : flip.flipPrev("bottom");
      table.style.opacity = "0"; // less motion: no curl, a fade
      window.clearTimeout(fading);
      fading = window.setTimeout(() => {
        dir > 0 ? flip.turnToNextPage() : flip.turnToPrevPage();
        show(flip.getCurrentPageIndex());
        table.style.opacity = "1";
      }, 180);
    };
    turner.current = turn;
    // without the library's own mouse handling, a click still turns: the left page back, anything else on
    if (calm) {
      block.addEventListener("click", (e) => {
        const box = block.getBoundingClientRect();
        turn(e.clientX - box.left < box.width * (portrait ? 0.3 : 0.5) && flip.getCurrentPageIndex() > 0 ? -1 : 1);
      });
    }

    // Fingers are handled here; the library only draws the curl (its own touch handling starts 250 ms late and loses a
    // quick drag). A drag turns the page if it starts on a lower corner or goes more sideways than up and down.
    let touch: { from: Point; last: Point; since: number; grip: boolean; on: boolean } | null = null;
    const spot = (t: Touch): Point => {
      const box = block.querySelector(".stf__block")!.getBoundingClientRect();
      return { x: t.clientX - box.left, y: t.clientY - box.top };
    };
    block.addEventListener("touchstart", (e) => {
      e.stopPropagation(); // the library does not see this touch
      const from = spot(e.changedTouches[0]!);
      touch = { from, last: from, since: Date.now(), grip: Boolean((e.target as Element).closest(".bk-grip")), on: false };
    }, { capture: true, passive: true });
    block.addEventListener("touchmove", (e) => {
      if (!touch) return;
      const here = spot(e.changedTouches[0]!), dx = here.x - touch.from.x, dy = here.y - touch.from.y;
      if (!touch.on) {
        if (Math.hypot(dx, dy) < 7) return;
        if (!touch.grip && Math.abs(dy) >= Math.abs(dx)) { touch = null; return; } // a scroll: leave it to the screen
        touch.on = true;
        if (!calm) flip.startUserTouch(touch.from);
      }
      touch.last = here;
      if (e.cancelable) e.preventDefault();
      // one page on a phone: the page turns only once its corner passes the spine, which here is the screen's edge, so
      // it travels faster than the finger and about half the width is enough
      if (!calm) flip.userMove(portrait ? { x: touch.from.x + dx * 1.9, y: here.y } : here, true);
    }, { passive: false });
    const release = () => {
      const t = touch;
      touch = null;
      if (!t?.on) return;
      const dx = t.last.x - t.from.x;
      if (calm) { if (Math.abs(dx) > 30) turn(dx < 0 ? 1 : -1); return; }
      if (Date.now() - t.since < 300 && Math.abs(dx) > 30) flip.userMove({ x: dx < 0 ? -w : 2 * w, y: t.last.y }, true); // a flick
      flip.userStop(t.last);
    };
    block.addEventListener("touchend", release);
    block.addEventListener("touchcancel", release);

    const keys = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === "ArrowRight") turn(1);
      if (e.key === "ArrowLeft") turn(-1);
    };
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("keydown", keys);
      window.clearTimeout(fading);
      flip.getRender().render = () => {}; // the library never stops its drawing loop; let it draw nothing
      flip.destroy();
    };
  }, [w, portrait, qr, book]);

  const where = at === 0 ? "Cover" : at >= LAST ? "Back cover" : portrait ? `Page ${at} of 6` : `Pages ${at}–${at + 1} of 6`;
  const paper = useMemo(() => paperStyle(w || 380), [w]);
  return (
    <div className="bk-all" style={paper}>
      <Defs />
      <style>{"@media print { @page { size: A5; margin: 0; } }"}</style>
      <div className="bk-stage" ref={stage}>
        <div ref={desk} className={`bk-desk cover-front${portrait ? " portrait" : ""}`} style={{ "--w": `${w}px`, "--h": `${HEIGHT}px` } as React.CSSProperties}>
          <div className="bk-block l" /><div className="bk-block r" />
          <div ref={host} className="bk-host" />
        </div>
      </div>
      <div className="bk-nav">
        <button type="button" className="btn" disabled={at === 0} onClick={() => turner.current(-1)}>Back</button>
        <span className="bk-where" aria-live="polite">{where}</span>
        <button type="button" className="btn" disabled={at >= LAST} onClick={() => turner.current(1)}>Next</button>
      </div>
      {/* one way to the detailed view: the prompt's button, or the plain link when there is no prompt */}
      {book.prompt ? (
        <div className="bk-todo">
          <p>{book.prompt}</p>
          <a className="btn p" href={details} onClick={go(details)}>Open detailed view</a>
        </div>
      ) : (
        <a className="bk-details" href={details} onClick={go(details)}>Detailed view</a>
      )}
      <button type="button" className="link bk-printit" onClick={() => window.print()}>Print the passport</button>
      <div ref={source} className="bk-source">
        <Cover book={book} />
        {book.pages.map((page, i) => <Page key={page.title} page={page} n={i + 1} book={book} />)}
        <BackCover qr={qr ?? ""} />
      </div>
    </div>
  );
}

const RealLogo = () => <img className="bk-logo" src="/favicon.svg" alt="RightFit" draggable={false} />;

// the same shapes as the favicon in one colour: the square in gold foil, the letter and the dot cut out of it
const GoldLogo = () => (
  <svg className="bk-gold" viewBox="0 0 32 32" role="img" aria-label="RightFit">
    <rect width="32" height="32" rx={LOGO.corner} fill="url(#bk-foil)" mask="url(#bk-cut)" />
  </svg>
);

function Cover({ book }: { book: Book }) {
  return (
    <div className="bk-page cover">
      <div className="bk-in">
        <GoldLogo />
        <span className="bk-kind bk-foil">Pump passport</span>
        <span className="bk-name">{book.name}</span>
        <span className="bk-maker">{book.maker}</span>
        <span className="bk-brand bk-foil">RightFit</span>
      </div>
    </div>
  );
}

function BackCover({ qr }: { qr: string }) {
  return (
    <div className="bk-page cover">
      <div className="bk-in">
        {qr && <img className="bk-qr" src={qr} alt="QR code to the pump's record" draggable={false} />}
        <span className="bk-maker">Scan to open the record</span>
        <span className="bk-maker">RightFit records and does not certify.</span>
        <RealLogo />
      </div>
    </div>
  );
}

function Page({ page, n, book }: { page: BookPage; n: number; book: Book }) {
  return (
    <div className="bk-page">
      <div className="bk-in">
        <div className="bk-run"><span><RealLogo />Pump passport</span><span>{book.form}</span></div>
        <h2>{page.title}</h2>
        {page.fields.length > 0 && (
          <dl className={`bk-fields${page.long ? " long" : ""}`}>
            {page.fields.map((f) => (
              <div key={f.label} className={f.wide ? "wide" : undefined}>
                <dt>{f.label}</dt>
                <dd>
                  {f.value === null ? <span className="bk-none">not entered yet</span> : <span className={`bk-value ${f.state}`}>{f.value}</span>}
                  {f.note && <span className="bk-note">{f.note}</span>}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {page.note && <p className="bk-note">{page.note}</p>}
        {n === 1 && book.warnings.map((w) => <p key={w} className="bk-note bk-printonly">{w}</p>)}
        <div className={`bk-stamps${page.stamps.length || page.awaiting ? "" : " empty"}`}>
          {page.awaiting ? <span className="bk-awaiting">Awaiting<br />confirmation</span>
            : page.stamps.length ? page.stamps.map((s) => <Ink key={s.event} stamp={s} />) : <span>Stamp area</span>}
        </div>
        <div className="bk-foot"><span>Records only, does not certify</span><span>{n}</span></div>
      </div>
    </div>
  );
}

// One look for each event, the same on every page. Inks: dark green (approved, confirmed), deep blue and sepia.
const INKS = {
  approved: { ink: "#0E4A34", word: "APPROVED", w: 108, h: 108, turn: -9 },
  delivered: { ink: "#173E6E", word: "DELIVERED", w: 140, h: 62, turn: -5 },
  installed: { ink: "#6B4423", word: "INSTALLED", w: 142, h: 78, turn: 5 },
  confirmed: { ink: "#0E4A34", word: "CONFIRMED", w: 132, h: 46, turn: 6 },
} as const;

function Ink({ stamp }: { stamp: Stamp }) {
  const { ink, word, w, h, turn } = INKS[stamp.event];
  const date = stamp.date.toUpperCase();
  const text = (y: number, size: number, t: string) => (
    <text x={w / 2} y={y} textAnchor="middle" fontSize={size} fill={ink} stroke="none">{t}</text>
  );
  return (
    <svg className="bk-ink" width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ transform: `rotate(${turn}deg)` }}
      role="img" aria-label={`Stamp: ${word.toLowerCase()}${stamp.letter ? ` ${stamp.letter}` : ""}, ${stamp.date}`}>
      <g filter="url(#bk-press)" fill="none" stroke={ink}>
        {stamp.event === "approved" ? (
          <><circle cx="54" cy="54" r="50" strokeWidth="3.5" /><circle cx="54" cy="54" r="44" strokeWidth="1.2" />{text(35, 10, word)}{text(67, 30, stamp.letter ?? "")}{text(81, 8, date)}</>
        ) : stamp.event === "installed" ? (
          <><ellipse cx="71" cy="39" rx="68" ry="36" strokeWidth="3" /><ellipse cx="71" cy="39" rx="62" ry="30" strokeWidth="1" />{text(37, 13.5, word)}{text(55, 11, date)}</>
        ) : (
          <><rect x="2" y="2" width={w - 4} height={h - 4} rx="4" strokeWidth="2.8" />{stamp.event === "delivered" && <rect x="6.5" y="6.5" width={w - 13} height={h - 13} rx="2" strokeWidth="1" />}{text(h / 2 - 2, 14, word)}{text(h / 2 + 15, 10.5, date)}</>
        )}
      </g>
    </svg>
  );
}

// drawn once and referred to by id, outside the pages: a copy in a hidden page would not be found
const Defs = () => (
  <svg className="bk-defs" width="0" height="0" aria-hidden="true">
    <defs>
      <linearGradient id="bk-foil" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#D3B25F" /><stop offset=".28" stopColor="#F0DA96" /><stop offset=".5" stopColor="#D1AF5A" />
        <stop offset=".72" stopColor="#F7E8B0" /><stop offset="1" stopColor="#D0AE59" />
      </linearGradient>
      <mask id="bk-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
        <rect width="32" height="32" fill="#fff" />
        <path d={LOGO.letter} fill="#000" />
        <rect {...LOGO.counter} fill="#fff" />
        <circle {...LOGO.dot} fill="#000" />
      </mask>
      <filter id="bk-press" x="-12%" y="-12%" width="124%" height="124%">
        <feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="7" result="wob" />
        <feDisplacementMap in="SourceGraphic" in2="wob" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="rough" />
        <feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="3" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -.5 1.35" result="mask" />
        <feComposite in="rough" in2="mask" operator="in" />
      </filter>
    </defs>
  </svg>
);

// the paper's security print and the cover's grain, as small SVG pictures: felt more than seen
const picture = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;

function guilloche(w: number, h: number) {
  let out = "";
  const path = (d: string, colour: string) => { out += `<path d='${d}' fill='none' stroke='${colour}' stroke-width='.5' stroke-opacity='.08'/>`; };
  const wave = (y: number, amp: number, len: number, shift: number, colour: string) => {
    let d = `M0 ${(y + amp * Math.sin(shift)).toFixed(1)}`;
    for (let x = 4; x <= w + 4; x += 4) d += ` L${x} ${(y + amp * Math.sin(x / len + shift) + amp * 0.45 * Math.sin(x / (len * 0.37) - shift)).toFixed(1)}`;
    path(d, colour);
  };
  for (let y = 12, k = 0; y < h; y += 15, k++) { wave(y, 6, 23, k * 0.55, "#1F6B52"); wave(y + 5, 5, 31, -k * 0.4, "#2E5C8A"); }
  for (let r = 34; r <= 86; r += 6.5) {
    let d = "";
    for (let a = 0; a <= 360; a += 3) {
      const t = (a * Math.PI) / 180, q = r + 7 * Math.sin(t * 14 + r);
      d += `${a ? " L" : "M"}${(w * 0.68 + q * Math.cos(t)).toFixed(1)} ${(h * 0.7 + q * Math.sin(t)).toFixed(1)}`;
    }
    path(`${d}Z`, "#8A5A3C");
  }
  return picture(w, h, out);
}

function microtext(w: number, h: number) {
  const words = "RIGHTFIT PUMP PASSPORT · ".repeat(14);
  const line = (x: number, y: number, turn: number, len: number) =>
    `<text transform='translate(${x} ${y}) rotate(${turn})' textLength='${len}' lengthAdjust='spacingAndGlyphs' font-family='Arial' font-size='4' fill='#0E3B2E' fill-opacity='.2'>${words.slice(0, Math.round(len / 2.4))}</text>`;
  return picture(w, h, line(8, 9, 0, w - 16) + line(8, h - 5, 0, w - 16) + line(7, h - 10, -90, h - 20) + line(w - 7, 10, 90, h - 20));
}

const leather = picture(220, 220, "<filter id='l' x='0' y='0' color-interpolation-filters='sRGB'><feTurbulence type='fractalNoise' baseFrequency='.24' numOctaves='3' stitchTiles='stitch' result='n'/><feDiffuseLighting in='n' surfaceScale='1.6' lighting-color='white'><feDistantLight azimuth='235' elevation='30'/></feDiffuseLighting></filter><rect width='220' height='220' filter='url(#l)' opacity='.3'/>");

const paperStyle = (w: number) => ({
  "--guilloche": guilloche(w, HEIGHT), "--micro": microtext(w, HEIGHT), "--leather": leather,
}) as React.CSSProperties;
