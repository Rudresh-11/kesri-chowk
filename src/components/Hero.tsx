"use client";

import { useEffect, useRef, useState } from "react";
import { SITE } from "@/data/site";

/**
 * Scroll-scrubbed hero. One continuous 24 s take (aerial -> forecourt -> steps -> courtyard),
 * scrubbed by scroll. Each chapter owns a slice of the film's timeline and a band of scroll.
 */
interface Chapter {
  id: string;
  label: string;
  /** seconds into the film this chapter starts and ends */
  from: number;
  to: number;
  /** viewport heights of scroll for this chapter (more = slower scrub) */
  scroll: number;
  poster: string;
  align?: "left" | "right";
}

const FILM = { desktop: "media/kc-journey.mp4", mobile: "media/kc-journey-m.mp4", duration: 24.24 };
/** Portrait screens scrub WebP frames on a canvas (scripts/extract-hero-frames.cjs): no <video>, so no play button. */
const FRAMES = { dir: "media/hero-m", fps: 10, count: 242 };
const framePath = (i: number) => `${FRAMES.dir}/f-${String(i).padStart(3, "0")}.webp`;

const CHAPTERS: Chapter[] = [
  { id: "arrive", label: "From above", from: 0, to: 9, scroll: 1.8, poster: "media/kc-journey-0.jpg" },
  { id: "front", label: "The front", from: 9, to: 16.1, scroll: 1.7, poster: "media/kc-journey-1.jpg" },
  { id: "doors", label: "The doors", from: 16.1, to: 20.2, scroll: 1.3, poster: "media/kc-journey-2.jpg", align: "right" },
  { id: "chowk", label: "The chowk", from: 20.2, to: 24.15, scroll: 1.6, poster: "media/kc-journey-3.jpg" },
];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState(0);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    const el = root.current, holder = layer.current;
    if (!el || !holder) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 860px), (hover: none) and (pointer: coarse)").matches;
    const bands = [...el.querySelectorAll<HTMLElement>("[data-band]")];
    const copies = bands.map((b) => b.querySelector<HTMLElement>("[data-copy]"));
    // Portrait (phones, tablets held upright): canvas frames. Otherwise the film.
    const useFrames = !reduce && window.innerWidth / window.innerHeight <= 0.8;
    let video: HTMLVideoElement | null = null, url = "", ready = false, destroyed = false;
    let canvas: HTMLCanvasElement | null = null, ctx: CanvasRenderingContext2D | null = null, drawn = -1;
    const frames: (HTMLImageElement | undefined)[] = new Array(FRAMES.count);
    let top = 0, starts: number[] = [], ends: number[] = [], current = 0, target = 0, last = -1, raf = 0;
    const abort = new AbortController();

    const layout = () => {
      const y = window.scrollY;
      top = el.getBoundingClientRect().top + y;
      starts = bands.map((b) => b.getBoundingClientRect().top + y - top);
      ends = bands.map((b, i) => starts[i] + b.getBoundingClientRect().height);
      // the final band ends when the stage starts to scroll away
      ends[ends.length - 1] -= window.innerHeight;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(holder.clientWidth * dpr);
        canvas.height = Math.round(holder.clientHeight * dpr);
        drawn = -1;
      }
    };

    /** Draws the loaded frame nearest to film time t, cover-fitted. */
    const drawAt = (t: number) => {
      if (!canvas || !ctx) return;
      const want = Math.round(clamp(t, 0, FILM.duration) * FRAMES.fps);
      let idx = -1;
      for (let d = 0; d < FRAMES.count; d++) {
        const a = want - d, b = want + d;
        if (a >= 0 && a < FRAMES.count && frames[a]) { idx = a; break; }
        if (b >= 0 && b < FRAMES.count && frames[b]) { idx = b; break; }
      }
      if (idx < 0 || idx === drawn) return;
      const img = frames[idx]!;
      const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
      const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      if (drawn < 0) setPainted(true);
      drawn = idx;
    };

    const read = () => {
      const y = window.scrollY - top;
      let idx = 0;
      starts.forEach((s, i) => { if (y >= s - window.innerHeight * 0.35) idx = i; });
      const c = CHAPTERS[idx];
      const local = clamp((y - starts[idx]) / Math.max(ends[idx] - starts[idx], 1));
      target = c.from + (c.to - c.from) * local;
      if (idx !== last) { last = idx; setActive(idx); }
      // each chapter's copy fades in as its band arrives and out before the band scrolls away
      const vh = window.innerHeight;
      copies.forEach((node, i) => {
        if (!node) return;
        const fadeIn = i === 0 ? 1 : clamp((y - (starts[i] - vh * 0.45)) / (vh * 0.4));
        // the pinned copy starts to scroll away when the band's bottom reaches the viewport bottom
        const outAt = i === bands.length - 1 ? Infinity : ends[i] - vh;
        const fadeOut = 1 - clamp((y - (outAt - vh * 0.3)) / (vh * 0.3));
        const o = Math.min(fadeIn, fadeOut);
        node.style.opacity = String(o);
        node.style.transform = `translateY(${(1 - fadeIn) * 24}px)`;
        node.style.visibility = o < 0.01 ? "hidden" : "visible";
      });
      if (bar.current) bar.current.style.transform = `scaleX(${clamp(y / Math.max(ends[ends.length - 1], 1))})`;
    };

    const tick = () => {
      if (destroyed) return;
      read();
      if (canvas && ready) {
        current += (target - current) * 0.18;
        drawAt(current);
      } else if (video && ready && !video.seeking) {
        current += (target - current) * 0.18;
        const t = clamp(current, 0, FILM.duration - 0.05);
        if (Math.abs(video.currentTime - t) > (mobile ? 0.03 : 0.01)) {
          try { video.currentTime = t; } catch { /* keep last frame */ }
        }
      }
      raf = requestAnimationFrame(tick);
    };

    // Coarse to fine (every 8th frame, then 4th, 2nd, all), a few at a time,
    // so scrubbing works early and sharpens as the rest arrive.
    const loadFrames = async () => {
      canvas = document.createElement("canvas");
      canvas.className = "absolute inset-0 h-full w-full";
      ctx = canvas.getContext("2d");
      holder.append(canvas);
      layout();
      const order: number[] = [];
      for (const step of [8, 4, 2, 1]) for (let i = 0; i < FRAMES.count; i += step) if (!order.includes(i)) order.push(i);
      let next = 0;
      const worker = async () => {
        while (!destroyed && next < order.length) {
          const i = order[next++];
          const img = new Image();
          img.decoding = "async";
          img.src = framePath(i);
          try {
            await img.decode();
          } catch {
            continue; // a missing frame is filled by its neighbours
          }
          if (destroyed) return;
          frames[i] = img;
          if (!ready) { ready = true; current = target; }
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
    };

    const load = async () => {
      if (reduce) return;
      if (useFrames) return loadFrames();
      try {
        const res = await fetch(mobile ? FILM.mobile : FILM.desktop, { signal: abort.signal });
        if (!res.ok) return;
        const blob = await res.blob();
        if (destroyed) return;
        url = URL.createObjectURL(blob);
        const v = document.createElement("video");
        v.muted = true; v.playsInline = true; v.preload = "auto";
        v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
        v.className = "absolute inset-0 h-full w-full object-cover";
        v.addEventListener("loadedmetadata", () => { ready = true; current = target; v.currentTime = target; }, { once: true });
        v.addEventListener("seeked", () => setPainted(true), { once: true });
        v.src = url;
        holder.append(v);
        video = v;
        // iOS needs a play/pause before seeks paint
        const prime = () => { v.play().then(() => v.pause()).catch(() => {}); };
        window.addEventListener("touchstart", prime, { once: true, passive: true });
      } catch { /* posters stay */ }
    };

    layout();
    raf = requestAnimationFrame(tick);
    void load();
    window.addEventListener("resize", layout);
    return () => {
      destroyed = true;
      abort.abort();
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", layout);
      video?.remove();
      canvas?.remove();
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  const jump = (i: number) => {
    const band = root.current?.querySelectorAll<HTMLElement>("[data-band]")[i];
    if (!band) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: band.getBoundingClientRect().top + window.scrollY + 2, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <section ref={root} id="top" className="relative bg-teak text-lime" aria-label="Kesari Chowk: arriving at the restaurant">
      {/* stage */}
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <div ref={layer} className="absolute inset-0" aria-hidden>
          {CHAPTERS.map((c, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={c.id}
              src={c.poster}
              alt=""
              className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700"
              style={{ opacity: painted ? 0 : active === i || (i === 0 && active === 0) ? 1 : 0 }}
              fetchPriority={i === 0 ? "high" : "auto"}
              loading={i === 0 ? "eager" : "lazy"}
            />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(29,19,14,.55)_0%,rgba(29,19,14,0)_26%,rgba(29,19,14,0)_55%,rgba(29,19,14,.9)_100%)]" />

        {/* chapter rail + progress */}
        <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-5 md:px-10 md:pb-7">
          <nav aria-label="Arrival chapters" className="mx-auto flex max-w-[1440px] justify-start gap-1 overflow-x-auto md:justify-end">
            {CHAPTERS.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onClick={() => jump(i)}
                aria-current={active === i ? "step" : undefined}
                className={`min-h-11 shrink-0 px-3 text-sm transition-colors ${active === i ? "text-lime underline decoration-kesar decoration-2 underline-offset-[6px]" : "text-lime/55 hover:text-lime"}`}
              >
                {c.label}
              </button>
            ))}
          </nav>
          <div className="mx-auto mt-3 h-px max-w-[1440px] bg-lime/15" aria-hidden>
            <span ref={bar} className="block h-full origin-left scale-x-0 bg-kesar" />
          </div>
        </div>
      </div>

      {/* story bands, overlaid on the stage */}
      <div className="relative z-[5] -mt-[100svh]">
        {CHAPTERS.map((c, i) => (
          <article
            key={c.id}
            id={i === 0 ? undefined : c.id}
            data-band
            style={{ minHeight: `${c.scroll * 100}svh` }}
            className="pointer-events-none relative"
          >
            <div className={`sticky top-0 flex min-h-[100svh] items-end px-5 pb-28 pt-28 md:px-10 md:pb-32 ${i === 0 ? "md:items-center" : ""}`}>
              <div className="pointer-events-auto mx-auto w-full max-w-[1440px]">
                <div data-copy className={`max-w-[36rem] ${c.align === "right" ? "md:ml-auto" : ""}`}>
                  <ChapterCopy index={i} />
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ChapterCopy({ index }: { index: number }) {
  const shade = "drop-shadow-[0_4px_24px_rgba(0,0,0,.55)]";
  switch (index) {
    case 0:
      return (
        <>
          <h1 className={`mr text-[clamp(4rem,13vw,11.5rem)] leading-[0.92] text-lime ${shade}`}>
            {SITE.nameMr}
            <span className="sr-only"> — Kesari Chowk Pure Veg</span>
          </h1>
          <p className={`display mt-5 max-w-[26ch] text-[clamp(1.3rem,2.3vw,1.9rem)] text-lime/90 ${shade}`}>{SITE.tagline}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#menu" className="btn btn-gold">See the menu</a>
            <a href="#reserve" className="btn btn-ghost backdrop-blur-sm">Book a table</a>
          </div>
          <p className="mt-8 text-sm text-lime/60">Scroll to arrive</p>
        </>
      );
    case 1:
      return (
        <>
          <h2 className={`display text-[clamp(2.4rem,5vw,4.6rem)] leading-[1] ${shade}`}>Pull in off the highway</h2>
          <p className={`mt-5 max-w-[40ch] text-lg text-lime/85 ${shade}`}>
            A single storey of lime plaster and clay tile, set back in the sugarcane, with parking right at the forecourt.
          </p>
        </>
      );
    case 2:
      return (
        <>
          <h2 className={`display text-[clamp(2.4rem,5vw,4.6rem)] leading-[1] ${shade}`}>Up the steps, through the doors</h2>
          <p className={`mt-5 max-w-[40ch] text-lg text-lime/85 ${shade}`}>
            The lantern marks the door. Inside, the hall runs all the way round, with windows onto the fields.
          </p>
        </>
      );
    default:
      return (
        <>
          <h2 className={`display text-[clamp(2.4rem,5vw,4.6rem)] leading-[1] ${shade}`}>Then the chowk opens to the sky</h2>
          <p className={`mt-5 max-w-[40ch] text-lg text-lime/85 ${shade}`}>
            Tables ring the chowk, so every seat looks onto terracotta, palms and the evening light.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#reserve" className="btn btn-gold">Book a table</a>
            <a href="#menu" className="btn btn-ghost backdrop-blur-sm">See the menu</a>
          </div>
        </>
      );
  }
}
