"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const PHOTOS = [
  { src: "media/courtyard-dusk.jpg", alt: "The courtyard at dusk, lamps lit under the scalloped eave", span: "md:col-span-8 md:row-span-2", ratio: "aspect-[16/10] md:aspect-auto md:h-full" },
  { src: "media/thali.jpg", alt: "The Kesari thali on a brass plate", span: "md:col-span-4", ratio: "aspect-square" },
  { src: "media/misal.jpg", alt: "Kolhapuri misal pav", span: "md:col-span-4", ratio: "aspect-square" },
  { src: "media/kc-facade.jpg", alt: "The entrance at golden hour, under the Kesari Chowk sign", span: "md:col-span-3", ratio: "aspect-[3/4]" },
  { src: "media/puran.jpg", alt: "Puran poli with ghee", span: "md:col-span-5", ratio: "aspect-[5/4]" },
  { src: "media/kc-aerial.jpg", alt: "The restaurant from above, among the sugarcane fields", span: "md:col-span-4", ratio: "aspect-[4/5]" },
  { src: "media/chaas.jpg", alt: "Masala chaas and kokum sharbat", span: "md:col-span-4", ratio: "aspect-square" },
  { src: "media/paneer.jpg", alt: "Paneer butter masala in a copper handi", span: "md:col-span-4", ratio: "aspect-square" },
  { src: "media/biryani.jpg", alt: "Veg dum biryani in a clay pot", span: "md:col-span-4", ratio: "aspect-square" },
];

export default function Gallery() {
  const [open, setOpen] = useState<number | null>(null);
  const go = useCallback((d: number) => setOpen((i) => (i === null ? i : (i + d + PHOTOS.length) % PHOTOS.length)), []);
  useEffect(() => {
    if (open === null) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, go]);

  return (
    <section id="gallery" className="bg-teak-2 py-24 md:py-32" aria-labelledby="gallery-title">
      <div className="mx-auto max-w-[1440px] px-5 md:px-10">
        <h2 id="gallery-title" className="display text-[clamp(2.4rem,5vw,4.4rem)]">An evening at Kesari Chowk</h2>
        <div className="mt-12 grid grid-cols-2 gap-3 md:grid-cols-12 md:gap-4">
          {PHOTOS.map((p, i) => (
            <button key={p.src} onClick={() => setOpen(i)} className={`grain group relative overflow-hidden rounded-2xl md:rounded-3xl ${p.span} ${i === 0 ? "col-span-2" : ""}`} aria-label={`View larger: ${p.alt}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.src} alt={p.alt} loading="lazy" className={`w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.03] ${p.ratio}`} />
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {open !== null && (
          <motion.div
            role="dialog" aria-modal="true" aria-label={PHOTOS[open].alt}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4 md:p-12"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(null)}
          >
            <motion.figure key={open} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="max-h-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={PHOTOS[open].src} alt={PHOTOS[open].alt} className="max-h-[80vh] w-auto rounded-2xl object-contain" />
              <figcaption className="mt-4 flex items-center justify-between gap-4 text-lime/75">
                <span>{PHOTOS[open].alt}</span>
                <span className="flex gap-2">
                  <button onClick={() => go(-1)} className="grid h-10 w-10 place-items-center rounded-full border border-lime/30" aria-label="Previous photo">‹</button>
                  <button onClick={() => go(1)} className="grid h-10 w-10 place-items-center rounded-full border border-lime/30" aria-label="Next photo">›</button>
                  <button onClick={() => setOpen(null)} className="grid h-10 w-10 place-items-center rounded-full border border-lime/30" aria-label="Close">✕</button>
                </span>
              </figcaption>
            </motion.figure>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
