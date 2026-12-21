import { calculateFulfillmentRate, FULFILLMENT_FEE_PERIOD_INFO, type FulfillmentFeePeriod } from "./fbaFulfillment";
import { DEFAULT_FBA_PROFIT_INPUT } from "./fbaProfit";
import {
  calculateInventoryCosts, forecastHoldingCosts, roundCurrency, totalHoldingCost,
  type InventoryInput, type InventoryResult,
} from "./inventory";

export interface ClearanceInput {
  listPrice: number | null;
  referralFeeRate: number | null;
  adRate: number | null;
  fulfillmentFee: number | null | undefined; // null = automatic, undefined = empty manual field
  offSiteFee: number | null;
  clearanceDays: number | null;
  dailySalesScenarios: (number | null)[];
  discountScenarios: (number | null)[];
}

export interface ClearanceDetail {
  dailySales: number;
  discount: number;
  price: number;
  sold: number;
  remaining: number;
  days: number;
  unitProfit: number | null;
  salesProfit: number;
  liquidationNetRecovery: number;
  liquidationPnl: number;
  holdingCost: number;
  offSiteFee: number;
  netPnl: number;
  loss: number;
}

export interface ClearanceCell {
  dailySales: number | null;
  discount: number | null;
  reason: string;
  result: ClearanceDetail | null;
}

export function createClearanceInput(demo = false): ClearanceInput {
  return {
    listPrice: demo ? 29.99 : null, referralFeeRate: 0.15, adRate: 0, fulfillmentFee: null,
    offSiteFee: 0, clearanceDays: demo ? 90 : null,
    dailySalesScenarios: [0, 1, 2, 3, 5], discountScenarios: [0.9, 0.8, 0.7, 0.6, 0.5],
  };
}

function nonNegative(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value >= 0;
}

function validRate(value: number | null): value is number {
  return nonNegative(value) && value <= 1;
}

// Keep half cents such as 19.99 × 0.5 from slipping just below the rounding boundary.
export function discountedPrice(listPrice: number, discount: number) {
  const raw = listPrice * discount;
  return roundCurrency(raw + raw * Number.EPSILON);
}

// Keep a single delivery cost across discounts. The delivery rate card uses
// actual weight and dimensions, not the whole-pound exit fee weight.
function automaticDelivery(input: InventoryInput, base: InventoryResult, listPrice: number | null) {
  const profile = base.packageClassification;
  const period = (Object.keys(FULFILLMENT_FEE_PERIOD_INFO) as FulfillmentFeePeriod[]).find(key => {
    const [start, end] = FULFILLMENT_FEE_PERIOD_INFO[key].effectiveRange.split("–");
    return input.currentDate >= start && input.currentDate <= end;
  });
  if (!period || !profile.valid || !nonNegative(listPrice) || !listPrice) return null;
  const rate = calculateFulfillmentRate({
    dimensionsIn: profile.sortedDimensionsIn,
    actualWeightLb: profile.actualWeightLb,
    priceUsd: listPrice,
    productCategory: input.dangerousGoods ? "危险品" : "非服装",
    lowPriceFbaEligible: DEFAULT_FBA_PROFIT_INPUT.lowPriceFbaEligible,
    period,
  });
  const fuel = rate.baseFeeUsd * DEFAULT_FBA_PROFIT_INPUT.fuelSurchargeRate;
  const fee = roundCurrency(rate.baseFeeUsd + fuel + rate.handlingFeeUsd);
  return rate.errors.length || !Number.isFinite(fee) ? null
    : { fee, label: FULFILLMENT_FEE_PERIOD_INFO[period].label };
}

