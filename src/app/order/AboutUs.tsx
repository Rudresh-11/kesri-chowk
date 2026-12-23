import Link from "next/link";
import MostOrdered from "@/components/MostOrdered";
import Reviews from "@/components/reviews/Reviews";
import type { MostServedDish, ReviewSummary } from "@/lib/site/shared";

const PHOTOS = [
  { src: "media/kc-aerial.jpg", alt: "Kesari Chowk from above, a clay-tile roof among the cane fields" },
  { src: "media/courtyard-dusk-sm.jpg", alt: "The open courtyard at dusk, with tables around it" },
  { src: "media/kc-facade.jpg", alt: "The front of the restaurant, with its Marathi signboard" },
  { src: "media/real-window-seats.jpg", alt: "Window tables looking over the fields" },
];

/** A little of the restaurant for guests waiting on their food: photos, most ordered, reviews, a way to the full site. */
export default function AboutUs({ reviews, mostServed }: { reviews: ReviewSummary; mostServed: MostServedDish[] }) {
  return (
    <section aria-labelledby="about-title" className="mt-14 border-t border-teak-3 pt-10">
      <h2 id="about-title" className="display text-3xl">While you wait</h2>
      <p className="mt-2 leading-relaxed text-lime-dim">
        Kesari Chowk is a pure-veg Maharashtrian kitchen set back in the sugarcane: one storey of lime plaster and clay tile around an
        open chowk.
      </p>
      <div className="no-scrollbar -mx-5 mt-5 flex snap-x gap-3 overflow-x-auto px-5">
        {PHOTOS.map((p) => (
          // eslint-disable-next-line @next/next/no-img-element -- static asset, images are unoptimized
          <img key={p.src} src={p.src} alt={p.alt} loading="lazy" className="h-44 w-64 shrink-0 snap-start rounded-2xl object-cover" />
        ))}
      </div>

      {mostServed.length > 0 && (
        <div className="mt-10">
          <MostOrdered dishes={mostServed} compact />
        </div>
      )}
      {reviews.count > 0 && (
        <div className="mt-10">
          <Reviews reviews={reviews} compact />
        </div>
      )}

      <Link
        href="/"
        className="mt-10 flex min-h-12 items-center justify-center rounded-full border border-teak-3 px-5 text-center font-semibold hover:border-lime-dim"
      >
        See our story, photos and how to find us
      </Link>
    </section>
  );
}
