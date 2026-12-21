/**
 * Amazon US FBA 配送费规则。
 *
 * 官方来源：
 * - 2026/2027 配送费：https://sellercentral.amazon.com/help/hub/reference/external/GABBX6GZPA8MSZGW?locale=en-US
 * - 2027 Size Tier：https://sellercentral.amazon.com/gp/help/external/GG5KW835AHDJCH8W?locale=en-US
 * - 2027 Oversize handling fee：https://sellercentral.amazon.com/help/hub/reference/external/G7BWWPF848CW9DGH?itemid=211&locale=en-us
 *
 * 费率均为 fuel and logistics-related surcharge 之前的基础费。
 */

export const FBA_FULFILLMENT_RATE_URL =
  "https://sellercentral.amazon.com/help/hub/reference/external/GABBX6GZPA8MSZGW?locale=en-US";
export const FBA_SIZE_TIER_URL =
  "https://sellercentral.amazon.com/gp/help/external/GG5KW835AHDJCH8W?locale=en-US";
export const FBA_OVERSIZE_HANDLING_URL =
  "https://sellercentral.amazon.com/help/hub/reference/external/G7BWWPF848CW9DGH?itemid=211&locale=en-us";

export type FbaProductCategory = "非服装" | "服装" | "危险品";
export type FulfillmentFeePeriod = "2026-peak" | "2027-early" | "2027-current";
export type SizeTierCategory = "Standard" | "Oversize";
export type SizeTierName =
  | "Small standard-size"
  | "Large standard-size"
  | "Small bulky"
  | "Medium bulky"
  | "Large bulky"
  | "Extra-large bulky"
  | "Extra-large 0 to 50 lb"
  | "Extra-large 50+ to 70 lb"
  | "Extra-large 70+ to 150 lb"
  | "Extra-large 150+ lb"
  | "Small oversize"
  | "Medium oversize"
  | "Large oversize"
  | "Long oversize"
  | "Special oversize light"
  | "Special oversize heavy";
export type WeightBasis = "actual-only" | "actual" | "dimensional" | "equal";

export const FULFILLMENT_FEE_PERIOD_INFO: Record<
  FulfillmentFeePeriod,
  { label: string; effectiveRange: string }
> = {
  "2026-peak": {
    label: "2026 旺季",
    effectiveRange: "2026-10-15–2027-01-14",
  },
  "2027-early": {
    label: "2027 新费率（过渡期）",
    effectiveRange: "2027-01-15–2027-02-16",
  },
  "2027-current": {
    label: "2027 新费率（最新版）",
    effectiveRange: "2027-02-17–2027-10-14",
  },
};

type FeeTriple = readonly [number, number, number];

interface SizeTierRule {
  tier: SizeTierName;
  weightCapLb: number;
  longestIn: number;
  middleIn: number;
  shortestIn: number;
  lengthPlusGirthCapIn: number;
  category: SizeTierCategory;
  actualOnly?: boolean;
}

interface FeeRule {
  upperWeightLb: number;
  base: FeeTriple;
  baseWeightLb?: number;
  incrementUsd?: number;
  stepWeightLb?: number;
}

type TierFeeRules = Partial<Record<SizeTierName, readonly FeeRule[]>>;
type CategorySchedule = Record<FbaProductCategory, TierFeeRules>;

export interface FulfillmentRateInput {
  dimensionsIn: readonly [number, number, number];
  actualWeightLb: number;
  priceUsd: number;
  productCategory: FbaProductCategory;
  period: FulfillmentFeePeriod;
  lowPriceFbaEligible: boolean;
}

export interface FulfillmentRateResult {
  sizeTier: SizeTierName | null;
  sizeTierCategory: SizeTierCategory | null;
  dimensionalDimensionsIn: [number, number, number];
  dimensionalWeightLb: number;
  determinationWeightLb: number;
  billableWeightLb: number;
  weightBasis: WeightBasis;
  baseFeeUsd: number;
  flatProductHandlingFeeUsd: number;
  overhangHandlingFeeUsd: number;
  overmaxHandlingFeeUsd: number;
  handlingFeeUsd: number;
  errors: string[];
}

