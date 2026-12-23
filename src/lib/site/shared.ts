/* Public-site types shared by server loaders and client components. */
import type { GuestMenu } from "@/lib/qr/shared";

export type PublicReview = { rating: number; comment: string | null; name: string | null; createdAt: string };
/** counts[0] = 1-star … counts[4] = 5-star, over every published review. */
export type ReviewSummary = { average: number; count: number; counts: [number, number, number, number, number]; latest: PublicReview[] };
export type MostServedDish = { id: string; name: string; imageUrl: string | null; quantity: number };

export type SiteData = {
  menu: Omit<GuestMenu, "tableLabel"> | null;
  reviews: ReviewSummary;
  mostServed: MostServedDish[];
};

export const NO_REVIEWS: ReviewSummary = { average: 0, count: 0, counts: [0, 0, 0, 0, 0], latest: [] };

/** 4.25 -> "4.3"; one decimal, as people expect for star averages. */
export const ratingLabel = (avg: number) => (Math.round(avg * 10) / 10).toFixed(1);

export const starsLabel = (n: number) => `Rated ${ratingLabel(n).replace(/\.0$/, "")} out of 5`;

export const SEATING = [
  { id: "courtyard", name: "Courtyard edge", note: "Along the railing, facing the urns and the open sky" },
  { id: "window", name: "Window table", note: "Against the glass, looking over the cane fields" },
  { id: "hall", name: "Inside the hall", note: "Under the roof, closest to the kitchen pass" },
  { id: "family", name: "Family table", note: "Joined tables for larger groups" },
] as const;
export type SeatingId = (typeof SEATING)[number]["id"];
