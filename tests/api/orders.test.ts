import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/orders/route";
import { GET } from "@/app/api/orders/[token]/route";
import { getGuestMenu } from "@/lib/qr/server";
import { must, serviceClient } from "../db/service-client";

/**
 * Guest API against the real database, through the real route handlers.
 * Uses a throwaway restaurant (deleted afterwards) so Kesari Chowk's kitchen
 * board and sales never see test orders.
 */
const db = serviceClient();
const restaurantId = randomUUID();
const categoryId = randomUUID();
const item = { a: randomUUID(), b: randomUUID(), c: randomUUID(), last: randomUUID() };
const tokens: Record<string, string> = {};

async function addTable(label: string, isActive = true) {
  await must(() => db.from("tables").insert({ restaurant_id: restaurantId, label, is_active: isActive }));
  const row = await must(() => db.from("tables").select("qr_token").eq("restaurant_id", restaurantId).eq("label", label).single());
  tokens[label] = (row as { qr_token: string }).qr_token;
}

beforeAll(async () => {
  await must(() => db.from("restaurants").insert({ id: restaurantId, name: "API test (temporary)" }));
  await must(() => db.from("categories").insert({ id: categoryId, restaurant_id: restaurantId, name: "Mains" }));
  await must(() =>
    db.from("menu_items").insert([
      { id: item.a, restaurant_id: restaurantId, category_id: categoryId, name: "Thali", price_paise: 18000 },
      { id: item.b, restaurant_id: restaurantId, category_id: categoryId, name: "Misal", price_paise: 18000 },
      { id: item.c, restaurant_id: restaurantId, category_id: categoryId, name: "Puran poli", price_paise: 14000 },
      { id: item.last, restaurant_id: restaurantId, category_id: categoryId, name: "Last biryani", price_paise: 10000, daily_portions: 1 },
    ]),
  );
  for (const label of ["T1", "T2", "T3", "T4"]) await addTable(label);
  await addTable("Off", false);
});

afterAll(async () => {
  await must(() => db.from("orders").delete().eq("restaurant_id", restaurantId));
  await must(() => db.from("restaurants").delete().eq("id", restaurantId));
});

