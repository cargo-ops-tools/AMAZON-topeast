export type InventorySizeTier = "standard" | "oversize";
export type InventoryStorageSeason = "offPeak" | "peak";
export type DecisionAction = "continue" | "promote" | "remove" | "liquidate" | "review";

export interface InventoryInput {
  sku: string;
  asin: string;
  productName: string;
  currentInventory: number;
  packageLengthCm: number;
  packageWidthCm: number;
  packageHeightCm: number;
  actualWeightKg: number;
  averageDailySales: number | null;
  inboundDate: string;
  currentDate: string;
  dangerousGoods: boolean;
  specialHandling?: boolean;
  utilizationEligible: boolean;
  utilizationWeeks: number;
  storageSeason: InventoryStorageSeason;
  customAgedRate: number | null;
  agedSurchargeEarlyTierExempt: boolean;
  removalQuantity: number;
  removalMode?: "return" | "dispose";
  removalRecoveryPerUnit?: number | null;
  customRemovalFee: number | null | undefined; // null = automatic, undefined = manual field left empty
  liquidationQuantity: number;
  averageSellingPrice: number;
  unitCost: number;
  firstMileCostPerUnit: number | null;
  recoveryRate: number;
  forecastMonths: number;
}

export interface StorageRateResult {
  baseRate: number;
  utilizationRate: number;
  totalRate: number;
  season: "offPeak" | "peak";
}

export interface AgedRateResult {
  ageBand: string;
  volumeRate: number;
  minimumPerUnit: number;
}

export interface PackageClassification {
  valid: boolean;
  dimensionsValid: boolean;
  weightValid: boolean;
  sortedDimensionsCm: [number, number, number];
  sortedDimensionsIn: [number, number, number];
  unitVolumeCuFt: number;
  actualWeightKg: number;
  actualWeightLb: number;
  dimensionalWeightLb: number;
  decisionWeightLb: number;
  rawShippingWeightLb: number;
  shippingWeightLb: number;
  lengthPlusGirthIn: number;
  sizeTier: InventorySizeTier;
  sizeTierName: string;
  weightBasis: "pending" | "actual" | "dimensional" | "actual-only";
  outOfRange: boolean;
}

export interface ForecastRow {
  month: string;
  storageSeason: InventoryStorageSeason;
  ageKnown: boolean;
  openingInventory: number;
  closingInventory: number;
  averageInventory: number;
  ageDays: number;
  storageFee: number;
  agedFee: number;
  totalFee: number;
}

interface ExitComparison {
  holdingAfterRemoval: number | null;
  holdingAfterLiquidation: number | null;
  removalHoldingSavings: number | null;
  liquidationHoldingSavings: number | null;
  removalNetSavings: number | null;
  removalCashImpact: number | null;
  liquidationCashImpact: number | null;
  removalBreakEvenRecoveryPerUnit: number | null;
}

export interface InventoryResult extends ExitComparison {
  packageClassification: PackageClassification;
  inventoryAgeReady: boolean;
  agedCalculationReady: boolean;
  inventoryAgeDays: number;
  daysOfSupply: number;
  totalVolume: number;
  storageRates: StorageRateResult;
  monthlyBaseStorageFee: number;
  monthlyUtilizationSurcharge: number;
  monthlyStorageFee: number;
  agedRates: AgedRateResult;
  agedInventoryQuantity: number;
  agedVolumeFee: number;
  agedMinimumFee: number;
  agedInventoryFee: number;
  exitFeeTier: InventorySizeTier;
  removalQuantity: number;
  removalFeeReady: boolean;
  removalRecoveryPerUnit: number | null;
  removalFeePerUnit: number;
  removalTotalFee: number;
  liquidationQuantity: number;
  liquidationRecoveryReady: boolean;
  liquidationConfigured: boolean;
  liquidationProcessingFeePerUnit: number;
  liquidationProductCost: number;
  liquidationFirstMileCost: number;
  liquidationGrossRecovery: number;
  liquidationReferralFee: number;
  liquidationProcessingFee: number;
  liquidationAmazonFees: number;
  liquidationNetRecoveryPerUnit: number;
  liquidationNetRecovery: number;
  liquidationPnlPerUnit: number;
  liquidationPnl: number;
  liquidationLoss: number;
  remainingInventoryValue: number;
  forecast: ForecastRow[];
  forecastMonths: number;
  forecastPending: string;
  projectedHoldingCostReady: boolean;
  projectedHoldingCost: number;
  decision: DecisionAction;
  decisionTitle: string;
  decisionReason: string;
  warnings: string[];
}

const MS_PER_DAY = 86_400_000;
const CM3_PER_CUBIC_FOOT = 28_316.846592;
const CM_PER_INCH = 2.54;
const LB_PER_KG = 2.20462262;

