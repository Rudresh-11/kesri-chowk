import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderStatus } from "@/lib/qr/shared";

export type ActorRole = "guest" | "kitchen" | "admin" | null;
export type OrderEvent = { status: OrderStatus; actorRole: ActorRole; at: string };

export type AdminOrder = {
  id: string;
  number: number;
  businessDate: string;
  tableLabel: string;
  status: OrderStatus;
  totalPaise: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  items: { name: string; quantity: number }[];
  /** Oldest first. Always starts with "new" (placed). */
  events: OrderEvent[];
};

export const ORDER_DAYS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 days" },
] as const;

export const ORDER_FILTERS = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "served", label: "Served" },
  { key: "cancelled", label: "Cancelled" },
] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number]["key"];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  preparing: "Preparing",
  ready: "Ready",
  served: "Served",
  cancelled: "Cancelled",
};

/** Business-date range for a day key; unknown keys mean today. */
export function ordersRange(day: string, today: string): { from: string; to: string } {
  const [y, m, d] = today.split("-").map(Number);
  const shift = (n: number) => new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
  if (day === "yesterday") return { from: shift(1), to: shift(1) };
  if (day === "7d") return { from: shift(6), to: today };
  return { from: today, to: today };
}

export function matchesFilter(status: OrderStatus, filter: string) {
  if (filter === "open") return status === "new" || status === "preparing" || status === "ready";
  if (filter === "served" || filter === "cancelled") return status === filter;
  return true;
}

/** Until order_events exists: "placed", plus the current status when it last changed. */
export function fallbackEvents(o: { status: OrderStatus; createdAt: string; updatedAt: string }): OrderEvent[] {
  const placed: OrderEvent = { status: "new", actorRole: "guest", at: o.createdAt };
  return o.status === "new" ? [placed] : [placed, { status: o.status, actorRole: null, at: o.updatedAt }];
}

/** Every event across the orders, newest first, with the order it belongs to. */
export function activityFeed(orders: AdminOrder[], limit = 40) {
  return orders
    .flatMap((order) => order.events.map((event) => ({ order, event })))
    .sort((a, b) => Date.parse(b.event.at) - Date.parse(a.event.at))
    .slice(0, limit);
}

/** Minutes between two timestamps as "Under a minute", "7 min", "1 h 05 min". */
export function durationLabel(fromIso: string, toIso: string) {
  const mins = Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 60_000);
  if (mins < 1) return "Under a minute";
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")} min`;
}

type Row = {
  id: string;
  order_number: number;
  business_date: string;
  table_label_snapshot: string;
  status: OrderStatus;
  total_paise: number;
  note: string | null;
  created_at: string;
  updated_at: string;
  order_items: { name_snapshot: string; quantity: number }[];
  order_events?: { status: OrderStatus; actor_role: ActorRole; created_at: string }[];
};

const BASE = "id, order_number, business_date, table_label_snapshot, status, total_paise, note, created_at, updated_at, order_items(name_snapshot, quantity)";

/** Orders in a business-date range, newest first (at most 300), with items and activity. */
export async function fetchOrders(
  client: SupabaseClient,
  restaurantId: string,
  from: string,
  to: string,
): Promise<{ orders: AdminOrder[]; fullHistory: boolean } | null> {
  const run = (withEvents: boolean) =>
    client
      .from("orders")
      .select(withEvents ? `${BASE}, order_events(status, actor_role, created_at)` : BASE)
      .eq("restaurant_id", restaurantId)
      .gte("business_date", from)
      .lte("business_date", to)
      .order("created_at", { ascending: false })
      .order("id", { referencedTable: "order_items", ascending: true })
      .limit(300)
      .returns<Row[]>();

  let fullHistory = true;
  let res = await run(true);
  if (res.error) {
    // order_events not there yet (migration not applied): carry on without the full history.
    console.warn("admin orders: activity not loaded, using fallback:", res.error.message);
    fullHistory = false;
    res = await run(false);
  }
  if (res.error) {
    console.error("admin orders:", res.error.message);
    return null;
  }

  const orders = (res.data ?? []).map((r): AdminOrder => {
    const base = {
      id: r.id,
      number: r.order_number,
      businessDate: r.business_date,
      tableLabel: r.table_label_snapshot,
      status: r.status,
      totalPaise: r.total_paise,
      note: r.note,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      items: r.order_items.map((i) => ({ name: i.name_snapshot, quantity: i.quantity })),
    };
    const events = r.order_events?.length
      ? r.order_events
          .map((e) => ({ status: e.status, actorRole: e.actor_role, at: e.created_at }))
          .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      : fallbackEvents(base);
    return { ...base, events };
  });
  return { orders, fullHistory };
}
