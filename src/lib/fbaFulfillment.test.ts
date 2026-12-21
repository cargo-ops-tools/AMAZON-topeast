import { describe, expect, it } from "vitest";
import {
  calculateFulfillmentRate,
  type FbaProductCategory,
  type FulfillmentFeePeriod,
  type FulfillmentRateInput,
} from "./fbaFulfillment";

function calculate(overrides: Partial<FulfillmentRateInput> = {}) {
  return calculateFulfillmentRate({
    dimensionsIn: [10, 5, 0.5],
    actualWeightLb: 0.125,
    priceUsd: 25,
    productCategory: "非服装",
    period: "2027-current",
    lowPriceFbaEligible: true,
    ...overrides,
  });
}

describe("Amazon US FBA fulfillment rate cards", () => {
  const standardCases: Array<{
    category: FbaProductCategory;
    small: number[];
    large: number[];
    variableBase: number;
    variableIncrement: number;
  }> = [
    {
      category: "非服装",
      small: [3.75, 3.78, 3.92, 3.97, 4.06, 4.16, 4.30, 4.32],
      large: [3.79, 4.01, 4.26, 4.67, 5.19, 5.57, 5.72, 5.98, 6.08, 6.26, 6.42, 6.85],
      variableBase: 7.16,
      variableIncrement: 0.08,
    },
    {
      category: "服装",
      small: [3.92, 3.95, 4.01, 4.11, 4.25, 4.43, 4.55, 4.60],
      large: [4.36, 4.57, 4.79, 5.25, 5.96, 6.13, 6.23, 6.34, 6.70, 6.82, 6.87, 7.00],
      variableBase: 7.07,
      variableIncrement: 0.16,
    },
    {
      category: "危险品",
      small: [4.59, 4.61, 4.75, 4.80, 4.88, 4.97, 5.01, 5.04],
      large: [4.62, 4.83, 5.06, 5.27, 5.79, 6.18, 6.33, 6.47, 6.55, 6.73, 6.89, 7.32],
      variableBase: 7.63,
      variableIncrement: 0.08,
    },
  ];

  it.each(standardCases)("matches every 2027 fixed standard-size row for $category", ({ category, small, large }) => {
    const smallUpperWeights = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
    smallUpperWeights.forEach((actualWeightLb, index) => {
      const result = calculate({ actualWeightLb, productCategory: category });
      expect(result.sizeTier).toBe("Small standard-size");
      expect(result.baseFeeUsd).toBeCloseTo(small[index], 10);
    });

    const largeUpperWeights = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3];
    largeUpperWeights.forEach((actualWeightLb, index) => {
      const result = calculate({
        dimensionsIn: [1, 1, 0.76],
        actualWeightLb,
        productCategory: category,
      });
      expect(result.sizeTier).toBe("Large standard-size");
      expect(result.baseFeeUsd).toBeCloseTo(large[index], 10);
    });
  });

  it.each(standardCases)("uses the official >3 lb increment interval for $category", ({ category, variableBase, variableIncrement }) => {
    const result = calculate({
      dimensionsIn: [10, 5, 1],
      actualWeightLb: 3.01,
      productCategory: category,
    });
    expect(result.sizeTier).toBe("Large standard-size");
    expect(result.baseFeeUsd).toBeCloseTo(variableBase + variableIncrement, 10);
  });

  it("applies the three price bands at the exact $10 and $50 boundaries", () => {
    expect(calculate({ priceUsd: 9.99 }).baseFeeUsd).toBe(2.64);
    expect(calculate({ priceUsd: 10 }).baseFeeUsd).toBe(3.75);
    expect(calculate({ priceUsd: 50 }).baseFeeUsd).toBe(3.75);
    expect(calculate({ priceUsd: 50.01 }).baseFeeUsd).toBe(4.31);
  });

  it("uses the $10–$50 band when a 2027 item is not eligible for Low-Price FBA", () => {
    expect(calculate({ priceUsd: 9.99, lowPriceFbaEligible: true }).baseFeeUsd).toBe(2.64);
    expect(calculate({ priceUsd: 9.99, lowPriceFbaEligible: false }).baseFeeUsd).toBe(3.75);
    expect(calculate({
      priceUsd: 9.99,
      lowPriceFbaEligible: false,
      period: "2026-peak",
    }).baseFeeUsd).toBe(2.62);
  });

  it("keeps the corrected Small Oversize fees separate from the 2027 transition period", () => {
    const common = {
      dimensionsIn: [60, 10, 2] as const,
      actualWeightLb: 1,
      priceUsd: 25,
    };
    const early = calculate({ ...common, period: "2027-early" });
    const current = calculate({ ...common, period: "2027-current" });

    expect(early.sizeTier).toBe("Small oversize");
    expect(early.baseFeeUsd).toBeCloseTo(16.46, 10);
    expect(current.sizeTier).toBe("Small oversize");
    expect(current.baseFeeUsd).toBeCloseTo(31.15, 10);
  });

  it.each([
    [[25, 15, 10], 1, "Small bulky"],
    [[30, 10, 5], 1, "Medium bulky"],
    [[45, 15, 5], 1, "Large bulky"],
    [[55, 15, 5], 1, "Extra-large bulky"],
    [[60, 10, 2], 1, "Small oversize"],
    [[75, 10, 2], 1, "Medium oversize"],
    [[90, 10, 2], 1, "Large oversize"],
    [[100, 10, 2], 1, "Long oversize"],
    [[110, 10, 2], 1, "Special oversize light"],
    [[10, 10, 10], 151, "Special oversize heavy"],
  ] as const)("maps 2027 dimensions %j to %s", (dimensionsIn, actualWeightLb, expectedTier) => {
    const result = calculate({ dimensionsIn, actualWeightLb });
    expect(result.errors).toEqual([]);
    expect(result.sizeTier).toBe(expectedTier);
  });

  it("uses the dangerous-goods Bulky and Oversize rate cards", () => {
    const bulky = calculate({
      dimensionsIn: [25, 15, 10],
      actualWeightLb: 1,
      productCategory: "危险品",
    });
    const oversize = calculate({
      dimensionsIn: [60, 10, 2],
      actualWeightLb: 1,
      productCategory: "危险品",
    });

    expect(bulky.sizeTier).toBe("Small bulky");
    expect(bulky.baseFeeUsd).toBeCloseTo(18.38, 10);
    expect(oversize.sizeTier).toBe("Small oversize");
    expect(oversize.baseFeeUsd).toBeCloseTo(33.30, 10);
  });
});

