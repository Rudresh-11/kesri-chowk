import type { Metadata } from "next";
import Link from "next/link";
import StaffNotice from "@/components/staff/StaffNotice";
import { isAdmin, staffForAdmin } from "@/lib/admin/server";
import { orderUrl, qrSvg, siteOrigin } from "@/lib/admin/qr";
import PrintButton from "./PrintButton";
import "./qr-sheet.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "QR codes — Kesari Chowk", robots: { index: false, follow: false } };

export default async function QrSheetPage() {
  const ctx = await staffForAdmin();
  if (!isAdmin(ctx)) {
    return (
      <StaffNotice title="Admins only" signedInAs={ctx.email}>
        Sign in with an admin account to print QR codes.
      </StaffNotice>
    );
  }
  const { data } = await ctx.supabase
    .from("tables")
    .select("id, label, qr_token")
    .eq("restaurant_id", ctx.staff.restaurantId)
    .eq("is_active", true)
    .order("label");
  const origin = await siteOrigin();
  const cards = await Promise.all((data ?? []).map(async (t) => ({ ...t, svg: await qrSvg(orderUrl(origin, t.qr_token)) })));

  return (
    <div className="qr-sheet min-h-dvh bg-white text-teak">
      <div className="no-print mx-auto flex max-w-4xl flex-wrap items-center gap-4 px-6 py-6">
        <Link href="/admin/tables" className="font-semibold underline underline-offset-4">
          Back to tables
        </Link>
        <p className="mr-auto text-teak/70">
          {cards.length} {cards.length === 1 ? "table" : "tables"}. Switched-off tables aren&apos;t printed.
        </p>
        <PrintButton />
      </div>
      <div className="qr-grid mx-auto grid max-w-4xl grid-cols-2 gap-6 px-6 pb-12">
        {cards.map((t) => (
          <article key={t.id} className="qr-card flex flex-col items-center rounded-3xl border-2 border-teak/80 px-6 py-7 text-center">
            <p className="display text-2xl">Kesari Chowk</p>
            <p className="mt-1 text-sm">Pure veg</p>
            <div className="qr-code mt-5 w-56 max-w-full" role="img" aria-label={`QR code for table ${t.label}`} dangerouslySetInnerHTML={{ __html: t.svg }} />
            <p className="mt-4 text-sm font-semibold">Table</p>
            <p className="display text-5xl leading-none">{t.label}</p>
            <p className="mt-4 max-w-[24ch] text-base leading-snug">Scan to see the menu and order from your table. Pay at the counter.</p>
          </article>
        ))}
      </div>
    </div>
  );
}
