import type { Metadata } from "next";
import { TokenSchema } from "@/lib/qr/schemas";
import { getGuestMenu } from "@/lib/qr/server";
import { getSiteExtras } from "@/lib/site/server";
import OrderApp from "./OrderApp";
import "./order.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order at your table — Kesari Chowk",
  robots: { index: false, follow: false },
};

export default async function OrderPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const { t } = await searchParams;
  const token = TokenSchema.safeParse(t);

  let menu = null;
  let failed = false;
  const extras = token.success ? getSiteExtras() : null; // in parallel with the menu
  if (token.success) {
    try {
      menu = await getGuestMenu(token.data);
    } catch (e) {
      console.error("guest menu failed", e);
      failed = true;
    }
  }

  if (failed) {
    return (
      <Notice title="The menu didn't load">
        Check your connection and reload this page. If it keeps happening, a member of staff can take your order.
      </Notice>
    );
  }
  if (!token.success || !menu) {
    return (
      <Notice title="This QR code isn't active">
        Scan the code on your table again. If you still see this, ask a member of staff for help with your order.
      </Notice>
    );
  }

  const { reviews, mostServed } = (await extras)!;
  return <OrderApp key={token.data} tableToken={token.data} menu={menu} reviews={reviews} mostServed={mostServed} />;
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-16">
      <p className="display text-lg text-kesar">Kesari Chowk</p>
      <h1 className="display mt-6 text-4xl">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-lime-dim">{children}</p>
    </main>
  );
}
