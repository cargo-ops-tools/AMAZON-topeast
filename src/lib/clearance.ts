import { calculateFulfillmentRate, FULFILLMENT_FEE_PERIOD_INFO, type FulfillmentFeePeriod } from "./fbaFulfillment";
import { DEFAULT_FBA_PROFIT_INPUT } from "./fbaProfit";
import {
  calculateInventoryCosts, getAgedInventoryRate, getStorageRates, roundCurrency,
  type InventoryInput, type InventoryResult,
} from "./inventory";

export interface ClearanceInput {
  listPrice: number | null;
  referralFeeRate: number | null;
  adRate: number | null;
  fulfillmentFee: number | null | undefined; // A blank field uses the rate card. Zero is a manual override.
  lowPriceFbaEligible?: boolean;
  offSiteFee: number | null;
  clearanceDays: number | null;
  dailySalesScenarios: (number | null)[];
  discountScenarios: (number | null)[];
}

interface HoldingPeriod {
  start: string;
  end: string;
  days: number;
  season: "peak" | "offPeak";
  storageRate: number;
  ageBand: string;
  storageFee: number;
  agedFee: number;
}

export interface ClearanceDetail {
  dailySales: number;
  discount: number;
  price: number;
  fulfillmentFee: number | null;
  breakEvenPrice: number | null;
  sold: number;
  remaining: number;
  days: number;
  unitProfit: number | null;
  salesProfit: number;
  liquidationNetRecovery: number;
  liquidationPnl: number;
  holdingPeriods: HoldingPeriod[];
  storageFee: number;
  agedFee: number;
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
    lowPriceFbaEligible: DEFAULT_FBA_PROFIT_INPUT.lowPriceFbaEligible,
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

function deliveryPeriod(currentDate: string) {
  return (Object.keys(FULFILLMENT_FEE_PERIOD_INFO) as FulfillmentFeePeriod[]).find(key => {
    const [start, end] = FULFILLMENT_FEE_PERIOD_INFO[key].effectiveRange.split("–");
    return currentDate >= start && currentDate <= end;
  });
}

function automaticDelivery(
  input: InventoryInput, base: InventoryResult, price: number, period: FulfillmentFeePeriod,
  lowPriceFbaEligible = DEFAULT_FBA_PROFIT_INPUT.lowPriceFbaEligible,
) {
  const profile = base.packageClassification;
  if (!profile.valid) return null;
  const rate = calculateFulfillmentRate({
    dimensionsIn: profile.sortedDimensionsIn,
    actualWeightLb: profile.actualWeightLb,
    priceUsd: price,
    productCategory: input.dangerousGoods ? "危险品" : "非服装",
    lowPriceFbaEligible,
    period,
  });
  const fuel = rate.baseFeeUsd * DEFAULT_FBA_PROFIT_INPUT.fuelSurchargeRate;
  const fee = roundCurrency(rate.baseFeeUsd + fuel + rate.handlingFeeUsd);
  return rate.errors.length || !Number.isFinite(fee) ? null : fee;
}

// All rows share the same calendar. Day zero is the current date, including its current age.
function holdingCalendar(input: InventoryInput, base: InventoryResult, deadline: number) {
  const { sizeTier, unitVolumeCuFt } = base.packageClassification;
  const date = new Date(`${input.currentDate}T00:00:00Z`);
  return Array.from({ length: deadline }, (_, index) => {
    const day = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() + 1);
    const age = base.inventoryAgeDays + index;
    const storage = getStorageRates(day, sizeTier, input.dangerousGoods, input.utilizationEligible,
      input.utilizationWeeks, age);
    const aged = getAgedInventoryRate(age, input.customAgedRate, input.agedSurchargeEarlyTierExempt);
    const agedPerUnit = age < 181 ? 0 : Math.max(aged.volumeRate * unitVolumeCuFt, aged.minimumPerUnit);
    return { day, storage, storagePerUnit: storage.totalRate * unitVolumeCuFt, agedPerUnit, ageBand: aged.ageBand };
  });
}