interface SizeTierRule {
  name: string;
  weightCapLb: number;
  maxLengthIn: number;
  maxWidthIn: number;
  maxHeightIn: number;
  maxLengthPlusGirthIn: number;
  category: InventorySizeTier;
}

const SIZE_TIER_RULES: readonly SizeTierRule[] = [
  { name: "Small standard-size", weightCapLb: 1, maxLengthIn: 15, maxWidthIn: 12, maxHeightIn: 0.75, maxLengthPlusGirthIn: Number.POSITIVE_INFINITY, category: "standard" },
  { name: "Large standard-size", weightCapLb: 20, maxLengthIn: 18, maxWidthIn: 14, maxHeightIn: 8, maxLengthPlusGirthIn: Number.POSITIVE_INFINITY, category: "standard" },
  { name: "Small bulky", weightCapLb: 50, maxLengthIn: 37, maxWidthIn: 28, maxHeightIn: 20, maxLengthPlusGirthIn: 130, category: "oversize" },
  { name: "Large bulky", weightCapLb: 50, maxLengthIn: 59, maxWidthIn: 33, maxHeightIn: 33, maxLengthPlusGirthIn: 130, category: "oversize" },
  { name: "Extra-large 0 to 50 lb", weightCapLb: 50, maxLengthIn: Number.POSITIVE_INFINITY, maxWidthIn: Number.POSITIVE_INFINITY, maxHeightIn: Number.POSITIVE_INFINITY, maxLengthPlusGirthIn: 1650, category: "oversize" },
  { name: "Extra-large 50+ to 70 lb", weightCapLb: 70, maxLengthIn: Number.POSITIVE_INFINITY, maxWidthIn: Number.POSITIVE_INFINITY, maxHeightIn: Number.POSITIVE_INFINITY, maxLengthPlusGirthIn: 1650, category: "oversize" },
  { name: "Extra-large 70+ to 150 lb", weightCapLb: 150, maxLengthIn: Number.POSITIVE_INFINITY, maxWidthIn: Number.POSITIVE_INFINITY, maxHeightIn: Number.POSITIVE_INFINITY, maxLengthPlusGirthIn: 1650, category: "oversize" },
  { name: "Extra-large 150+ lb", weightCapLb: 1500, maxLengthIn: Number.POSITIVE_INFINITY, maxWidthIn: Number.POSITIVE_INFINITY, maxHeightIn: Number.POSITIVE_INFINITY, maxLengthPlusGirthIn: 1650, category: "oversize" },
];

function ceilSafe(value: number): number {
  return Math.ceil(Math.round(value * 1e9) / 1e9);
}

