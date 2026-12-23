"use client";

import { useMemo, useState } from "react";
import Stars from "./Stars";
import { ratingLabel, type PublicReview, type ReviewSummary } from "@/lib/site/shared";

type Sort = "newest" | "highest" | "lowest";

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

const AVATAR = ["bg-kesar text-teak", "bg-cane text-teak", "bg-laterite text-lime", "bg-dusk text-lime", "bg-kesar-soft text-teak"];
const isSample = (r: PublicReview) => !!r.name?.startsWith("[SAMPLE]");

function Avatar({ name }: { name: string | null }) {
  const clean = (name ?? "").replace(/^\[SAMPLE\]\s*/, "").trim();
  const letter = (clean[0] ?? "G").toUpperCase();
  let h = 0;
  for (const c of clean) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full font-bold ${AVATAR[h % AVATAR.length]}`}>
      {letter}
    </span>
  );
}

/**
 * Guest reviews the restaurant has approved, with a breakdown by stars that
 * filters the list. Every real one comes from a served table order.
 * Renders nothing until there is one.
 */
export default function Reviews({ reviews, compact = false }: { reviews: ReviewSummary; compact?: boolean }) {
  const [stars, setStars] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>("newest");
  const pageSize = compact ? 3 : 6;
  const [shown, setShown] = useState(pageSize);

  const list = useMemo(() => {
    const l = reviews.latest.filter((r) => stars === null || r.rating === stars);
    if (sort === "highest") return [...l].sort((a, b) => b.rating - a.rating || b.createdAt.localeCompare(a.createdAt));
    if (sort === "lowest") return [...l].sort((a, b) => a.rating - b.rating || b.createdAt.localeCompare(a.createdAt));
    return l;
  }, [reviews.latest, stars, sort]);

  if (!reviews.count) return null;
  const hasSamples = reviews.latest.some(isSample);
  const titleId = compact ? "reviews-compact" : "reviews-title";
  const pick = (n: number | null) => {
    setStars((cur) => (cur === n ? null : n));
    setShown(pageSize);
  };

  return (
    <section id={compact ? undefined : "reviews"} aria-labelledby={titleId} className={compact ? "" : "bg-teak-2 py-20 md:py-28"}>
      <div className={compact ? "" : "mx-auto max-w-[1440px] px-5 md:px-10"}>
        <h2 id={titleId} className={compact ? "display text-2xl" : "display text-[clamp(2.2rem,4.5vw,3.8rem)]"}>
          What guests say
        </h2>
        {hasSamples && (
          <p className="mt-4 rounded-xl border border-kesar/40 px-4 py-2 text-sm text-kesar-soft">
            Sample reviews, shown to preview this section. Real guest reviews will replace them.
          </p>
        )}

        <div className={compact ? "mt-5" : "mt-10 grid gap-10 lg:grid-cols-12 lg:gap-16"}>
          {/* Summary and breakdown */}
          <div className={compact ? "" : "lg:sticky lg:top-28 lg:col-span-4 lg:self-start"}>
            <div className="flex items-center gap-4">
              <p className={`display tabular-nums leading-none ${compact ? "text-5xl" : "text-7xl"}`}>{ratingLabel(reviews.average)}</p>
              <div>
                <Stars value={reviews.average} size={compact ? "size-4" : "size-5"} />
                <p className="mt-1 text-sm text-lime/60">
                  {reviews.count} {reviews.count === 1 ? "review" : "reviews"}
                </p>
              </div>
            </div>

            <ul className="mt-6 space-y-1" aria-label="Reviews by star rating">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = reviews.counts[n - 1];
                const pct = reviews.count ? (c / reviews.count) * 100 : 0;
                const on = stars === n;
                return (
                  <li key={n}>
                    <button
                      type="button"
                      onClick={() => pick(n)}
                      aria-pressed={on}
                      aria-label={`${n}-star reviews: ${c}`}
                      className={`grid min-h-9 w-full grid-cols-[2.5rem_1fr_2.5rem] items-center gap-3 rounded-lg px-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-kesar ${
                        on ? "bg-lime/10" : "hover:bg-lime/5"
                      }`}
                    >
                      <span className={`text-left tabular-nums ${on ? "font-bold text-lime" : "text-lime/75"}`}>{n} ★</span>
                      <span className="h-2.5 overflow-hidden rounded-full bg-lime/10">
                        <span className="block h-full rounded-full bg-kesar" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="text-right tabular-nums text-lime/60">{c}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!compact && (
              <p className="mt-4 text-sm text-lime/50">
                Tap a row to see only those reviews.{!hasSamples && " Every review comes from a guest who ordered at their table."}
              </p>
            )}
          </div>

          {/* List */}
          <div className={compact ? "mt-6" : "min-w-0 lg:col-span-8"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-lime/75" aria-live="polite">
                {stars === null ? (
                  "All reviews"
                ) : (
                  <>
                    {stars}-star reviews ({reviews.counts[stars - 1]}){" "}
                    <button type="button" onClick={() => pick(null)} className="ml-1 font-semibold text-kesar underline underline-offset-4">
                      Show all
                    </button>
                  </>
                )}
              </p>
              <label className="flex items-center gap-2 text-sm text-lime/70">
                Sort
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as Sort);
                    setShown(pageSize);
                  }}
                  className="min-h-10 rounded-full border border-lime/20 bg-teak px-3 text-lime focus:border-kesar focus:outline-none"
                >
                  <option value="newest">Newest</option>
                  <option value="highest">Highest rated</option>
                  <option value="lowest">Lowest rated</option>
                </select>
              </label>
            </div>

            {list.length === 0 ? (
              <p className="mt-6 text-lime/60">No {stars}-star reviews yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-lime/10 border-y border-lime/10">
                {list.slice(0, shown).map((r, i) => (
                  <li key={`${r.createdAt}-${i}`} className="py-5">
                    <div className="flex items-center gap-3">
                      <Avatar name={r.name} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{r.name ?? "A guest"}</p>
                        <p className="flex flex-wrap items-center gap-x-2 text-sm text-lime/55">
                          <Stars value={r.rating} size="size-3.5" />
                          <span>{dateLabel(r.createdAt)}</span>
                          {!isSample(r) && <span className="text-cane">Ate here</span>}
                        </p>
                      </div>
                    </div>
                    {r.comment ? (
                      <p className="mt-3 max-w-[65ch] leading-relaxed">{r.comment}</p>
                    ) : (
                      <p className="mt-3 text-sm italic text-lime/50">Rated without a comment.</p>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {list.length > shown && (
              <button
                type="button"
                onClick={() => setShown((n) => n + pageSize * 2)}
                className="mt-5 min-h-11 rounded-full border border-lime/25 px-5 font-semibold hover:border-lime/60"
              >
                Show more reviews ({list.length - shown})
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
