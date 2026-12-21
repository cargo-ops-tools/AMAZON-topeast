import { calculateFulfillmentRate } from "./fbaFulfillment";
import type {
  FbaProductCategory,
  FulfillmentFeePeriod,
  SizeTierCategory,
  SizeTierName,
  WeightBasis,
} from "./fbaFulfillment";

export type {
  FbaProductCategory,
  FulfillmentFeePeriod,
  SizeTierCategory,
  SizeTierName,
  WeightBasis,
} from "./fbaFulfillment";

/**
 * FBA 利润测算纯计算引擎。
 * 配送费和 Size Tier 以 Amazon US 官方 2026/2027 规则为准；原页面仅保留为字段与交互参考。
 */
export const FBA_PROFIT_SOURCE_URL =
  "https://raw.githubusercontent.com/rughouse-fba-tools/fba-calculator/70fe5b9004425a777f80f743d29f427fca37964b/index.html";

export type DimensionUnit = "cm" | "in";
export type WeightUnit = "g" | "kg" | "lb";
export type StorageSeason = "offpeak" | "peak";
export type FreightMode =
  | "default_sea" | "sea" | "fastsea" | "west_air"
  | "express" | "own" | "own_fast";

export interface FbaProfitInput {
  length: number;
  width: number;
  height: number;
  dimensionUnit: DimensionUnit;
  weight: number;
  weightUnit: WeightUnit;
  priceUsd: number;
  cogsRmb: number;
  exchangeRateRmbPerUsd: number;
  /** 下列 Rate 均为小数：12% 传 0.12。 */
  advertisingRate: number;
  storageTurnoverWeeks: number;
  storageUtilizationSurcharge: boolean;
  storageAgedOver30DaysRate: number;
  fuelSurchargeRate: number;
  returnLossUsd: number;
  couponRate: number;
  productCategory: FbaProductCategory;
  fulfillmentFeePeriod: FulfillmentFeePeriod;
  lowPriceFbaEligible: boolean;
  storageSeason: StorageSeason;
  referralRate: number;
  packCountLength: number;
  packCountWidth: number;
  packCountHeight: number;
  cartonTareKg: number;
  packMarginLengthCm: number;
  packMarginWidthCm: number;
  packMarginHeightCm: number;
  plannedCartonWeightLimitKg: number;
  selectedFreightMode: FreightMode;
}

export interface FreightChannelDefinition {
  mode: FreightMode;
  label: string;
  rateRmbPerKg: number;
  volumeDivisor: 5000 | 6000;
  aglInboundFeeExempt: boolean;
}

export type FreightSurchargeCode =
  | "over-girth"
  | "over-weight"
  | "longest-side"
  | "second-longest-side";

export interface FreightSurchargeItem {
  code: FreightSurchargeCode;
  label: string;
  amountRmb: number;
}

export interface FreightProfitResult extends FreightChannelDefinition {
  rawBillableCartonWeightKg: number;
  billableCartonWeightKg: number;
  baseFreightRmbPerCarton: number;
  baseFreightUsd: number | null;
  surchargeRmbPerCarton: number;
  surchargeUsdPerUnit: number | null;
  surchargeBreakdown: FreightSurchargeItem[];
  freightUsd: number | null;
  isAccepted: boolean;
  rejectionReasons: string[];
  inboundFeeUsd: number;
  fbaTotalUsd: number;
  netProfitUsd: number | null;
  /** 百分数：18.5 表示 18.5%。 */
  marginPct: number | null;
}