export function classifyInventoryPackage(
  packageLengthCm: number,
  packageWidthCm: number,
  packageHeightCm: number,
  actualWeightKg: number,
): PackageClassification {
  const sortedDimensionsCm = [packageLengthCm, packageWidthCm, packageHeightCm]
    .map((value) => Math.max(0, Number.isFinite(value) ? value : 0))
    .sort((left, right) => right - left) as [number, number, number];
  const sortedDimensionsIn = sortedDimensionsCm.map((value) => value / CM_PER_INCH) as [number, number, number];
  const [lengthIn, widthIn, heightIn] = sortedDimensionsIn;
  const dimensionsValid = sortedDimensionsCm.every((value) => value > 0);
  const normalizedWeightKg = Math.max(0, Number.isFinite(actualWeightKg) ? actualWeightKg : 0);
  const weightValid = normalizedWeightKg > 0;
  const valid = dimensionsValid && weightValid;
  const unitVolumeCuFt = dimensionsValid
    ? sortedDimensionsCm.reduce((product, value) => product * value, 1) / CM3_PER_CUBIC_FOOT
    : 0;
  const actualWeightLb = normalizedWeightKg * LB_PER_KG;
  const rawDimensionalWeightLb = dimensionsValid ? (lengthIn * widthIn * heightIn) / 139 : 0;
  const largeStandardCandidate = valid
    && Math.max(actualWeightLb, rawDimensionalWeightLb) <= 20
    && lengthIn <= 18
    && widthIn <= 14
    && heightIn <= 8;
  const dimensionalWeightLb = dimensionsValid
    ? largeStandardCandidate
      ? rawDimensionalWeightLb
      : (lengthIn * Math.max(widthIn, 2) * Math.max(heightIn, 2)) / 139
    : 0;
  const decisionWeightLb = valid ? Math.max(actualWeightLb, dimensionalWeightLb) : 0;
  const lengthPlusGirthIn = dimensionsValid ? lengthIn + 2 * (widthIn + heightIn) : 0;

  if (!valid) {
    return {
      valid,
      dimensionsValid,
      weightValid,
      sortedDimensionsCm,
      sortedDimensionsIn,
      unitVolumeCuFt,
      actualWeightKg: normalizedWeightKg,
      actualWeightLb,
      dimensionalWeightLb,
      decisionWeightLb,
      rawShippingWeightLb: 0,
      shippingWeightLb: 0,
      lengthPlusGirthIn,
      sizeTier: "standard",
      sizeTierName: "待计算",
      weightBasis: "pending",
      outOfRange: false,
    };
  }

  const matchedRule = SIZE_TIER_RULES.find((rule) => (
    decisionWeightLb <= rule.weightCapLb
    && lengthIn <= rule.maxLengthIn
    && widthIn <= rule.maxWidthIn
    && heightIn <= rule.maxHeightIn
    && lengthPlusGirthIn <= rule.maxLengthPlusGirthIn
  ));
  const rule = matchedRule ?? SIZE_TIER_RULES[SIZE_TIER_RULES.length - 1];
  const usesActualOnly = rule.name === "Small standard-size" || rule.name === "Extra-large 150+ lb";
  const rawShippingWeightLb = usesActualOnly ? actualWeightLb : decisionWeightLb;
  const shippingWeightLb = rule.category === "standard" && rawShippingWeightLb < 1
    ? ceilSafe(rawShippingWeightLb * 10) / 10
    : ceilSafe(rawShippingWeightLb);
  const weightBasis: PackageClassification["weightBasis"] = usesActualOnly
    ? "actual-only"
    : dimensionalWeightLb > actualWeightLb
      ? "dimensional"
      : "actual";

  return {
    valid,
    dimensionsValid,
    weightValid,
    sortedDimensionsCm,
    sortedDimensionsIn,
    unitVolumeCuFt,
    actualWeightKg: normalizedWeightKg,
    actualWeightLb,
    dimensionalWeightLb,
    decisionWeightLb,
    rawShippingWeightLb,
    shippingWeightLb,
    lengthPlusGirthIn,
    sizeTier: rule.category,
    sizeTierName: rule.name,
    weightBasis,
    outOfRange: matchedRule === undefined,
  };
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export function calculateInventoryAge(inboundDate: string, currentDate: string): number {
  const inbound = parseDate(inboundDate);
  const current = parseDate(currentDate);
  if (!inbound || !current || current < inbound) return 0;
  return Math.floor((current.getTime() - inbound.getTime()) / MS_PER_DAY);
}

export function getStorageSeasonFromDate(currentDate: string): InventoryStorageSeason {
  const date = parseDate(currentDate) ?? new Date();
  return date.getUTCMonth() + 1 >= 10 ? "peak" : "offPeak";
}

export function getStorageRates(
  currentDate: string,
  sizeTier: InventorySizeTier,
  dangerousGoods: boolean,
  utilizationEligible: boolean,
  utilizationWeeks: number,
  inventoryAgeDays: number,
  selectedSeason: InventoryStorageSeason | null = null,
): StorageRateResult {
  const season = selectedSeason ?? getStorageSeasonFromDate(currentDate);
  const baseRates = dangerousGoods
    ? season === "peak" ? { standard: 3.63, oversize: 2.43 } : { standard: 0.99, oversize: 0.78 }
    : season === "peak" ? { standard: 2.40, oversize: 1.40 } : { standard: 0.78, oversize: 0.56 };
  const baseRate = baseRates[sizeTier];

  let utilizationRate = 0;
  if (!dangerousGoods && utilizationEligible && inventoryAgeDays > 30) {
    if (utilizationWeeks >= 52) utilizationRate = sizeTier === "standard" ? 1.88 : 1.26;
    else if (utilizationWeeks >= 44) utilizationRate = sizeTier === "standard" ? 1.58 : 0.76;
    else if (utilizationWeeks >= 36) utilizationRate = sizeTier === "standard" ? 1.16 : 0.63;
    else if (utilizationWeeks >= 28) utilizationRate = sizeTier === "standard" ? 0.76 : 0.46;
    else if (utilizationWeeks >= 22) utilizationRate = sizeTier === "standard" ? 0.44 : 0.23;
  }

  return { baseRate, utilizationRate, totalRate: baseRate + utilizationRate, season };
}

export function getAgedInventoryRate(
  ageDays: number,
  customRate: number | null = null,
  earlyTierExempt = false,
): AgedRateResult {
  let officialRate: AgedRateResult;
  if (ageDays < 181) officialRate = { ageBand: "0–180 天", volumeRate: 0, minimumPerUnit: 0 };
  else if (ageDays <= 210) officialRate = { ageBand: "181–210 天", volumeRate: 0.50, minimumPerUnit: 0 };
  else if (ageDays <= 240) officialRate = { ageBand: "211–240 天", volumeRate: 1.00, minimumPerUnit: 0 };
  else if (ageDays <= 270) officialRate = { ageBand: "241–270 天", volumeRate: 1.50, minimumPerUnit: 0 };
  else if (ageDays <= 300) officialRate = { ageBand: "271–300 天", volumeRate: 5.45, minimumPerUnit: 0 };
  else if (ageDays <= 330) officialRate = { ageBand: "301–330 天", volumeRate: 5.70, minimumPerUnit: 0 };
  else if (ageDays <= 365) officialRate = { ageBand: "331–365 天", volumeRate: 5.90, minimumPerUnit: 0 };
  else if (ageDays <= 455) officialRate = { ageBand: "366–455 天", volumeRate: 6.90, minimumPerUnit: 0.30 };
  else officialRate = { ageBand: "456 天以上", volumeRate: 7.90, minimumPerUnit: 0.35 };

  if (earlyTierExempt && ageDays >= 181 && ageDays <= 270) {
    return { ageBand: `${officialRate.ageBand}（豁免类目）`, volumeRate: 0, minimumPerUnit: 0 };
  }
  if (customRate !== null) {
    return {
      ageBand: `${officialRate.ageBand} · 手动体积费率`,
      volumeRate: Math.max(0, customRate),
      minimumPerUnit: officialRate.minimumPerUnit,
    };
  }
  return officialRate;
}

export function calculateRemovalFeePerUnit(sizeTier: InventorySizeTier, unitWeightLb: number): number {
  if (!Number.isFinite(unitWeightLb) || unitWeightLb <= 0) return 0;
  const weight = unitWeightLb;
  if (sizeTier === "standard") {
    if (weight <= 0.5) return 0.84;
    if (weight <= 1) return 1.53;
    if (weight <= 2) return 2.27;
    return 2.89 + Math.ceil(weight - 2 - Number.EPSILON) * 1.06;
  }
  if (weight <= 1) return 3.12;
  if (weight <= 2) return 4.30;
  if (weight <= 4) return 6.36;
  if (weight <= 10) return 10.04;
  return 14.32 + Math.ceil(weight - 10 - Number.EPSILON) * 1.06;
}

export function calculateLiquidationProcessingFee(sizeTier: InventorySizeTier, unitWeightLb: number): number {
  if (!Number.isFinite(unitWeightLb) || unitWeightLb <= 0) return 0;
  const weight = unitWeightLb;
  if (sizeTier === "standard") {
    if (weight <= 0.5) return 0.25;
    if (weight <= 1) return 0.30;
    if (weight <= 2) return 0.35;
    return 0.40 + Math.ceil(weight - 2 - Number.EPSILON) * 0.20;
  }
  if (weight <= 1) return 0.60;
  if (weight <= 2) return 0.70;
  if (weight <= 4) return 0.90;
  if (weight <= 10) return 1.45;
  return 1.90 + Math.ceil(weight - 10 - Number.EPSILON) * 0.20;
}

function shiftMonth(dateString: string, offset: number): string {
  const date = parseDate(dateString) ?? new Date();
  const shifted = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
  return shifted.toISOString().slice(0, 10);
}

export function forecastHoldingCosts(
  input: InventoryInput,
  currentAgeDays: number,
  inventoryAgeReady: boolean,
  sizeTier: InventorySizeTier,
  unitVolumeCuFt: number,
  openingQuantity: number,
  horizon: number | { days: number; remaining: number },
): ForecastRow[] {
  const rows: ForecastRow[] = [];
  const months = typeof horizon === "number" ? horizon : Math.ceil(horizon.days / 30);
  const clearance = typeof horizon === "number" ? null : horizon;
  let inventory = openingQuantity;
  const dailySales = Math.max(0, input.averageDailySales ?? 0);

  for (let index = 0; index < months && inventory > 0; index += 1) {
    // Only clearance has a day-level cutoff. The original plans bill full months.
    const days = clearance ? Math.min(30, clearance.days - index * 30) : 30;
    if (days <= 0) break;
    const openingInventory = inventory;
    // Keep the whole unsold units in storage through the final liquidation day.
    const closingInventory = clearance && index === months - 1
      ? clearance.remaining
      : Math.max(clearance?.remaining ?? 0, openingInventory - dailySales * days);
    const averageInventory = (openingInventory + closingInventory) / 2;
    const ageDays = currentAgeDays + index * 30 + 15;
    const monthDate = shiftMonth(input.currentDate, index);
    const selectedSeason = index === 0 ? input.storageSeason : null;
    const storageAgeDays = inventoryAgeReady ? ageDays : 0;
    const storageRates = getStorageRates(monthDate, sizeTier, input.dangerousGoods, input.utilizationEligible, input.utilizationWeeks, storageAgeDays, selectedSeason);
    const storageFee = averageInventory * unitVolumeCuFt * storageRates.totalRate * (days / 30);
    const agedRates = getAgedInventoryRate(ageDays, input.customAgedRate, input.agedSurchargeEarlyTierExempt);
    const agedVolumeFee = averageInventory * unitVolumeCuFt * agedRates.volumeRate;
    const agedFee = inventoryAgeReady && ageDays >= 181
      ? Math.max(agedVolumeFee, averageInventory * agedRates.minimumPerUnit) * (days / 30)
      : 0;
    rows.push({
      month: monthDate.slice(0, 7),
      storageSeason: storageRates.season,
      ageKnown: inventoryAgeReady,
      openingInventory,
      closingInventory,
      averageInventory,
      ageDays,
      storageFee,
      agedFee,
      totalFee: storageFee + agedFee,
    });
    inventory = closingInventory;
  }
  return rows;
}

export function totalHoldingCost(rows: ForecastRow[]): number {
  return rows.reduce((sum, row) => sum + row.totalFee, 0);
}

// Each alternative starts today with a different opening quantity. Removing the
// last units can avoid entire high-age months, even at the same daily sales.
function compareExitPlans(
  forecastFor: (quantity: number) => ForecastRow[],
  baseline: number | null,
  inventory: number,
  removal: { quantity: number; fee: number | null; recovery: number | null },
  liquidation: { quantity: number; net: number | null },
): ExitComparison {
  const after = (quantity: number) => baseline === null || quantity === 0
    ? null : totalHoldingCost(forecastFor(inventory - quantity));
  const holdingAfterRemoval = after(removal.quantity);
  const holdingAfterLiquidation = removal.quantity === liquidation.quantity
    ? holdingAfterRemoval : after(liquidation.quantity);
  const saved = (remaining: number | null) => baseline === null || remaining === null
    ? null : roundCurrency(baseline - remaining);
  const removalHoldingSavings = saved(holdingAfterRemoval);
  const liquidationHoldingSavings = saved(holdingAfterLiquidation);
  const removalNetSavings = removalHoldingSavings === null || removal.fee === null
    ? null : roundCurrency(removalHoldingSavings - removal.quantity * removal.fee);
  const removalCashImpact = removalNetSavings === null || removal.recovery === null
    ? null : roundCurrency(removalNetSavings + removal.quantity * removal.recovery);
  const liquidationCashImpact = liquidationHoldingSavings === null || liquidation.net === null
    ? null : roundCurrency(liquidationHoldingSavings + liquidation.quantity * liquidation.net);
  // On the same quantity, both plans avoid identical FBA holding charges.
  const removalBreakEvenRecoveryPerUnit = removal.fee !== null && liquidation.net !== null && removal.quantity > 0
    ? roundCurrency(removal.fee + liquidation.net) : null;
  return {
    holdingAfterRemoval, holdingAfterLiquidation, removalHoldingSavings, liquidationHoldingSavings,
    removalNetSavings, removalCashImpact, liquidationCashImpact, removalBreakEvenRecoveryPerUnit,
  };
}

function chooseDecision(
  comparison: ExitComparison,
  context: {
    forecastPending: string;
    inventoryAgeReady: boolean;
    inventoryAgeDays: number;
    daysOfSupply: number;
    currentInventory: number;
    removalQuantity: number;
    liquidationQuantity: number;
    disposal: boolean;
  },
) {
  const { forecastPending, inventoryAgeReady, inventoryAgeDays, daysOfSupply, currentInventory,
    removalQuantity, liquidationQuantity, disposal } = context;
  const { removalNetSavings, removalCashImpact, liquidationCashImpact, removalBreakEvenRecoveryPerUnit } = comparison;
  const advise = (decision: DecisionAction, decisionTitle: string, decisionReason: string) =>
    ({ decision, decisionTitle, decisionReason });
  const usd = (v: number) => `$${Math.abs(v).toFixed(2)}`;
  const action = disposal ? "弃置" : "移除";
  if (currentInventory === 0) return advise("review", "请填写当前库存", "有可处理库存后再比较方案。");
  if (forecastPending) {
    return advise("review", inventoryAgeReady ? "补齐持有成本参数" : "补齐入仓日期后评估", forecastPending);
  }
  if (daysOfSupply <= 90 && inventoryAgeDays < 181) {
    return advise("continue", "继续销售", `预计 ${Math.ceil(daysOfSupply)} 天可售完，当前库龄不足 181 天。退出前需核对可能放弃的销售回款。`);
  }
  if (removalNetSavings !== null && liquidationCashImpact !== null) {
    if (removalQuantity !== liquidationQuantity) {
      return advise("review", "请统一方案数量", `移除 ${removalQuantity} 件、批清 ${liquidationQuantity} 件，已分别重算剩余库存费用。比较两种处理方式时，请使用相同件数。`);
    }
    if (removalCashImpact === null && removalBreakEvenRecoveryPerUnit !== null) {
      const threshold = removalBreakEvenRecoveryPerUnit;
      return advise("review", "核对退回后的净回款",
        `同样处理 ${removalQuantity} 件，退回后每件净回款${threshold < 0 ? "高于 −" : "高于 "}${usd(threshold)} 时，移除比批清更划算。此处净回款已扣后续费用，尚未扣亚马逊移除费。`);
    }
  }
  const removalImpact = removalCashImpact ?? removalNetSavings;
  if (removalImpact !== null && removalImpact === liquidationCashImpact) {
    return advise("review", "两种退出方案收支相同", "同量移除与批清的预计现金变化相同，请再核对继续销售的回款和处理时效。");
  }
  if (liquidationCashImpact !== null && liquidationCashImpact > 0
    && (removalImpact === null || liquidationCashImpact > removalImpact)) {
    return advise("liquidate", "优先评估批量清货",
      `批清 ${liquidationQuantity} 件，省下的持有费加净回款共 ${usd(liquidationCashImpact)}。若继续销售的预计净回款更高，建议保留库存。`);
  }
  if (removalImpact !== null && removalImpact > 0) {
    const basis = removalCashImpact === null || disposal ? "节省的持有费扣除平台费用后净省" : "计入退回净回款后预计现金改善";
    return advise("remove", `优先评估${action}`, `${action} ${removalQuantity} 件，${basis} ${usd(removalImpact)}。尚未扣除放弃销售的回款。`);
  }
  if (removalNetSavings === null && liquidationCashImpact === null && (removalQuantity || liquidationQuantity)) {
    return advise("review", "暂无可比方案", "请核对移除费、批清资格和回收参数。资料不全的方案不参与比较。");
  }
  return advise("promote", "降价促销并观察", removalImpact !== null
    ? `${action} ${removalQuantity} 件${removalImpact === 0 ? "仅能抵平费用" : `仍需多支出 ${usd(removalImpact)}`}${removalCashImpact === null ? "（未计退回后回款）" : ""}。可调整数量后复核。`
    : liquidationCashImpact !== null ? "本期节省的持有费与批清净回款合计未带来现金改善。"
      : "库存周转偏慢，可填写移除数量或清货数量，比较不同处理方案。");
}

export function calculateInventoryCosts(input: InventoryInput): InventoryResult {
  const currentInventory = Math.max(0, Math.floor(input.currentInventory));
  const packageClassification = classifyInventoryPackage(
    input.packageLengthCm,
    input.packageWidthCm,
    input.packageHeightCm,
    input.actualWeightKg,
  );
  const unitVolume = packageClassification.unitVolumeCuFt;
  const sizeTier = packageClassification.sizeTier;
  const shippingWeightLb = packageClassification.shippingWeightLb;
  const parsedInboundDate = parseDate(input.inboundDate);
  const parsedCurrentDate = parseDate(input.currentDate);
  const inventoryDatesReversed = parsedInboundDate !== null
    && parsedCurrentDate !== null
    && parsedCurrentDate < parsedInboundDate;
  const inventoryAgeReady = parsedInboundDate !== null
    && parsedCurrentDate !== null
    && !inventoryDatesReversed;
  const agedCalculationReady = inventoryAgeReady;
  const inventoryAgeDays = calculateInventoryAge(input.inboundDate, input.currentDate);
  const dailySales = input.averageDailySales;
  const salesReady = dailySales !== null && Number.isFinite(dailySales) && dailySales >= 0;
  const daysOfSupply = dailySales !== null && dailySales > 0 ? currentInventory / dailySales : Number.POSITIVE_INFINITY;
  const totalVolume = currentInventory * unitVolume;
  const storageRates = getStorageRates(input.currentDate, sizeTier, input.dangerousGoods, input.utilizationEligible, input.utilizationWeeks, inventoryAgeDays, input.storageSeason);
  const monthlyBaseStorageFee = totalVolume * storageRates.baseRate;
  const monthlyUtilizationSurcharge = inventoryAgeDays > 30 ? totalVolume * storageRates.utilizationRate : 0;
  const monthlyStorageFee = monthlyBaseStorageFee + monthlyUtilizationSurcharge;

  const agedRates = getAgedInventoryRate(inventoryAgeDays, input.customAgedRate, input.agedSurchargeEarlyTierExempt);
  const agedInventoryQuantity = agedCalculationReady && inventoryAgeDays >= 181
    ? currentInventory
    : 0;
  const agedVolumeFee = agedInventoryQuantity * unitVolume * agedRates.volumeRate;
  const agedMinimumFee = agedInventoryQuantity * agedRates.minimumPerUnit;
  const agedInventoryFee = Math.max(agedVolumeFee, agedMinimumFee);

  // Special handling changes the exit rate card, never the storage size tier.
  const exitFeeTier = input.dangerousGoods || input.specialHandling ? "oversize" : sizeTier;
  const removalFeeReady = input.customRemovalFee === null
    ? packageClassification.valid : input.customRemovalFee !== undefined && Number.isFinite(input.customRemovalFee) && input.customRemovalFee >= 0;
  const removalFeePerUnit = removalFeeReady
    ? roundCurrency(input.customRemovalFee ?? calculateRemovalFeePerUnit(exitFeeTier, shippingWeightLb)) : 0;
  const removalQuantity = Math.min(currentInventory, Math.max(0, Math.floor(input.removalQuantity)));
  const removalTotalFee = roundCurrency(removalQuantity * removalFeePerUnit);
  const disposal = input.removalMode === "dispose";
  const removalRecoveryPerUnit = disposal ? 0 : input.removalRecoveryPerUnit != null && Number.isFinite(input.removalRecoveryPerUnit)
    ? roundCurrency(input.removalRecoveryPerUnit) : null;

  const liquidationQuantity = input.dangerousGoods ? 0 : Math.min(currentInventory, Math.max(0, Math.floor(input.liquidationQuantity)));
  const liquidationProcessingFeePerUnit = calculateLiquidationProcessingFee(exitFeeTier, shippingWeightLb);
  const averageSellingPrice = Math.max(0, input.averageSellingPrice);
  const recoveryRate = Math.min(1, Math.max(0, input.recoveryRate));
  const liquidationRecoveryReady = liquidationQuantity > 0
    && averageSellingPrice > 0
    && recoveryRate > 0
    && packageClassification.valid;
  const liquidationConfigured = liquidationRecoveryReady
    && input.unitCost > 0
    && unitVolume > 0
    && input.firstMileCostPerUnit !== null;
  const liquidationProductCost = liquidationQuantity * Math.max(0, input.unitCost);
  const liquidationFirstMileCost = liquidationQuantity * Math.max(0, input.firstMileCostPerUnit ?? 0);
  const liquidationGrossRecoveryPerUnit = roundCurrency(averageSellingPrice * recoveryRate);
  const liquidationReferralFeePerUnit = roundCurrency(liquidationGrossRecoveryPerUnit * 0.15);
  const liquidationNetRecoveryPerUnit = roundCurrency(
    liquidationGrossRecoveryPerUnit - liquidationReferralFeePerUnit - liquidationProcessingFeePerUnit,
  );
  const liquidationGrossRecovery = liquidationQuantity * liquidationGrossRecoveryPerUnit;
  const liquidationReferralFee = liquidationQuantity * liquidationReferralFeePerUnit;
  const liquidationProcessingFee = liquidationQuantity * liquidationProcessingFeePerUnit;
  const liquidationAmazonFees = liquidationReferralFee + liquidationProcessingFee;
  const liquidationNetRecovery = liquidationQuantity * liquidationNetRecoveryPerUnit;
  const liquidationPnl = liquidationConfigured
    ? liquidationNetRecovery - liquidationProductCost - liquidationFirstMileCost
    : 0;
  const liquidationPnlPerUnit = liquidationConfigured && liquidationQuantity > 0
    ? liquidationPnl / liquidationQuantity
    : 0;
  const liquidationLoss = liquidationConfigured ? Math.max(0, -liquidationPnl) : 0;
  const remainingInventoryValue = currentInventory * Math.max(0, input.unitCost);
  const forecastMonths = Number.isFinite(input.forecastMonths) ? Math.max(0, Math.min(24, Math.floor(input.forecastMonths))) : 0;
  const forecastPending = currentInventory === 0 ? "请填写当前库存。"
    : !inventoryAgeReady ? "请填写有效的入仓日期和当前日期，当前日期不能早于入仓日期。"
    : !packageClassification.valid ? "请补齐包装尺寸和重量，再比较持有费。"
    : !salesReady ? "请填写平均日销，无销量请填 0。"
    : !forecastMonths ? "请填写 1–24 个月的推演周期。" : "";
  const projectedHoldingCostReady = !forecastPending;
  const forecastFor = (quantity: number) => forecastHoldingCosts(
    input, inventoryAgeDays, inventoryAgeReady, sizeTier, unitVolume, quantity, forecastMonths,
  );
  const forecast = salesReady && packageClassification.valid && parsedCurrentDate ? forecastFor(currentInventory) : [];
  const projectedHoldingCost = totalHoldingCost(forecast);
  const comparison = compareExitPlans(forecastFor, projectedHoldingCostReady ? projectedHoldingCost : null, currentInventory,
    { quantity: removalQuantity, fee: removalFeeReady ? removalFeePerUnit : null, recovery: removalRecoveryPerUnit },
    { quantity: liquidationQuantity, net: liquidationRecoveryReady ? liquidationNetRecoveryPerUnit : null });
  const decision = chooseDecision(comparison, {
    forecastPending, inventoryAgeReady, inventoryAgeDays, daysOfSupply, currentInventory,
    removalQuantity, liquidationQuantity, disposal,
  });
  const warnings: string[] = [];
  if (input.forecastMonths > 24) warnings.push("推演周期已限制在 24 个月。");
  const closing = forecast[forecast.length - 1]?.closingInventory;
  if (projectedHoldingCostReady && closing > 0) warnings.push(`第 ${forecastMonths} 个月末预计仍有 ${Math.ceil(closing)} 件，持有费及节省额均不含此后的费用。`);
  if (input.dangerousGoods) warnings.push("危险品按特殊处理档估算移除费，不可参与 FBA 批量清货。退回前请核对可运输资格。");
  if (input.specialHandling && !input.dangerousGoods) warnings.push("已按特殊处理档估算移除及批清处理费，仓储尺寸档不变。");
  if (inventoryDatesReversed) warnings.push("当前日期早于入仓日期，请检查日期；库龄与老化库存费暂不计算。");
  if (currentInventory > 0 && !inventoryAgeReady && !inventoryDatesReversed) warnings.push("入仓日期未填写，老化库存费与库龄推演暂不计算。");
  if (input.removalQuantity > currentInventory) warnings.push("移除数量超过当前库存，计算已按当前库存截断。");
  if (!input.dangerousGoods && input.liquidationQuantity > currentInventory) warnings.push("清货数量超过当前库存，计算已按当前库存截断。");
  if (liquidationQuantity > 0 && averageSellingPrice <= 0) warnings.push("已填写清货数量，但 ASP 未填写，无法按售价测算毛回收。");
  if (liquidationQuantity > 0 && recoveryRate <= 0) warnings.push("清货回收率为 0；可使用 5%、7.5% 或 10% 情景进行测算。");
  if ((removalQuantity > 0 || liquidationQuantity > 0) && !packageClassification.valid) warnings.push("包装长、宽、高或实际重量未补齐，无法自动判定 Size Tier 与 Shipping Weight。");
  if (liquidationQuantity > 0 && input.unitCost <= 0) warnings.push("采购成本未填写，批清 P&L 暂不生成。");
  if (liquidationQuantity > 0 && input.firstMileCostPerUnit === null) warnings.push("头程成本未填写；如确认无头程成本，请明确输入 0。");
  if (packageClassification.outOfRange) warnings.push("包装或重量超出内置 Size Tier 范围，当前按 Extra-large 150+ lb 估算，请以 Seller Central 为准。");
  if (!input.dangerousGoods && input.utilizationEligible) warnings.push("Storage Utilization Surcharge 仅对符合 Amazon 资格且库龄超过 30 天的库存适用。");
  warnings.push("实际费用以 Amazon 记录的平均每日库存、库龄分布、尺寸重量与下单时费率为准。");

  return {
    packageClassification,
    inventoryAgeReady,
    agedCalculationReady,
    inventoryAgeDays,
    daysOfSupply,
    totalVolume,
    storageRates,
    monthlyBaseStorageFee,
    monthlyUtilizationSurcharge,
    monthlyStorageFee,
    agedRates,
    agedInventoryQuantity,
    agedVolumeFee,
    agedMinimumFee,
    agedInventoryFee,
    exitFeeTier,
    removalQuantity,
    removalFeeReady,
    removalRecoveryPerUnit,
    removalFeePerUnit,
    removalTotalFee,
    liquidationQuantity,
    liquidationRecoveryReady,
    liquidationConfigured,
    liquidationProcessingFeePerUnit,
    liquidationProductCost,
    liquidationFirstMileCost,
    liquidationGrossRecovery,
    liquidationReferralFee,
    liquidationProcessingFee,
    liquidationAmazonFees,
    liquidationNetRecoveryPerUnit,
    liquidationNetRecovery,
    liquidationPnlPerUnit,
    liquidationPnl,
    liquidationLoss,
    remainingInventoryValue,
    forecast,
    forecastMonths,
    forecastPending,
    projectedHoldingCostReady,
    projectedHoldingCost,
    ...comparison,
    ...decision,
    warnings,
  };
}
