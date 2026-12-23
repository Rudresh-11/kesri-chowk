import type { MostServedDish } from "@/lib/site/shared";

/** The dishes served most in the last 30 days. Renders nothing until something has been served. */
export default function MostOrdered({ dishes, compact = false }: { dishes: MostServedDish[]; compact?: boolean }) {
  if (!dishes.length) return null;
  return (
    <section
      id={compact ? undefined : "most-ordered"}
      aria-labelledby={compact ? "most-ordered-compact" : "most-ordered-title"}
      className={compact ? "" : "bg-teak py-20 md:py-28"}
    >
      <div className={compact ? "" : "mx-auto max-w-[1440px] px-5 md:px-10"}>
        <h2
          id={compact ? "most-ordered-compact" : "most-ordered-title"}
          className={compact ? "display text-2xl" : "display text-[clamp(2.2rem,4.5vw,3.8rem)]"}
        >
          Most ordered this month
        </h2>
        {!compact && <p className="mt-3 max-w-[50ch] text-lime/70">What our guests asked for most over the last 30 days, counted from the kitchen&apos;s served orders.</p>}
        <ol className={compact ? "mt-4 space-y-3" : "mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3"}>
          {dishes.map((d, i) => (
            <li key={d.id} className={compact ? "flex items-center gap-4" : ""}>
              {d.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL, no optimizer
                <img
                  src={d.imageUrl}
                  alt=""
                  loading="lazy"
                  className={compact ? "size-16 shrink-0 rounded-2xl object-cover" : "aspect-[4/3] w-full rounded-[24px] object-cover"}
                />
              ) : (
                <span aria-hidden className={compact ? "size-16 shrink-0 rounded-2xl bg-teak-3" : "block aspect-[4/3] w-full rounded-[24px] bg-teak-2"} />
              )}
              <div className={compact ? "min-w-0" : "mt-4 flex items-baseline gap-3"}>
                <span className={compact ? "text-sm text-lime-dim" : "display text-3xl text-kesar tabular-nums"}>
                  {compact ? `#${i + 1}` : i + 1}
                  <span className="sr-only">.</span>
                </span>
                <span className={compact ? "block font-semibold" : "block"}>
                  <span className={compact ? "" : "display block text-2xl leading-tight"}>{d.name}</span>
                  <span className={`block text-lime/60 ${compact ? "text-sm font-normal" : "mt-1"}`}>
                    Served {d.quantity} {d.quantity === 1 ? "time" : "times"}
                  </span>
                </span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
