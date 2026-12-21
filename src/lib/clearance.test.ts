import { describe, expect, it } from "vitest";
import { buildClearanceCsv, calculateClearance, createClearanceInput, type ClearanceInput } from "./clearance";
import { calculateInventoryCosts, type InventoryInput } from "./inventory";

const inventory: InventoryInput = {
  sku: "", asin: "", productName: "", currentInventory: 420,
  packageLengthCm: 35, packageWidthCm: 24.5, packageHeightCm: 7.5, actualWeightKg: 0.6,
  inboundDate: "2026-04-22", currentDate: "2026-12-18", storageSeason: "peak",
  dangerousGoods: false, utilizationEligible: false, utilizationWeeks: 0,
  customAgedRate: null, agedSurchargeEarlyTierExempt: false,
  averageSellingPrice: 20, recoveryRate: 0.075, unitCost: 8, firstMileCostPerUnit: 2.5,
  // Clearance has its own horizon, sales and end-of-period liquidation quantity.
  averageDailySales: null, forecastMonths: 0, liquidationQuantity: 0,
  removalQuantity: 0, customRemovalFee: null,
};
const config: ClearanceInput = {
  listPrice: 20, referralFeeRate: 0.15, adRate: 0, fulfillmentFee: 4, offSiteFee: 30,
  clearanceDays: 30, dailySalesScenarios: [7], discountScenarios: [0.9],
};
const run = (changes: Partial<ClearanceInput> = {}, stock: Partial<InventoryInput> = {}) =>
  calculateClearance({ ...inventory, ...stock }, { ...config, ...changes });

describe("clearance economics", () => {
  it("starts with 25 scenarios and no assumed selling price or deadline", () => {
    const defaults = createClearanceInput();
    expect(defaults.dailySalesScenarios).toEqual([0, 1, 2, 3, 5]);
    expect(defaults.discountScenarios).toEqual([0.9, 0.8, 0.7, 0.6, 0.5]);
    expect(defaults.referralFeeRate).toBe(0.15);
    expect(run(defaults).best).toBeNull();
    expect(run(createClearanceInput(true)).rows.flat().every(cell => cell.result)).toBe(true);
  });

  it("matches the documented 3 lb recovery and deducts the posting fee once", () => {
    const unit = calculateInventoryCosts({ ...inventory, liquidationQuantity: 1 });
    expect(unit.packageClassification).toMatchObject({ sizeTier: "standard", shippingWeightLb: 3 });
    expect(unit.liquidationGrossRecovery).toBe(1.50);
    expect(unit.liquidationReferralFee).toBe(0.23);
    expect(unit.liquidationProcessingFeePerUnit).toBeCloseTo(0.60, 10);
    expect(unit.liquidationNetRecoveryPerUnit).toBe(0.67);
    const plan = run();
    expect(plan.best).toMatchObject({
      price: 18, sold: 210, remaining: 210, days: 30, unitProfit: 0.80, salesProfit: 168,
      liquidationNetRecovery: 140.70, liquidationPnl: -2064.30, holdingCost: 279.01,
      offSiteFee: 30, netPnl: -2205.31, loss: 2205.31,
    });
    expect(plan.bestOnTime).toBeNull();
    expect(plan.requiredDailySales).toBe(14);
    expect(plan.breakEvenPrice).toBe(17.06);
  });

  it("stops after 20 days when sold out early, with no recovery inputs required", () => {
    const plan = run({ dailySalesScenarios: [21], clearanceDays: 45 }, { averageSellingPrice: 0, recoveryRate: 0 });
    expect(plan.bestOnTime).toMatchObject({
      sold: 420, remaining: 0, days: 20, liquidationNetRecovery: 0, liquidationPnl: 0,
      holdingCost: 124.01, netPnl: 181.99, loss: 0,
    });
  });

  it("holds all unsold units through half of January, switching season and age tier", () => {
    const [zero, partial] = run({ dailySalesScenarios: [0, 2], clearanceDays: 45 }).rows;
    expect(zero[0].result).toMatchObject({
      sold: 0, remaining: 420, days: 45, salesProfit: 0, holdingCost: 669.16, netPnl: -4827.76,
    });
    // December: average 390 units at 2.40 + 1.50. January: 345 at 0.78 + 5.45 for 15/30 days.
    expect(partial[0].result).toMatchObject({
      sold: 90, remaining: 330, days: 45, liquidationPnl: -3243.90, holdingCost: 589.52, netPnl: -3791.42,
    });
  });

  it("floors cumulative sales, tolerates floating point noise and retains whole unsold units", () => {
    expect(run({ clearanceDays: 100, dailySalesScenarios: [0.29] }).best?.sold).toBe(29);
    expect(run({ clearanceDays: 15, dailySalesScenarios: [0.05] }).best)
      .toMatchObject({ sold: 0, remaining: 420, holdingCost: 186.01 });
  });

  it("rounds the discounted price and unit profit before multiplying by sales", () => {
    expect(run({ listPrice: 19.99, discountScenarios: [0.5] }).best?.price).toBe(10);
    const [higher, lower] = run({ listPrice: 19.99, adRate: 0.07, discountScenarios: [0.9, 0.8] }).rows[0];
    expect(higher.result).toMatchObject({ price: 17.99, unitProfit: -0.47, salesProfit: -98.70, netPnl: -2472.01 });
    expect(lower.result).toMatchObject({ price: 15.99, unitProfit: -2.03, salesProfit: -426.30, netPnl: -2799.61 });
  });

  it("ranks profitable and loss-making plans by net P&L and filters on-time choices separately", () => {
    const grid = { dailySalesScenarios: [0, 14], discountScenarios: [0.5, 0.9] };
    expect(run(grid).best).toMatchObject({ dailySales: 14, discount: 0.9, netPnl: 119.99 });
    const loss = run({ ...grid, listPrice: 3 });
    expect(loss.best?.dailySales).toBe(0);
    expect(loss.bestOnTime).toMatchObject({ dailySales: 14, discount: 0.9 });
  });

  it("applies special handling to liquidation only", () => {
    expect(run({}, { specialHandling: true }).best).toMatchObject({ liquidationNetRecovery: 77.70, holdingCost: 279.01 });
  });

  it("can auto-match fulfillment or override the fee with zero", () => {
    expect(run({ fulfillmentFee: null }).fulfillmentFee).toBe(7.33);
    expect(run({ fulfillmentFee: null }, { currentDate: "2027-02-17" }).fulfillmentFee).toBe(7.09);
    expect(run({ fulfillmentFee: null }, { dangerousGoods: true }).fulfillmentFee).toBe(8.22);
    expect(run({ fulfillmentFee: null }, { currentDate: "2027-10-15" }).best).toBeNull();
    expect(run({ fulfillmentFee: 0 }).best?.unitProfit).toBe(4.80);
  });

  it("accepts both deadline endpoints, including fractional sellout and a 13th partial month", () => {
    expect(run({ clearanceDays: 1, dailySalesScenarios: [840] }).best)
      .toMatchObject({ remaining: 0, days: 0.5, holdingCost: 3.10 });
    const year = run({ clearanceDays: 365, dailySalesScenarios: [0] }).best!;
    const fullYear = calculateInventoryCosts({ ...inventory, averageDailySales: 0, forecastMonths: 13 }).forecast;
    const twelve = fullYear.slice(0, 12).reduce((sum, month) => sum + month.totalFee, 0);
    expect(year.holdingCost).toBeCloseTo(twelve + fullYear[12].totalFee * 5 / 30, 2);
  });
});

