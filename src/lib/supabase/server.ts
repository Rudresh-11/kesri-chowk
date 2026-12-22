import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabasePublicEnv } from "./env";

/**
 * Staff client for Server Components and Route Handlers: acts as the signed-in
 * user, so RLS applies. Create one per request.
 */
export async function supabaseServer() {
  const store = await cookies();
  const { url, key } = supabasePublicEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Components can't write cookies; middleware refreshes the session.
        }
      },
    },
  });
}