function clearanceHoldingCosts(
  calendar: ReturnType<typeof holdingCalendar>, inventory: number, dailySales: number, days: number, remaining: number,
) {
  const holdingPeriods: HoldingPeriod[] = [];
  let opening = inventory;
  let storageTotal = 0;
  let agedTotal = 0;
  for (let i = 0; i < days; i++) {
    const { day, storage, storagePerUnit, agedPerUnit, ageBand } = calendar[i];
    const duration = Math.min(1, days - i);
    // Fractional demand must not consume whole units reserved for the final liquidation.
    const closing = i + 1 >= days ? remaining : Math.max(remaining, inventory - dailySales * (i + 1));
    const unitMonths = (opening + closing) / 2 * duration / 30;
    const storageCharge = unitMonths * storagePerUnit;
    const agedCharge = unitMonths * agedPerUnit;
    storageTotal += storageCharge;
    agedTotal += agedCharge;
    opening = closing;

    // Group for display only. No rounding until each fee has been summed across the entire horizon.
    let period = holdingPeriods[holdingPeriods.length - 1];
    if (!period || day.endsWith("-01") || period.storageRate !== storage.totalRate || period.ageBand !== ageBand) {
      period = { start: day, end: day, days: 0, season: storage.season, storageRate: storage.totalRate,
        ageBand, storageFee: 0, agedFee: 0 };
      holdingPeriods.push(period);
    }
    period.end = day;
    period.days += duration;
    period.storageFee += storageCharge;
    period.agedFee += agedCharge;
  }
  const storageFee = roundCurrency(storageTotal);
  const agedFee = roundCurrency(agedTotal);
  return { holdingPeriods, storageFee, agedFee, holdingCost: roundCurrency(storageFee + agedFee) };
}

