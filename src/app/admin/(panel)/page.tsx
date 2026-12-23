import Link from "next/link";
import { adminOrNull } from "@/lib/admin/server";
import { businessDate, formatRupees } from "@/lib/qr/shared";
import { fetchOpenOrders } from "@/lib/kitchen/orders";
import { getSales } from "@/lib/admin/sales";
import { resetToday, setAccepting, setAvailable, setLeftToday } from "../actions";
import { ActionForm, Submit } from "../ui";
import { danger, field, primary, secondary } from "../styles";

type Item = { id: string; name: string; category_id: string; is_available: boolean; daily_portions: number | null };

export default async function TodayPage() {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { supabase, staff } = ctx;
  const today = businessDate(staff.timezone);

  const [restaurant, categories, items, stock, open, sales, bookings] = await Promise.all([
    supabase.from("restaurants").select("is_accepting_orders").eq("id", staff.restaurantId).single(),
    supabase.from("categories").select("id, name").eq("restaurant_id", staff.restaurantId).order("sort_order").order("name"),
    supabase
      .from("menu_items")
      .select("id, name, category_id, is_available, daily_portions")
      .eq("restaurant_id", staff.restaurantId)
      .order("name")
      .returns<Item[]>(),
    supabase.from("daily_stock").select("menu_item_id, portions_left").eq("restaurant_id", staff.restaurantId).eq("business_date", today),
    fetchOpenOrders(supabase, staff.restaurantId).catch(() => null),
    getSales(supabase, staff.restaurantId, today, today),
    supabase.from("bookings").select("guests, status").eq("restaurant_id", staff.restaurantId).eq("booking_date", today).neq("status", "cancelled"),
  ]);
  const booked = bookings.error ? null : (bookings.data ?? []);

  const accepting = restaurant.data?.is_accepting_orders ?? true;
  const left = new Map((stock.data ?? []).map((s) => [s.menu_item_id as string, s.portions_left as number]));
  const dateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: staff.timezone }).format(new Date());

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl">Today</h1>
          <p className="mt-1 text-lime-dim">{dateLabel}</p>
        </div>
      </div>

      <section
        aria-labelledby="ordering"
        className={`flex flex-wrap items-center gap-4 rounded-2xl border p-5 ${accepting ? "border-cane/50 bg-cane/10" : "border-laterite/70 bg-laterite/15"}`}
      >
        <div className="mr-auto">
          <h2 id="ordering" className="text-xl font-bold">
            {accepting ? "Taking orders" : "Ordering is paused"}
          </h2>
          <p className="mt-1 text-lime-dim">
            {accepting
              ? "Guests can order from the QR codes on their tables."
              : "Guests can see the menu but can't order. Switch it back on when the kitchen is ready."}
          </p>
        </div>
        <ActionForm action={setAccepting} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="accepting" value={accepting ? "false" : "true"} />
          <Submit className={accepting ? danger : primary} pendingText="Switching…">
            {accepting ? "Pause ordering" : "Start taking orders"}
          </Submit>
        </ActionForm>
      </section>

      <section aria-label="Today's numbers" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Orders served" value={sales ? String(sales.orders) : "—"} />
        <Stat label="Collected, with GST" value={sales ? formatRupees(sales.totalPaise) : "—"} />
        <Stat label="Waiting or cooking" value={open ? String(open.filter((o) => o.status !== "ready").length) : "—"} />
        <Stat label="Ready to serve" value={open ? String(open.filter((o) => o.status === "ready").length) : "—"} />
      </section>
      {!sales && <p className="text-sm text-lime-dim">Sales figures aren&apos;t available right now.</p>}
      {booked && (
        <p className="text-lime-dim">
          <Link href="/admin/bookings" className="font-semibold text-lime underline underline-offset-4">
            {booked.length ? `${booked.length} ${booked.length === 1 ? "booking" : "bookings"} today` : "No bookings today"}
          </Link>
          {booked.length > 0 && <>, {booked.reduce((s, b) => s + (b.guests as number), 0)} guests
            {booked.some((b) => b.status === "requested") && <>, {booked.filter((b) => b.status === "requested").length} not confirmed yet</>}</>}
        </p>
      )}

      <section aria-labelledby="portions">
        <h2 id="portions" className="display text-3xl">
          Portions and availability
        </h2>
        <p className="mt-2 max-w-[70ch] text-lime-dim">
          &ldquo;Left today&rdquo; counts down with every order and goes back up when one is cancelled. Dishes with a daily
          amount start from it each morning. Hidden dishes don&apos;t appear on the guest menu.
        </p>

        <div className="mt-6 space-y-8">
          {(categories.data ?? []).map((c) => {
            const list = (items.data ?? []).filter((i) => i.category_id === c.id);
            if (!list.length) return null;
            return (
              <div key={c.id}>
                <h3 className="border-b border-lime/10 pb-2 text-lg font-bold">{c.name}</h3>
                <ul className="divide-y divide-lime/10">
                  {list.map((i) => {
                    const today = left.get(i.id);
                    const current = today ?? i.daily_portions;
                    return (
                      <li key={i.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
                        <div className="min-w-[14rem] flex-1">
                          <p className={`font-semibold ${i.is_available ? "" : "text-lime-dim line-through"}`}>{i.name}</p>
                          <p className="text-sm text-lime-dim">
                            {!i.is_available
                              ? "Hidden from the menu"
                              : current === null
                                ? "No limit"
                                : current === 0
                                  ? "Sold out today"
                                  : `${current} left today`}
                            {i.daily_portions !== null && `, from ${i.daily_portions} a day`}
                          </p>
                        </div>

                        <ActionForm action={setLeftToday} quiet className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="id" value={i.id} />
                          <label className="sr-only" htmlFor={`left-${i.id}`}>
                            Portions left today for {i.name}
                          </label>
                          <input
                            id={`left-${i.id}`}
                            name="left"
                            inputMode="numeric"
                            pattern="\d*"
                            defaultValue={current ?? ""}
                            placeholder="No limit"
                            className={`${field} w-28`}
                          />
                          <Submit className={secondary}>Set left</Submit>
                        </ActionForm>

                        <div className="flex flex-wrap gap-2">
                          {current !== 0 && (
                            <ActionForm action={setLeftToday} quiet>
                              <input type="hidden" name="id" value={i.id} />
                              <input type="hidden" name="left" value="0" />
                              <Submit className={danger}>Sold out</Submit>
                            </ActionForm>
                          )}
                          {today !== undefined && (
                            <ActionForm action={resetToday} quiet>
                              <input type="hidden" name="id" value={i.id} />
                              <Submit className={secondary}>
                                {i.daily_portions === null ? "Remove limit" : `Reset to ${i.daily_portions}`}
                              </Submit>
                            </ActionForm>
                          )}
                          <ActionForm action={setAvailable} quiet>
                            <input type="hidden" name="id" value={i.id} />
                            <input type="hidden" name="available" value={i.is_available ? "false" : "true"} />
                            <Submit className={secondary}>{i.is_available ? "Hide" : "Show on menu"}</Submit>
                          </ActionForm>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-teak-2 p-4">
      <p className="text-sm text-lime-dim">{label}</p>
      <p className="display mt-1 text-3xl tabular-nums">{value}</p>
    </div>
  );
}