const post = (body: unknown) =>
  POST(new Request("http://localhost/api/orders", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const status = (token: string) => GET(new Request(`http://localhost/api/orders/${token}`), { params: Promise.resolve({ token }) });
const order = (table: string, items: unknown[], extra: Record<string, unknown> = {}) =>
  post({ tableToken: tokens[table], items, idempotencyKey: randomUUID(), ...extra });

describe("guest menu", () => {
  it("loads the menu for an active table, with portions left", async () => {
    const menu = await getGuestMenu(tokens.T1);
    expect(menu?.tableLabel).toBe("T1");
    expect(menu?.gstRateBps).toBe(500);
    const items = menu!.categories.flatMap((c) => c.items);
    expect(items.map((i) => i.name).sort()).toEqual(["Last biryani", "Misal", "Puran poli", "Thali"]);
    expect(items.find((i) => i.id === item.last)?.portionsLeft).toBe(1);
    expect(items.find((i) => i.id === item.a)?.portionsLeft).toBeNull();
  });

  it("returns nothing for an unknown or disabled QR token", async () => {
    expect(await getGuestMenu("unknown-token-aaaaaaaaaaaaaaaa")).toBeNull();
    expect(await getGuestMenu(tokens.Off)).toBeNull();
  });
});

describe("POST /api/orders", () => {
  it("places the Rs 714 order and ignores prices sent by the browser", async () => {
    const res = await order("T1", [
      { menuItemId: item.a, quantity: 2, pricePaise: 1 },
      { menuItemId: item.b, quantity: 1, pricePaise: 1 },
      { menuItemId: item.c, quantity: 1, pricePaise: 1 },
    ], { totalPaise: 1 });
    expect(res.status).toBe(201);
    const { order: o } = await res.json();
    expect(o).toMatchObject({ subtotalPaise: 68000, gstPaise: 3400, totalPaise: 71400, status: "new" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns the same order when the same idempotency key is sent twice", async () => {
    const body = { tableToken: tokens.T2, items: [{ menuItemId: item.c, quantity: 1 }], idempotencyKey: randomUUID() };
    const first = await post(body);
    const second = await post({ ...body, items: [{ menuItemId: item.a, quantity: 5 }] });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    const [a, b] = [await first.json(), await second.json()];
    expect(b.order.publicToken).toBe(a.order.publicToken);
    expect(b.created).toBe(false);
    expect(b.order.totalPaise).toBe(14700);
  });

  it("refuses an unknown or disabled QR token", async () => {
    const unknown = await post({ tableToken: "unknown-token-aaaaaaaaaaaaaaaa", items: [{ menuItemId: item.a, quantity: 1 }], idempotencyKey: randomUUID() });
    expect(unknown.status).toBe(404);
    expect((await unknown.json()).error.code).toBe("invalid_table");
    const off = await order("Off", [{ menuItemId: item.a, quantity: 1 }]);
    expect(off.status).toBe(404);
  });

  it("validates input before touching the database", async () => {
    expect((await order("T3", [{ menuItemId: item.a, quantity: 21 }])).status).toBe(400);
    expect((await order("T3", [])).status).toBe(400);
    expect((await order("T3", [{ menuItemId: item.a, quantity: 1 }, { menuItemId: item.a, quantity: 1 }])).status).toBe(400);
    expect((await order("T3", [{ menuItemId: item.a, quantity: 1 }], { note: "x".repeat(301) })).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
    expect((await post("x".repeat(20_000))).status).toBe(400);
  });

  it("sells the last portion once, then reports it sold out", async () => {
    const first = await order("T3", [{ menuItemId: item.last, quantity: 1 }]);
    expect(first.status).toBe(201);
    const second = await order("T4", [{ menuItemId: item.last, quantity: 1 }]);
    expect(second.status).toBe(409);
    expect((await second.json()).error).toMatchObject({ code: "sold_out", menuItemId: item.last, portionsLeft: 0 });
    const menu = await getGuestMenu(tokens.T1);
    expect(menu!.categories.flatMap((c) => c.items).find((i) => i.id === item.last)?.portionsLeft).toBe(0);
  });

  it("refuses orders while ordering is paused", async () => {
    await must(() => db.from("restaurants").update({ is_accepting_orders: false }).eq("id", restaurantId));
    const res = await order("T4", [{ menuItemId: item.a, quantity: 1 }]);
    await must(() => db.from("restaurants").update({ is_accepting_orders: true }).eq("id", restaurantId));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("not_accepting");
  });
});

describe("GET /api/orders/[token]", () => {
  it("shows the live status and follows a cancellation", async () => {
    const placed = await (await order("T4", [{ menuItemId: item.b, quantity: 2 }], { note: "Less spicy" })).json();
    const token = placed.order.publicToken as string;

    const res = await status(token);
    expect(res.status).toBe(200);
    const { order: view } = await res.json();
    expect(view).toMatchObject({
      status: "new",
      tableLabel: "T4",
      items: [{ name: "Misal", pricePaise: 18000, quantity: 2 }],
      subtotalPaise: 36000,
      gstPaise: 1800,
      totalPaise: 37800,
    });
    expect(view).not.toHaveProperty("id");

    await must(() => db.from("orders").update({ status: "cancelled" }).eq("public_token", token));
    expect((await (await status(token)).json()).order.status).toBe("cancelled");
  });

  it("404s for unknown or malformed tokens", async () => {
    expect((await status("unknown-token-aaaaaaaaaaaaaaaa")).status).toBe(404);
    expect((await status("../../etc")).status).toBe(404);
  });
});
