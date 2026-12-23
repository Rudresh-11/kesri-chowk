import { describe, expect, it } from "vitest";
import { BookingSchema, addDays, normalisePhone, slotLabel, todayIn } from "@/lib/site/booking";
import { ratingLabel, starsLabel } from "@/lib/site/shared";

describe("site helpers", () => {
  it("reads Indian mobile numbers however they're typed", () => {
    expect(normalisePhone("98765 43210")).toBe("9876543210");
    expect(normalisePhone("+91 98765-43210")).toBe("9876543210");
    expect(normalisePhone("098765 43210")).toBe("9876543210");
    expect(normalisePhone("12345 67890")).toBeNull();
    expect(normalisePhone("98765")).toBeNull();
  });

  it("labels ratings and times", () => {
    expect(ratingLabel(4.25)).toBe("4.3");
    expect(ratingLabel(5)).toBe("5.0");
    expect(starsLabel(4)).toBe("Rated 4 out of 5");
    expect(starsLabel(4.56)).toBe("Rated 4.6 out of 5");
    expect(slotLabel("12:00")).toBe("12:00 pm");
    expect(slotLabel("19:30")).toBe("7:30 pm");
  });

  it("uses the restaurant's calendar, not the device's", () => {
    // 20:00 UTC on 31 Dec is already 1 Jan in India.
    expect(todayIn("Asia/Kolkata", new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("checks a booking request", () => {
    const ok = BookingSchema.safeParse({ date: "2027-01-05", slot: "19:30", guests: 2, seating: "hall", name: "Asha", phone: "+91 98765 43210", email: "" });
    expect(ok.success && ok.data.phone).toBe("9876543210");
    expect(BookingSchema.safeParse({ date: "2027-01-05", slot: "18:00", guests: 2, seating: "hall", name: "Asha", phone: "9876543210" }).success).toBe(false);
    expect(BookingSchema.safeParse({ date: "2027-01-05", slot: "19:30", guests: 13, seating: "hall", name: "Asha", phone: "9876543210" }).success).toBe(false);
    const badPhone = BookingSchema.safeParse({ date: "2027-01-05", slot: "19:30", guests: 2, seating: "hall", name: "Asha", phone: "123" });
    expect(badPhone.success ? "" : badPhone.error.issues[0].message).toBe("Enter a 10-digit mobile number");
  });
});

describe("review names", () => {
  it("a guest can't label their review as a sample", async () => {
    const { ReviewSchema } = await import("@/lib/site/booking");
    const parse = (name: string) => ReviewSchema.parse({ orderToken: "a".repeat(32), rating: 5, name }).name;
    expect(parse("[SAMPLE] Rudresh")).toBe("Rudresh");
    expect(parse("[ sample ]")).toBe("");
    expect(parse("Asha")).toBe("Asha");
  });
});