export interface FbaProfitResult {
  validation: { isCalculable: boolean; errors: string[]; warnings: string[] };
  unit: {
    dimensionsCm: [number, number, number];
    dimensionsIn: [number, number, number];
    actualWeightKg: number;
    actualWeightLb: number;
    dimensionalWeightLb: number;
    determinationWeightLb: number;
    billableWeightLb: number;
    weightBasis: WeightBasis;
    lengthPlusGirthIn: number;
    volumeCubicFeet: number;
    sizeTier: SizeTierName | null;
    sizeTierCategory: SizeTierCategory | null;
  };
  storage: {
    baseRateUsdPerCubicFoot: number;
    utilizationSurchargeRateUsdPerCubicFoot: number;
    effectiveRateUsdPerCubicFoot: number;
    feeUsdPerUnitPerMonth: number;
  };
  fees: {
    inboundFeeUsd: number;
    fulfillmentBeforeFuelUsd: number;
    fuelSurchargeUsd: number;
    flatProductHandlingFeeUsd: number;
    overhangHandlingFeeUsd: number;
    overmaxHandlingFeeUsd: number;
    handlingFeeUsd: number;
    fulfillmentFeeUsd: number;
    cogsUsd: number;
    returnLossUsd: number;
    effectiveSellingPriceUsd: number;
    selectedFbaTotalUsd: number;
  };
  carton: {
    unitCount: number;
    packingCounts: [number, number, number];
    dimensionsCm: [number, number, number];
    actualWeightKg: number;
    dimensionalWeightKgBy6000: number;
    dimensionalWeightKgBy5000: number;
    selectedRawBillableWeightKg: number;
    selectedBillableWeightKg: number;
    selectedVolumeDivisor: 5000 | 6000;
    sortedDimensionsCm: [number, number, number];
    lengthPlusGirthCm: number;
    effectiveWeightLimitKg: number;
    isCompliant: boolean;
    issues: string[];
  };
  channels: Record<FreightMode, FreightProfitResult>;
  selectedChannel: FreightProfitResult;
}

interface InboundRule {
  tier: SizeTierName;
  lowerLb: number;
  upperLb: number;
  feeUsd: number;
}

const CM_TO_IN = 0.3937008;
const GRAM_TO_LB = 0.0022046;
const LB_TO_GRAM = 453.59237;
const CUBIC_CM_PER_CUBIC_FOOT = 28_316.8;
const CARTON_MAX_KG = 22.68;
const CARTON_MAX_LONG_CM = 91.44;
const CARTON_MAX_SIDE_CM = 63.5;
const FREIGHT_OUTER_MARGIN_CM = 1;
const FREIGHT_MIN_BILLABLE_KG = 12;
const FREIGHT_OVERWEIGHT_START_KG = 22.3;
const FREIGHT_MAX_ACCEPTED_KG = 40;
const FREIGHT_OVER_GIRTH_START_CM = 265;
const FREIGHT_MAX_ACCEPTED_GIRTH_CM = 320;
const FREIGHT_LONG_SIDE_START_CM = 120;
const FREIGHT_MAX_ACCEPTED_LONG_SIDE_CM = 200;
const FREIGHT_SECOND_SIDE_START_CM = 75;
const EPSILON = 1e-9;

export const REFERRAL_CATEGORIES = [
  { label: "箱包/手袋/皮具/行李箱(Luggage & Handbags)", rate: 0.15 },
  { label: "服装及配饰(Clothing & Accessories)", rate: 0.17 },
  { label: "鞋靴(Shoes)", rate: 0.15 },
  { label: "美妆(Beauty)", rate: 0.08 },
  { label: "珠宝(Jewelry)", rate: 0.20 },
  { label: "消费电子(Consumer Electronics)", rate: 0.08 },
  { label: "电脑及配件(Computers)", rate: 0.08 },
  { label: "家居厨房(Home & Kitchen)", rate: 0.15 },
  { label: "玩具游戏(Toys & Games)", rate: 0.15 },
  { label: "户外运动(Sporting Goods)", rate: 0.15 },
  { label: "办公用品(Office Products)", rate: 0.15 },
  { label: "工具五金(Tools & Home Improvement)", rate: 0.15 },
  { label: "其他/默认(Everything Else)", rate: 0.15 },
] as const;

export const FREIGHT_CHANNELS: Record<FreightMode, FreightChannelDefinition> = {
  default_sea: { mode: "default_sea", label: "默认普船海派", rateRmbPerKg: 12.5, volumeDivisor: 6000, aglInboundFeeExempt: false },
  sea: { mode: "sea", label: "普船海派", rateRmbPerKg: 8.2, volumeDivisor: 6000, aglInboundFeeExempt: false },
  fastsea: { mode: "fastsea", label: "快船", rateRmbPerKg: 13.6, volumeDivisor: 6000, aglInboundFeeExempt: false },
  west_air: { mode: "west_air", label: "美西空运", rateRmbPerKg: 60, volumeDivisor: 6000, aglInboundFeeExempt: false },
  express: { mode: "express", label: "快递", rateRmbPerKg: 97, volumeDivisor: 5000, aglInboundFeeExempt: false },
  own: { mode: "own", label: "公司自有-快船海卡", rateRmbPerKg: 8, volumeDivisor: 6000, aglInboundFeeExempt: true },
  own_fast: { mode: "own_fast", label: "公司自有-普船海派", rateRmbPerKg: 14, volumeDivisor: 6000, aglInboundFeeExempt: true },
};
export const FREIGHT_MODES = Object.keys(FREIGHT_CHANNELS) as FreightMode[];

