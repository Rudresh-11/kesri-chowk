import Link from "next/link";
import { adminOrNull } from "@/lib/admin/server";
import { getSales, salesRange } from "@/lib/admin/sales";
import { businessDate, formatRupees } from "@/lib/qr/shared";
import SalesChart, { type ChartDay } from "./SalesChart";

/** Every day in the range; days without served orders are real zeros. */
function everyDay(from: string, to: string, days: ChartDay[]): ChartDay[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const out: ChartDay[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    out.push(byDate.get(iso) ?? { date: iso, orders: 0, totalPaise: 0 });
  }
  return out;
}

const RANGES = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
];

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { range = "today" } = await searchParams;
  const key = RANGES.some((r) => r.key === range) ? range : "today";
  const { from, to, label } = salesRange(key, businessDate(ctx.staff.timezone));
  const sales = await getSales(ctx.supabase, ctx.staff.restaurantId, from, to);

  const day = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const span = from === to ? day(from, { weekday: "long", day: "numeric", month: "long" }) : `${day(from, { day: "numeric", month: "short" })} to ${day(to, { day: "numeric", month: "short" })}`;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display text-4xl">Sales</h1>
        <p className="mt-1 text-lime-dim">Served orders only. Cancelled and unfinished orders aren&apos;t counted.</p>
      </div>

      <nav aria-label="Period" className="flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <Link
            key={r.key}
            href={`/admin/sales?range=${r.key}`}
            aria-current={r.key === key ? "page" : undefined}
            className={`rounded-full border px-4 py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-kesar ${
              r.key === key ? "border-kesar bg-kesar text-teak" : "border-lime/25 text-lime-dim hover:text-lime"
            }`}
          >
            {r.label}
          </Link>
        ))}
      </nav>

      <h2 className="text-xl font-bold">
        {label}: <span className="font-normal text-lime-dim">{span}</span>
      </h2>

      {!sales ? (
        <p role="alert" className="rounded-xl border border-laterite/70 bg-laterite/15 p-4">
          The sales report didn&apos;t load. Reload the page to try again.
        </p>
      ) : (
        <>
          <section aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Orders served" value={String(sales.orders)} />
            <Stat label="Sales before GST" value={formatRupees(sales.subtotalPaise)} />
            <Stat label="GST collected" value={formatRupees(sales.gstPaise)} />
            <Stat label="Total collected" value={formatRupees(sales.totalPaise)} strong />
          </section>

          {sales.orders === 0 ? (
            <p className="text-lime-dim">No served orders in this period yet.</p>
          ) : (
            <>
            {from !== to && (
              <section aria-labelledby="chart" className="rounded-2xl bg-teak-2 p-4 md:p-6">
                <h3 id="chart" className="text-lg font-bold">
                  Collected per day
                </h3>
                <p className="mt-1 text-sm text-lime-dim">With GST, served orders. Hover or tab to a day for its orders.</p>
                <div className="mt-4">
                  <SalesChart days={everyDay(from, to, sales.byDay)} label={label.toLowerCase()} />
                </div>
              </section>
            )}
            <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
              <section aria-labelledby="top">
                <h3 id="top" className="text-lg font-bold">
                  Best sellers
                </h3>
                <table className="mt-3 w-full text-left">
                  <thead className="text-sm text-lime-dim">
                    <tr>
                      <th className="py-2 font-semibold">Dish</th>
                      <th className="py-2 text-right font-semibold">Sold</th>
                      <th className="py-2 text-right font-semibold">Before GST</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-lime/10">
                    {sales.topItems.map((i) => (
                      <tr key={i.name}>
                        <td className="py-2.5">{i.name}</td>
                        <td className="py-2.5 text-right tabular-nums">{i.quantity}</td>
                        <td className="py-2.5 text-right tabular-nums">{formatRupees(i.revenuePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {sales.byDay.length > 1 && (
                <section aria-labelledby="days">
                  <h3 id="days" className="text-lg font-bold">
                    By day
                  </h3>
                  <table className="mt-3 w-full text-left">
                    <thead className="text-sm text-lime-dim">
                      <tr>
                        <th className="py-2 font-semibold">Day</th>
                        <th className="py-2 text-right font-semibold">Orders</th>
                        <th className="py-2 text-right font-semibold">Collected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-lime/10">
                      {sales.byDay.map((d) => (
                        <tr key={d.date}>
                          <td className="py-2.5">{day(d.date, { weekday: "short", day: "numeric", month: "short" })}</td>
                          <td className="py-2.5 text-right tabular-nums">{d.orders}</td>
                          <td className="py-2.5 text-right tabular-nums">{formatRupees(d.totalPaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
            </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 ${strong ? "bg-kesar text-teak" : "bg-teak-2"}`}>
      <p className={`text-sm ${strong ? "text-teak/75" : "text-lime-dim"}`}>{label}</p>
      <p className="display mt-1 text-3xl tabular-nums">{value}</p>
    </div>
  );
}
