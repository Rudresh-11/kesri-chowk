import type { Metadata, Viewport } from "next";
import { requireSignedIn } from "@/lib/staff/server";
import { countServed, fetchOpenOrders } from "@/lib/kitchen/orders";
import { businessDate } from "@/lib/qr/shared";
import StaffNotice from "@/components/staff/StaffNotice";
import KitchenBoard from "./KitchenBoard";
import "./kitchen.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kitchen — Kesari Chowk",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#1d130e" };

export default async function KitchenPage() {
  const { supabase, email, staff } = await requireSignedIn("/kitchen");
  if (!staff) {
    return (
      <StaffNotice title="This account isn't on the staff list" signedInAs={email}>
        Ask the restaurant&apos;s admin to add you, then sign in again.
      </StaffNotice>
    );
  }

  let orders, served;
  try {
    [orders, served] = await Promise.all([
      fetchOpenOrders(supabase, staff.restaurantId),
      countServed(supabase, staff.restaurantId, businessDate(staff.timezone)),
    ]);
  } catch (e) {
    console.error("kitchen load failed", e);
    return (
      <StaffNotice title="The kitchen board didn't load" signedInAs={email}>
        Check the connection and reload this page.
      </StaffNotice>
    );
  }

  return (
    <KitchenBoard
      restaurantId={staff.restaurantId}
      restaurantName={staff.restaurantName}
      timezone={staff.timezone}
      initialOrders={orders}
      initialServed={served}
      email={email}
      isAdmin={staff.role === "admin"}
    />
  );
}