const SMALL_STANDARD_UPPERS = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1] as const;
const LARGE_STANDARD_UPPERS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3] as const;

function fixedRules(uppers: readonly number[], fees: readonly FeeTriple[]): FeeRule[] {
  return uppers.map((upperWeightLb, index) => ({ upperWeightLb, base: fees[index] }));
}

function standardRules(
  smallFees: readonly FeeTriple[],
  largeFees: readonly FeeTriple[],
  largeVariableBase: FeeTriple,
  largeIncrementUsd: number,
  largeStepWeightLb: number,
): TierFeeRules {
  return {
    "Small standard-size": fixedRules(SMALL_STANDARD_UPPERS, smallFees),
    "Large standard-size": [
      ...fixedRules(LARGE_STANDARD_UPPERS, largeFees),
      {
        upperWeightLb: 20,
        base: largeVariableBase,
        baseWeightLb: 3,
        incrementUsd: largeIncrementUsd,
        stepWeightLb: largeStepWeightLb,
      },
    ],
  };
}

function variableRule(
  base: FeeTriple,
  baseWeightLb: number,
  incrementUsd: number,
  upperWeightLb = Number.POSITIVE_INFINITY,
): readonly FeeRule[] {
  return [{ upperWeightLb, base, baseWeightLb, incrementUsd, stepWeightLb: 1 }];
}

const SIZE_TIERS_2026: readonly SizeTierRule[] = [
  { tier: "Small standard-size", weightCapLb: 1, longestIn: 15, middleIn: 12, shortestIn: 0.75, lengthPlusGirthCapIn: Infinity, category: "Standard", actualOnly: true },
  { tier: "Large standard-size", weightCapLb: 20, longestIn: 18, middleIn: 14, shortestIn: 8, lengthPlusGirthCapIn: Infinity, category: "Standard" },
  { tier: "Small bulky", weightCapLb: 50, longestIn: 37, middleIn: 28, shortestIn: 20, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Large bulky", weightCapLb: 50, longestIn: 59, middleIn: 33, shortestIn: 33, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Extra-large 0 to 50 lb", weightCapLb: 50, longestIn: Infinity, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: Infinity, category: "Oversize" },
  { tier: "Extra-large 50+ to 70 lb", weightCapLb: 70, longestIn: Infinity, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: Infinity, category: "Oversize" },
  { tier: "Extra-large 70+ to 150 lb", weightCapLb: 150, longestIn: Infinity, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: Infinity, category: "Oversize" },
  { tier: "Extra-large 150+ lb", weightCapLb: Infinity, longestIn: Infinity, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: Infinity, category: "Oversize", actualOnly: true },
];

const SIZE_TIERS_2027: readonly SizeTierRule[] = [
  { tier: "Small standard-size", weightCapLb: 1, longestIn: 15, middleIn: 12, shortestIn: 0.75, lengthPlusGirthCapIn: Infinity, category: "Standard", actualOnly: true },
  { tier: "Large standard-size", weightCapLb: 20, longestIn: 18, middleIn: 14, shortestIn: 8, lengthPlusGirthCapIn: Infinity, category: "Standard" },
  { tier: "Small bulky", weightCapLb: 50, longestIn: 28, middleIn: 24, shortestIn: 20, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Medium bulky", weightCapLb: 50, longestIn: 37, middleIn: 28, shortestIn: 20, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Large bulky", weightCapLb: 50, longestIn: 52, middleIn: 28, shortestIn: 28, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Extra-large bulky", weightCapLb: 50, longestIn: 59, middleIn: 33, shortestIn: 33, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Small oversize", weightCapLb: 50, longestIn: 72, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Medium oversize", weightCapLb: 70, longestIn: 78, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Large oversize", weightCapLb: 150, longestIn: 96, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: 130, category: "Oversize" },
  { tier: "Long oversize", weightCapLb: 150, longestIn: 108, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: 165, category: "Oversize" },
  { tier: "Special oversize light", weightCapLb: 150, longestIn: Infinity, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: Infinity, category: "Oversize" },
  { tier: "Special oversize heavy", weightCapLb: Infinity, longestIn: Infinity, middleIn: Infinity, shortestIn: Infinity, lengthPlusGirthCapIn: Infinity, category: "Oversize", actualOnly: true },
];

