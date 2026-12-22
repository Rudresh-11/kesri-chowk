import "server-only";
import { menuImageUrl, supabaseAdmin, withNetworkRetry } from "@/lib/supabase/admin";
import { businessDate, type GuestMenu, type OrderStatus, type OrderView } from "./shared";

/** Menu for an active table's QR token, or null if the token is unknown or disabled. */
export async function getGuestMenu(tableToken: string): Promise<GuestMenu | null> {
  const { data: table, error: tableErr } = await withNetworkRetry(() =>
    supabaseAdmin().from("tables").select("label, restaurant_id").eq("qr_token", tableToken).eq("is_active", true).maybeSingle(),
  );
  if (tableErr) throw tableErr;
  if (!table) return null;
  return { tableLabel: table.label, ...(await getRestaurantMenu(table.restaurant_id)) };
}

/**
 * The orderable menu of a restaurant (available dishes, today's portions left).
 * Server-only, secret-key client: callers must have checked who may see it.
 */
export async function getRestaurantMenu(restaurantId: string): Promise<Omit<GuestMenu, "tableLabel">> {
  const db = supabaseAdmin();
  const { data: restaurant, error: restErr } = await withNetworkRetry(() =>
    db.from("restaurants").select("name, timezone, gst_rate_bps, is_accepting_orders").eq("id", restaurantId).single(),
  );
  if (restErr) throw restErr;

  const today = businessDate(restaurant.timezone);
  const [categories, items, stock] = await Promise.all([
    withNetworkRetry(() => db.from("categories").select("id, name").eq("restaurant_id", restaurantId).order("sort_order").order("name")),
    withNetworkRetry(() =>
      db
        .from("menu_items")
        .select("id, category_id, name, description, price_paise, image_path, daily_portions")
        .eq("restaurant_id", restaurantId)
        .eq("is_available", true)
        .order("name"),
    ),
    withNetworkRetry(() =>
      db.from("daily_stock").select("menu_item_id, portions_left").eq("restaurant_id", restaurantId).eq("business_date", today),
    ),
  ]);
  for (const r of [categories, items, stock]) if (r.error) throw r.error;

  const left = new Map((stock.data ?? []).map((s) => [s.menu_item_id as string, s.portions_left as number]));

  return {
    restaurantName: restaurant.name,
    gstRateBps: restaurant.gst_rate_bps,
    isAcceptingOrders: restaurant.is_accepting_orders,
    categories: (categories.data ?? [])
      .map((c) => ({
        id: c.id as string,
        name: c.name as string,
        items: (items.data ?? [])
          .filter((i) => i.category_id === c.id)
          .map((i) => ({
            id: i.id as string,
            name: i.name as string,
            description: i.description as string,
            pricePaise: i.price_paise as number,
            imageUrl: menuImageUrl(i.image_path as string | null),
            // Today's stock row wins; before the first order of the day it is daily_portions.
            portionsLeft: left.has(i.id) ? left.get(i.id)! : (i.daily_portions as number | null),
          })),
      }))
      .filter((c) => c.items.length > 0),
  };
}

/** Guest view of one order by its public token, or null. */
export async function getOrderView(publicToken: string): Promise<OrderView | null> {
  const { data, error } = await withNetworkRetry(() =>
    supabaseAdmin()
      .from("orders")
      .select(
        "public_token, order_number, status, table_label_snapshot, subtotal_paise, gst_rate_bps, gst_paise, total_paise, created_at, updated_at, order_items(name_snapshot, price_paise_snapshot, quantity)",
      )
      .eq("public_token", publicToken)
      .maybeSingle(),
  );
  if (error) throw error;
  if (!data) return null;

  return {
    publicToken: data.public_token,
    number: data.order_number,
    status: data.status as OrderStatus,
    tableLabel: data.table_label_snapshot,
    items: ((data.order_items ?? []) as { name_snapshot: string; price_paise_snapshot: number; quantity: number }[])
      .map((i) => ({ name: i.name_snapshot, pricePaise: i.price_paise_snapshot, quantity: i.quantity }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    subtotalPaise: data.subtotal_paise,
    gstRateBps: data.gst_rate_bps,
    gstPaise: data.gst_paise,
    totalPaise: data.total_paise,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}
