import "server-only";
import { cache } from "react";
import { requireSignedIn, type StaffContext } from "@/lib/staff/server";

export type AdminContext = StaffContext & { staff: NonNullable<StaffContext["staff"]> & { role: "admin" } };

/** Once per request: the signed-in user (redirects to /login when signed out). */
export const staffForAdmin = cache(() => requireSignedIn("/admin"));

export function isAdmin(ctx: StaffContext): ctx is AdminContext {
  return ctx.staff?.role === "admin";
}

/** For pages: the admin context, or null (the layout shows why). */
export async function adminOrNull(): Promise<AdminContext | null> {
  const ctx = await staffForAdmin();
  return isAdmin(ctx) ? ctx : null;
}