const SCHEDULE_2026_PEAK: CategorySchedule = {
  "非服装": {
    ...standardRules(
      [[2.62,3.51,3.77],[2.68,3.61,3.87],[2.76,3.65,3.91],[2.86,3.74,4.00],[2.98,3.89,4.15],[3.03,3.99,4.25],[3.14,4.13,4.39],[3.17,4.18,4.44]],
      [[3.15,3.97,4.23],[3.39,4.21,4.47],[3.66,4.48,4.74],[4.07,4.89,5.15],[4.52,5.34,5.60],[4.91,5.73,5.99],[5.07,5.89,6.15],[5.33,6.15,6.41],[5.47,6.29,6.55],[5.67,6.49,6.75],[5.84,6.66,6.92],[6.26,7.08,7.34]],
      [6.69,7.51,7.77], 0.08, 0.25,
    ),
    "Small bulky": variableRule([7.82,8.59,8.59], 1, 0.38),
    "Large bulky": variableRule([9.62,10.39,10.39], 1, 0.38),
    "Extra-large 0 to 50 lb": variableRule([28.29,29.06,29.06], 1, 0.38),
    "Extra-large 50+ to 70 lb": variableRule([39.36,40.13,40.13], 51, 0.75),
    "Extra-large 70+ to 150 lb": variableRule([54.97,55.74,55.74], 71, 0.75),
    "Extra-large 150+ lb": variableRule([202.69,203.46,203.46], 151, 0.19),
  },
  "服装": {
    ...standardRules(
      [[2.85,3.74,4.00],[2.87,3.77,4.03],[2.93,3.84,4.10],[3.06,3.94,4.20],[3.27,4.18,4.44],[3.37,4.36,4.62],[3.49,4.49,4.75],[3.59,4.54,4.80]],
      [[3.79,4.61,4.87],[4.00,4.82,5.08],[4.23,5.05,5.31],[4.69,5.51,5.77],[5.42,6.24,6.50],[5.59,6.41,6.67],[5.71,6.53,6.79],[5.82,6.64,6.90],[6.22,7.04,7.30],[6.34,7.16,7.42],[6.41,7.23,7.49],[6.54,7.36,7.62]],
      [6.82,7.64,7.90], 0.16, 0.5,
    ),
    "Small bulky": variableRule([7.82,8.59,8.59], 1, 0.38),
    "Large bulky": variableRule([9.62,10.39,10.39], 1, 0.38),
    "Extra-large 0 to 50 lb": variableRule([28.29,29.06,29.06], 1, 0.38),
    "Extra-large 50+ to 70 lb": variableRule([39.36,40.13,40.13], 51, 0.75),
    "Extra-large 70+ to 150 lb": variableRule([54.97,55.74,55.74], 71, 0.75),
    "Extra-large 150+ lb": variableRule([202.69,203.46,203.46], 151, 0.19),
  },
  "危险品": {
    ...standardRules(
      [[3.74,4.63,4.89],[3.80,4.73,4.99],[3.88,4.77,5.03],[3.98,4.86,5.12],[4.10,5.01,5.27],[4.14,5.10,5.36],[4.25,5.24,5.50],[4.32,5.33,5.59]],
      [[4.32,5.14,5.40],[4.56,5.38,5.64],[4.82,5.64,5.90],[5.04,5.86,6.12],[5.51,6.33,6.59],[5.91,6.73,6.99],[6.08,6.90,7.16],[6.24,7.06,7.32],[6.33,7.15,7.41],[6.53,7.35,7.61],[6.70,7.52,7.78],[7.12,7.94,8.20]],
      [7.51,8.33,8.59], 0.08, 0.25,
    ),
    "Small bulky": variableRule([9.06,9.83,9.83], 1, 0.38),
    "Large bulky": variableRule([10.86,11.63,11.63], 1, 0.38),
    "Extra-large 0 to 50 lb": variableRule([31.71,32.48,32.48], 1, 0.38),
    "Extra-large 50+ to 70 lb": variableRule([43.86,44.63,44.63], 51, 0.75),
    "Extra-large 70+ to 150 lb": variableRule([64.04,64.81,64.81], 71, 0.75),
    "Extra-large 150+ lb": variableRule([230.84,231.61,231.61], 151, 0.19),
  },
};

