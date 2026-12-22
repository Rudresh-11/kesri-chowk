import "server-only";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export type StaffRole = "admin" | "kitchen";

export type StaffContext = {
  supabase: Awaited<ReturnType<typeof supabaseServer>>;
  userId: string;
  email: string | null;
  /** null when the account is signed in but isn't on Kesari Chowk's staff. */
  staff: { role: StaffRole; restaurantId: string; restaurantName: string; timezone: string } | null;
};

type StaffRow = {
  role: StaffRole;
  restaurant_id: string;
  restaurants: { name: string; timezone: string } | null;
};

/** Signed-in user and their staff row. Redirects to /login when signed out. */
export async function requireSignedIn(nextPath: string): Promise<StaffContext> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect(`/login?next=${encodeURIComponent(nextPath)}`);

  const { data: rows, error } = await supabase
    .from("staff")
    .select("role, restaurant_id, restaurants(name, timezone)")
    .eq("user_id", claims.sub)
    .returns<StaffRow[]>();
  if (error) throw new Error(`staff lookup failed: ${error.message}`);

  // One restaurant only: Kesari Chowk. Prefer the admin row if there are several.
  const row = rows?.find((r) => r.role === "admin") ?? rows?.[0];
  return {
    supabase,
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    staff: row
      ? {
          role: row.role,
          restaurantId: row.restaurant_id,
          restaurantName: row.restaurants?.name ?? "Kesari Chowk",
          timezone: row.restaurants?.timezone ?? "Asia/Kolkata",
        }
      : null,
  };
}

/** Only allow redirects into the staff areas after login. */
export function safeNextPath(next: unknown, fallback = "/kitchen") {
  if (typeof next !== "string") return fallback;
  return /^\/(kitchen|admin)(\/[\w\-/]*)?$/.test(next) ? next : fallback;
}
