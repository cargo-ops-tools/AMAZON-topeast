import { describe, expect, it } from "vitest";
import { calculateDailyAds } from "./dailyAds";
import { DEFAULT_SALES_PLAN_ASSUMPTIONS as example } from "./salesPlan";

describe("daily advertising scenarios", () => {
  it("deducts only paid orders' spend from the margin on all units", () => {
    const d = calculateDailyAds(example, "2026-12", 60, 0.6, 10.2, 0.53);
    expect(d.nat).toBeCloseTo(36);
    expect(d.ad).toBeCloseTo(24);
    expect(d.sp).toBeCloseTo(244.8);
    expect(d.click).toBeCloseTo(244.8 / 0.53);
    expect(d.gp).toBeCloseTo(328.0122, 6);
    expect(d.m.profitMargin).toBeCloseTo(328.0122 / (60 * 24.99), 8);
  });

  it("allows entirely organic sales with no ad metrics in a leap month", () => {
    const d = calculateDailyAds(example, "2028-02", 15, 1, 0, 0);
    expect(d.m.days).toBe(29);
    expect(d.sp).toBe(0);
    expect(d.click).toBe(0);
    expect(d.m.adCvr).toBeNull();
    expect(d.m.acos).toBeNull();
    expect(d.gp).toBeCloseTo(15 * 9.54687, 6);
  });

  it("applies peak storage once and respects a zero cost rate override", () => {
    const a = { ...example, storageCostPerUnit: 0.5 };
    const sept = calculateDailyAds(a, "2026-09", 60, 0.6, 10.2, 0.53);
    const oct = calculateDailyAds(a, "2026-10", 60, 0.6, 10.2, 0.53, 0);
    expect(sept.gp).toBeCloseTo(328.0122 - 60 * 0.5, 6);
    expect(oct.gp).toBeCloseTo(328.0122 - 60 * 0.5 * 3.08 + 60 * 24.99 * 0.037, 6);
  });
});
