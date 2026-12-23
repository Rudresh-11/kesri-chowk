import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, todayIn } from "@/lib/site/booking";
import { must, serviceClient } from "../db/service-client";

/**
 * Reviews, most_served and bookings (migration site_reviews_bookings), on two
 * throwaway restaurants and accounts, all deleted afterwards. Skipped, with a
 * note, until the migration is applied.
 */
const db = serviceClient();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

const probe = await db.from("bookings").select("id").limit(1);
const applied = !probe.error;
if (!applied) console.warn(`site tests skipped: apply the site_reviews_bookings migration first (${probe.error?.message})`);

type Place = { id: string; item: string; item2: string; tables: string[] };
const A: Place = { id: randomUUID(), item: randomUUID(), item2: randomUUID(), tables: [] };
const B: Place = { id: randomUUID(), item: randomUUID(), item2: randomUUID(), tables: [] };
const userIds: string[] = [];
let adminA: SupabaseClient, kitchenA: SupabaseClient, adminB: SupabaseClient;
const anon = createClient(url, publishable, { auth: { persistSession: false } });
const tomorrow = addDays(todayIn(), 1);

async function makePlace(p: Place, name: string) {
  const category = randomUUID();
  await must(() => db.from("restaurants").insert({ id: p.id, name }));
  await must(() => db.from("categories").insert({ id: category, restaurant_id: p.id, name: "Test" }));
  await must(() =>
    db.from("menu_items").insert([
      { id: p.item, restaurant_id: p.id, category_id: category, name: "Test thali", price_paise: 18000 },
      { id: p.item2, restaurant_id: p.id, category_id: category, name: "Test chaas", price_paise: 6000 },
    ]),
  );
  for (const label of ["S1", "S2", "S3", "S4", "S5"]) await must(() => db.from("tables").insert({ restaurant_id: p.id, label }));
  const rows = (await must(() => db.from("tables").select("qr_token").eq("restaurant_id", p.id).order("label"))) as { qr_token: string }[];
  p.tables = rows.map((r) => r.qr_token);
}

async function user(restaurantId: string, role: "admin" | "kitchen") {
  const email = `kc-test-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(12).toString("base64url");
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  userIds.push(data.user.id);
  await must(() => db.from("staff").insert({ restaurant_id: restaurantId, user_id: data.user.id, role }));
  const c = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return c;
}

/** Places an order and returns its public token; served=true walks it to served. */
async function order(p: Place, table: number, items: { id: string; qty: number }[], served = true) {
  const { data, error } = await db.rpc("place_order", {
    p_table_token: p.tables[table],
    p_items: items.map((i) => ({ menu_item_id: i.id, quantity: i.qty })),
    p_note: null,
    p_idempotency_key: randomUUID(),
  });
  if (error) throw new Error(error.message);
  const row = (data as { order_id: string; public_token: string }[])[0];
  if (served) for (const status of ["preparing", "ready", "served"]) await must(() => db.from("orders").update({ status }).eq("id", row.order_id));
  return row.public_token;
}

const review = (token: string, rating = 5, comment: string | null = "Lovely") =>
  db.rpc("submit_review", { p_order_token: token, p_rating: rating, p_comment: comment, p_name: "Asha" });

const book = (p: Place, over: Partial<Record<string, unknown>> = {}) =>
  db.rpc("create_booking", {
    p_restaurant_id: p.id,
    p_date: tomorrow,
    p_slot: "19:30",
    p_guests: 2,
    p_seating: "courtyard",
    p_name: "Test guest",
    p_phone: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`,
    ...over,
  });

beforeAll(async () => {
  if (!applied) return;
  await makePlace(A, "Site test A (temporary)");
  await makePlace(B, "Site test B (temporary)");
  [adminA, kitchenA, adminB] = await Promise.all([user(A.id, "admin"), user(A.id, "kitchen"), user(B.id, "admin")]);
});