const STANDARD_2027: Record<FbaProductCategory, TierFeeRules> = {
  "非服装": standardRules(
    [[2.64,3.75,4.31],[2.72,3.78,4.34],[2.80,3.92,4.47],[2.83,3.97,4.53],[2.87,4.06,4.62],[2.92,4.16,4.73],[2.96,4.30,4.85],[2.99,4.32,4.88]],
    [[2.91,3.79,4.35],[3.13,4.01,4.57],[3.38,4.26,4.83],[3.78,4.67,5.23],[4.22,5.19,5.75],[4.60,5.57,6.14],[4.75,5.72,6.29],[5.00,5.98,6.54],[5.10,6.08,6.64],[5.28,6.26,6.83],[5.44,6.42,6.99],[5.85,6.85,7.41]],
    [6.15,7.16,7.73], 0.08, 0.25,
  ),
  "服装": standardRules(
    [[2.83,3.92,4.54],[2.85,3.95,4.57],[2.90,4.01,4.62],[3.03,4.11,4.72],[3.17,4.25,4.74],[3.27,4.43,4.92],[3.38,4.55,5.03],[3.48,4.60,5.08]],
    [[3.53,4.36,4.93],[3.74,4.57,5.13],[3.96,4.79,5.35],[4.42,5.25,5.81],[5.13,5.96,6.52],[5.30,6.13,6.69],[5.40,6.23,6.80],[5.51,6.34,6.91],[5.87,6.70,7.26],[5.99,6.82,7.38],[6.04,6.87,7.44],[6.17,7.00,7.57]],
    [6.24,7.07,7.64], 0.16, 0.5,
  ),
  "危险品": standardRules(
    [[3.57,4.59,5.15],[3.62,4.61,5.17],[3.69,4.75,5.32],[3.71,4.80,5.37],[3.74,4.88,5.45],[3.75,4.97,5.54],[3.79,5.01,5.57],[3.83,5.04,5.60]],
    [[3.73,4.62,5.18],[3.94,4.83,5.40],[4.17,5.06,5.63],[4.37,5.27,5.83],[4.82,5.79,6.36],[5.20,6.18,6.74],[5.35,6.33,6.90],[5.49,6.47,7.04],[5.56,6.55,7.11],[5.74,6.73,7.29],[5.90,6.89,7.45],[6.31,7.32,7.88]],
    [6.61,7.63,8.20], 0.08, 0.25,
  ),
};

function bulky2027(dangerous: boolean): TierFeeRules {
  return dangerous ? {
    "Small bulky": variableRule([7.46,8.24,8.24], 1, 0.39),
    "Medium bulky": variableRule([7.61,8.39,8.39], 1, 0.39),
    "Large bulky": variableRule([9.83,10.61,10.61], 1, 0.39),
    "Extra-large bulky": variableRule([10.04,10.82,10.82], 1, 0.39),
  } : {
    "Small bulky": variableRule([6.73,7.51,7.51], 1, 0.39),
    "Medium bulky": variableRule([6.88,7.66,7.66], 1, 0.39),
    "Large bulky": variableRule([9.09,9.88,9.88], 1, 0.39),
    "Extra-large bulky": variableRule([9.31,10.09,10.09], 1, 0.39),
  };
}

