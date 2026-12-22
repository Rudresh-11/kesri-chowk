import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fetchOrders } from "@/lib/admin/orders";
import { must, serviceClient } from "../db/service-client";

/**
 * order_events: written only by the trigger on orders, with who made each
 * change; readable only by staff of the same restaurant. Two throwaway
 * restaurants and accounts, all deleted afterwards.
 */
const db = serviceClient();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.SUPABASE_SECRET_KEY!;

type Place = { id: string; table: string; item: string };
const A: Place = { id: randomUUID(), table: "", item: randomUUID() };
const B: Place = { id: randomUUID(), table: "", item: randomUUID() };
const userIds: string[] = [];
let kitchen: SupabaseClient;
let admin: SupabaseClient;
let outsider: SupabaseClient;

async function makePlace(p: Place, name: string) {
  const category = randomUUID();
  await must(() => db.from("restaurants").insert({ id: p.id, name }));
  await must(() => db.from("categories").insert({ id: category, restaurant_id: p.id, name: "Test" }));
  await must(() =>
    db.from("menu_items").insert({ id: p.item, restaurant_id: p.id, category_id: category, name: "Test thali", price_paise: 18000 }),
  );
  // Several tables, so the per-table rate limit never gets in the way.
  for (const label of ["E1", "E2", "E3", "E4", "E5"]) await must(() => db.from("tables").insert({ restaurant_id: p.id, label }));
}

const tokens = new Map<string, string[]>();
async function tokenFor(p: Place, n: number) {
  if (!tokens.has(p.id)) {
    const rows = (await must(() => db.from("tables").select("qr_token").eq("restaurant_id", p.id).order("label"))) as { qr_token: string }[];
    tokens.set(p.id, rows.map((r) => r.qr_token));
  }
  return tokens.get(p.id)![n];
}

async function signedInUser(restaurantId?: string, role?: "admin" | "kitchen") {
  const email = `kc-test-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(12).toString("base64url");
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  userIds.push(data.user.id);
  if (restaurantId) await must(() => db.from("staff").insert({ restaurant_id: restaurantId, user_id: data.user.id, role }));
  const client = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return client;
}

async function placeOrder(p: Place, table: number, source?: string) {
  const client = source
    ? createClient(url, secret, { auth: { persistSession: false }, global: { headers: { "x-order-source": source } } })
    : db;
  const { data, error } = await client.rpc("place_order", {
    p_table_token: await tokenFor(p, table),
    p_items: [{ menu_item_id: p.item, quantity: 1 }],
    p_note: null,
    p_idempotency_key: randomUUID(),
  });
  if (error) throw new Error(error.message);
  return (data as { order_id: string }[])[0].order_id;
}

const eventsOf = async (orderId: string) =>
  (await must(() => db.from("order_events").select("status, actor_role").eq("order_id", orderId).order("created_at").order("id"))) as {
    status: string;
    actor_role: string | null;
  }[];

beforeAll(async () => {
  await makePlace(A, "Events test A (temporary)");
  await makePlace(B, "Events test B (temporary)");
  kitchen = await signedInUser(A.id, "kitchen");
  admin = await signedInUser(A.id, "admin");
  outsider = await signedInUser();
});

afterAll(async () => {
  await must(() => db.from("orders").delete().in("restaurant_id", [A.id, B.id]));
  await must(() => db.from("restaurants").delete().in("id", [A.id, B.id]));
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

describe("order_events", () => {
  it("records who placed an order: guest by default, staff when the kitchen board adds it", async () => {
    const guest = await placeOrder(A, 0);
    const staff = await placeOrder(A, 1, "kitchen");
    const bogus = await placeOrder(A, 2, "owner'); drop table orders; --");
    expect(await eventsOf(guest)).toEqual([{ status: "new", actor_role: "guest" }]);
    expect(await eventsOf(staff)).toEqual([{ status: "new", actor_role: "kitchen" }]);
    expect(await eventsOf(bogus)).toEqual([{ status: "new", actor_role: "guest" }]);
  });

  it("records every status change with the role of the person who made it", async () => {
    const id = await placeOrder(A, 3);
    for (const s of ["preparing", "ready"]) await must(() => kitchen.from("orders").update({ status: s }).eq("id", id).select("id"));
    await must(() => admin.from("orders").update({ status: "served" }).eq("id", id).select("id"));
    expect(await eventsOf(id)).toEqual([
      { status: "new", actor_role: "guest" },
      { status: "preparing", actor_role: "kitchen" },
      { status: "ready", actor_role: "kitchen" },
      { status: "served", actor_role: "admin" },
    ]);
  });

  it("is readable only by staff of the same restaurant", async () => {
    const b = await placeOrder(B, 0);
    const mine = (await must(() => kitchen.from("order_events").select("order_id, restaurant_id"))) as { restaurant_id: string; order_id: string }[];
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((e) => e.restaurant_id === A.id)).toBe(true);
    expect(mine.some((e) => e.order_id === b)).toBe(false);

    const none = await outsider.from("order_events").select("id");
    expect(none.error).toBeNull();
    expect(none.data).toEqual([]);

    const anon = await createClient(url, publishable, { auth: { persistSession: false } }).from("order_events").select("id");
    expect(anon.error?.code).toBe("42501");
  });

  it("can't be written or rewritten by staff", async () => {
    const id = await placeOrder(A, 4);
    const insert = await admin.from("order_events").insert({ order_id: id, restaurant_id: A.id, status: "served", actor_role: "admin" });
    expect(insert.error?.code).toBe("42501");
    const update = await admin.from("order_events").update({ actor_role: "guest" }).eq("order_id", id);
    expect(update.error?.code).toBe("42501");
    const del = await admin.from("order_events").delete().eq("order_id", id);
    expect(del.error?.code).toBe("42501");
    expect(await eventsOf(id)).toEqual([{ status: "new", actor_role: "guest" }]);
  });

  it("feeds the admin Orders page with the full history", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const res = await fetchOrders(admin, A.id, today, today);
    expect(res?.fullHistory).toBe(true);
    const served = res!.orders.find((o) => o.status === "served")!;
    expect(served.events.map((e) => `${e.status}:${e.actorRole}`)).toEqual(["new:guest", "preparing:kitchen", "ready:kitchen", "served:admin"]);
  });
});
