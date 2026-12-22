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

export function menuImageUrl(path: string | null) {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/menu-images/${path.split("/").map(encodeURIComponent).join("/")}`;
}
