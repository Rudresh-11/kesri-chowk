import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client for integration tests. Reads NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SECRET_KEY (vitest loads .env.local, see vitest.config.ts).
 *
 * Tests using this client must only touch rows they create themselves: each
 * suite makes its own throwaway restaurant and deletes exactly that restaurant.
 */
export function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local to run DB integration tests.");
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

type Result<T> = { data: T; error: { message?: string; code?: string } | null };
const isNetworkError = (e: Result<unknown>["error"]) => !!e && !e.code && /fetch failed|network|socket/i.test(e.message ?? "");

/**
 * Setup/cleanup only (never the racing place_order calls): retries transient
 * network failures. A retry whose first attempt did land gets a duplicate-key
 * error (23505), which counts as success because ids and labels are fixed.
 */
export async function must<T>(run: () => PromiseLike<Result<T>>): Promise<T | null> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await run();
    if (!error) return data;
    if (attempt > 1 && error.code === "23505") return null;
    if (attempt < 4 && isNetworkError(error)) {
      await new Promise((r) => setTimeout(r, 500 * attempt));
      continue;
    }
    throw new Error(JSON.stringify(error));
  }
}