afterAll(async () => {
  if (!applied) return;
  await must(() => db.from("orders").delete().in("restaurant_id", [A.id, B.id]));
  await must(() => db.from("restaurants").delete().in("id", [A.id, B.id]));
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

describe.skipIf(!applied)("reviews", () => {
  it("only a served order can be rated, once", async () => {
    const open = await order(A, 0, [{ id: A.item, qty: 1 }], false);
    expect((await review(open)).error?.message).toBe("not_served");

    const served = await order(A, 1, [{ id: A.item, qty: 1 }]);
    expect((await review(served, 4)).error).toBeNull();
    expect((await review(served, 1)).error?.message).toBe("already_reviewed");
    expect((await review("x".repeat(32))).error?.message).toBe("invalid_order");
    expect((await review(served, 6)).error?.message).toBe("bad_request");

    const rows = (await must(() => db.from("reviews").select("rating, status, guest_name, order_number, table_label").eq("restaurant_id", A.id))) as {
      rating: number;
      status: string;
      guest_name: string;
      table_label: string;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rating: 4, status: "pending", guest_name: "Asha", table_label: "S2" });
  });

  it("guests can't call it or read reviews directly", async () => {
    const token = await order(A, 2, [{ id: A.item, qty: 1 }]);
    const r = await anon.rpc("submit_review", { p_order_token: token, p_rating: 5, p_comment: null, p_name: null });
    expect(r.error?.code).toBe("42501");
    const read = await anon.from("reviews").select("id");
    expect(read.error?.code).toBe("42501");
  });

  it("only the restaurant's admins see and moderate reviews, and only the status", async () => {
    const mine = (await adminA.from("reviews").select("id, rating").eq("restaurant_id", A.id)).data ?? [];
    expect(mine.length).toBeGreaterThan(0);
    expect((await adminB.from("reviews").select("id").eq("restaurant_id", A.id)).data).toEqual([]);
    expect((await kitchenA.from("reviews").select("id")).data).toEqual([]);

    const target = mine[0].id as string;
    const byKitchen = await kitchenA.from("reviews").update({ status: "published" }).eq("id", target).select("id");
    expect(byKitchen.data ?? []).toEqual([]);
    const byOther = await adminB.from("reviews").update({ status: "published" }).eq("id", target).select("id");
    expect(byOther.data ?? []).toEqual([]);
    const ok = await adminA.from("reviews").update({ status: "published" }).eq("id", target).select("status");
    expect(ok.data).toEqual([{ status: "published" }]);
    const rating = await adminA.from("reviews").update({ rating: 5 }).eq("id", target);
    expect(rating.error?.code).toBe("42501");
  });
});

describe.skipIf(!applied)("most_served", () => {
  it("counts served orders only, most first", async () => {
    await order(B, 0, [{ id: B.item, qty: 3 }, { id: B.item2, qty: 1 }]);
    await order(B, 1, [{ id: B.item2, qty: 1 }]);
    await order(B, 2, [{ id: B.item2, qty: 9 }], false); // not served: ignored
    const { data, error } = await db.rpc("most_served", { p_restaurant_id: B.id, p_days: 30, p_limit: 3 });
    expect(error).toBeNull();
    expect((data as { name: string; quantity: number }[]).map((r) => [r.name, Number(r.quantity)])).toEqual([
      ["Test thali", 3],
      ["Test chaas", 2],
    ]);
    expect((await anon.rpc("most_served", { p_restaurant_id: B.id })).error?.code).toBe("42501");
  });
});

describe.skipIf(!applied)("bookings", () => {
  it("books a free time and returns a reference", async () => {
    const { data, error } = await book(A, { p_guests: 4 });
    expect(error).toBeNull();
    expect((data as { booking_ref: string }[])[0].booking_ref).toMatch(/^TB-[0-9A-F]{6}$/);
    const avail = (await db.rpc("booking_availability", { p_restaurant_id: A.id, p_date: tomorrow })).data as { slot: string; seats_left: number }[];
    expect(avail.find((s) => s.slot.startsWith("19:30"))?.seats_left).toBe(36);
    expect(avail).toHaveLength(14);
  });

  it("refuses days outside the next two weeks and times that aren't bookable", async () => {
    expect((await book(A, { p_date: addDays(todayIn(), 14) })).error?.message).toBe("bad_request");
    expect((await book(A, { p_date: addDays(todayIn(), -1) })).error?.message).toBe("bad_request");
    expect((await book(A, { p_slot: "17:00" })).error?.message).toBe("bad_request");
    expect((await book(A, { p_slot: "19:15" })).error?.message).toBe("bad_request");
    expect((await book(A, { p_guests: 13 })).error?.message).toBe("bad_request");
  });

  it("never books more guests than the seats at a time, even when requests race", async () => {
    await must(() => db.from("restaurants").update({ booking_seats_per_slot: 10 }).eq("id", B.id));
    const results = await Promise.all(Array.from({ length: 6 }, () => book(B, { p_slot: "20:00", p_guests: 4 })));
    const ok = results.filter((r) => !r.error).length;
    expect(ok).toBe(2);
    expect(results.filter((r) => r.error?.message === "slot_full")).toHaveLength(4);
    const rows = (await must(() => db.from("bookings").select("guests").eq("restaurant_id", B.id).eq("slot", "20:00"))) as { guests: number }[];
    expect(rows.reduce((s, r) => s + r.guests, 0)).toBe(8);
    // 2 seats are left: a party of 2 still fits.
    expect((await book(B, { p_slot: "20:00", p_guests: 2 })).error).toBeNull();
  });

  it("one phone number can hold 3 upcoming bookings", async () => {
    const phone = "9876500001";
    for (const slot of ["12:00", "12:30", "13:00"]) expect((await book(A, { p_slot: slot, p_phone: phone })).error).toBeNull();
    expect((await book(A, { p_slot: "13:30", p_phone: phone })).error?.message).toBe("too_many_bookings");
  });

  it("only the restaurant's admins see bookings and change their status; guests can't book directly", async () => {
    expect((await adminA.from("bookings").select("id").eq("restaurant_id", A.id)).data?.length).toBeGreaterThan(0);
    expect((await adminB.from("bookings").select("id").eq("restaurant_id", A.id)).data).toEqual([]);
    expect((await kitchenA.from("bookings").select("id")).data).toEqual([]);
    const one = (await adminA.from("bookings").select("id").eq("restaurant_id", A.id).limit(1)).data![0];
    expect((await adminA.from("bookings").update({ status: "confirmed" }).eq("id", one.id).select("status")).data).toEqual([{ status: "confirmed" }]);
    expect((await adminA.from("bookings").update({ guests: 12 }).eq("id", one.id)).error?.code).toBe("42501");
    expect((await anon.rpc("create_booking", { p_restaurant_id: A.id, p_date: tomorrow, p_slot: "19:00", p_guests: 2, p_seating: "hall", p_name: "X Y", p_phone: "9876500002" })).error?.code).toBe("42501");
  });
});
