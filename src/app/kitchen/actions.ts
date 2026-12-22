"use server";
/*
  Orders a member of staff adds on the kitchen board (counter or phone orders).
  They go through the same public.place_order as guest orders, so prices,
  portions, GST and the "paused" switch apply exactly as for guests.
*/
import { z } from "zod";
import { requireSignedIn } from "@/lib/staff/server";
import { supabaseAdmin, supabaseAdminForStaffOrder, withNetworkRetry } from "@/lib/supabase/admin";
import { getRestaurantMenu } from "@/lib/qr/server";
import { fromPlaceOrderError } from "@/lib/qr/errors";
import { PlaceOrderSchema } from "@/lib/qr/schemas";
import type { GuestMenu } from "@/lib/qr/shared";

export type ManualOrderSetup =
  | { ok: true; tables: { id: string; label: string }[]; menu: Omit<GuestMenu, "tableLabel"> }
  | { ok: false; error: string };

export type ManualOrderResult =
  | { ok: true; number: number; tableLabel: string }
  | { ok: false; code: string; error: string; menuItemId?: string; portionsLeft?: number };

async function staffOrNull() {
  const ctx = await requireSignedIn("/kitchen");
  return ctx.staff;
}

/** Active tables and today's orderable menu, fresh each time the form opens. */
export async function loadManualOrder(): Promise<ManualOrderSetup> {
  const staff = await staffOrNull();
  if (!staff) return { ok: false, error: "This account isn't on the staff list." };
  try {
    const [tables, menu] = await Promise.all([
      withNetworkRetry(() =>
        supabaseAdmin().from("tables").select("id, label").eq("restaurant_id", staff.restaurantId).eq("is_active", true).order("label"),
      ),
      getRestaurantMenu(staff.restaurantId),
    ]);
    if (tables.error) throw tables.error;
    return { ok: true, tables: tables.data ?? [], menu };
  } catch (e) {
    console.error("kitchen: manual order setup failed", e);
    return { ok: false, error: "The menu didn't load. Check the connection and try again." };
  }
}

const ManualOrderSchema = PlaceOrderSchema.omit({ tableToken: true }).extend({ tableId: z.uuid("Pick a table.") });

export async function addManualOrder(input: unknown): Promise<ManualOrderResult> {
  const staff = await staffOrNull();
  if (!staff) return { ok: false, code: "forbidden", error: "This account isn't on the staff list." };

  const parsed = ManualOrderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "bad_request", error: parsed.error.issues[0]?.message ?? "Check the order and try again." };
  const order = parsed.data;

  // The table must belong to this member of staff's restaurant.
  const { data: table, error: tableErr } = await withNetworkRetry(() =>
    supabaseAdmin()
      .from("tables")
      .select("label, qr_token, is_active")
      .eq("id", order.tableId)
      .eq("restaurant_id", staff.restaurantId)
      .maybeSingle(),
  );
  if (tableErr) return { ok: false, code: "server_error", error: "The order didn't go through. Try again in a moment." };
  if (!table || !table.is_active) return { ok: false, code: "invalid_table", error: "That table has been switched off. Pick another one." };

  // Idempotent on the key, so a retry after a dropped connection can't double the order.
  const { data, error } = await withNetworkRetry(() =>
    supabaseAdminForStaffOrder(staff.role).rpc("place_order", {
      p_table_token: table.qr_token,
      p_items: order.items.map((i) => ({ menu_item_id: i.menuItemId, quantity: i.quantity })),
      p_note: order.note || null,
      p_idempotency_key: order.idempotencyKey,
    }),
  );

  if (error) {
    const { body } = fromPlaceOrderError(error);
    const e = body.error;
    if (e.code === "server_error") console.error("kitchen: place_order failed", { code: error.code, message: error.message });
    const staffMessage: Record<string, string> = {
      not_accepting: "Ordering is paused. An admin can switch it back on under Admin, Today.",
      rate_limited: `Table ${table.label} already has 5 orders from the last 10 minutes. Pick another table or wait a few minutes.`,
      invalid_table: "That table has been switched off. Pick another one.",
      idempotency_conflict: "Close this form, open it again and re-enter the order.",
    };
    return { ok: false, code: e.code, error: staffMessage[e.code] ?? e.message, menuItemId: e.menuItemId, portionsLeft: e.portionsLeft };
  }

  const row = (data as { order_number: number }[])[0];
  return { ok: true, number: row.order_number, tableLabel: table.label };
}
