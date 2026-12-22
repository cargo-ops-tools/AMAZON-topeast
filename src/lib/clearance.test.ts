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
  referralFeeRate: 0.15, adRate: 0, fulfillmentFee: 4, offSiteFee: 30,
  clearanceDays: 30, dailySalesScenarios: [7], discountScenarios: [0.9],
};
const run = (changes: Partial<ClearanceInput> = {}, stock: Partial<InventoryInput> = {}) =>
  calculateClearance({ ...inventory, ...stock }, { ...config, ...changes });

describe("clearance economics", () => {
  it("starts with 25 scenarios and no assumed deadline", () => {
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
      liquidationNetRecovery: 140.70, liquidationPnl: -2064.30,
      storageFee: 119.50, agedFee: 105.74, holdingCost: 225.24,
      offSiteFee: 30, netPnl: -2151.54, loss: 2151.54,
    });
    expect(plan.bestOnTime).toBeNull();
    expect(plan.requiredDailySales).toBe(14);
    expect(plan.columns[0].breakEvenPrice).toBe(17.06);
  });

  it("uses one ASP for discounted sales and undiscounted liquidation across all columns", () => {
    const grid = { discountScenarios: [1, 0.5], fulfillmentFee: null };
    const initial = run(grid).rows[0];
    const changed = run(grid, { averageSellingPrice: 16.99 }).rows[0];
    expect(initial[1].result).toMatchObject({ price: 10, fulfillmentFee: 7.33, liquidationNetRecovery: 140.70 });
    // ASP $16.99 × 7.5% yields $1.27 gross and $0.48 net for each of the 210 unsold units.
    expect(changed[0].result).toMatchObject({ price: 16.99, fulfillmentFee: 7.33, liquidationNetRecovery: 100.80 });
    expect(changed[1].result).toMatchObject({ price: 8.50, fulfillmentFee: 6.48, liquidationNetRecovery: 100.80,
      liquidationPnl: -2104.20 });
  });

  it("uses the clearance deadline independently of the monthly forecast horizon", () => {
    const grid = { dailySalesScenarios: [0, 7, 21], clearanceDays: 45 };
    const stock = { averageDailySales: 0 };
    const withoutForecast = run(grid, stock);
    expect(run(grid, { ...stock, forecastMonths: 1 })).toEqual(withoutForecast);
    expect(run(grid, { ...stock, forecastMonths: 24 })).toEqual(withoutForecast);
  });

  it("stops after 20 days when sold out early, with no recovery rate required", () => {
    const plan = run({ dailySalesScenarios: [21], clearanceDays: 45 }, { recoveryRate: 0 });
    expect(plan.bestOnTime).toMatchObject({
      sold: 420, remaining: 0, days: 20, liquidationNetRecovery: 0, liquidationPnl: 0,
      storageFee: 71.68, agedFee: 46.14, holdingCost: 117.82, netPnl: 188.18, loss: 0,
    });
  });

  it("holds the remainder through January 31, switching season and age tier independently", () => {
    const [zero, partial] = run({ dailySalesScenarios: [0, 2], clearanceDays: 45 }).rows;
    expect(zero[0].result).toMatchObject({
      sold: 0, remaining: 420, days: 45, salesProfit: 0, offSiteFee: 30,
      storageFee: 183.72, agedFee: 388.87, holdingCost: 572.59, netPnl: -4731.19,
    });
    // 14 peak + 31 off-peak days. Ages 240, 241–270 and 271–284 span 1, 30 and 14 days.
    expect(partial[0].result).toMatchObject({
      sold: 90, remaining: 330, days: 45, liquidationPnl: -3243.90,
      storageFee: 169.36, agedFee: 334.06, holdingCost: 503.42, netPnl: -3705.32,
    });
  });

  it("floors cumulative sales, tolerates floating point noise and retains whole unsold units", () => {
    expect(run({ clearanceDays: 100, dailySalesScenarios: [0.29] }).best?.sold).toBe(29);
    expect(run({ clearanceDays: 15, dailySalesScenarios: [0.05] }).best)
      .toMatchObject({ sold: 0, remaining: 420, holdingCost: 179.27 });
  });

  it("rounds the discounted price and unit profit before multiplying by sales", () => {
    const stock = { averageSellingPrice: 19.99 };
    expect(run({ discountScenarios: [0.5] }, stock).best?.price).toBe(10);
    const [higher, lower] = run({ adRate: 0.07, discountScenarios: [0.9, 0.8] }, stock).rows[0];
    expect(higher.result).toMatchObject({ price: 17.99, unitProfit: -0.47, salesProfit: -98.70, netPnl: -2418.24 });
    expect(lower.result).toMatchObject({ price: 15.99, unitProfit: -2.03, salesProfit: -426.30, netPnl: -2745.84 });
  });

  it("uses the same rounded landed unit cost for sales and liquidation", () => {
    const { rows } = run({ dailySalesScenarios: [0, 1] },
      { currentInventory: 1000, unitCost: 8.004, firstMileCostPerUnit: 2.504 });
    // $10.508 rounds to $10.51 before either quantity is applied.
    expect(rows[0][0].result?.liquidationPnl).toBe(-9840);
    expect(rows[1][0].result).toMatchObject({ unitProfit: 0.79, remaining: 970, liquidationPnl: -9544.80 });
  });

  it("ranks profitable and loss-making plans by net P&L and filters on-time choices separately", () => {
    const grid = { dailySalesScenarios: [0, 14], discountScenarios: [0.5, 0.9] };
    expect(run(grid).best).toMatchObject({ dailySales: 14, discount: 0.9, netPnl: 143.53 });
    const loss = run(grid, { averageSellingPrice: 3 });
    expect(loss.best?.dailySales).toBe(0);
    expect(loss.bestOnTime).toMatchObject({ dailySales: 14, discount: 0.9 });
  });

  it("applies special handling to liquidation only", () => {
    expect(run({}, { specialHandling: true }).best).toMatchObject({ liquidationNetRecovery: 77.70, holdingCost: 225.24 });
  });
});