function oversize2027(dangerous: boolean, corrected: boolean): TierFeeRules {
  if (dangerous) {
    return {
      "Small oversize": variableRule(corrected ? [32.11,32.90,32.90] : [15.58,16.36,16.36], 1, corrected ? 0.05 : 0.28),
      "Medium oversize": variableRule(corrected ? [35.70,36.47,36.47] : [30.62,31.40,31.40], 51, corrected ? 0.29 : 0.56),
      "Large oversize": variableRule([45.20,45.98,45.98], 71, 0.72),
      "Long oversize": variableRule([70.21,70.99,70.99], 1, 0.30),
      "Special oversize light": variableRule([78.33,79.11,79.11], 1, 0.30),
      "Special oversize heavy": variableRule([215.44,216.23,216.23], 151, 0.19),
    };
  }
  return {
    "Small oversize": variableRule(corrected ? [29.97,30.75,30.75] : [13.44,14.22,14.22], 1, corrected ? 0.05 : 0.28),
    "Medium oversize": variableRule(corrected ? [32.44,33.21,33.21] : [27.36,28.15,28.15], 51, corrected ? 0.29 : 0.56),
    "Large oversize": variableRule([37.96,38.74,38.74], 71, 0.72),
    "Long oversize": variableRule([62.97,63.75,63.75], 1, 0.30),
    "Special oversize light": variableRule([71.09,71.87,71.87], 1, 0.30),
    "Special oversize heavy": variableRule([190.50,191.28,191.28], 151, 0.19),
  };
}

function schedule2027(period: "2027-early" | "2027-current"): CategorySchedule {
  const corrected = period === "2027-current";
  return {
    "非服装": { ...STANDARD_2027["非服装"], ...bulky2027(false), ...oversize2027(false, corrected) },
    "服装": { ...STANDARD_2027["服装"], ...bulky2027(false), ...oversize2027(false, corrected) },
    "危险品": { ...STANDARD_2027["危险品"], ...bulky2027(true), ...oversize2027(true, corrected) },
  };
}

const SCHEDULE_2027_EARLY = schedule2027("2027-early");
const SCHEDULE_2027_CURRENT = schedule2027("2027-current");

const FLAT_PRODUCT_FEES: Partial<Record<SizeTierName, number>> = {
  "Small oversize": 8.40,
  "Medium oversize": 8.65,
  "Large oversize": 9.42,
  "Long oversize": 10.48,
  "Special oversize light": 21.67,
  "Special oversize heavy": 29.53,
};

const OVERHANG_FEES: Partial<Record<SizeTierName, number>> = {
  "Long oversize": 3.45,
  "Special oversize light": 5.23,
  "Special oversize heavy": 10.45,
};

function ceilStep(value: number, step: number): number {
  if (value <= 0 || step <= 0 || !Number.isFinite(value) || !Number.isFinite(step)) return 0;
  return Math.ceil(Math.round((value / step) * 1e9) / 1e9);
}

function matchesTier(
  rule: SizeTierRule,
  determinationWeightLb: number,
  dimensionsIn: readonly [number, number, number],
  lengthPlusGirthIn: number,
): boolean {
  return determinationWeightLb <= rule.weightCapLb
    && dimensionsIn[0] <= rule.longestIn
    && dimensionsIn[1] <= rule.middleIn
    && dimensionsIn[2] <= rule.shortestIn
    && lengthPlusGirthIn <= rule.lengthPlusGirthCapIn;
}

function selectPriceBand(
  priceUsd: number,
  period: FulfillmentFeePeriod,
  lowPriceFbaEligible: boolean,
): 0 | 1 | 2 {
  if (priceUsd < 10 && (period === "2026-peak" || lowPriceFbaEligible)) return 0;
  if (priceUsd <= 50) return 1;
  return 2;
}

