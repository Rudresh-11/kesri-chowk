import Stars from "./Stars";
import { ratingLabel, type ReviewSummary } from "@/lib/site/shared";

const month = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/**
 * Guest reviews the restaurant has approved. Every one comes from a served
 * table order. Renders nothing until there is one.
 */
export default function Reviews({ reviews, compact = false }: { reviews: ReviewSummary; compact?: boolean }) {
  if (!reviews.count) return null;
  const shown = compact ? reviews.latest.slice(0, 4) : reviews.latest;
  const titleId = compact ? "reviews-compact" : "reviews-title";
  // scripts/sample-reviews.mjs adds "[SAMPLE] …" reviews for previewing: say so.
  const hasSamples = reviews.latest.some((r) => r.name?.startsWith("[SAMPLE]"));
  return (
    <section id={compact ? undefined : "reviews"} aria-labelledby={titleId} className={compact ? "" : "bg-teak-2 py-20 md:py-28"}>
      <div className={compact ? "" : "mx-auto max-w-[1440px] px-5 md:px-10"}>
        <div className={compact ? "" : "flex flex-col gap-6 md:flex-row md:items-end md:justify-between"}>
          <h2 id={titleId} className={compact ? "display text-2xl" : "display text-[clamp(2.2rem,4.5vw,3.8rem)]"}>
            What guests say
          </h2>
          <p className={`flex items-center gap-3 ${compact ? "mt-2" : ""}`}>
            <span className={`display tabular-nums text-kesar ${compact ? "text-3xl" : "text-5xl"}`}>{ratingLabel(reviews.average)}</span>
            <span>
              <Stars value={reviews.average} size={compact ? "size-4" : "size-5"} />
              <span className="block text-sm text-lime/60">
                from {reviews.count} {reviews.count === 1 ? "review" : "reviews"}
              </span>
            </span>
          </p>
        </div>

        {hasSamples && (
          <p className="mt-4 rounded-xl border border-kesar/40 px-4 py-2 text-sm text-kesar-soft">
            Sample reviews, shown to preview this section. Real guest reviews will replace them.
          </p>
        )}

        <ul className={compact ? "mt-5 space-y-5" : "mt-10 gap-8 sm:columns-2 lg:columns-3"}>
          {shown.map((r, i) => (
            <li key={i} className={`break-inside-avoid border-t border-lime/10 pt-5 ${compact ? "" : "mb-8"}`}>
              <Stars value={r.rating} />
              {r.comment && <blockquote className={`mt-3 leading-relaxed ${compact ? "" : "text-lg"}`}>{r.comment}</blockquote>}
              <p className="mt-3 text-sm text-lime/60">
                {r.name ?? "A guest"}, {month(r.createdAt)}
                {!r.name?.startsWith("[SAMPLE]") && (
                <span className="ml-2 inline-flex items-center gap-1 text-cane">
                  <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
                    <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Ate here
                </span>
                )}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
