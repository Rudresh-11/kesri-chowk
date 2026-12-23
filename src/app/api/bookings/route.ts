import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { siteRestaurantId } from "@/lib/site/server";
import { BOOKING_MESSAGES, BookingSchema } from "@/lib/site/booking";
import { jsonError, noStore, raisedCode, readJson } from "@/lib/site/api";

export const dynamic = "force-dynamic";

/** A guest asks for a table. public.create_booking checks the day, time, seats and per-phone limit. */
export async function POST(req: Request) {
  const json = await readJson(req);
  const parsed = BookingSchema.safeParse(json);
  if (!parsed.success) return jsonError(400, "bad_request", parsed.error.issues[0]?.message ?? BOOKING_MESSAGES.bad_request);
  const b = parsed.data;

  const restaurantId = await siteRestaurantId();
  if (!restaurantId) return jsonError(503, "unavailable", BOOKING_MESSAGES.unavailable);

  // Not retried: a retry after a dropped response could book twice.
  const { data, error } = await supabaseAdmin().rpc("create_booking", {
    p_restaurant_id: restaurantId,
    p_date: b.date,
    p_slot: b.slot,
    p_guests: b.guests,
    p_seating: b.seating,
    p_name: b.name,
    p_phone: b.phone,
    p_email: b.email || null,
    p_note: b.note || null,
  });

  if (error) {
    const code = raisedCode(error, ["slot_full", "too_many_bookings", "bad_request"] as const);
    if (code) {
      const status = code === "bad_request" ? 400 : code === "too_many_bookings" ? 429 : 409;
      return NextResponse.json(
        { error: { code, message: BOOKING_MESSAGES[code], seatsLeft: code === "slot_full" ? Number(error.hint) || 0 : undefined } },
        { status, headers: noStore },
      );
    }
    if (error.code === "23514") return jsonError(400, "bad_request", BOOKING_MESSAGES.bad_request);
    // PGRST202: the function isn't there yet (migration not applied).
    if (error.code === "PGRST202" || error.code === "42883") return jsonError(503, "unavailable", BOOKING_MESSAGES.unavailable);
    console.error("create_booking failed", { code: error.code, message: error.message });
    return jsonError(500, "server_error", BOOKING_MESSAGES.server_error);
  }

  const row = (data as { booking_id: string; booking_ref: string }[])[0];
  return NextResponse.json({ booking: { ref: row.booking_ref } }, { status: 201, headers: noStore });
}
