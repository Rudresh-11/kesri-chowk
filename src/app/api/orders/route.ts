import { NextResponse } from "next/server";
import { supabaseAdmin, withNetworkRetry } from "@/lib/supabase/admin";
import { PlaceOrderSchema } from "@/lib/qr/schemas";
import { fromPlaceOrderError, orderError } from "@/lib/qr/errors";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16 * 1024;
const noStore = { "Cache-Control": "no-store" };

type PlaceOrderRow = {
  order_id: string;
  order_number: number;
  public_token: string;
  status: string;
  business_date: string;
  subtotal_paise: number;
  gst_rate_bps: number;
  gst_paise: number;
  total_paise: number;
  created_at: string;
  was_created: boolean;
};

function fail(e: { status: number; body: unknown }) {
  return NextResponse.json(e.body, { status: e.status, headers: noStore });
}

/** Guest places an order. Prices, stock, GST and limits are enforced by public.place_order. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return fail(orderError("bad_request", {}, "This order is too large."));

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail(orderError("bad_request"));
  }

  const parsed = PlaceOrderSchema.safeParse(json);
  if (!parsed.success) {
    return fail(orderError("bad_request", {}, parsed.error.issues[0]?.message));
  }
  const input = parsed.data;

  // Safe to retry on a dropped connection: the idempotency key makes a repeat
  // return the order the first attempt may already have created.
  const { data, error } = await withNetworkRetry(() =>
    supabaseAdmin().rpc("place_order", {
      p_table_token: input.tableToken,
      p_items: input.items.map((i) => ({ menu_item_id: i.menuItemId, quantity: i.quantity })),
      p_note: input.note || null,
      p_idempotency_key: input.idempotencyKey,
    }),
  );

  if (error) {
    const mapped = fromPlaceOrderError(error);
    if (mapped.status >= 500) console.error("place_order failed", { code: error.code, message: error.message });
    return fail(mapped);
  }

  const row = (data as PlaceOrderRow[])[0];
  return NextResponse.json(
    {
      order: {
        publicToken: row.public_token,
        number: row.order_number,
        status: row.status,
        subtotalPaise: row.subtotal_paise,
        gstRateBps: row.gst_rate_bps,
        gstPaise: row.gst_paise,
        totalPaise: row.total_paise,
        createdAt: row.created_at,
      },
      created: row.was_created,
    },
    { status: row.was_created ? 201 : 200, headers: noStore },
  );
}