describe("unavailable clearance combinations", () => {
  it.each([{ dangerousGoods: true }, { averageSellingPrice: 0 }, { recoveryRate: 0 }])(
    "excludes only the plans needing liquidation for %o", stock => {
      const plan = run({ dailySalesScenarios: [0, 7, 14] }, stock);
      expect(plan.rows.map(row => row[0].result?.sold ?? null)).toEqual([null, null, 420]);
      expect(plan.rows[0][0].reason).toBeTruthy();
      expect(plan.best?.dailySales).toBe(14);
    },
  );

  it.each([{ actualWeightKg: 0 }, { packageWidthCm: 0 }, { inboundDate: "2026-02-30" },
    { currentDate: "2026-04-21" }, { firstMileCostPerUnit: null }])("requires valid cost and holding data for %o", stock => {
    expect(run({}, stock).rows[0][0].result).toBeNull();
  });

  it.each([null, 0, 1.5, 366])("rejects an invalid horizon of %s days", clearanceDays => {
    expect(run({ clearanceDays }).best).toBeNull();
  });

  it("hides the break-even price if there is no positive share of sales left", () => {
    expect(run({ referralFeeRate: 0.1445, adRate: 0.8555 }).breakEvenPrice).toBeNull();
    const plan = run({ adRate: 0.85 });
    expect(plan.breakEvenPrice).toBeNull();
    expect(plan.best?.netPnl).toBeLessThan(0);
  });

  it("exports every combination, including the reason for each invalid discount", () => {
    const { rows } = run({ dailySalesScenarios: [0, 7], discountScenarios: [0, 1.01, 1] });
    expect(rows[1].map(cell => cell.result?.price ?? null)).toEqual([null, null, 20]);
    const csv = buildClearanceCsv(rows);
    expect(csv.trim().split(/\r?\n/)).toHaveLength(7);
    expect(rows[1][0].reason).toBeTruthy();
    expect(csv).toContain(rows[1][0].reason);
    expect(csv).toContain("140.7");
    expect(csv).not.toMatch(/NaN|Infinity|undefined/);
  });
});