export const DEFAULT_FBA_PROFIT_INPUT: FbaProfitInput = {
  length: 38, width: 22, height: 12, dimensionUnit: "cm",
  weight: 1200, weightUnit: "g", priceUsd: 45.99,
  cogsRmb: 89.5, exchangeRateRmbPerUsd: 7.095,
  advertisingRate: 0.12, storageTurnoverWeeks: 15,
  storageUtilizationSurcharge: false, storageAgedOver30DaysRate: 1,
  fuelSurchargeRate: 0.035, returnLossUsd: 0, couponRate: 0,
  productCategory: "非服装", fulfillmentFeePeriod: "2027-current",
  lowPriceFbaEligible: true,
  storageSeason: "offpeak", referralRate: 0.15,
  packCountLength: 1, packCountWidth: 2, packCountHeight: 3,
  cartonTareKg: 1.3, packMarginLengthCm: 0.5,
  packMarginWidthCm: 0.5, packMarginHeightCm: 1.5,
  plannedCartonWeightLimitKg: 22.68,
  selectedFreightMode: "default_sea",
};

const INBOUND_TABLE: readonly InboundRule[] = [
  { tier: "Small standard-size", lowerLb: 0, upperLb: 0.5, feeUsd: 0.23 },
  { tier: "Small standard-size", lowerLb: 0.5, upperLb: 1, feeUsd: 0.24 },
  { tier: "Large standard-size", lowerLb: 0, upperLb: 0.75, feeUsd: 0.30 },
  { tier: "Large standard-size", lowerLb: 0.75, upperLb: 1.5, feeUsd: 0.37 },
  { tier: "Large standard-size", lowerLb: 1.5, upperLb: 3, feeUsd: 0.47 },
  { tier: "Large standard-size", lowerLb: 3, upperLb: 5, feeUsd: 0.57 },
  { tier: "Large standard-size", lowerLb: 5, upperLb: 7, feeUsd: 0.69 },
  { tier: "Large standard-size", lowerLb: 7, upperLb: 10, feeUsd: 0.81 },
  { tier: "Large standard-size", lowerLb: 10, upperLb: 15, feeUsd: 0.97 },
  { tier: "Large standard-size", lowerLb: 15, upperLb: 20, feeUsd: 1.225 },
  { tier: "Small bulky", lowerLb: 0, upperLb: 5, feeUsd: 1.35 },
  { tier: "Small bulky", lowerLb: 5, upperLb: 12, feeUsd: 2.075 },
  { tier: "Small bulky", lowerLb: 12, upperLb: 28, feeUsd: 3.12 },
  { tier: "Small bulky", lowerLb: 28, upperLb: 42, feeUsd: 4.45 },
  { tier: "Small bulky", lowerLb: 42, upperLb: 50, feeUsd: 5.375 },
  { tier: "Large bulky", lowerLb: 0, upperLb: 5, feeUsd: 1.55 },
  { tier: "Large bulky", lowerLb: 5, upperLb: 12, feeUsd: 2.50 },
  { tier: "Large bulky", lowerLb: 12, upperLb: 28, feeUsd: 3.75 },
  { tier: "Large bulky", lowerLb: 28, upperLb: 42, feeUsd: 5.15 },
  { tier: "Large bulky", lowerLb: 42, upperLb: 50, feeUsd: 6.00 },
];

const STORAGE_BASE = {
  offpeak: { Standard: 0.78, Oversize: 0.56 },
  peak: { Standard: 2.40, Oversize: 1.40 },
} as const;
const DANGEROUS_STORAGE_BASE = {
  offpeak: { Standard: 0.99, Oversize: 0.78 },
  peak: { Standard: 3.63, Oversize: 2.43 },
} as const;
const UTILIZATION_SURCHARGE = [
  [0, 22, 0, 0], [22, 28, 0.44, 0.23], [28, 36, 0.76, 0.46],
  [36, 44, 1.16, 0.63], [44, 52, 1.58, 0.76], [52, 9999, 1.88, 1.26],
] as const;

