"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { formatRupees, type GuestMenu } from "@/lib/qr/shared";

/** The live menu (the same one guests order from at their table), to browse only. */
export default function Menu({ menu }: { menu: Omit<GuestMenu, "tableLabel"> | null }) {
  const categories = menu?.categories ?? [];
  const [cat, setCat] = useState(categories[0]?.id);
  const current = categories.find((c) => c.id === cat) ?? categories[0];
  const dishes = current?.items ?? [];
  const featured = dishes.find((d) => d.imageUrl) ?? dishes[0];
  const rest = dishes.filter((d) => d !== featured);

  return (
    <section id="menu" className="relative bg-teak-2 py-24 md:py-32" aria-labelledby="menu-title">
      <div className="mx-auto max-w-[1440px] px-5 md:px-10">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h2 id="menu-title" className="display text-[clamp(2.6rem,5.5vw,5rem)]">The kitchen</h2>
            <p className="mt-3 max-w-[52ch] text-lime/70">
              Everything here is pure vegetarian. To order, sit down and scan the QR code on your table: your food comes
              straight from the kitchen, and you pay at the counter.
            </p>
          </div>
        </div>

        {!current ? (
          <p className="mt-10 text-lime/70">The menu will be back here shortly. Ask us at the counter what&apos;s cooking today.</p>
        ) : (
          <>
            <div className="sticky top-16 z-20 -mx-5 mt-10 bg-teak-2/90 px-5 py-3 backdrop-blur md:top-20 md:mx-0 md:px-0">
              <div role="tablist" aria-label="Menu sections" className="no-scrollbar flex gap-2 overflow-x-auto">
                {categories.map((c) => (
                  <button
                    key={c.id}
                    role="tab"
                    aria-selected={current.id === c.id}
                    aria-controls="menu-panel"
                    onClick={() => setCat(c.id)}
                    className={`chip shrink-0 ${current.id === c.id ? "!border-lime !bg-lime !text-teak" : ""}`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                id="menu-panel"
                role="tabpanel"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: [0.2, 0.7, 0.1, 1] }}
                className="mt-10 grid gap-10 lg:grid-cols-12 lg:gap-14"
              >
                {featured && (
                  <article className="lg:col-span-5">
                    {featured.imageUrl && (
                      <div className="grain overflow-hidden rounded-[28px]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL, no optimizer */}
                        <img src={featured.imageUrl} alt={featured.name} className="aspect-square w-full object-cover" />
                      </div>
                    )}
                    <div className="mt-6 flex items-start justify-between gap-4">
                      <h3 className="display text-3xl md:text-4xl">{featured.name}</h3>
                      <p className="display shrink-0 text-2xl text-kesar">{formatRupees(featured.pricePaise)}</p>
                    </div>
                    {featured.description && <p className="mt-3 max-w-[50ch] leading-relaxed text-lime/75">{featured.description}</p>}
                    {featured.portionsLeft === 0 && <p className="mt-3 font-semibold text-[#ec8a6f]">Sold out today</p>}
                  </article>
                )}

                <div className={featured ? "lg:col-span-7" : "lg:col-span-12"}>
                  {rest.length > 0 && (
                    <ul className="divide-y divide-lime/10 border-y border-lime/10">
                      {rest.map((d) => (
                        <li key={d.id} className="flex items-start gap-4 py-6">
                          {d.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL, no optimizer
                            <img src={d.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" loading="lazy" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-4">
                              <h4 className="display text-[1.45rem] leading-tight">{d.name}</h4>
                              <span className="shrink-0 tabular-nums text-lime/90">{formatRupees(d.pricePaise)}</span>
                            </div>
                            {d.description && <p className="mt-1.5 max-w-[56ch] text-[0.97rem] leading-relaxed text-lime/65">{d.description}</p>}
                            {d.portionsLeft === 0 && <p className="mt-2 text-sm font-semibold text-[#ec8a6f]">Sold out today</p>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </>
        )}
      </div>
    </section>
  );
}