export function calculateClearance(
  input: InventoryInput, config: ClearanceInput, base = calculateInventoryCosts(input),
) {
  const { listPrice, referralFeeRate, adRate, clearanceDays, offSiteFee } = config;
  const { unitCost, firstMileCostPerUnit, averageSellingPrice, recoveryRate, dangerousGoods } = input;
  const { packageClassification: profile, inventoryAgeReady } = base;
  const inventory = Math.floor(input.currentInventory);
  const validInventory = Number.isSafeInteger(inventory) && inventory > 0;
  const deadline = clearanceDays !== null && Number.isInteger(clearanceDays) && clearanceDays >= 1 && clearanceDays <= 365
    ? clearanceDays : null;
  const requiredDailySales = validInventory && deadline ? inventory / deadline : null;
  const period = deliveryPeriod(input.currentDate);
  const calendar = deadline && inventoryAgeReady && profile.valid ? holdingCalendar(input, base, deadline) : [];
  const cost = nonNegative(unitCost) && unitCost > 0 && nonNegative(firstMileCostPerUnit)
    ? roundCurrency(unitCost + firstMileCostPerUnit) : null;
  const margin = validRate(referralFeeRate) && validRate(adRate) ? 1 - (referralFeeRate + adRate) : null;
  // Match the fee band to the transaction price *after* cent rounding, once per column.
  const columns = config.discountScenarios.map(discount => {
    const price = nonNegative(listPrice) && listPrice > 0 && validRate(discount) && discount > 0
      ? discountedPrice(listPrice, discount) : null;
    if (!nonNegative(price)) return { discount, price: null, fulfillmentFee: null, breakEvenPrice: null };
    const fee = config.fulfillmentFee ?? (period
      ? automaticDelivery(input, base, price, period, config.lowPriceFbaEligible) : null);
    const roundedFee = nonNegative(fee) ? roundCurrency(fee) : null;
    const fulfillmentFee = Number.isFinite(roundedFee) ? roundedFee : null;
    const breakEven = margin !== null && margin > Number.EPSILON && cost !== null && fulfillmentFee !== null
      ? roundCurrency((cost + fulfillmentFee) / margin) : null;
    return { discount, price, fulfillmentFee, breakEvenPrice: Number.isFinite(breakEven) ? breakEven : null };
  });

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
    if (cost === null) return unavailableRow("请填写正数采购成本和头程成本，无头程请填 0。");
    if (margin === null) return unavailableRow("佣金率与广告占比均须在 0%–100% 之间。");
    if (!nonNegative(offSiteFee)) return unavailableRow("请填写站外发帖金额，无费用请填 0。");

    const sold = Math.min(inventory, Math.floor(dailySales * deadline + 1e-9));
    const remaining = inventory - sold;
    const days = dailySales > 0 ? Math.min(deadline, inventory / dailySales) : deadline;
    if (remaining > 0 && dangerousGoods) return unavailableRow("危险品不能批清剩余库存，仅可测算按期售罄的组合。");
    if (remaining > 0 && (!nonNegative(averageSellingPrice) || !averageSellingPrice || !validRate(recoveryRate) || !recoveryRate)) {
      return unavailableRow("有剩余库存，须填写大于 0 的 ASP 和预计回收率。");
    }
    const holding = clearanceHoldingCosts(calendar, inventory, dailySales, days, remaining);
    // This per-unit amount already includes the separately rounded 15% fee
    // and the correct exit tier, even when the other panel's quantity is zero.
    const liquidationNetRecovery = remaining ? roundCurrency(remaining * base.liquidationNetRecoveryPerUnit) : 0;
    const liquidationPnl = remaining ? roundCurrency(liquidationNetRecovery - remaining * cost) : 0;
    const posting = roundCurrency(offSiteFee);

    return columns.map(({ discount, price, fulfillmentFee, breakEvenPrice }): ClearanceCell => {
      const unavailable = (reason: string) => ({ dailySales, discount, reason, result: null });
      if (!validRate(discount) || discount === 0) return unavailable("折扣须大于 0 且不超过 1，例如 0.8 表示八折。");
      if (price === null) return unavailable("金额超出计算范围，请核对输入。");
      if (sold > 0 && fulfillmentFee === null) return unavailable("请手动填写非负的 FBA 配送费，或核对包装和配送费率适用日期。");
      const unitProfit = fulfillmentFee === null ? null
        : roundCurrency(price * margin - cost - fulfillmentFee + price * Number.EPSILON);
      const salesProfit = roundCurrency(sold * (unitProfit ?? 0));
      const netPnl = roundCurrency(salesProfit + liquidationPnl - holding.holdingCost - posting);
      if (!Number.isFinite(netPnl)) return unavailable("金额超出计算范围，请核对输入。");
      return {
        dailySales, discount, reason: "",
        result: {
          dailySales, discount, price, fulfillmentFee, breakEvenPrice, sold, remaining, days, unitProfit, salesProfit,
          liquidationNetRecovery, liquidationPnl, ...holding, offSiteFee: posting,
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
  return { columns, rows, best, bestOnTime, requiredDailySales, period };
}

export function buildClearanceCsv(rows: ClearanceCell[][]): string {
  const header = "日销,折扣,折后售价,售出件数,剩余库存,售出净利,批清损益,持有费,站外发帖,净损益,亏损额,批清净回款,实际清完天数,说明,FBA配送费/件,单位保本折后价,仓储费,老化费";
  const lines = rows.flat().map(({ dailySales, discount, result, reason }) => {
    const values = result ? [
      result.price.toFixed(2), result.sold, result.remaining, result.salesProfit.toFixed(2),
      result.liquidationPnl.toFixed(2), result.holdingCost.toFixed(2), result.offSiteFee.toFixed(2),
      result.netPnl.toFixed(2), result.loss.toFixed(2), result.liquidationNetRecovery.toFixed(2), result.days,
    ] : Array(11).fill("");
    return [Number.isFinite(dailySales) ? dailySales : "", Number.isFinite(discount) ? discount : "",
      ...values, reason, result?.fulfillmentFee?.toFixed(2), result?.breakEvenPrice?.toFixed(2),
      result?.storageFee.toFixed(2), result?.agedFee.toFixed(2)].join(",");
  });
  return [header, ...lines].join("\r\n");
}