function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}
function rate(value: number, label: string, warnings: string[]): number {
  if (!Number.isFinite(value)) {
    warnings.push(label + "不是有效数字，已按0处理");
    return 0;
  }
  const result = Math.min(1, Math.max(0, value));
  if (result !== value) warnings.push(label + "已限制在0%–100%");
  return result;
}
function packingCount(value: number): number {
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}
function utilizationRate(weeks: number): { standard: number; oversize: number } {
  const row = UTILIZATION_SURCHARGE.find(([lo, hi]) => weeks >= lo && weeks < hi);
  return row ? { standard: row[2], oversize: row[3] } : { standard: 0, oversize: 0 };
}

export interface FreightCartonRuleResult {
  isAccepted: boolean;
  surchargeRmbPerCarton: number;
  surchargeBreakdown: FreightSurchargeItem[];
  rejectionReasons: string[];
}

/**
 * 头程承运规则按每个外箱判断；附加费可叠加，达到任一拒收线时不再报价。
 */
export function evaluateFreightCartonRule(
  billableWeightKg: number,
  cartonDimensionsCm: readonly [number, number, number],
): FreightCartonRuleResult {
  const sortedEdges = [...cartonDimensionsCm].sort((a, b) => b - a);
  const [longestCm, secondLongestCm, shortestCm] = sortedEdges;
  const lengthPlusGirthCm = longestCm + 2 * (secondLongestCm + shortestCm);
  const surchargeBreakdown: FreightSurchargeItem[] = [];
  const rejectionReasons: string[] = [];

  if (billableWeightKg > FREIGHT_MAX_ACCEPTED_KG + EPSILON) {
    rejectionReasons.push(`计费重 ${billableWeightKg.toFixed(2)}kg 超过 40kg`);
  } else if (billableWeightKg > 30 + EPSILON) {
    surchargeBreakdown.push({
      code: "over-weight",
      label: "超重（>30–40kg）",
      amountRmb: 260,
    });
  } else if (billableWeightKg + EPSILON >= FREIGHT_OVERWEIGHT_START_KG) {
    surchargeBreakdown.push({
      code: "over-weight",
      label: "超重（22.3–30kg）",
      amountRmb: 240,
    });
  }

  if (lengthPlusGirthCm + EPSILON >= FREIGHT_MAX_ACCEPTED_GIRTH_CM) {
    rejectionReasons.push(`长＋围长 ${lengthPlusGirthCm.toFixed(1)}cm 达到或超过 320cm`);
  } else if (lengthPlusGirthCm + EPSILON >= FREIGHT_OVER_GIRTH_START_CM) {
    surchargeBreakdown.push({
      code: "over-girth",
      label: "超周长（265–<320cm）",
      amountRmb: 140,
    });
  }

  if (longestCm + EPSILON >= FREIGHT_MAX_ACCEPTED_LONG_SIDE_CM) {
    rejectionReasons.push(`最长边 ${longestCm.toFixed(1)}cm 达到或超过 200cm`);
  } else if (longestCm + EPSILON >= FREIGHT_LONG_SIDE_START_CM) {
    surchargeBreakdown.push({
      code: "longest-side",
      label: "超长（最长边 120–<200cm）",
      amountRmb: 140,
    });
  }

  if (secondLongestCm + EPSILON >= FREIGHT_SECOND_SIDE_START_CM) {
    surchargeBreakdown.push({
      code: "second-longest-side",
      label: "第二长边 ≥75cm",
      amountRmb: 140,
    });
  }

  return {
    isAccepted: rejectionReasons.length === 0,
    surchargeRmbPerCarton: surchargeBreakdown.reduce((sum, item) => sum + item.amountRmb, 0),
    surchargeBreakdown,
    rejectionReasons,
  };
}

