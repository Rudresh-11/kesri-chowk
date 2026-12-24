import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeOrder, fetchOpenOrders } from "@/lib/kitchen/orders";
import { must, serviceClient } from "../db/service-client";

/**
 * The kitchen board as a real signed-in kitchen account: RLS on reads and
 * status changes, and Realtime delivering only its own restaurant's orders.
 * Two throwaway restaurants and accounts, all deleted afterwards.
 */
const db = serviceClient();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

type Place = { id: string; table: string; item: string };
const A: Place = { id: randomUUID(), table: "", item: randomUUID() };
const B: Place = { id: randomUUID(), table: "", item: randomUUID() };
const userIds: string[] = [];
let kitchen: SupabaseClient;
let outsider: SupabaseClient;

async function makePlace(p: Place, name: string) {
  const category = randomUUID();
  await must(() => db.from("restaurants").insert({ id: p.id, name }));
  await must(() => db.from("categories").insert({ id: category, restaurant_id: p.id, name: "Test" }));
  await must(() =>
    db.from("menu_items").insert({ id: p.item, restaurant_id: p.id, category_id: category, name: "Test thali", price_paise: 18000 }),
  );
  await must(() => db.from("tables").insert({ restaurant_id: p.id, label: "K1" }));
  const row = await must(() => db.from("tables").select("qr_token").eq("restaurant_id", p.id).single());
  p.table = (row as { qr_token: string }).qr_token;
}

async function signedInUser() {
  const email = `kc-test-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(12).toString("base64url");
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  userIds.push(data.user.id);
  const client = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return { client, userId: data.user.id };
}

async function placeOrder(p: Place) {
  const { data, error } = await db.rpc("place_order", {
    p_table_token: p.table,
    p_items: [{ menu_item_id: p.item, quantity: 2 }],
    p_note: "Less spicy",
    p_idempotency_key: randomUUID(),
  });
  if (error) throw new Error(error.message);
  return (Array.isArray(data) ? data[0] : data) as { order_id: string; order_number: number };
}

beforeAll(async () => {
  await makePlace(A, "Kitchen test A (temporary)");
  await makePlace(B, "Kitchen test B (temporary)");
  const k = await signedInUser();
  kitchen = k.client;
  await must(() => db.from("staff").insert({ restaurant_id: A.id, user_id: k.userId, role: "kitchen" }));
  outsider = (await signedInUser()).client;
});

afterAll(async () => {
  for (const c of [kitchen, outsider]) await c?.removeAllChannels();
  await must(() => db.from("orders").delete().in("restaurant_id", [A.id, B.id]));
  await must(() => db.from("restaurants").delete().in("id", [A.id, B.id]));
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

describe("kitchen account", () => {
  it("sees its own restaurant's open orders with items, and nothing from another restaurant", async () => {
    const a = await placeOrder(A);
    await placeOrder(B);

    const mine = await fetchOpenOrders(kitchen, A.id);
    expect(mine.map((o) => o.id)).toContain(a.order_id);
    const order = mine.find((o) => o.id === a.order_id)!;
    expect(order).toMatchObject({ tableLabel: "K1", status: "new", note: "Less spicy" });
    expect(order.items).toEqual([{ name: "Test thali", quantity: 2 }]);

    expect(await fetchOpenOrders(kitchen, B.id)).toEqual([]);
  });

  it("serves an order in one step, and the database refuses the old steps and going back", async () => {
    const a = await placeOrder(A);
    const step = (status: string) => kitchen.from("orders").update({ status }).eq("id", a.order_id).select("status");

    expect((await step("preparing")).error?.message).toBe("invalid_transition");
    expect((await step("ready")).error?.message).toBe("invalid_transition");
    expect((await step("served")).data).toEqual([{ status: "served" }]);
    expect((await step("new")).error?.message).toBe("invalid_transition");
    expect((await step("cancelled")).error?.message).toBe("invalid_transition");
    expect((await fetchOpenOrders(kitchen, A.id)).map((o) => o.id)).not.toContain(a.order_id);
  });

  it("closeOrder serves what the board shows (one order: the table allows 5 per 10 minutes)", async () => {
    const a = await placeOrder(A);
    expect((await closeOrder(kitchen, { id: a.order_id, status: "new" }, "served")).data).toHaveLength(1);
    expect((await closeOrder(kitchen, { id: a.order_id, status: "new" }, "cancelled")).error?.message).toBe("invalid_transition");
    const { data } = await kitchen.from("orders").select("status").eq("id", a.order_id).single();
    expect(data?.status).toBe("served");
  });

  it("can change only the status, and only in its own restaurant", async () => {
    const a = await placeOrder(A);
    const b = await placeOrder(B);

    const total = await kitchen.from("orders").update({ total_paise: 100 }).eq("id", a.order_id);
    expect(total.error?.code).toBe("42501"); // no column privilege

    const other = await kitchen.from("orders").update({ status: "cancelled" }).eq("id", b.order_id).select("id");
    expect(other.error).toBeNull();
    expect(other.data).toEqual([]); // RLS: row not visible, nothing changed
    const check = await db.from("orders").select("status").eq("id", b.order_id).single();
    expect(check.data?.status).toBe("new");

    const insert = await kitchen.from("orders").insert({ restaurant_id: A.id });
    expect(insert.error).not.toBeNull();
    const menu = await kitchen.from("menu_items").update({ price_paise: 1 }).eq("id", A.item).select("id");
    expect(menu.data ?? []).toEqual([]);
  });

  it("a signed-in account that isn't staff sees no orders", async () => {
    await placeOrder(A);
    expect(await fetchOpenOrders(outsider, A.id)).toEqual([]);
  });
});

describe("Realtime", () => {
  it("delivers new orders for the kitchen's restaurant and never another restaurant's", async () => {
    const seen: string[] = [];
    // Ready only after the server's `system` ok (the board refetches at that moment too).
    const ready = new Promise<void>((resolve, reject) => {
      kitchen
        .channel(`test-kitchen-${A.id}`, { config: { broadcast: { replication_ready: true } } })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
          seen.push((payload.new as { id: string }).id);
        })
        .on("system", {}, (payload: { status?: string; message?: string }) => {
          if (payload.status === "ok") resolve();
          if (payload.status === "error") reject(new Error(payload.message));
        })
        .subscribe((status, err) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(err ?? new Error(status));
        });
    });
    await ready;

    // No filter on the subscription: RLS alone must keep restaurant B's order out.
    const b = await placeOrder(B);
    const a = await placeOrder(A);

    const deadline = Date.now() + 15_000;
    while (!seen.includes(a.order_id) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 1500)); // give a wrongly delivered B event time to arrive

    expect(seen).toContain(a.order_id);
    expect(seen).not.toContain(b.order_id);
  });
});
