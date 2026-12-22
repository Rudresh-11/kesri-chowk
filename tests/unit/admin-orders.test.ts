import { describe, expect, it } from "vitest";
import { activityFeed, durationLabel, fallbackEvents, matchesFilter, ordersRange, type AdminOrder } from "@/lib/admin/orders";

describe("ordersRange", () => {
  it("today, yesterday and the last 7 days (across a month end)", () => {
    expect(ordersRange("today", "2026-12-22")).toEqual({ from: "2026-12-22", to: "2026-12-22" });
    expect(ordersRange("yesterday", "2027-01-01")).toEqual({ from: "2026-12-31", to: "2026-12-31" });
    expect(ordersRange("7d", "2027-01-03")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(ordersRange("nonsense", "2026-12-22")).toEqual({ from: "2026-12-22", to: "2026-12-22" });
  });
});

describe("matchesFilter", () => {
  it("open means new, preparing or ready", () => {
    expect(["new", "preparing", "ready", "served", "cancelled"].filter((s) => matchesFilter(s as never, "open"))).toEqual(["new", "preparing", "ready"]);
    expect(matchesFilter("served", "served")).toBe(true);
    expect(matchesFilter("served", "cancelled")).toBe(false);
    expect(matchesFilter("cancelled", "all")).toBe(true);
  });
});

describe("fallbackEvents", () => {
  it("placed only for a new order; placed + latest change otherwise", () => {
    expect(fallbackEvents({ status: "new", createdAt: "a", updatedAt: "b" })).toEqual([{ status: "new", actorRole: "guest", at: "a" }]);
    expect(fallbackEvents({ status: "served", createdAt: "a", updatedAt: "b" })).toEqual([
      { status: "new", actorRole: "guest", at: "a" },
      { status: "served", actorRole: null, at: "b" },
    ]);
  });
});

describe("activityFeed", () => {
  const order = (id: string, events: [string, string][]) =>
    ({ id, events: events.map(([status, at]) => ({ status, actorRole: null, at })) }) as unknown as AdminOrder;
  it("merges every order's events, newest first, by time not by text", () => {
    const feed = activityFeed([
      order("a", [["new", "2026-12-22T08:00:00+00:00"], ["served", "2026-12-22T08:20:05.1+00:00"]]),
      order("b", [["new", "2026-12-22T08:20:05.12+00:00"]]),
    ]);
    expect(feed.map((f) => `${f.order.id}:${f.event.status}`)).toEqual(["b:new", "a:served", "a:new"]);
    expect(activityFeed([order("a", [["new", "x"], ["preparing", "y"]])], 1)).toHaveLength(1);
  });
});

describe("durationLabel", () => {
  it("formats minutes and hours", () => {
    expect(durationLabel("2026-12-22T08:00:00Z", "2026-12-22T08:00:40Z")).toBe("Under a minute");
    expect(durationLabel("2026-12-22T08:00:00Z", "2026-12-22T08:18:59Z")).toBe("18 min");
    expect(durationLabel("2026-12-22T08:00:00Z", "2026-12-22T09:05:00Z")).toBe("1 h 05 min");
  });
});
