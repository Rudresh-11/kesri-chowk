/*
  Kitchen board data. Runs with the signed-in staff client (server or browser),
  so RLS limits every query to the staff member's own restaurant.
*/
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderStatus } from "@/lib/qr/shared";

/** Orders still to be served. 'preparing' and 'ready' are only on orders from before one-step serving. */
export type OpenStatus = "new" | "preparing" | "ready";
export const OPEN_STATUSES: OpenStatus[] = ["new", "preparing", "ready"];

const OLD_STEPS: OrderStatus[] = ["preparing", "ready", "served"];

/**
 * Marks an order served or cancelled. Until the one_step_orders migration is
 * applied the database still wants new -> preparing -> ready -> served, so if
 * the direct step is refused this walks the old steps (remove once applied).
 */
export async function closeOrder(client: SupabaseClient, order: { id: string; status: OpenStatus }, to: "served" | "cancelled") {
  const set = (status: OrderStatus) => client.from("orders").update({ status }).eq("id", order.id).select("id");
  const first = await set(to);
  if (first.error?.message !== "invalid_transition" || to !== "served") return first;
  let res = first;
  for (const status of OLD_STEPS.slice(OLD_STEPS.indexOf(order.status) + 1)) {
    res = await set(status);
    if (res.error || !res.data?.length) return res;
  }
  return res;
}

export type KitchenOrder = {
  id: string;
  number: number;
  tableLabel: string;
  status: OpenStatus;
  note: string | null;
  createdAt: string;
  items: { name: string; quantity: number }[];
};

type Row = {
  id: string;
  order_number: number;
  table_label_snapshot: string;
  status: OpenStatus;
  note: string | null;
  created_at: string;
  order_items: { name_snapshot: string; quantity: number }[];
};

/** Every open order, oldest first. Not limited to today, so nothing open disappears at midnight. */
export async function fetchOpenOrders(client: SupabaseClient, restaurantId: string): Promise<KitchenOrder[]> {
  const { data, error } = await client
    .from("orders")
    .select("id, order_number, table_label_snapshot, status, note, created_at, order_items(name_snapshot, quantity)")
    .eq("restaurant_id", restaurantId)
    .in("status", OPEN_STATUSES)
    .order("created_at", { ascending: true })
    .order("id", { referencedTable: "order_items", ascending: true })
    .limit(300)
    .returns<Row[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    number: r.order_number,
    tableLabel: r.table_label_snapshot,
    status: r.status,
    note: r.note,
    createdAt: r.created_at,
    items: r.order_items.map((i) => ({ name: i.name_snapshot, quantity: i.quantity })),
  }));
}

export async function countServed(client: SupabaseClient, restaurantId: string, businessDate: string) {
  const { count, error } = await client
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("business_date", businessDate)
    .eq("status", "served");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** "Just now", "7 min", "1 h 05 min". */
export function elapsedLabel(createdAt: string, now: number) {
  const min = Math.max(0, Math.floor((now - Date.parse(createdAt)) / 60000));
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

export function minutesSince(createdAt: string, now: number) {
  return Math.max(0, Math.floor((now - Date.parse(createdAt)) / 60000));
}
