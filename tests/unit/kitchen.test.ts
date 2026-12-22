import { describe, expect, it } from "vitest";
import { elapsedLabel, minutesSince, NEXT_STATUS } from "@/lib/kitchen/orders";
import { safeNextPath } from "@/lib/staff/server";

const at = (min: number) => new Date(Date.parse("2026-12-22T12:00:00Z") - min * 60000).toISOString();
const now = Date.parse("2026-12-22T12:00:00Z");

describe("ticket timer", () => {
  it.each([
    [0, "Just now"],
    [0.9, "Just now"],
    [1, "1 min"],
    [18, "18 min"],
    [59, "59 min"],
    [60, "1 h 00 min"],
    [125, "2 h 05 min"],
  ])("%s minutes old reads %s", (min, label) => {
    expect(elapsedLabel(at(min), now)).toBe(label);
  });

  it("never goes negative when the tablet's clock is behind", () => {
    expect(minutesSince(at(-3), now)).toBe(0);
    expect(elapsedLabel(at(-3), now)).toBe("Just now");
  });

  it("each column has exactly one forward step", () => {
    expect(NEXT_STATUS).toEqual({ new: "preparing", preparing: "ready", ready: "served" });
  });
});

describe("redirect after login", () => {
  it.each([
    ["/kitchen", "/kitchen"],
    ["/admin", "/admin"],
    ["/admin/menu", "/admin/menu"],
    ["//evil.example", "/kitchen"],
    ["https://evil.example/kitchen", "/kitchen"],
    ["/order?t=x", "/kitchen"],
    ["/kitchen/../../x", "/kitchen"],
    [undefined, "/kitchen"],
    [["/admin"], "/kitchen"],
  ])("%j goes to %s", (next, want) => {
    expect(safeNextPath(next)).toBe(want);
  });
});
