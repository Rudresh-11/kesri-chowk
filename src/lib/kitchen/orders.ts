/*
  Kitchen board data. Runs with the signed-in staff client (server or browser),
  so RLS limits every query to the staff member's own restaurant.
*/
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderStatus } from "@/lib/qr/shared";

export type OpenStatus = "new" | "preparing" | "ready";
export const OPEN_STATUSES: OpenStatus[] = ["new", "preparing", "ready"];

/** The one forward step for each column. */
export const NEXT_STATUS: Record<OpenStatus, Exclude<OrderStatus, "new">> = {
  new: "preparing",
  preparing: "ready",
  ready: "served",
};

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
