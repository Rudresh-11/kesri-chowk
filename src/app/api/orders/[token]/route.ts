import { NextResponse } from "next/server";
import { TokenSchema } from "@/lib/qr/schemas";
import { getOrderView } from "@/lib/qr/server";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
const notFound = () =>
  NextResponse.json({ error: { code: "not_found", message: "Order not found." } }, { status: 404, headers: noStore });

/** Guest polls the status of one order by its public token. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TokenSchema.safeParse(token).success) return notFound();

  try {
    const order = await getOrderView(token);
    if (!order) return notFound();
    return NextResponse.json({ order }, { headers: noStore });
  } catch (e) {
    console.error("order status failed", e);
    return NextResponse.json(
      { error: { code: "server_error", message: "Couldn't load this order. Trying again shortly." } },
      { status: 500, headers: noStore },
    );
  }
}