describe("Amazon US FBA dimensional and handling rules", () => {
  it("keeps the actual dimensions for Amazon's published thin Large standard example", () => {
    const result = calculate({
      dimensionsIn: [13, 9, 0.85],
      actualWeightLb: 0.5,
    });

    expect(result.sizeTier).toBe("Large standard-size");
    expect(result.dimensionalDimensionsIn).toEqual([13, 9, 0.85]);
    expect(result.dimensionalWeightLb).toBeCloseTo(13 * 9 * 0.85 / 139, 10);
    expect(result.billableWeightLb).toBeCloseTo(13 * 9 * 0.85 / 139, 10);
    expect(result.baseFeeUsd).toBeCloseTo(4.26, 10);
  });

  it("reproduces the reported 28 x 21 x 2.4 cm Large standard case", () => {
    const dimensionsIn = [28 / 2.54, 21 / 2.54, 2.4 / 2.54] as const;
    const result = calculate({
      dimensionsIn,
      actualWeightLb: 0.195 / 0.45359237,
      priceUsd: 45.99,
    });

    expect(result.sizeTier).toBe("Large standard-size");
    expect(result.dimensionalDimensionsIn).toEqual(dimensionsIn);
    expect(result.dimensionalWeightLb).toBeCloseTo(0.619544659471124, 10);
    expect(result.billableWeightLb).toBeCloseTo(0.619544659471124, 10);
    expect(result.baseFeeUsd).toBeCloseTo(4.26, 10);
  });

  it("keeps Large standard at 20 lb and moves 20.01 lb into Bulky", () => {
    const largeStandard = calculate({
      dimensionsIn: [10, 5, 1],
      actualWeightLb: 20,
    });
    const bulky = calculate({
      dimensionsIn: [10, 5, 1],
      actualWeightLb: 20.01,
    });

    expect(largeStandard.sizeTier).toBe("Large standard-size");
    expect(largeStandard.dimensionalDimensionsIn).toEqual([10, 5, 1]);
    expect(bulky.sizeTier).toBe("Small bulky");
    expect(bulky.dimensionalDimensionsIn).toEqual([10, 5, 2]);
  });

  it("keeps the exact 0.75 inch Small standard boundary", () => {
    expect(calculate({ dimensionsIn: [10, 5, 0.75] }).sizeTier)
      .toBe("Small standard-size");
    expect(calculate({ dimensionsIn: [10, 5, 0.7501] }).sizeTier)
      .toBe("Large standard-size");
  });

  it("uses a 2 inch minimum for the median and shortest sides in Bulky and Oversize", () => {
    const result = calculate({
      dimensionsIn: [40, 25, 1],
      actualWeightLb: 4.5,
      period: "2026-peak",
    });

    expect(result.dimensionalDimensionsIn).toEqual([40, 25, 2]);
    expect(result.dimensionalWeightLb).toBeCloseTo(40 * 25 * 2 / 139, 10);
    expect(result.sizeTier).toBe("Large bulky");
    expect(result.baseFeeUsd).toBeCloseTo(15.71, 10);
  });

  it("adds the 2027 flat-product handling fee", () => {
    const result = calculate({
      dimensionsIn: [60, 30, 3],
      actualWeightLb: 25,
      priceUsd: 60,
    });

    expect(result.sizeTier).toBe("Small oversize");
    expect(result.flatProductHandlingFeeUsd).toBe(8.40);
    expect(result.overhangHandlingFeeUsd).toBe(0);
    expect(result.handlingFeeUsd).toBe(8.40);
  });

  it("stacks flat-product and overhang fees when both conditions apply", () => {
    const result = calculate({
      dimensionsIn: [70, 44, 3],
      actualWeightLb: 50,
      priceUsd: 60,
    });

    expect(result.sizeTier).toBe("Long oversize");
    expect(result.flatProductHandlingFeeUsd).toBe(10.48);
    expect(result.overhangHandlingFeeUsd).toBe(3.45);
    expect(result.handlingFeeUsd).toBeCloseTo(13.93, 10);
  });

  it("adds the 2026 Overmax fee and reproduces Amazon's published example", () => {
    const result = calculate({
      dimensionsIn: [97, 14.5, 2],
      actualWeightLb: 20,
      priceUsd: 60,
      period: "2026-peak",
    });

    expect(result.sizeTier).toBe("Extra-large 0 to 50 lb");
    expect(result.baseFeeUsd).toBeCloseTo(36.66, 10);
    expect(result.overmaxHandlingFeeUsd).toBe(17);
    expect(result.handlingFeeUsd).toBe(17);
  });

  it.each(["2027-early", "2027-current"] as FulfillmentFeePeriod[])(
    "uses unit weight only for Special oversize heavy in %s",
    (period) => {
      const result = calculate({
        dimensionsIn: [80, 40, 10],
        actualWeightLb: 149,
        period,
      });
      expect(result.sizeTier).toBe("Special oversize heavy");
      expect(result.weightBasis).toBe("actual-only");
      expect(result.billableWeightLb).toBe(149);
    },
  );
});
