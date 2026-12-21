import { describe, expect, it } from "vitest";
import {
  DEFAULT_FBA_PROFIT_INPUT,
  FREIGHT_MODES,
  calculateFbaProfit,
  evaluateFreightCartonRule,
  type FbaProfitInput,
} from "./fbaProfit";

function expectAllNumbersFinite(value: unknown): void {
  if (typeof value === "number") {
    expect(Number.isFinite(value)).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(expectAllNumbersFinite);
    return;
  }
  if (value && typeof value === "object") {
    Object.values(value).forEach(expectAllNumbersFinite);
  }
}

describe("FBA profit engine", () => {
  it("calculates the default product with the latest published 2027 fulfillment fees", () => {
    const result = calculateFbaProfit(DEFAULT_FBA_PROFIT_INPUT);

    expect(result.validation.errors).toEqual([]);
    expect(result.unit.sizeTier).toBe("Large standard-size");
    expect(result.unit.sizeTierCategory).toBe("Standard");
    expect(result.unit.actualWeightLb).toBeCloseTo(2.64552, 10);
    expect(result.unit.dimensionalWeightLb).toBeCloseTo(4.4042464714288885, 10);
    expect(result.unit.billableWeightLb).toBeCloseTo(4.4042464714288885, 10);
    expect(result.unit.weightBasis).toBe("dimensional");

    expect(result.storage.baseRateUsdPerCubicFoot).toBe(0.78);
    expect(result.storage.utilizationSurchargeRateUsdPerCubicFoot).toBe(0);
    expect(result.storage.feeUsdPerUnitPerMonth).toBeCloseTo(0.2763363091874788, 10);
    expect(result.fees.inboundFeeUsd).toBe(0.57);
    expect(result.fees.fulfillmentBeforeFuelUsd).toBeCloseTo(7.64, 10);
    expect(result.fees.fuelSurchargeUsd).toBeCloseTo(0.2674, 10);
    expect(result.fees.handlingFeeUsd).toBe(0);
    expect(result.fees.fulfillmentFeeUsd).toBeCloseTo(7.9074, 10);
    expect(result.fees.selectedFbaTotalUsd).toBeCloseTo(8.753736309187477, 10);

    expect(result.carton.unitCount).toBe(6);
    expect(result.carton.dimensionsCm).toEqual([38.5, 44.5, 37.5]);
    expect(result.carton.actualWeightKg).toBeCloseTo(8.5, 10);
    expect(result.carton.dimensionalWeightKgBy6000).toBeCloseTo(11.532354166666666, 10);
    expect(result.carton.dimensionalWeightKgBy5000).toBeCloseTo(13.838825, 10);
    expect(result.carton.selectedRawBillableWeightKg).toBeCloseTo(11.532354166666666, 10);
    expect(result.carton.selectedBillableWeightKg).toBe(12);

    expect(FREIGHT_MODES).toHaveLength(7);
    expect(result.selectedChannel.baseFreightUsd).toBeCloseTo(3.5236081747709656, 10);
    expect(result.selectedChannel.surchargeRmbPerCarton).toBe(0);
    expect(result.selectedChannel.freightUsd).toBeCloseTo(3.5236081747709656, 10);
    expect(result.selectedChannel.netProfitUsd).toBeCloseTo(8.680838250361505, 10);
    expect(result.selectedChannel.marginPct).toBeCloseTo(18.87549086836596, 10);
  });

  it("uses the unpadded dimensions for a thin Large standard product", () => {
    const result = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: 28,
      width: 21,
      height: 2.4,
      dimensionUnit: "cm",
      weight: 195,
      weightUnit: "g",
      priceUsd: 45.99,
    });

    expect(result.unit.sizeTier).toBe("Large standard-size");
    expect(result.unit.dimensionalWeightLb).toBeCloseTo(0.619545, 6);
    expect(result.unit.billableWeightLb).toBeCloseTo(0.619545, 6);
    expect(result.fees.fulfillmentBeforeFuelUsd).toBeCloseTo(4.26, 10);
    expect(result.fees.fuelSurchargeUsd).toBeCloseTo(0.1491, 10);
    expect(result.fees.fulfillmentFeeUsd).toBeCloseTo(4.4091, 10);
  });

  it("keeps cm/in and g/kg/lb inputs economically equivalent", () => {
    const baseline = calculateFbaProfit(DEFAULT_FBA_PROFIT_INPUT);
    const variants: FbaProfitInput[] = [
      {
        ...DEFAULT_FBA_PROFIT_INPUT,
        length: DEFAULT_FBA_PROFIT_INPUT.length / 2.54,
        width: DEFAULT_FBA_PROFIT_INPUT.width / 2.54,
        height: DEFAULT_FBA_PROFIT_INPUT.height / 2.54,
        dimensionUnit: "in",
      },
      {
        ...DEFAULT_FBA_PROFIT_INPUT,
        weight: DEFAULT_FBA_PROFIT_INPUT.weight / 1000,
        weightUnit: "kg",
      },
      {
        ...DEFAULT_FBA_PROFIT_INPUT,
        weight: DEFAULT_FBA_PROFIT_INPUT.weight / 453.59237,
        weightUnit: "lb",
      },
    ];

    for (const variant of variants) {
      const result = calculateFbaProfit(variant);
      expect(result.unit.sizeTier).toBe(baseline.unit.sizeTier);
      expect(result.unit.billableWeightLb).toBeCloseTo(baseline.unit.billableWeightLb, 9);
      expect(result.fees.fulfillmentFeeUsd).toBeCloseTo(baseline.fees.fulfillmentFeeUsd, 9);
      expect(result.selectedChannel.freightUsd).toBeCloseTo(baseline.selectedChannel.freightUsd!, 9);
      expect(result.selectedChannel.netProfitUsd).toBeCloseTo(baseline.selectedChannel.netProfitUsd!, 9);
    }
  });

  it("waives inbound placement fees only for the two AGL channels", () => {
    const result = calculateFbaProfit(DEFAULT_FBA_PROFIT_INPUT);
    const nonAglFbaTotal =
      result.storage.feeUsdPerUnitPerMonth + result.fees.fulfillmentFeeUsd + 0.57;
    const aglFbaTotal =
      result.storage.feeUsdPerUnitPerMonth + result.fees.fulfillmentFeeUsd;

    expect(result.channels.default_sea.inboundFeeUsd).toBe(0.57);
    expect(result.channels.sea.inboundFeeUsd).toBe(0.57);
    expect(result.channels.express.inboundFeeUsd).toBe(0.57);
    expect(result.channels.own.inboundFeeUsd).toBe(0);
    expect(result.channels.own_fast.inboundFeeUsd).toBe(0);
    expect(result.channels.default_sea.fbaTotalUsd).toBeCloseTo(nonAglFbaTotal, 10);
    expect(result.channels.own.fbaTotalUsd).toBeCloseTo(aglFbaTotal, 10);
    expect(result.channels.default_sea.fbaTotalUsd - result.channels.own.fbaTotalUsd)
      .toBeCloseTo(0.57, 10);
  });

  it("keeps exact inbound-placement weight caps in the preceding up-to bracket", () => {
    const smallOnePound = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: 10,
      width: 5,
      height: 0.5,
      dimensionUnit: "in",
      weight: 1,
      weightUnit: "lb",
    });
    const largeTwentyPounds = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: 10,
      width: 5,
      height: 1,
      dimensionUnit: "in",
      weight: 20,
      weightUnit: "lb",
    });
    const bulkyFiftyPounds = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: 20,
      width: 15,
      height: 10,
      dimensionUnit: "in",
      weight: 50,
      weightUnit: "lb",
    });

    expect(smallOnePound.unit.sizeTier).toBe("Small standard-size");
    expect(smallOnePound.fees.inboundFeeUsd).toBe(0.24);
    expect(largeTwentyPounds.unit.sizeTier).toBe("Large standard-size");
    expect(largeTwentyPounds.fees.inboundFeeUsd).toBe(1.225);
    expect(bulkyFiftyPounds.unit.sizeTier).toBe("Small bulky");
    expect(bulkyFiftyPounds.fees.inboundFeeUsd).toBe(5.375);
  });

  it("deducts the manually entered return loss directly from every channel", () => {
    const baseline = calculateFbaProfit(DEFAULT_FBA_PROFIT_INPUT);
    const withReturnLoss = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      returnLossUsd: 2.5,
    });

    expect(withReturnLoss.fees.returnLossUsd).toBe(2.5);
    expect(withReturnLoss.channels.default_sea.netProfitUsd)
      .toBeCloseTo(baseline.channels.default_sea.netProfitUsd! - 2.5, 10);
    expect(withReturnLoss.channels.west_air.netProfitUsd)
      .toBeCloseTo(baseline.channels.west_air.netProfitUsd! - 2.5, 10);
  });

  it("uses dangerous-goods storage rates without utilization surcharge stacking", () => {
    const dangerous = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      productCategory: "危险品",
      storageTurnoverWeeks: 60,
      storageUtilizationSurcharge: true,
      storageAgedOver30DaysRate: 1,
    });
    const ordinary = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      productCategory: "非服装",
      storageTurnoverWeeks: 60,
      storageUtilizationSurcharge: true,
      storageAgedOver30DaysRate: 1,
    });

    expect(dangerous.storage.baseRateUsdPerCubicFoot).toBe(0.99);
    expect(dangerous.storage.utilizationSurchargeRateUsdPerCubicFoot).toBe(0);
    expect(dangerous.storage.effectiveRateUsdPerCubicFoot).toBe(0.99);
    expect(dangerous.storage.feeUsdPerUnitPerMonth)
      .toBeCloseTo(dangerous.unit.volumeCubicFeet * 0.99, 10);
    expect(ordinary.storage.baseRateUsdPerCubicFoot).toBe(0.78);
    expect(ordinary.storage.utilizationSurchargeRateUsdPerCubicFoot).toBe(1.88);
    expect(ordinary.storage.effectiveRateUsdPerCubicFoot).toBe(2.66);
  });

  it("uses divisor 5000 for express and 6000 for sea and west-air channels", () => {
    const result = calculateFbaProfit(DEFAULT_FBA_PROFIT_INPUT);

    expect(result.channels.express.volumeDivisor).toBe(5000);
    expect(result.channels.express.billableCartonWeightKg).toBeCloseTo(13.838825, 10);
    expect(result.channels.express.freightUsd)
      .toBeCloseTo(97 * 13.838825 / 6 / 7.095, 10);

    for (const mode of ["default_sea", "sea", "fastsea", "west_air", "own", "own_fast"] as const) {
      expect(result.channels[mode].volumeDivisor).toBe(6000);
      expect(result.channels[mode].rawBillableCartonWeightKg)
        .toBeCloseTo(11.532354166666666, 10);
      expect(result.channels[mode].billableCartonWeightKg).toBe(12);
    }
    expect(result.channels.west_air.freightUsd)
      .toBeCloseTo(60 * 12 / 6 / 7.095, 10);
  });

  it("reports oversize, overweight and invalid carton-plan issues", () => {
    const result = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      packCountLength: 10,
      packCountWidth: 2,
      packCountHeight: 3,
      plannedCartonWeightLimitKg: 30,
    });

    expect(result.carton.actualWeightKg).toBeCloseTo(73.3, 10);
    expect(result.carton.isCompliant).toBe(false);
    expect(result.carton.issues.some((issue) => issue.startsWith("超重"))).toBe(true);
    expect(result.carton.issues).toContain("外箱尺寸超限");
    expect(result.carton.issues).toContain("计划毛重上限不得超过22.68kg");

    const invalidCounts = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      packCountLength: 0,
      packCountWidth: 1.5,
    });
    expect(invalidCounts.carton.unitCount).toBe(3);
    expect(invalidCounts.carton.packingCounts).toEqual([1, 1, 3]);
    expect(invalidCounts.carton.issues).toContain("三个方向的装箱数量须为正整数");
  });

  it("requires dimensions to follow longest, middle and shortest directions", () => {
    const result = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: 12,
      width: 38,
      height: 22,
    });

    expect(result.validation.isCalculable).toBe(false);
    expect(result.validation.errors).toContain("请按最长边 ≥ 次长边 ≥ 最短边的顺序填写单品尺寸");
    expect(result.unit.dimensionsCm).toEqual([12, 38, 22]);
    expect(result.carton.dimensionsCm).toEqual([12.5, 76.5, 67.5]);
  });

  it("returns finite outputs and validation errors for zero and invalid values", () => {
    const result = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: Number.NaN,
      width: 0,
      height: -1,
      weight: Number.POSITIVE_INFINITY,
      priceUsd: Number.NaN,
      cogsRmb: Number.NEGATIVE_INFINITY,
      exchangeRateRmbPerUsd: 0,
      advertisingRate: Number.NaN,
      fuelSurchargeRate: Number.POSITIVE_INFINITY,
      returnLossUsd: -1,
      couponRate: 2,
      referralRate: Number.NaN,
      storageTurnoverWeeks: Number.NaN,
      plannedCartonWeightLimitKg: Number.NaN,
    });

    expect(result.validation.isCalculable).toBe(false);
    expect(result.validation.errors).toEqual(expect.arrayContaining([
      "单品三个尺寸都必须是大于0的有效数字",
      "单品重量必须是大于0的有效数字",
      "US售价必须是大于0的有效数字",
      "汇率必须是大于0的有效数字",
    ]));
    expect(result.validation.warnings.length).toBeGreaterThan(0);
    expect(result.selectedChannel.marginPct).toBe(0);
    expectAllNumbersFinite(result);
  });
});

