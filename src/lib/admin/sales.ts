import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type SalesReport = {
  from: string;
  to: string;
  orders: number;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  byDay: { date: string; orders: number; totalPaise: number }[];
  topItems: { name: string; quantity: number; revenuePaise: number }[];
};

type Raw = {
  from: string;
  to: string;
  orders: number;
  subtotal_paise: number;
  gst_paise: number;
  total_paise: number;
  by_day: { date: string; orders: number; total_paise: number }[];
  top_items: { name: string; quantity: number; revenue_paise: number }[];
};

/** Served orders between two business dates (inclusive). null if the report can't be loaded. */
export async function getSales(client: SupabaseClient, restaurantId: string, from: string, to: string): Promise<SalesReport | null> {
  const { data, error } = await client.rpc("sales_report", { p_restaurant_id: restaurantId, p_from: from, p_to: to });
  if (error || !data) {
    if (error) console.error("sales_report failed", error);
    return null;
  }
  const r = data as Raw;
  return {
    from: r.from,
    to: r.to,
    orders: Number(r.orders),
    subtotalPaise: Number(r.subtotal_paise),
    gstPaise: Number(r.gst_paise),
    totalPaise: Number(r.total_paise),
    byDay: r.by_day.map((d) => ({ date: d.date, orders: Number(d.orders), totalPaise: Number(d.total_paise) })),
    topItems: r.top_items.map((i) => ({ name: i.name, quantity: Number(i.quantity), revenuePaise: Number(i.revenue_paise) })),
  };
}

/** Business-date ranges: today, this week (from Monday), this month (from the 1st). */
export function salesRange(range: string, today: string): { from: string; to: string; label: string } {
  const [y, m, d] = today.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (range === "week") {
    const sinceMonday = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - sinceMonday);
    return { from: date.toISOString().slice(0, 10), to: today, label: "This week" };
  }
  if (range === "month") return { from: `${today.slice(0, 7)}-01`, to: today, label: "This month" };
  return { from: today, to: today, label: "Today" };
}
