import Link from "next/link";
import { adminOrNull } from "@/lib/admin/server";
import { businessDate } from "@/lib/qr/shared";
import { SEATING } from "@/lib/site/shared";
import { addDays, slotLabel } from "@/lib/site/booking";
import { setBookingStatus, setSeatsPerSlot } from "../../actions";
import { ActionForm, Submit } from "../../ui";
import { danger, field, primary, secondary } from "../../styles";

type Booking = {
  id: string;
  ref: string;
  booking_date: string;
  slot: string;
  guests: number;
  seating: string;
  name: string;
  phone: string;
  email: string | null;
  note: string | null;
  status: "requested" | "confirmed" | "cancelled";
};

const STATUS = {
  requested: { label: "Not confirmed yet", dot: "bg-kesar" },
  confirmed: { label: "Confirmed", dot: "bg-cane" },
  cancelled: { label: "Cancelled", dot: "bg-laterite" },
};

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { show } = await searchParams;
  const past = show === "past";
  const today = businessDate(ctx.staff.timezone);

  let q = ctx.supabase
    .from("bookings")
    .select("id, ref, booking_date, slot, guests, seating, name, phone, email, note, status")
    .eq("restaurant_id", ctx.staff.restaurantId);
  q = past
    ? q.lt("booking_date", today).gte("booking_date", addDays(today, -30)).order("booking_date", { ascending: false })
    : q.gte("booking_date", today).order("booking_date");
  const [bookings, restaurant] = await Promise.all([
    q.order("slot").limit(500).returns<Booking[]>(),
    ctx.supabase.from("restaurants").select("booking_seats_per_slot").eq("id", ctx.staff.restaurantId).single(),
  ]);

  const rows = bookings.data ?? [];
  const days = [...new Set(rows.map((b) => b.booking_date))];
  const dayLabel = (iso: string) =>
    iso === today
      ? "Today"
      : iso === addDays(today, 1)
        ? "Tomorrow"
        : new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const seats = (restaurant.data as { booking_seats_per_slot?: number } | null)?.booking_seats_per_slot;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display text-4xl">Bookings</h1>
        <p className="mt-1 max-w-[70ch] text-lime-dim">
          Table requests from the website. Call the guest, then mark the booking confirmed. Cancelling frees the seats for others.
        </p>
      </div>

      {bookings.error ? (
        <p role="alert" className="rounded-2xl border border-laterite/70 bg-laterite/15 p-5">
          Bookings aren&apos;t set up in the database yet. Apply the site reviews and bookings migration, then reload.
        </p>
      ) : (
        <>
          <section aria-labelledby="seats" className="rounded-2xl bg-teak-2 p-5">
            <h2 id="seats" className="text-xl font-bold">Seats per time</h2>
            <p className="mt-1 max-w-[65ch] text-lime-dim">
              How many guests can book online for each half-hour, lunch 12 to 3 and dinner 7 to 10. Set 0 to stop online bookings.
            </p>
            <ActionForm action={setSeatsPerSlot} className="mt-3 flex flex-wrap items-center gap-3">
              <label htmlFor="seats-input" className="sr-only">Seats per time</label>
              <input id="seats-input" name="seats" type="number" inputMode="numeric" min={0} max={500} defaultValue={seats ?? 40} required className={`${field} w-28`} />
              <Submit className={secondary}>Save</Submit>
            </ActionForm>
          </section>

          <nav aria-label="Which bookings" className="flex flex-wrap gap-2">
            {[
              { href: "/admin/bookings", label: "Coming up", on: !past },
              { href: "/admin/bookings?show=past", label: "Past 30 days", on: past },
            ].map((t) => (
              <Link
                key={t.href}
                href={t.href}
                aria-current={t.on ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 font-semibold ${
                  t.on ? "border-kesar bg-kesar text-teak" : "border-lime/20 text-lime-dim hover:text-lime"
                }`}
              >
                {t.label}
              </Link>
            ))}
          </nav>

          {days.length === 0 ? (
            <p className="text-lime-dim">{past ? "No bookings in the last 30 days." : "No bookings coming up. New requests from the website appear here."}</p>
          ) : (
            days.map((d) => {
              const list = rows.filter((b) => b.booking_date === d);
              const guests = list.filter((b) => b.status !== "cancelled").reduce((s, b) => s + b.guests, 0);
              return (
                <section key={d} aria-labelledby={`day-${d}`}>
                  <h2 id={`day-${d}`} className="display text-2xl">
                    {dayLabel(d)} <span className="text-base text-lime-dim">{guests} {guests === 1 ? "guest" : "guests"}</span>
                  </h2>
                  <ul className="mt-3 space-y-3">
                    {list.map((b) => (
                      <li key={b.id} className={`rounded-2xl p-5 ${b.status === "cancelled" ? "border border-dashed border-lime/20 opacity-70" : "bg-teak-2"}`}>
                        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                          <p className="display text-2xl tabular-nums">{slotLabel(b.slot.slice(0, 5))}</p>
                          <p className="font-semibold">
                            {b.guests} {b.guests === 1 ? "guest" : "guests"}, {b.name}
                          </p>
                          <p className="ml-auto flex items-center gap-2 text-sm">
                            <span aria-hidden className={`size-2 rounded-full ${STATUS[b.status].dot}`} />
                            {STATUS[b.status].label}
                          </p>
                        </div>
                        <p className="mt-2 text-lime-dim">
                          <a href={`tel:+91${b.phone}`} className="font-semibold text-lime underline underline-offset-4">
                            {b.phone.replace(/(\d{5})(\d{5})/, "$1 $2")}
                          </a>
                          {b.email && <> &middot; {b.email}</>} &middot; {SEATING.find((s) => s.id === b.seating)?.name ?? b.seating} &middot; ref {b.ref}
                        </p>
                        {b.note && <p className="mt-2 rounded-lg bg-teak px-3 py-2">{b.note}</p>}
                        {!past && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            {b.status !== "confirmed" && (
                              <ActionForm action={setBookingStatus} className="flex flex-wrap gap-2">
                                <input type="hidden" name="id" value={b.id} />
                                <input type="hidden" name="status" value="confirmed" />
                                <Submit className={primary} pendingText="Confirming…">Confirm</Submit>
                              </ActionForm>
                            )}
                            {b.status !== "cancelled" ? (
                              <ActionForm action={setBookingStatus} className="flex flex-wrap gap-2" confirm={`Cancel ${b.name}'s booking for ${b.guests}?`}>
                                <input type="hidden" name="id" value={b.id} />
                                <input type="hidden" name="status" value="cancelled" />
                                <Submit className={danger} pendingText="Cancelling…">Cancel booking</Submit>
                              </ActionForm>
                            ) : (
                              <ActionForm action={setBookingStatus} className="flex flex-wrap gap-2">
                                <input type="hidden" name="id" value={b.id} />
                                <input type="hidden" name="status" value="requested" />
                                <Submit className={secondary} pendingText="Restoring…">Restore</Submit>
                              </ActionForm>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </>
      )}
    </div>
  );
}
