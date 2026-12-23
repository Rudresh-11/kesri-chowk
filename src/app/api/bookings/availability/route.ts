import { NextResponse } from "next/server";
import { supabaseAdmin, withNetworkRetry } from "@/lib/supabase/admin";
import { siteRestaurantId } from "@/lib/site/server";
import { BOOKING_MESSAGES, DateSchema } from "@/lib/site/booking";
import { jsonError, noStore } from "@/lib/site/api";

export const dynamic = "force-dynamic";

/** Seats left at each bookable time on a day. Times already past today are left out. */
export async function GET(req: Request) {
  const date = DateSchema.safeParse(new URL(req.url).searchParams.get("date"));
  if (!date.success) return jsonError(400, "bad_request", "Pick a day.");

  const restaurantId = await siteRestaurantId();
  if (!restaurantId) return jsonError(503, "unavailable", BOOKING_MESSAGES.unavailable);

  const { data, error } = await withNetworkRetry(() =>
    supabaseAdmin().rpc("booking_availability", { p_restaurant_id: restaurantId, p_date: date.data }),
  );
  if (error) {
    if (error.code !== "PGRST202") console.error("booking_availability failed", { code: error.code, message: error.message });
    return jsonError(503, "unavailable", BOOKING_MESSAGES.unavailable);
  }
  const slots = ((data ?? []) as { slot: string; seats_left: number }[]).map((r) => ({
    time: r.slot.slice(0, 5),
    seatsLeft: r.seats_left,
  }));
  return NextResponse.json({ date: date.data, slots }, { headers: noStore });
}
