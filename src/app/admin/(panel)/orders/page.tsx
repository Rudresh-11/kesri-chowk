import Link from "next/link";
import { adminOrNull } from "@/lib/admin/server";
import {
  activityFeed,
  durationLabel,
  fetchOrders,
  matchesFilter,
  ORDER_DAYS,
  ORDER_FILTERS,
  ordersRange,
  STATUS_LABEL,
  type ActorRole,
  type AdminOrder,
  type OrderEvent,
} from "@/lib/admin/orders";
import { businessDate, formatRupees, type OrderStatus } from "@/lib/qr/shared";
import AutoRefresh from "./AutoRefresh";

const DOT: Record<OrderStatus, string> = {
  new: "bg-kesar",
  preparing: "bg-laterite",
  ready: "bg-cane",
  served: "bg-lime-dim",
  cancelled: "border-2 border-lime-dim bg-transparent",
};

const ACTOR: Record<NonNullable<ActorRole>, string> = { guest: "Guest", kitchen: "Kitchen", admin: "Admin" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ day?: string; show?: string }> }) {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { day: dayParam = "today", show: showParam = "all" } = await searchParams;
  const day = ORDER_DAYS.some((d) => d.key === dayParam) ? dayParam : "today";
  const show = ORDER_FILTERS.some((f) => f.key === showParam) ? showParam : "all";
  const tz = ctx.staff.timezone;
  const today = businessDate(tz);
  const { from, to } = ordersRange(day, today);
  const result = await fetchOrders(ctx.supabase, ctx.staff.restaurantId, from, to);

  const time = (iso: string) => new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: tz }).format(new Date(iso));
  const dateHeading = (iso: string) =>
    (iso === today ? "Today, " : "") +
    new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const href = (d: string, s: string) => `/admin/orders?day=${d}&show=${s}`;

  const all = result?.orders ?? [];
  const shown = all.filter((o) => matchesFilter(o.status, show));
  const byDate = new Map<string, AdminOrder[]>();
  for (const o of shown) byDate.set(o.businessDate, [...(byDate.get(o.businessDate) ?? []), o]);
  const feed = activityFeed(all);
  const dayLabel = ORDER_DAYS.find((d) => d.key === day)!.label.toLowerCase();

  return (
    <div className="space-y-8">
      <AutoRefresh seconds={20} />
      <div>
        <h1 className="display text-4xl">Orders</h1>
        <p className="mt-1 text-lime-dim">Newest first. This page updates by itself every 20 seconds.</p>
      </div>

      <div className="space-y-3">
        <nav aria-label="Day" className="flex flex-wrap gap-2">
          {ORDER_DAYS.map((d) => (
            <Pill key={d.key} href={href(d.key, show)} active={d.key === day}>
              {d.label}
            </Pill>
          ))}
        </nav>
        <nav aria-label="Show" className="flex flex-wrap gap-2">
          {ORDER_FILTERS.map((f) => (
            <Pill key={f.key} href={href(day, f.key)} active={f.key === show} small>
              {f.label} <span className="tabular-nums opacity-75">{all.filter((o) => matchesFilter(o.status, f.key)).length}</span>
            </Pill>
          ))}
        </nav>
      </div>

      {!result ? (
        <p role="alert" className="rounded-xl border border-laterite/70 bg-laterite/15 p-4">
          The orders didn&apos;t load. Reload the page to try again.
        </p>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-8">
            {shown.length === 0 && (
              <p className="rounded-2xl bg-teak-2 p-6 text-lime-dim">
                {show === "all"
                  ? `No orders ${dayLabel === "last 7 days" ? "in the last 7 days" : dayLabel} yet. They appear here as soon as a guest orders.`
                  : `No ${show === "open" ? "open" : show} orders ${dayLabel === "last 7 days" ? "in the last 7 days" : dayLabel}.`}
              </p>
            )}
            {[...byDate].map(([date, orders]) => (
              <section key={date} aria-labelledby={`d-${date}`}>
                {from !== to && (
                  <h2 id={`d-${date}`} className="mb-3 text-lg font-bold">
                    {dateHeading(date)}
                  </h2>
                )}
                <ul className="space-y-3">
                  {orders.map((o) => (
                    <OrderCard key={o.id} order={o} time={time} />
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <aside aria-labelledby="activity" className="order-first rounded-2xl bg-teak-2 p-5 lg:sticky lg:top-6 lg:order-last">
            <h2 id="activity" className="text-lg font-bold">
              Recent activity
            </h2>
            {!result.fullHistory && (
              <p className="mt-1 text-sm text-lime-dim">
                Shows when each order was placed and its latest change. Every step is recorded once the activity update is
                installed.
              </p>
            )}
            {feed.length === 0 ? (
              <p className="mt-3 text-lime-dim">Nothing yet.</p>
            ) : (
              <ol
                tabIndex={0}
                aria-label="Recent activity, newest first"
                className="mt-3 max-h-80 space-y-3 overflow-y-auto pr-1 focus-visible:outline-2 focus-visible:outline-kesar lg:max-h-[calc(100dvh-10rem)]"
              >
                {feed.map(({ order, event }) => (
                  <li key={`${order.id}-${event.status}-${event.at}`} className="flex gap-3">
                    <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${DOT[event.status]}`} />
                    <div className="min-w-0">
                      <a href={`#order-${order.id}`} className="font-semibold hover:underline">
                        {sentence(order, event)}
                      </a>
                      <p className="text-sm text-lime-dim">
                        {time(event.at)}
                        {from !== to && order.businessDate !== today ? `, ${shortDate(order.businessDate)}` : ""}
                        {event.actorRole ? `, ${ACTOR[event.actorRole].toLowerCase()}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function sentence(o: AdminOrder, e: OrderEvent) {
  const n = `Order ${o.number}`;
  switch (e.status) {
    case "new":
      return `${n} placed at table ${o.tableLabel}`;
    case "preparing":
      return `${n} is being prepared`;
    case "ready":
      return `${n} is ready for table ${o.tableLabel}`;
    case "served":
      return `${n} served at table ${o.tableLabel}`;
    case "cancelled":
      return `${n} cancelled`;
  }
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

function OrderCard({ order: o, time }: { order: AdminOrder; time: (iso: string) => string }) {
  const placed = o.events[0]?.at ?? o.createdAt;
  const last = o.events[o.events.length - 1];
  const done = o.status === "served" || o.status === "cancelled";
  return (
    <li id={`order-${o.id}`} className="scroll-mt-6 rounded-2xl bg-teak-2 p-4 target:ring-2 target:ring-kesar md:p-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <p className="display text-3xl leading-none tabular-nums">
          <span className="sr-only">Order </span>
          <span aria-hidden className="text-lime-dim">#</span>
          {o.number}
        </p>
        <div className="mr-auto min-w-0">
          <p className="font-semibold">Table {o.tableLabel}</p>
          <p className="text-sm text-lime-dim">Placed {time(placed)}</p>
        </div>
        <div className="text-right">
          <p className="inline-flex items-center gap-2 font-semibold">
            <span aria-hidden className={`size-2.5 rounded-full ${DOT[o.status]}`} />
            {STATUS_LABEL[o.status]}
          </p>
          <p className={`tabular-nums ${o.status === "cancelled" ? "text-lime-dim line-through" : ""}`}>
            {o.status === "cancelled" && <span className="sr-only">Not charged: </span>}
            {formatRupees(o.totalPaise)}
          </p>
        </div>
      </div>

      <p className="mt-3 leading-relaxed">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
      {o.note && <p className="mt-1 text-lime-dim">Note: &ldquo;{o.note}&rdquo;</p>}

      <ol aria-label="What happened" className="mt-3 flex flex-wrap gap-x-1 gap-y-1 border-t border-lime/10 pt-3 text-sm text-lime-dim">
        {o.events.map((e, i) => (
          <li key={`${e.status}-${e.at}`} className="inline-flex items-center gap-1">
            {i > 0 && (
              <span aria-hidden className="px-1">
                ›
              </span>
            )}
            <span className="font-semibold text-lime">{e.status === "new" ? "Placed" : STATUS_LABEL[e.status]}</span>
            <span>
              {time(e.at)}
              {e.actorRole && e.actorRole !== "guest" ? ` (${ACTOR[e.actorRole].toLowerCase()})` : ""}
            </span>
          </li>
        ))}
      </ol>
      {done && last && (
        <p className="mt-1 text-sm text-lime-dim">
          {o.status === "served" ? "Placed to served" : "Cancelled after"}: {durationLabel(placed, last.at)}
        </p>
      )}
    </li>
  );
}

function Pill({ href, active, small, children }: { href: string; active: boolean; small?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border font-semibold focus-visible:outline-2 focus-visible:outline-kesar ${small ? "px-3.5 text-sm" : "px-4"} ${
        active ? "border-kesar bg-kesar text-teak" : "border-lime/25 text-lime-dim hover:text-lime"
      }`}
    >
      {children}
    </Link>
  );
}
