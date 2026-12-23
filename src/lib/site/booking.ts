/* Booking and review request shapes, shared by the API routes and the forms. */
import { z } from "zod";
import { TokenSchema } from "@/lib/qr/schemas";

export const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Bookable times, as in private.booking_slots(): 12:00-15:00 and 19:00-22:00 every half hour. */
export const SlotSchema = z.string().regex(/^(?:(?:1[2-4]|19|2[01]):(?:00|30)|15:00|22:00)$/);

/** "98765 43210", "+91 98765-43210" -> "9876543210"; null if it isn't an Indian mobile number. */
export function normalisePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export const BookingSchema = z.object({
  date: DateSchema,
  slot: SlotSchema,
  guests: z.number().int().min(1).max(12),
  seating: z.enum(["courtyard", "window", "hall", "family"]),
  name: z.string().trim().min(2, "Enter the name for the booking").max(60),
  phone: z.string().transform((v, ctx) => normalisePhone(v) ?? (ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile number" }), z.NEVER)),
  email: z.union([z.literal(""), z.string().trim().email("Check the email address").max(120)]).optional(),
  note: z.string().trim().max(300).optional(),
});
export type BookingInput = z.input<typeof BookingSchema>;

export const ReviewSchema = z.object({
  orderToken: TokenSchema,
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
  // "[SAMPLE]" marks preview reviews (scripts/sample-reviews.mjs): a guest can't use it.
  name: z
    .string()
    .max(60)
    .transform((v) => v.replace(/\[\s*sample\s*\]/gi, "").trim().slice(0, 40))
    .optional(),
});

export type BookingErrorCode = "slot_full" | "too_many_bookings" | "bad_request" | "unavailable" | "server_error";
export type ReviewErrorCode = "not_served" | "already_reviewed" | "invalid_order" | "bad_request" | "server_error";

export const BOOKING_MESSAGES: Record<BookingErrorCode, string> = {
  slot_full: "That time just filled up. Pick another time or fewer guests.",
  too_many_bookings: "This number already has 3 bookings coming up. Call us to add another.",
  bad_request: "Something in the booking isn't right. Check the day, time and your details.",
  unavailable: "Online booking isn't open right now. Call us and we'll keep a table for you.",
  server_error: "The booking didn't go through. Try again, or call us.",
};

export const REVIEW_MESSAGES: Record<ReviewErrorCode, string> = {
  not_served: "You can rate this order once it has been served.",
  already_reviewed: "You've already rated this order. Thank you!",
  invalid_order: "We couldn't find this order.",
  bad_request: "Pick a star rating first.",
  server_error: "Your rating didn't send. Try again.",
};

/** "19:30" -> "7:30 pm" */
export const slotLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

/** Today's date (YYYY-MM-DD) in the restaurant's timezone. */
export const todayIn = (timeZone = "Asia/Kolkata", now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** n days after a YYYY-MM-DD date. */
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