export function calculateFbaProfit(input: FbaProfitInput): FbaProfitResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rawDimensions = [input.length, input.width, input.height];
  if (rawDimensions.some((value) => !Number.isFinite(value) || value <= 0)) {
    errors.push("单品三个尺寸都必须是大于0的有效数字");
  }
  const dimensionFactor = input.dimensionUnit === "in" ? 2.54 : 1;
  const orientedCm = rawDimensions.map((value) => nonNegative(value) * dimensionFactor) as [number, number, number];
  const dimensionsCm = orientedCm;
  if (errors.length === 0 && !(dimensionsCm[0] >= dimensionsCm[1] && dimensionsCm[1] >= dimensionsCm[2])) {
    errors.push("请按最长边 ≥ 次长边 ≥ 最短边的顺序填写单品尺寸");
  }
  const dimensionsIn = dimensionsCm.map((value) => value * CM_TO_IN) as [number, number, number];

  if (!Number.isFinite(input.weight) || input.weight <= 0) {
    errors.push("单品重量必须是大于0的有效数字");
  }
  const gramsPerUnit = input.weightUnit === "kg" ? 1000 : input.weightUnit === "lb" ? LB_TO_GRAM : 1;
  const weightGrams = nonNegative(input.weight) * gramsPerUnit;
  const actualWeightKg = weightGrams / 1000;
  const actualWeightLb = weightGrams * GRAM_TO_LB;
  const [longestIn, middleIn, shortestIn] = dimensionsIn;
  const lengthPlusGirthIn = longestIn + 2 * (middleIn + shortestIn);
  const fulfillmentRate = calculateFulfillmentRate({
    dimensionsIn,
    actualWeightLb,
    priceUsd: nonNegative(input.priceUsd),
    productCategory: input.productCategory,
    period: input.fulfillmentFeePeriod,
    lowPriceFbaEligible: input.lowPriceFbaEligible,
  });
  errors.push(...fulfillmentRate.errors);
  const {
    dimensionalWeightLb,
    determinationWeightLb,
    billableWeightLb,
    weightBasis,
  } = fulfillmentRate;
  const tier = fulfillmentRate.sizeTier
    ? { tier: fulfillmentRate.sizeTier, category: fulfillmentRate.sizeTierCategory as SizeTierCategory }
    : null;
  const volumeCubicFeet = dimensionsCm[0] * dimensionsCm[1] * dimensionsCm[2] / CUBIC_CM_PER_CUBIC_FOOT;

  const dangerous = input.productCategory === "危险品";
  const storageTable = dangerous ? DANGEROUS_STORAGE_BASE : STORAGE_BASE;
  const storageBaseRate = tier ? storageTable[input.storageSeason][tier.category] : 0;
  const utilization = utilizationRate(nonNegative(input.storageTurnoverWeeks));
  const rawSurcharge = tier?.category === "Standard" ? utilization.standard : tier?.category === "Oversize" ? utilization.oversize : 0;
  const storageSurchargeRate = !dangerous && input.storageUtilizationSurcharge
    ? rawSurcharge * rate(input.storageAgedOver30DaysRate, "库龄超过30天库存占比", warnings)
    : 0;
  const storageEffectiveRate = storageBaseRate + storageSurchargeRate;
  const storageFee = volumeCubicFeet * storageEffectiveRate;

  let inboundFee = 0;
  if (tier) {
    const inboundTier = tier.tier === "Medium bulky"
      ? "Small bulky"
      : tier.tier === "Extra-large bulky" ? "Large bulky" : tier.tier;
    const inbound = INBOUND_TABLE.find((row) =>
      row.tier === inboundTier
      && (row.lowerLb === 0 ? billableWeightLb >= 0 : billableWeightLb > row.lowerLb)
      && billableWeightLb <= row.upperLb
    );
    inboundFee = inbound?.feeUsd ?? 0;
  }

  const fulfillmentBeforeFuel = fulfillmentRate.baseFeeUsd;
  const fuelSurchargeRate = rate(input.fuelSurchargeRate, "燃油物流附加费率", warnings);
  const fuelSurcharge = fulfillmentBeforeFuel * fuelSurchargeRate;
  const fulfillmentFee = fulfillmentBeforeFuel + fuelSurcharge + fulfillmentRate.handlingFeeUsd;

  const rawCounts = [input.packCountLength, input.packCountWidth, input.packCountHeight];
  const countsValid = rawCounts.every((value) =>
    Number.isFinite(value) && value >= 1 && Number.isInteger(value)
  );
  const countLength = packingCount(input.packCountLength);
  const countWidth = packingCount(input.packCountWidth);
  const countHeight = packingCount(input.packCountHeight);
  const unitCount = countLength * countWidth * countHeight;
  const cartonDimensionsCm: [number, number, number] = [
    orientedCm[0] * countLength + nonNegative(input.packMarginLengthCm),
    orientedCm[1] * countWidth + nonNegative(input.packMarginWidthCm),
    orientedCm[2] * countHeight + nonNegative(input.packMarginHeightCm),
  ];
  const cartonActualWeightKg = actualWeightKg * unitCount + nonNegative(input.cartonTareKg);
  const freightVolume = cartonDimensionsCm.map((value) => value + FREIGHT_OUTER_MARGIN_CM);
  const dimensionalWeightKgBy6000 = freightVolume[0] * freightVolume[1] * freightVolume[2] / 6000;
  const dimensionalWeightKgBy5000 = freightVolume[0] * freightVolume[1] * freightVolume[2] / 5000;
  const sortedCartonEdges = [...cartonDimensionsCm].sort((a, b) => b - a);
  const cartonLengthPlusGirthCm = sortedCartonEdges[0] + 2 * (sortedCartonEdges[1] + sortedCartonEdges[2]);
  const requestedLimit = Number.isFinite(input.plannedCartonWeightLimitKg)
    ? input.plannedCartonWeightLimitKg : 0;
  const effectiveWeightLimitKg = Math.min(requestedLimit > 0 ? requestedLimit : CARTON_MAX_KG, CARTON_MAX_KG);
  const cartonIssues: string[] = [];
  if (cartonActualWeightKg > effectiveWeightLimitKg + EPSILON) {
    cartonIssues.push("超重" + (cartonActualWeightKg - effectiveWeightLimitKg).toFixed(2) + "kg");
  }
  if (
    sortedCartonEdges[0] > CARTON_MAX_LONG_CM + EPSILON ||
    sortedCartonEdges[1] > CARTON_MAX_SIDE_CM + EPSILON ||
    sortedCartonEdges[2] > CARTON_MAX_SIDE_CM + EPSILON
  ) cartonIssues.push("外箱尺寸超限");
  if (!countsValid) cartonIssues.push("三个方向的装箱数量须为正整数");
  if (requestedLimit > CARTON_MAX_KG + EPSILON) cartonIssues.push("计划毛重上限不得超过22.68kg");
  if (requestedLimit <= 0) warnings.push("计划单箱毛重上限无效，已按22.68kg处理");

  if (!Number.isFinite(input.priceUsd) || input.priceUsd <= 0) {
    errors.push("US售价必须是大于0的有效数字");
  }
  if (!Number.isFinite(input.exchangeRateRmbPerUsd) || input.exchangeRateRmbPerUsd <= 0) {
    errors.push("汇率必须是大于0的有效数字");
  }
  const priceUsd = nonNegative(input.priceUsd);
  const exchangeRate = Number.isFinite(input.exchangeRateRmbPerUsd) && input.exchangeRateRmbPerUsd > 0
    ? input.exchangeRateRmbPerUsd : 0;
  const cogsUsd = exchangeRate > 0 ? nonNegative(input.cogsRmb) / exchangeRate : 0;
  const advertisingRate = rate(input.advertisingRate, "广告消耗占比", warnings);
  const returnLossUsd = nonNegative(input.returnLossUsd);
  if (!Number.isFinite(input.returnLossUsd) || input.returnLossUsd < 0) {
    warnings.push("每单退货损失金额无效，已按$0处理");
  }
  const couponRate = rate(input.couponRate, "Coupon费用率", warnings);
  const referralRate = rate(input.referralRate, "佣金率", warnings);
  const effectiveSellingPriceUsd = priceUsd * (1 - couponRate);

  const entries = FREIGHT_MODES.map((mode) => {
    const definition = FREIGHT_CHANNELS[mode];
    const dimensionalKg = definition.volumeDivisor === 5000
      ? dimensionalWeightKgBy5000 : dimensionalWeightKgBy6000;
    const rawBillableCartonWeightKg = Math.max(cartonActualWeightKg, dimensionalKg);
    const billableCartonWeightKg = Math.max(rawBillableCartonWeightKg, FREIGHT_MIN_BILLABLE_KG);
    const freightRule = evaluateFreightCartonRule(billableCartonWeightKg, cartonDimensionsCm);
    const baseFreightRmbPerCarton = definition.rateRmbPerKg * billableCartonWeightKg;
    const baseFreightUsd = freightRule.isAccepted
      ? exchangeRate > 0 ? baseFreightRmbPerCarton / unitCount / exchangeRate : 0
      : null;
    const surchargeUsdPerUnit = freightRule.isAccepted
      ? exchangeRate > 0 ? freightRule.surchargeRmbPerCarton / unitCount / exchangeRate : 0
      : null;
    const freightUsd = baseFreightUsd === null || surchargeUsdPerUnit === null
      ? null
      : baseFreightUsd + surchargeUsdPerUnit;
    const channelInboundFee = definition.aglInboundFeeExempt ? 0 : inboundFee;
    const fbaTotalUsd = storageFee + fulfillmentFee + channelInboundFee;
    const netRevenue = effectiveSellingPriceUsd * (1 - referralRate);
    const calculatedProfit = freightUsd === null
      ? null
      : netRevenue - fbaTotalUsd - cogsUsd - freightUsd - priceUsd * advertisingRate - returnLossUsd;
    const netProfitUsd = calculatedProfit === null
      ? null
      : Number.isFinite(calculatedProfit) ? calculatedProfit : 0;
    const result: FreightProfitResult = {
      ...definition,
      rawBillableCartonWeightKg,
      billableCartonWeightKg,
      baseFreightRmbPerCarton,
      baseFreightUsd,
      surchargeRmbPerCarton: freightRule.surchargeRmbPerCarton,
      surchargeUsdPerUnit,
      surchargeBreakdown: freightRule.surchargeBreakdown,
      freightUsd,
      isAccepted: freightRule.isAccepted,
      rejectionReasons: freightRule.rejectionReasons,
      inboundFeeUsd: channelInboundFee,
      fbaTotalUsd,
      netProfitUsd,
      marginPct: netProfitUsd === null ? null : priceUsd > 0 ? netProfitUsd / priceUsd * 100 : 0,
    };
    return [mode, result] as const;
  });
  const channels = Object.fromEntries(entries) as Record<FreightMode, FreightProfitResult>;
  const selectedMode = FREIGHT_CHANNELS[input.selectedFreightMode]
    ? input.selectedFreightMode : "default_sea";
  const selectedChannel = channels[selectedMode];
  if (!selectedChannel.isAccepted) {
    errors.push(`当前头程渠道不收货：${selectedChannel.rejectionReasons.join("；")}`);
  }

  return {
    validation: { isCalculable: errors.length === 0, errors, warnings },
    unit: {
      dimensionsCm, dimensionsIn, actualWeightKg, actualWeightLb,
      dimensionalWeightLb, determinationWeightLb, billableWeightLb,
      weightBasis, lengthPlusGirthIn, volumeCubicFeet,
      sizeTier: tier?.tier ?? null,
      sizeTierCategory: tier?.category ?? null,
    },
    storage: {
      baseRateUsdPerCubicFoot: storageBaseRate,
      utilizationSurchargeRateUsdPerCubicFoot: storageSurchargeRate,
      effectiveRateUsdPerCubicFoot: storageEffectiveRate,
      feeUsdPerUnitPerMonth: storageFee,
    },
    fees: {
      inboundFeeUsd: inboundFee,
      fulfillmentBeforeFuelUsd: fulfillmentBeforeFuel,
      fuelSurchargeUsd: fuelSurcharge,
      flatProductHandlingFeeUsd: fulfillmentRate.flatProductHandlingFeeUsd,
      overhangHandlingFeeUsd: fulfillmentRate.overhangHandlingFeeUsd,
      overmaxHandlingFeeUsd: fulfillmentRate.overmaxHandlingFeeUsd,
      handlingFeeUsd: fulfillmentRate.handlingFeeUsd,
      fulfillmentFeeUsd: fulfillmentFee,
      cogsUsd,
      returnLossUsd,
      effectiveSellingPriceUsd,
      selectedFbaTotalUsd: selectedChannel.fbaTotalUsd,
    },
    carton: {
      unitCount,
      packingCounts: [countLength, countWidth, countHeight],
      dimensionsCm: cartonDimensionsCm,
      actualWeightKg: cartonActualWeightKg,
      dimensionalWeightKgBy6000,
      dimensionalWeightKgBy5000,
      selectedRawBillableWeightKg: selectedChannel.rawBillableCartonWeightKg,
      selectedBillableWeightKg: selectedChannel.billableCartonWeightKg,
      selectedVolumeDivisor: selectedChannel.volumeDivisor,
      sortedDimensionsCm: sortedCartonEdges as [number, number, number],
      lengthPlusGirthCm: cartonLengthPlusGirthCm,
      effectiveWeightLimitKg,
      isCompliant: cartonIssues.length === 0,
      issues: cartonIssues,
    },
    channels,
    selectedChannel,
  };
}
