import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Secret-key (service_role) client. Bypasses RLS: use only in server code for
 * guest flows (menu, place_order, order status), never for staff requests.
 */
let client: SupabaseClient | undefined;

export function supabaseAdmin() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (see .env.example).");
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

const staffClients = new Map<string, SupabaseClient>();

/**
 * Secret-key client for an order a member of staff adds on the kitchen board.
 * The x-order-source header reaches Postgres as request.headers, where the
 * order_events trigger records who added it. Only service_role can call
 * place_order, so a guest can't set this.
 */
export function supabaseAdminForStaffOrder(role: "kitchen" | "admin") {
  let c = staffClients.get(role);
  if (!c) {
    supabaseAdmin(); // checks the env
    c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "x-order-source": role } },
    });
    staffClients.set(role, c);
  }
  return c;
}

type SupabaseResult = { error: { message?: string; code?: string } | null };

/** supabase-js reports a dropped connection as an error with no Postgres code. */
export const isNetworkError = (e: SupabaseResult["error"]) =>
  !!e && !e.code && /fetch failed|network|socket|ECONNRESET|ETIMEDOUT/i.test(e.message ?? "");

/**
 * Retries a Supabase call when the network drops. Only for idempotent calls:
 * reads, and place_order (idempotent on its idempotency key).
 */
export async function withNetworkRetry<T extends SupabaseResult>(run: () => PromiseLike<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    const result = await run();
    if (i >= attempts || !isNetworkError(result.error)) return result;
    await new Promise((r) => setTimeout(r, 250 * i));
  }
}

export { menuImageUrl } from "@/lib/qr/images";