export function calculateFulfillmentRate(input: FulfillmentRateInput): FulfillmentRateResult {
  const errors: string[] = [];
  const [longestIn, middleIn, shortestIn] = input.dimensionsIn;
  const lengthPlusGirthIn = longestIn + 2 * (middleIn + shortestIn);
  const rawDimensionalWeightLb = longestIn * middleIn * shortestIn / 139;
  const rawDeterminationWeightLb = Math.max(input.actualWeightLb, rawDimensionalWeightLb);
  const tiers = input.period === "2026-peak" ? SIZE_TIERS_2026 : SIZE_TIERS_2027;
  const standardTier = tiers.slice(0, 2).find((candidate) => matchesTier(
    candidate,
    rawDeterminationWeightLb,
    input.dimensionsIn,
    lengthPlusGirthIn,
  ));
  // Amazon's 2-inch minimum applies to Bulky and Oversize, not Large standard-size.
  const dimensionalDimensionsIn: [number, number, number] = standardTier
    ? [longestIn, middleIn, shortestIn]
    : [longestIn, Math.max(2, middleIn), Math.max(2, shortestIn)];
  const dimensionalWeightLb = dimensionalDimensionsIn[0]
    * dimensionalDimensionsIn[1]
    * dimensionalDimensionsIn[2] / 139;
  const determinationWeightLb = Math.max(input.actualWeightLb, dimensionalWeightLb);
  const tier = standardTier
    ?? tiers.slice(2).find((candidate) => matchesTier(
      candidate,
      determinationWeightLb,
      input.dimensionsIn,
      lengthPlusGirthIn,
    ));

  if (!tier) errors.push("当前尺寸或重量未匹配到所选费率版本的 Size Tier");

  const actualOnly = tier?.actualOnly === true;
  const billableWeightLb = actualOnly ? input.actualWeightLb : determinationWeightLb;
  const weightBasis: WeightBasis = actualOnly
    ? "actual-only"
    : Math.abs(input.actualWeightLb - dimensionalWeightLb) < 1e-9
      ? "equal"
      : dimensionalWeightLb > input.actualWeightLb ? "dimensional" : "actual";

  const schedule = input.period === "2026-peak"
    ? SCHEDULE_2026_PEAK
    : input.period === "2027-early" ? SCHEDULE_2027_EARLY : SCHEDULE_2027_CURRENT;
  const feeRules = tier ? schedule[input.productCategory][tier.tier] : undefined;
  const feeRule = feeRules?.find((rule) => billableWeightLb <= rule.upperWeightLb);
  let baseFeeUsd = 0;
  if (tier && !feeRule) {
    errors.push("当前计费重未匹配到所选费率版本的配送费阶梯");
  } else if (feeRule) {
    const priceBand = selectPriceBand(input.priceUsd, input.period, input.lowPriceFbaEligible);
    baseFeeUsd = feeRule.base[priceBand];
    if (feeRule.incrementUsd && feeRule.stepWeightLb && feeRule.baseWeightLb !== undefined) {
      baseFeeUsd += ceilStep(
        billableWeightLb - feeRule.baseWeightLb,
        feeRule.stepWeightLb,
      ) * feeRule.incrementUsd;
    }
  }

  let flatProductHandlingFeeUsd = 0;
  let overhangHandlingFeeUsd = 0;
  let overmaxHandlingFeeUsd = 0;
  if (tier && input.period === "2026-peak") {
    const overmax = longestIn > 96 || lengthPlusGirthIn > 130;
    if (overmax) {
      if (tier.tier === "Extra-large 0 to 50 lb") overmaxHandlingFeeUsd = 17;
      if (tier.tier === "Extra-large 50+ to 70 lb") overmaxHandlingFeeUsd = 21;
      if (tier.tier === "Extra-large 70+ to 150 lb") overmaxHandlingFeeUsd = 25;
    }
  } else if (tier) {
    const flatProduct = shortestIn < 4 && middleIn >= 25;
    if (flatProduct) flatProductHandlingFeeUsd = FLAT_PRODUCT_FEES[tier.tier] ?? 0;
    if (middleIn > 43) overhangHandlingFeeUsd = OVERHANG_FEES[tier.tier] ?? 0;
  }
  const handlingFeeUsd = flatProductHandlingFeeUsd
    + overhangHandlingFeeUsd
    + overmaxHandlingFeeUsd;

  return {
    sizeTier: tier?.tier ?? null,
    sizeTierCategory: tier?.category ?? null,
    dimensionalDimensionsIn,
    dimensionalWeightLb,
    determinationWeightLb,
    billableWeightLb,
    weightBasis,
    baseFeeUsd,
    flatProductHandlingFeeUsd,
    overhangHandlingFeeUsd,
    overmaxHandlingFeeUsd,
    handlingFeeUsd,
    errors,
  };
}
