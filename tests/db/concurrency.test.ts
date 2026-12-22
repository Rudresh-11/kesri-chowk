import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { must, serviceClient } from "./service-client";

/**
 * Real concurrency against the database: each rpc() is a separate HTTP
 * request, so PostgREST runs them on separate connections and transactions.
 */
const db = serviceClient();
const restaurantId = randomUUID();
const categoryId = randomUUID();

beforeAll(async () => {
  await must(() => db.from("restaurants").insert({ id: restaurantId, name: "Concurrency test (temporary)" }));
  await must(() => db.from("categories").insert({ id: categoryId, restaurant_id: restaurantId, name: "Test" }));
});

afterAll(async () => {
  await must(() => db.from("orders").delete().eq("restaurant_id", restaurantId));
  await must(() => db.from("restaurants").delete().eq("id", restaurantId));
});

async function newTable(label: string) {
  await must(() => db.from("tables").insert({ restaurant_id: restaurantId, label }));
  const row = await must(() =>
    db.from("tables").select("qr_token").eq("restaurant_id", restaurantId).eq("label", label).single(),
  );
  return (row as { qr_token: string }).qr_token;
}

async function newItem(portions: number) {
  const id = randomUUID();
  await must(() =>
    db.from("menu_items").insert({
      id, restaurant_id: restaurantId, category_id: categoryId,
      name: `Last portion ${id.slice(0, 4)}`, price_paise: 15000, daily_portions: portions,
    }),
  );
  return id;
}

const order = (token: string, itemId: string) =>
  db.rpc("place_order", {
    p_table_token: token,
    p_items: [{ menu_item_id: itemId, quantity: 1 }],
    p_note: null,
    p_idempotency_key: randomUUID(),
  });

describe("last portion under concurrency", () => {
  it("exactly one of two simultaneous orders gets the last portion (10 rounds)", async () => {
    for (let round = 0; round < 10; round++) {
      const itemId = await newItem(1);
      const [a, b] = await Promise.all([newTable(`R${round}-a`), newTable(`R${round}-b`)]);

      const results = await Promise.all([order(a, itemId), order(b, itemId)]);
      const ok = results.filter((r) => !r.error);
      const failed = results.filter((r) => r.error);

      expect(ok).toHaveLength(1);
      expect(failed).toHaveLength(1);
      expect(failed[0].error?.message).toBe("sold_out");

      const stock = await must(() =>
        db.from("daily_stock").select("portions_left").eq("menu_item_id", itemId).single(),
      );
      expect((stock as { portions_left: number }).portions_left).toBe(0);
    }
  });

  it("five guests racing for three portions: exactly three succeed", async () => {
    const itemId = await newItem(3);
    const tokens = await Promise.all([1, 2, 3, 4, 5].map((n) => newTable(`Race-${n}`)));
    const results = await Promise.all(tokens.map((t) => order(t, itemId)));
    expect(results.filter((r) => !r.error)).toHaveLength(3);
    expect(results.filter((r) => r.error?.message === "sold_out")).toHaveLength(2);
  });

  it("the same idempotency key sent twice at once creates one order", async () => {
    const itemId = await newItem(10);
    const token = await newTable("Idem");
    const key = randomUUID();
    const call = () =>
      db.rpc("place_order", {
        p_table_token: token, p_items: [{ menu_item_id: itemId, quantity: 2 }], p_note: null, p_idempotency_key: key,
      });
    const results = await Promise.all([call(), call()]);
    for (const r of results) expect(r.error, JSON.stringify(r.error)).toBeNull();
    const ids = new Set(results.map((r) => (r.data as { order_id: string }[])[0].order_id));
    expect(ids.size).toBe(1);
    const stock = await must(() => db.from("daily_stock").select("portions_left").eq("menu_item_id", itemId).single());
    expect((stock as { portions_left: number }).portions_left).toBe(8);
  });
});
