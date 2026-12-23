import "server-only";
import { cache } from "react";
import { menuImageUrl, supabaseAdmin, withNetworkRetry } from "@/lib/supabase/admin";
import { getRestaurantMenu } from "@/lib/qr/server";
import { NO_REVIEWS, type MostServedDish, type ReviewSummary, type SiteData } from "./shared";

/** The one restaurant this site is for (Kesari Chowk): the oldest row. */
export const siteRestaurantId = cache(async (): Promise<string | null> => {
  const { data, error } = await withNetworkRetry(() =>
    supabaseAdmin().from("restaurants").select("id").order("created_at", { ascending: true }).limit(1).maybeSingle(),
  );
  if (error) {
    console.error("site: restaurant lookup failed", error.message);
    return null;
  }
  return data?.id ?? null;
});

/** Published reviews: average, count and star breakdown over all of them, and the newest few for the page. */
export async function getReviewSummary(restaurantId: string, latest = 100): Promise<ReviewSummary> {
  const { data, error } = await withNetworkRetry(() =>
    supabaseAdmin()
      .from("reviews")
      .select("rating, comment, guest_name, created_at")
      .eq("restaurant_id", restaurantId)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(2000),
  );
  if (error) {
    // Before the reviews migration is applied the table doesn't exist: show no reviews.
    console.warn("site: reviews not loaded:", error.message);
    return NO_REVIEWS;
  }
  const rows = data ?? [];
  if (!rows.length) return NO_REVIEWS;
  const counts: ReviewSummary["counts"] = [0, 0, 0, 0, 0];
  for (const r of rows) counts[r.rating - 1]++;
  return {
    average: rows.reduce((s, r) => s + r.rating, 0) / rows.length,
    count: rows.length,
    counts,
    latest: rows.slice(0, latest).map((r) => ({ rating: r.rating, comment: r.comment, name: r.guest_name, createdAt: r.created_at })),
  };
}

/** Dishes served most in the last 30 days (served orders only). */
export async function getMostServed(restaurantId: string, limit = 3): Promise<MostServedDish[]> {
  const { data, error } = await withNetworkRetry(() =>
    supabaseAdmin().rpc("most_served", { p_restaurant_id: restaurantId, p_days: 30, p_limit: limit }),
  );
  if (error) {
    console.warn("site: most served not loaded:", error.message);
    return [];
  }
  return ((data ?? []) as { menu_item_id: string; name: string; image_path: string | null; quantity: number }[]).map((r) => ({
    id: r.menu_item_id,
    name: r.name,
    imageUrl: menuImageUrl(r.image_path),
    quantity: Number(r.quantity),
  }));
}

/** Reviews and most-ordered for the guest order page (it has its own menu). Never throws. */
export async function getSiteExtras(): Promise<Omit<SiteData, "menu">> {
  const id = await siteRestaurantId().catch(() => null);
  if (!id) return { reviews: NO_REVIEWS, mostServed: [] };
  const [reviews, mostServed] = await Promise.all([getReviewSummary(id, 30).catch(() => NO_REVIEWS), getMostServed(id).catch(() => [])]);
  return { reviews, mostServed };
}

/** Everything the public pages show. Never throws: a failed part is just left out. */
export async function getSiteData(): Promise<SiteData> {
  const id = await siteRestaurantId().catch((e) => {
    console.error("site: restaurant lookup failed", e);
    return null;
  });
  if (!id) return { menu: null, reviews: NO_REVIEWS, mostServed: [] };
  const [menu, reviews, mostServed] = await Promise.all([
    getRestaurantMenu(id).catch((e) => {
      console.error("site: menu not loaded", e);
      return null;
    }),
    getReviewSummary(id).catch(() => NO_REVIEWS),
    getMostServed(id).catch(() => []),
  ]);
  return { menu, reviews, mostServed };
}