describe("first-mile carton surcharges", () => {
  it.each([
    [22.299, 0, true],
    [22.3, 240, true],
    [30, 240, true],
    [30.001, 260, true],
    [40, 260, true],
    [40.001, 0, false],
  ] as const)("applies the weight boundary at %skg", (weightKg, expectedSurcharge, accepted) => {
    const result = evaluateFreightCartonRule(weightKg, [10, 10, 10]);

    expect(result.isAccepted).toBe(accepted);
    expect(result.surchargeRmbPerCarton).toBe(expectedSurcharge);
    expect(result.rejectionReasons.length > 0).toBe(!accepted);
  });

  it.each([
    [[100, 49.9995, 32.5], 0, true],
    [[100, 50, 32.5], 140, true],
    [[100, 60, 49.9995], 140, true],
    [[100, 60, 50], 0, false],
  ] as const)("applies the length-plus-girth boundary for %j", (dimensionsCm, expectedSurcharge, accepted) => {
    const result = evaluateFreightCartonRule(12, dimensionsCm);

    expect(result.isAccepted).toBe(accepted);
    expect(result.surchargeRmbPerCarton).toBe(expectedSurcharge);
  });

  it.each([
    [[119.999, 10, 10], 0, true],
    [[120, 10, 10], 140, true],
    [[199.999, 10, 10], 140, true],
    [[200, 10, 10], 0, false],
  ] as const)("applies the longest-side boundary for %j", (dimensionsCm, expectedSurcharge, accepted) => {
    const result = evaluateFreightCartonRule(12, dimensionsCm);

    expect(result.isAccepted).toBe(accepted);
    expect(result.surchargeRmbPerCarton).toBe(expectedSurcharge);
  });

  it("starts the independent second-longest-side surcharge at 75cm", () => {
    expect(evaluateFreightCartonRule(12, [100, 74.999, 5]).surchargeRmbPerCarton).toBe(0);
    expect(evaluateFreightCartonRule(12, [100, 75, 5]).surchargeRmbPerCarton).toBe(140);
  });

  it("stacks all four applicable surcharges", () => {
    const result = evaluateFreightCartonRule(35, [130, 75, 10]);

    expect(result.isAccepted).toBe(true);
    expect(result.surchargeBreakdown.map((item) => item.code)).toEqual([
      "over-weight",
      "over-girth",
      "longest-side",
      "second-longest-side",
    ]);
    expect(result.surchargeRmbPerCarton).toBe(680);
  });

  it("allocates each carton surcharge across the packed units", () => {
    const result = calculateFbaProfit({
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: 5,
      width: 5,
      height: 5,
      weight: 2.23,
      weightUnit: "kg",
      packCountLength: 2,
      packCountWidth: 5,
      packCountHeight: 1,
      cartonTareKg: 0,
      packMarginLengthCm: 0,
      packMarginWidthCm: 0,
      packMarginHeightCm: 0,
    });

    expect(result.carton.unitCount).toBe(10);
    expect(result.selectedChannel.billableCartonWeightKg).toBeCloseTo(22.3, 10);
    expect(result.selectedChannel.surchargeRmbPerCarton).toBe(240);
    expect(result.selectedChannel.surchargeUsdPerUnit).toBeCloseTo(240 / 10 / 7.095, 10);
    expect(result.selectedChannel.freightUsd).toBeCloseTo((12.5 * 22.3 + 240) / 10 / 7.095, 10);
  });

  it("can accept a ÷6000 channel while rejecting the same carton at ÷5000", () => {
    const input: FbaProfitInput = {
      ...DEFAULT_FBA_PROFIT_INPUT,
      length: 100,
      width: 50,
      height: 40,
      weight: 1,
      weightUnit: "kg",
      packCountLength: 1,
      packCountWidth: 1,
      packCountHeight: 1,
      cartonTareKg: 0,
      packMarginLengthCm: 0,
      packMarginWidthCm: 0,
      packMarginHeightCm: 0,
    };
    const result = calculateFbaProfit(input);

    expect(result.channels.default_sea.billableCartonWeightKg).toBeCloseTo(35.1985, 10);
    expect(result.channels.default_sea.isAccepted).toBe(true);
    expect(result.channels.default_sea.surchargeRmbPerCarton).toBe(400);
    expect(result.channels.express.billableCartonWeightKg).toBeCloseTo(42.2382, 10);
    expect(result.channels.express.isAccepted).toBe(false);
    expect(result.channels.express.freightUsd).toBeNull();
    expect(result.channels.express.marginPct).toBeNull();

    const selectedExpress = calculateFbaProfit({ ...input, selectedFreightMode: "express" });
    expect(selectedExpress.validation.isCalculable).toBe(false);
    expect(selectedExpress.validation.errors).toContain(
      "当前头程渠道不收货：计费重 42.24kg 超过 40kg",
    );
    expect(selectedExpress.selectedChannel.freightUsd).toBeNull();
    expect(selectedExpress.selectedChannel.netProfitUsd).toBeNull();
    expect(selectedExpress.selectedChannel.marginPct).toBeNull();
  });
});