export function calculateClearance(
  input: InventoryInput, config: ClearanceInput, base = calculateInventoryCosts(input),
) {
  const { listPrice, referralFeeRate, adRate, clearanceDays, offSiteFee } = config;
  const { unitCost, firstMileCostPerUnit, averageSellingPrice, recoveryRate, dangerousGoods } = input;
  const { packageClassification: profile, inventoryAgeReady, inventoryAgeDays } = base;
  const inventory = Math.floor(input.currentInventory);
  const validInventory = Number.isSafeInteger(inventory) && inventory > 0;
  const deadline = clearanceDays !== null && Number.isInteger(clearanceDays) && clearanceDays >= 1 && clearanceDays <= 365
    ? clearanceDays : null;
  const requiredDailySales = validInventory && deadline ? inventory / deadline : null;
  const automatic = automaticDelivery(input, base, listPrice);
  const fee = config.fulfillmentFee === null ? automatic?.fee : config.fulfillmentFee;
  const roundedFee = nonNegative(fee) ? roundCurrency(fee) : null;
  const fulfillmentFee = Number.isFinite(roundedFee) ? roundedFee : null;
  const cost = nonNegative(unitCost) && unitCost > 0 && nonNegative(firstMileCostPerUnit)
    ? roundCurrency(unitCost + firstMileCostPerUnit) : null;
  const margin = validRate(referralFeeRate) && validRate(adRate) ? 1 - (referralFeeRate + adRate) : null;
  const breakEven = margin !== null && margin > Number.EPSILON && cost !== null && fulfillmentFee !== null
    ? roundCurrency((cost + fulfillmentFee) / margin) : null;

  // Row quantities and holding charges are independent of the discount.
  const rows = config.dailySalesScenarios.map((dailySales): ClearanceCell[] => {
    const unavailableRow = (reason: string) => config.discountScenarios.map(discount =>
      ({ dailySales, discount, reason, result: null }));
    if (!validInventory) return unavailableRow("请填写大于 0 的当前库存。");
    if (!inventoryAgeReady) return unavailableRow("请填写有效的入仓日期与当前日期，当前日期不能早于入仓日期。");
    if (!profile.valid) return unavailableRow("请补齐包装长、宽、高和含包装实际重量。");
    if (!nonNegative(listPrice) || !listPrice) return unavailableRow("请填写大于 0 的原价。");
    if (!deadline) return unavailableRow("清货期限须为 1–365 天的整数。");
    if (!nonNegative(dailySales)) return unavailableRow("请填写非负日销，无销量请填 0。");
    if (cost === null || firstMileCostPerUnit === null) return unavailableRow("请填写正数采购成本和头程成本，无头程请填 0。");
    if (margin === null) return unavailableRow("佣金率与广告占比均须在 0%–100% 之间。");
    if (!nonNegative(offSiteFee)) return unavailableRow("请填写站外发帖金额，无费用请填 0。");

    const sold = Math.min(inventory, Math.floor(dailySales * deadline + 1e-9));
    const remaining = inventory - sold;
    const days = dailySales > 0 ? Math.min(deadline, inventory / dailySales) : deadline;
    if (remaining > 0 && dangerousGoods) return unavailableRow("危险品不能批清剩余库存，仅可测算按期售罄的组合。");
    if (remaining > 0 && (!nonNegative(averageSellingPrice) || !averageSellingPrice || !validRate(recoveryRate) || !recoveryRate)) {
      return unavailableRow("有剩余库存，须填写大于 0 的 ASP 和预计回收率。");
    }
    if (sold > 0 && fulfillmentFee === null) return unavailableRow("请手动填写 FBA 配送费，或核对原价、包装和配送费率适用日期。");
    const holdingCost = roundCurrency(totalHoldingCost(forecastHoldingCosts(
      { ...input, averageDailySales: dailySales }, inventoryAgeDays, inventoryAgeReady,
      profile.sizeTier, profile.unitVolumeCuFt, inventory, { days, remaining },
    )));
    // This per-unit amount already includes the separately rounded 15% fee
    // and the correct exit tier, even when the other panel's quantity is zero.
    const liquidationNetRecovery = remaining ? roundCurrency(remaining * base.liquidationNetRecoveryPerUnit) : 0;
    const liquidationPnl = remaining
      ? roundCurrency(liquidationNetRecovery - remaining * unitCost - remaining * firstMileCostPerUnit) : 0;
    const posting = roundCurrency(offSiteFee);

    return config.discountScenarios.map((discount): ClearanceCell => {
      const unavailable = (reason: string) => ({ dailySales, discount, reason, result: null });
      if (!validRate(discount) || discount === 0) return unavailable("折扣须大于 0 且不超过 1，例如 0.8 表示八折。");
      const price = discountedPrice(listPrice, discount);
      const unitProfit = fulfillmentFee === null ? null
        : roundCurrency(price * margin - cost - fulfillmentFee + price * Number.EPSILON);
      const salesProfit = roundCurrency(sold * (unitProfit ?? 0));
      const netPnl = roundCurrency(salesProfit + liquidationPnl - holdingCost - posting);
      if (!Number.isFinite(netPnl) || !Number.isFinite(price)) return unavailable("金额超出计算范围，请核对输入。");
      return {
        dailySales, discount, reason: "",
        result: {
          dailySales, discount, price, sold, remaining, days, unitProfit, salesProfit,
          liquidationNetRecovery, liquidationPnl, holdingCost, offSiteFee: posting,
          netPnl, loss: Math.max(0, -netPnl),
        },
      };
    });
  });

  let best: ClearanceDetail | null = null;
  let bestOnTime: ClearanceDetail | null = null;
  for (const { result } of rows.flat()) {
    if (!result) continue;
    if (!best || result.netPnl > best.netPnl) best = result;
    if (!result.remaining && (!bestOnTime || result.netPnl > bestOnTime.netPnl)) bestOnTime = result;
  }
  // Loss is max(0, -netPnl). Break ties at zero loss by higher profit.
  return {
    rows, best, bestOnTime, requiredDailySales, fulfillmentFee, automatic,
    breakEvenPrice: Number.isFinite(breakEven) ? breakEven : null,
  };
}

export function buildClearanceCsv(rows: ClearanceCell[][]): string {
  const header = "日销,折扣,折后售价,售出件数,剩余库存,售出净利,批清损益,持有费,站外发帖,净损益,亏损额,批清净回款,实际清完天数,说明";
  const lines = rows.flat().map(({ dailySales, discount, result, reason }) => {
    const values = result ? [
      result.price.toFixed(2), result.sold, result.remaining, result.salesProfit.toFixed(2),
      result.liquidationPnl.toFixed(2), result.holdingCost.toFixed(2), result.offSiteFee.toFixed(2),
      result.netPnl.toFixed(2), result.loss.toFixed(2), result.liquidationNetRecovery.toFixed(2), result.days,
    ] : Array(11).fill("");
    return [Number.isFinite(dailySales) ? dailySales : "", Number.isFinite(discount) ? discount : "",
      ...values, reason].join(",");
  });
  return [header, ...lines].join("\r\n");
}