describe("fulfillment by discounted selling price", () => {
  const auto = { discountScenarios: [1, 0.5], fulfillmentFee: null };
  const stock = { averageSellingPrice: 16.99 };

  it.each([
    { currentDate: "2026-12-18", regular: 7.33, low: 6.48 },
    { currentDate: "2027-02-17", regular: 7.09, low: 6.05 },
  ])("charges different fees in the same row on $currentDate", ({ currentDate, regular, low }) => {
    const { columns, rows } = run(auto, { ...stock, currentDate });
    expect(columns[0]).toMatchObject({ price: 16.99, fulfillmentFee: regular });
    expect(columns[1]).toMatchObject({ price: 8.50, fulfillmentFee: low });
    expect(rows[0].map(cell => cell.result?.fulfillmentFee)).toEqual([regular, low]);
  });

  it("rounds prices before applying both boundaries and ranks with each column's own fee", () => {
    const plan = run({ ...auto, discountScenarios: [0.5, 0.4997] }, { averageSellingPrice: 19.99 });
    expect(plan.columns[0]).toMatchObject({ price: 10, fulfillmentFee: 7.33, breakEvenPrice: 20.98 });
    expect(plan.columns[1]).toMatchObject({ price: 9.99, fulfillmentFee: 6.48, breakEvenPrice: 19.98 });
    expect(plan.best).toMatchObject({ price: 9.99, fulfillmentFee: 6.48, breakEvenPrice: 19.98 });
    const high = run({ ...auto, discountScenarios: [0.5, 0.5001] }, { averageSellingPrice: 100 });
    expect(high.columns.map(column => column.fulfillmentFee)).toEqual([7.33, 7.60]);
  });

  it("uses the low-price eligibility switch when the rate card supports it", () => {
    const disabled = { ...auto, lowPriceFbaEligible: false };
    expect(run(disabled, { ...stock, currentDate: "2027-02-17" }).columns[1].fulfillmentFee).toBe(7.09);
    expect(run(disabled, stock).columns[1].fulfillmentFee).toBe(6.48);
  });

  it("uses a manual zero in every column and resumes automatic matching after clearing it", () => {
    const manual = run({ ...auto, fulfillmentFee: 0 }, stock);
    expect(manual.rows[0].map(cell => cell.result?.fulfillmentFee)).toEqual([0, 0]);
    expect(run({ fulfillmentFee: 0 }).best?.unitProfit).toBe(4.80);
    expect(run({ ...auto, fulfillmentFee: undefined }, stock).columns).toEqual(run(auto, stock).columns);
  });

  it("matches dangerous goods and only requires a supported rate period for automatic sales", () => {
    expect(run({ fulfillmentFee: null, dailySalesScenarios: [14] }, { dangerousGoods: true })
      .best?.fulfillmentFee).toBe(8.22);
    const outside = { ...stock, currentDate: "2027-10-15" };
    expect(run(auto, outside).best).toBeNull();
    expect(run({ ...auto, dailySalesScenarios: [0] }, outside).best?.salesProfit).toBe(0);
    expect(run({ fulfillmentFee: 4 }, outside).best?.fulfillmentFee).toBe(4);
  });
});

