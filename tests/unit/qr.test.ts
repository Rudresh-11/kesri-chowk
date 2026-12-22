import { describe, expect, it } from "vitest";
import { businessDate, formatRupees, gstPaise, orderTotals } from "@/lib/qr/shared";
import { PlaceOrderSchema, TokenSchema } from "@/lib/qr/schemas";
import { fromPlaceOrderError } from "@/lib/qr/errors";

const id = (n: number) => `5eed0000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const valid = {
  tableToken: "abcdefghijklmnopqrstuvwxyz012345",
  items: [{ menuItemId: id(1), quantity: 2 }],
  idempotencyKey: "0b7d3d64-2f5e-4a4b-9c1e-7f7d9a1b2c3d",
};

describe("money", () => {
  it("2 x Rs 180 + Rs 180 + Rs 140 at 5% GST = Rs 34 GST, Rs 714 total", () => {
    const t = orderTotals(
      [{ pricePaise: 18000, quantity: 2 }, { pricePaise: 18000, quantity: 1 }, { pricePaise: 14000, quantity: 1 }],
      500,
    );
    expect(t).toEqual({ subtotal: 68000, gst: 3400, total: 71400 });
  });

  it("rounds GST half up like the database", () => {
    expect(gstPaise(10, 500)).toBe(1); // 0.5 paise -> 1
    expect(gstPaise(9, 500)).toBe(0); // 0.45 paise -> 0
    expect(gstPaise(0, 500)).toBe(0);
  });

  it("formats rupees the Indian way", () => {
    expect(formatRupees(71400)).toBe("₹714");
    expect(formatRupees(18050)).toBe("₹180.50");
    expect(formatRupees(12345600)).toBe("₹1,23,456");
  });
});

describe("business date (IST)", () => {
  it("uses the restaurant's timezone, not UTC, around midnight", () => {
    expect(businessDate("Asia/Kolkata", new Date("2026-12-22T18:29:59Z"))).toBe("2026-12-22");
    expect(businessDate("Asia/Kolkata", new Date("2026-12-22T18:30:00Z"))).toBe("2026-12-23");
  });
});

describe("PlaceOrderSchema", () => {
  it("accepts a valid order and strips any price the browser sends", () => {
    const parsed = PlaceOrderSchema.parse({
      ...valid,
      items: [{ menuItemId: id(1), quantity: 2, pricePaise: 1, price: 1 }],
      totalPaise: 1,
    });
    expect(parsed.items[0]).toEqual({ menuItemId: id(1), quantity: 2 });
    expect(parsed).not.toHaveProperty("totalPaise");
  });

  it.each([
    ["quantity above 20", { items: [{ menuItemId: id(1), quantity: 21 }] }],
    ["quantity 0", { items: [{ menuItemId: id(1), quantity: 0 }] }],
    ["fractional quantity", { items: [{ menuItemId: id(1), quantity: 1.5 }] }],
    ["string quantity", { items: [{ menuItemId: id(1), quantity: "2" }] }],
    ["no items", { items: [] }],
    ["31 different dishes", { items: Array.from({ length: 31 }, (_, i) => ({ menuItemId: id(i + 1), quantity: 1 })) }],
    ["the same dish twice", { items: [{ menuItemId: id(1), quantity: 1 }, { menuItemId: id(1), quantity: 1 }] }],
    ["a malformed item id", { items: [{ menuItemId: "not-a-uuid", quantity: 1 }] }],
    ["a note over 300 characters", { note: "x".repeat(301) }],
    ["a malformed table token", { tableToken: "short" }],
    ["a token with unsafe characters", { tableToken: "abcdefghijklmnopqrstuvwxyz/../x" }],
    ["a missing idempotency key", { idempotencyKey: undefined }],
  ])("rejects %s", (_label, patch) => {
    expect(PlaceOrderSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });

  it("allows exactly 30 dishes and a 300-character note", () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ menuItemId: id(i + 1), quantity: 20 }));
    expect(PlaceOrderSchema.safeParse({ ...valid, items, note: "x".repeat(300) }).success).toBe(true);
  });

  it("validates tokens", () => {
    expect(TokenSchema.safeParse("Ab-_0123456789abcdefghij").success).toBe(true);
    expect(TokenSchema.safeParse("x".repeat(65)).success).toBe(false);
  });
});

describe("database error mapping", () => {
  it("maps sold_out with the dish and portions left", () => {
    const e = fromPlaceOrderError({ message: "sold_out", details: id(4), hint: "1", code: "P0001" });
    expect(e.status).toBe(409);
    expect(e.body.error).toMatchObject({ code: "sold_out", menuItemId: id(4), portionsLeft: 1 });
  });

  it.each([
    ["invalid_table", 404],
    ["not_accepting", 409],
    ["rate_limited", 429],
    ["bad_items", 400],
    ["idempotency_conflict", 409],
    ["something unexpected", 500],
  ])("maps %s to HTTP %i", (message, status) => {
    expect(fromPlaceOrderError({ message }).status).toBe(status);
  });
});
