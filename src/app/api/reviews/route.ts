import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { REVIEW_MESSAGES, ReviewSchema } from "@/lib/site/booking";
import { jsonError, noStore, raisedCode, readJson } from "@/lib/site/api";

export const dynamic = "force-dynamic";

/** A guest rates their served order. It shows on the site once an admin publishes it. */
export async function POST(req: Request) {
  const parsed = ReviewSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(400, "bad_request", REVIEW_MESSAGES.bad_request);
  const r = parsed.data;

  const { error } = await supabaseAdmin().rpc("submit_review", {
    p_order_token: r.orderToken,
    p_rating: r.rating,
    p_comment: r.comment || null,
    p_name: r.name || null,
  });
  if (error) {
    const code = raisedCode(error, ["not_served", "already_reviewed", "invalid_order", "bad_request"] as const);
    if (code) {
      const status = code === "invalid_order" ? 404 : code === "bad_request" ? 400 : 409;
      return jsonError(status, code, REVIEW_MESSAGES[code]);
    }
    console.error("submit_review failed", { code: error.code, message: error.message });
    return jsonError(error.code === "PGRST202" ? 503 : 500, "server_error", REVIEW_MESSAGES.server_error);
  }
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}
