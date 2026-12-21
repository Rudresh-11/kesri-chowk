"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CATEGORIES, MENU, inr, type CategoryId, type Dish } from "@/data/menu";
import { useCart } from "@/lib/cart";

export function Stepper({ dish, size = "md" }: { dish: Dish; size?: "sm" | "md" }) {
  const { qtyOf, add, setQty } = useCart();
  const q = qtyOf(dish.id);
  const h = size === "sm" ? "h-9" : "h-10";
  if (!q)
    return (
      <button onClick={() => add(dish)} className={`btn btn-ghost ${h} px-4 py-0 text-sm`} aria-label={`Add ${dish.name} to your order`}>
        Add
      </button>
    );
  return (
    <div className={`flex ${h} items-center rounded-full bg-lime text-teak`} role="group" aria-label={`${dish.name} quantity`}>
      <button onClick={() => setQty(dish.id, q - 1)} className="grid h-full w-10 place-items-center text-lg" aria-label={`Remove one ${dish.name}`}>−</button>
      <span className="w-6 text-center text-sm font-bold tabular-nums" aria-live="polite">{q}</span>
      <button onClick={() => add(dish)} className="grid h-full w-10 place-items-center text-lg" aria-label={`Add one more ${dish.name}`}>+</button>
    </div>
  );
}

function Heat({ n = 0 }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="inline-flex items-center gap-0.5" title={`Heat ${n} of 3`} aria-label={`Heat ${n} of 3`}>
      {[1, 2, 3].map((i) => (
        <svg key={i} viewBox="0 0 10 14" className={`h-3 w-2.5 ${i <= n ? "text-laterite" : "text-lime/15"}`} aria-hidden>
          <path fill="currentColor" d="M5 1c0 2 4 3 4 7a4 4 0 0 1-8 0c0-2 1-3 2-4 0 1 1 2 2 2 0-2-1-3 0-5Z" />
        </svg>
      ))}
    </span>
  );
}

export default function Menu() {
  const [cat, setCat] = useState<CategoryId>("thali");
  const dishes = MENU.filter((d) => d.category === cat);
  const featured = dishes.find((d) => d.image) ?? dishes[0];
  const rest = dishes.filter((d) => d !== featured);
  const category = CATEGORIES.find((c) => c.id === cat)!;

  return (
    <section id="menu" className="relative bg-teak-2 py-24 md:py-32" aria-labelledby="menu-title">
      <div className="mx-auto max-w-[1440px] px-5 md:px-10">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h2 id="menu-title" className="display text-[clamp(2.6rem,5.5vw,5rem)]">The kitchen</h2>
            <p className="mt-3 max-w-[46ch] text-lime/70">Order for pickup, delivery, or straight to your table. Everything on this menu is vegetarian; dishes marked Jain can be made without onion and garlic.</p>
          </div>
        </div>

        <div className="sticky top-16 z-20 -mx-5 mt-10 bg-teak-2/90 px-5 py-3 backdrop-blur md:top-20 md:mx-0 md:px-0">
          <div role="tablist" aria-label="Menu sections" className="no-scrollbar flex gap-2 overflow-x-auto">
            {CATEGORIES.map((c) => (
              <button
                key={c.id} role="tab" aria-selected={cat === c.id} aria-controls="menu-panel"
                onClick={() => setCat(c.id)}
                className={`chip shrink-0 ${cat === c.id ? "!border-lime !bg-lime !text-teak" : ""}`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={cat} id="menu-panel" role="tabpanel"
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.35, ease: [0.2, 0.7, 0.1, 1] }}
            className="mt-10 grid gap-10 lg:grid-cols-12 lg:gap-14"
          >
            <article className="lg:col-span-5">
              {featured.image && (
                <div className="grain overflow-hidden rounded-[28px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={featured.image} alt={featured.name} className="aspect-square w-full object-cover" />
                </div>
              )}
              <div className="mt-6 flex items-start justify-between gap-4">
                <div>
                  <h3 className="display text-3xl md:text-4xl">{featured.name}</h3>
                  {featured.nameMr && <p className="mr mt-1 text-xl text-kesar">{featured.nameMr}</p>}
                </div>
                <p className="display shrink-0 text-2xl text-kesar">{inr(featured.price)}</p>
              </div>
              <p className="mt-3 max-w-[50ch] leading-relaxed text-lime/75">{featured.desc}</p>
              <div className="mt-5 flex items-center gap-4">
                <Stepper dish={featured} />
                <Heat n={featured.heat} />
                {featured.jain && <span className="text-sm text-cane">Jain on request</span>}
              </div>
            </article>

            <div className="lg:col-span-7">
              <p className="display text-xl text-lime/60">{category.blurb}</p>
              <ul className="mt-4 divide-y divide-lime/10 border-y border-lime/10">
                {rest.map((d) => (
                  <li key={d.id} className="flex items-start gap-4 py-6">
                    {d.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={d.image} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" loading="lazy" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-4">
                        <h4 className="display text-[1.45rem] leading-tight">
                          {d.name}
                          {d.nameMr && <span className="mr ml-3 text-lg text-kesar/90">{d.nameMr}</span>}
                        </h4>
                        <span className="shrink-0 tabular-nums text-lime/90">{inr(d.price)}</span>
                      </div>
                      <p className="mt-1.5 max-w-[56ch] text-[0.97rem] leading-relaxed text-lime/65">{d.desc}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-4">
                        <Stepper dish={d} size="sm" />
                        <Heat n={d.heat} />
                        {d.jain && <span className="text-sm text-cane">Jain on request</span>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
