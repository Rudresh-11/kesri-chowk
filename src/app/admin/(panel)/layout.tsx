import type { Metadata } from "next";
import Link from "next/link";
import StaffNotice from "@/components/staff/StaffNotice";
import { isAdmin, staffForAdmin } from "@/lib/admin/server";
import { AdminNav } from "../ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin — Kesari Chowk",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await staffForAdmin();
  if (!ctx.staff) {
    return (
      <StaffNotice title="This account isn't on the staff list" signedInAs={ctx.email}>
        Ask the restaurant&apos;s admin to add you, then sign in again.
      </StaffNotice>
    );
  }
  if (!isAdmin(ctx)) {
    return (
      <StaffNotice title="Admins only" signedInAs={ctx.email}>
        Your account is set up for the kitchen.{" "}
        <Link href="/kitchen" className="font-semibold text-kesar underline underline-offset-4">
          Open the kitchen board
        </Link>
        .
      </StaffNotice>
    );
  }

  // Before the reviews migration the table is missing: the count is just 0.
  const { count: waiting } = await ctx.supabase
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", ctx.staff.restaurantId)
    .eq("status", "pending");

  return (
    <div className="min-h-dvh">
      <header className="border-b border-lime/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 sm:gap-x-6">
          <p className="display mr-auto text-xl sm:text-2xl">
            <span className="text-kesar">Kesari Chowk</span> admin
          </p>
          <Link href="/kitchen" className="font-semibold text-lime-dim hover:text-lime">
            Kitchen<span className="max-sm:hidden"> board</span>
          </Link>
          <form action="/auth/signout" method="post">
            <button className="font-semibold text-lime-dim hover:text-lime" title={ctx.email ?? undefined}>
              Sign out
            </button>
          </form>
          <div className="min-w-0 basis-full">
            <AdminNav waiting={waiting ?? 0} />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