describe("daily clearance holding fees", () => {
  const noSales = { dailySalesScenarios: [0] };

  it.each([
    { currentDate: "2026-12-22", storageFee: 125.91 }, // 10 peak + 20 off-peak days
    { currentDate: "2026-09-20", storageFee: 172.27 }, // 11 off-peak + 19 peak days
  ])("charges the calendar seasons from $currentDate regardless of the monthly selector", ({ currentDate, storageFee }) => {
    const plan = run(noSales, { currentDate, inboundDate: currentDate });
    expect(plan.best).toMatchObject({ storageFee, agedFee: 0, holdingCost: storageFee });
  });

  it.each([
    { age: 250, inboundDate: "2026-04-12", clearanceDays: 30, agedFee: 256.12 },
    { age: 265, inboundDate: "2026-03-28", clearanceDays: 30, agedFee: 444.51 },
    { age: 255, inboundDate: "2026-04-07", clearanceDays: 60, agedFee: 849.92 },
    { age: 170, inboundDate: "2026-07-01", clearanceDays: 30, agedFee: 30.21 },
    { age: 160, inboundDate: "2026-07-11", clearanceDays: 30, agedFee: 14.31 },
  ])("prorates each tier from age $age for $clearanceDays days", ({ inboundDate, clearanceDays, agedFee }) => {
    expect(run({ ...noSales, clearanceDays }, { inboundDate }).best?.agedFee).toBe(agedFee);
  });

  it("respects utilization, early-tier exemption and custom rates on the day each applies", () => {
    const twoDays = { ...noSales, clearanceDays: 2 };
    expect(run(twoDays, { inboundDate: "2026-11-18", utilizationEligible: true, utilizationWeeks: 22 })
      .best?.storageFee).toBe(16.66); // age 30 to 31
    expect(run(twoDays, { inboundDate: "2026-03-23", agedSurchargeEarlyTierExempt: true })
      .best?.agedFee).toBe(17.33); // age 270 to 271
    expect(run(twoDays, { inboundDate: "2026-06-21", customAgedRate: 2 })
      .best?.agedFee).toBe(6.36); // age 180 to 181
  });

  it("keeps the per-item minimum for small items as their age increases from 455 to 456", () => {
    const plan = run({ ...noSales, clearanceDays: 2 },
      { inboundDate: "2025-09-19", packageLengthCm: 1, packageWidthCm: 1, packageHeightCm: 1 });
    expect(plan.best?.agedFee).toBe(9.10); // 420 × (0.30 + 0.35) / 30
  });

  it("accepts both deadline endpoints, including fractional sellout and all 365 days", () => {
    expect(run({ clearanceDays: 1, dailySalesScenarios: [840] }).best)
      .toMatchObject({ remaining: 0, days: 0.5, storageFee: 1.91, agedFee: 0.79, holdingCost: 2.70 });
    expect(run({ ...noSales, clearanceDays: 365 }).best)
      .toMatchObject({ days: 365, storageFee: 1379.14, agedFee: 7583.77, holdingCost: 8962.91 });
  });
});

describe("unavailable clearance combinations", () => {
  it.each([0, -1, NaN, Infinity])("rejects invalid ASP %s even for sold-out scenarios", averageSellingPrice => {
    const plan = run({ dailySalesScenarios: [0, 7, 14], discountScenarios: [0.9, 0.5] }, { averageSellingPrice });
    expect(plan.columns.every(column => column.price === null)).toBe(true);
    expect(plan.rows.flat().every(cell => cell.result === null && cell.reason.includes("ASP"))).toBe(true);
    expect(plan.best).toBeNull();
    expect(plan.bestOnTime).toBeNull();
  });

  it.each([{ dangerousGoods: true }, { recoveryRate: 0 }])(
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
    expect(run({ referralFeeRate: 0.1445, adRate: 0.8555 }).columns[0].breakEvenPrice).toBeNull();
    const plan = run({ adRate: 0.85 });
    expect(plan.columns[0].breakEvenPrice).toBeNull();
    expect(plan.best?.netPnl).toBeLessThan(0);
  });

  it("exports every combination, including the reason for each invalid discount", () => {
    const { rows } = run({ dailySalesScenarios: [0, 7], discountScenarios: [0, 1.01, 1] });
    expect(rows[1].map(cell => cell.result?.price ?? null)).toEqual([null, null, 20]);
    const csv = buildClearanceCsv(rows);
    const lines = csv.trim().split(/\r?\n/).map(line => line.split(","));
    expect(lines).toHaveLength(7);
    expect(lines.every(line => line.length === 18)).toBe(true);
    expect(lines[6].slice(-4)).toEqual(["4.00", "17.06", "119.50", "105.74"]);
    expect(rows[1][0].reason).toBeTruthy();
    expect(csv).toContain(rows[1][0].reason);
    expect(csv).toContain("140.7");
    expect(csv).not.toMatch(/NaN|Infinity|undefined/);
  });
});
