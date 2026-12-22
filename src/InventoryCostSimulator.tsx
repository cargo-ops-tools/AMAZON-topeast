import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Clock3,
  CircleDollarSign,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Gauge,
  Info,
  PackageMinus,
  Printer,
  RotateCcw,
  Scale,
  Sparkles,
  TrendingDown,
  Warehouse,
  X,
} from "lucide-react";
import {
  calculateInventoryCosts,
  getStorageSeasonFromDate,
  roundCurrency,
  type InventoryInput,
  type InventoryResult,
} from "./lib/inventory";
import { numberInputValue } from "./lib/input";
import ClearanceConclusion, { ClearanceFeeFields } from "./ClearanceConclusion";
import { calculateClearance, createClearanceInput, type ClearanceInput } from "./lib/clearance";
import { dollars, outcome } from "./InventoryMoney";
import NumberInput from "./NumberInput";
import ToolSetupPanel, { RequiredBadge } from "./ToolSetupPanel";
import "./InventoryCostSimulator.css";

const OFFICIAL_STORAGE_RULE = "https://sellercentral.amazon.com/help/hub/reference/external/G3EDYEF6KUCFQTNM";
const OFFICIAL_AGED_INVENTORY_RULE = "https://sellercentral.amazon.com/help/hub/reference/external/GJQNPA23YWVA4SBD?locale=en-US";
const OFFICIAL_REMOVAL_RULE = "https://sellercentral.amazon.com/help/hub/reference/external/GZ5Q2VW5WF4JWRGC";
const OFFICIAL_LIQUIDATION_RULE = "https://sellercentral.amazon.com/help/hub/reference/external/GYVCG5Q3BEJ6MLMF";

function localDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateDaysAgoString(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createDefaultInput(): InventoryInput {
  const currentDate = localDateString();
  return {
    sku: "",
    asin: "",
    productName: "",
    currentInventory: 0,
    packageLengthCm: 0,
    packageWidthCm: 0,
    packageHeightCm: 0,
    actualWeightKg: 0,
    averageDailySales: null,
    inboundDate: "",
    currentDate,
    dangerousGoods: false,
    utilizationEligible: false,
    utilizationWeeks: 0,
    storageSeason: getStorageSeasonFromDate(currentDate),
    customAgedRate: null,
    agedSurchargeEarlyTierExempt: false,
    removalQuantity: 0,
    customRemovalFee: null,
    liquidationQuantity: 0,
    averageSellingPrice: 0,
    unitCost: 0,
    firstMileCostPerUnit: null,
    recoveryRate: 0.075,
    forecastMonths: 0,
  };
}

function createDemoInput(): InventoryInput {
  const currentDate = localDateString();
  return {
    sku: "DEMO-SKU",
    asin: "DEMO-ASIN",
    productName: "演示产品（不可用于决策）",
    currentInventory: 420,
    packageLengthCm: 35,
    packageWidthCm: 24.5,
    packageHeightCm: 7.5,
    actualWeightKg: 0.6,
    averageDailySales: 2.5,
    inboundDate: dateDaysAgoString(240),
    currentDate,
    dangerousGoods: false,
    utilizationEligible: false,
    utilizationWeeks: 18,
    storageSeason: getStorageSeasonFromDate(currentDate),
    customAgedRate: null,
    agedSurchargeEarlyTierExempt: false,
    removalQuantity: 210,
    customRemovalFee: null,
    liquidationQuantity: 210,
    averageSellingPrice: 20,
    unitCost: 8,
    firstMileCostPerUnit: 2.5,
    recoveryRate: 0.075,
    forecastMonths: 12,
  };
}

function numeric(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function integer(value: string): number {
  return Math.floor(numeric(value));
}

function money(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : "0.00";
}

function feeTierLabel(input: InventoryInput, result: InventoryResult): string {
  if (input.dangerousGoods || input.specialHandling) return "大件 / 特殊处理";
  if (!result.packageClassification.valid) return "待补齐包装参数";
  return result.exitFeeTier === "standard" ? "标准尺寸" : "大件 / 超大件";
}

function removalRateDetail(input: InventoryInput, result: InventoryResult): string {
  if (input.customRemovalFee !== null) return result.removalFeeReady ? "手动费率" : "请填写单件移除费";
  if (!result.packageClassification.valid) return "待补齐包装参数";
  const standard = result.exitFeeTier === "standard";
  const weight = result.packageClassification.shippingWeightLb;
  const excess = Math.ceil(weight - (standard ? 2 : 10));
  return excess > 0 ? `$${standard ? "2.89" : "14.32"} + ${excess} × $1.06` : `${weight} lb 对应费档`;
}

function number(value: number, digits = 2): string {
  return Number.isFinite(value) ? value.toFixed(digits) : "0.00";
}

function daysOfSupply(value: number): string {
  return Number.isFinite(value) ? `${Math.ceil(value)} 天` : "无销量";
}

function weightBasisLabel(profile: InventoryResult["packageClassification"]): string {
  if (!profile.valid) return "待补齐包装参数";
  if (profile.weightBasis === "dimensional") return "体积重较高，按体积重计费";
  if (profile.weightBasis === "actual-only") return "该 Size Tier 按实际重量计费";
  return "实际重量较高，按实重计费";
}

function storageSeasonLabel(season: InventoryResult["storageRates"]["season"]): string {
  return season === "peak" ? "旺季（10–12 月）" : "淡季（1–9 月）";
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    try {
      return document.execCommand("copy");
    } finally {
      textarea.remove();
    }
  }
}

type FieldNote = {
  group: string;
  label: string;
  meaning: string;
  formula: string;
  steps: string[];
  showMonths?: boolean;
};

function horizonHint(input: InventoryInput, result: InventoryResult) {
  const months = result.forecastMonths;
  const last = result.forecast.at(-1);
  if (!months) return "例如填 12，最多算 12 个月。若第 6 个月卖完，只算前 6 个月。";
  if (!result.projectedHoldingCostReady || !last) return `最多算 ${months} 个月，提前卖完就算到卖完当月。`;
  if (input.averageDailySales === 0) return `日销为 0，若不处理，${input.currentInventory} 件将计满 ${months} 个月。`;
  if (last.closingInventory > 0) {
    return `若不处理，第 ${months} 个月末预计还剩 ${Math.ceil(last.closingInventory)} 件。之后的费用不计入本次对比。`;
  }
  return `最多算 ${months} 个月。按日销 ${input.averageDailySales} 件，预计第 ${result.forecast.length} 个月卖完，只计 ${result.forecast.length} 个月。`;
}

function recoveryHint(input: InventoryInput) {
  if (!input.recoveryRate) return "有余货要批清时，回收率须大于 0。填 7.5 表示按平均售价的 7.5% 回收。";
  const asp = input.averageSellingPrice || 20;
  const gross = roundCurrency(asp * input.recoveryRate);
  return `${input.averageSellingPrice ? "" : "例如 "}ASP ${dollars(asp)} × ${roundCurrency(input.recoveryRate * 100)}% = 每件毛回收 ${dollars(gross)}，还要扣佣金和处理费。`;
}

function buildFieldGuide(input: InventoryInput, r: InventoryResult) {
  const p = r.packageClassification;
  const qty = r.liquidationQuantity;
  const removed = r.removalQuantity;
  const stock = input.currentInventory;
  const disposal = input.removalMode === "dispose";
  const mode = disposal ? "弃置" : "退回";
  const recovery = r.removalRecoveryPerUnit;
  const hold = r.projectedHoldingCost;
  const term = (value: number) => value < 0 ? `（${dollars(value)}）` : dollars(value);
  const rate = `${Number((input.recoveryRate * 100).toFixed(2))}%`;
  const gross = qty ? r.liquidationGrossRecovery / qty : 0;
  const commission = qty ? r.liquidationReferralFee / qty : 0;
  const processing = r.liquidationProcessingFeePerUnit;
  const returnDue = recovery !== null && removed && r.removalFeeReady
    ? recovery * removed - r.removalTotalFee : null;
  const pending = r.forecastPending;
  const missingPackage = "请填齐包装长、宽、高及含包装实际重量。";
  const missingRemoval = !removed ? "请填写当前库存和移除数量。"
    : !r.removalFeeReady ? removalRateDetail(input, r) : "";
  const missingLiquidation = input.dangerousGoods ? "危险品不适用批量清货。"
    : !qty ? "请填写当前库存和清货数量。"
    : !p.valid ? missingPackage : "请填写平均售价和预计回收率。";
  const missingCost = !r.liquidationRecoveryReady ? missingLiquidation : "请填写采购成本和头程成本。没有头程费用时请填 0。";
  const noReturn = "请填写退回后预计净回款。留空表示未知，确认无回款时填 0。";
  const monthly = r.forecast.reduce((sum, row) => sum + row.storageFee, 0);
  const aged = r.forecast.reduce((sum, row) => sum + row.agedFee, 0);
  const standard = r.exitFeeTier === "standard";
  const limit = standard ? 2 : 10;
  const weight = p.shippingWeightLb;
  const tier = `${feeTierLabel(input, r)} · ${weight} lb`;
  const rateStep = weight > limit
    ? `${tier}，$${standard ? "0.40" : "1.90"} + (${weight} − ${limit}) × $0.20 = ${dollars(processing)} / 件`
    : `${tier}，按对应费档收取 ${dollars(processing)} / 件`;
  const grossStep = `${dollars(input.averageSellingPrice)} × ${rate} ≈ ${dollars(gross)} / 件`;
  const referralStep = `${dollars(gross)} × 15% = $${(gross * 0.15).toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}，按件取到美分为 ${dollars(commission)}`;
  const netStep = `(${dollars(gross)} − ${dollars(commission)} − ${dollars(processing)}) × ${qty} 件 = ${dollars(r.liquidationNetRecovery)}`;
  const holdingSteps = (n: number, after: number | null, saved: number | null) => {
    if (after === null || saved === null) return [pending || "请填写对应方案的处理数量。"];
    return [
      `原库存 ${stock} 件，预计持有费 ${dollars(hold)}`,
      `处理 ${n} 件后剩余 ${stock - n} 件，按相同日销重算为 ${dollars(after)}`,
      `${dollars(hold)} − ${dollars(after)} ≈ ${dollars(saved)}`,
    ];
  };
  const removeSteps = holdingSteps(removed, r.holdingAfterRemoval, r.removalHoldingSavings);
  const clearSteps = input.dangerousGoods ? [missingLiquidation] : holdingSteps(qty, r.holdingAfterLiquidation, r.liquidationHoldingSavings);
  const cashR = r.removalCashImpact !== null && returnDue !== null
    ? `${mode}　${dollars(r.removalHoldingSavings)} + ${term(returnDue)} = ${dollars(r.removalCashImpact)}`
    : `${mode}　${pending || missingRemoval || noReturn}`;
  const cashL = r.liquidationCashImpact !== null
    ? `批清　${dollars(r.liquidationHoldingSavings)} + ${term(r.liquidationNetRecovery)} = ${dollars(r.liquidationCashImpact)}`
    : `批清　${input.dangerousGoods ? missingLiquidation : pending || missingLiquidation}`;
  const savedMeaning = "提前处理库存后，预计少付的月仓储费和老化附加费。这笔钱不会打入账户，也没有扣除移除费。";
  const savedFormula = "不处理时的持有费 − 处理后剩余库存的持有费";
  const cashMeaning = "正数表示预计回笼和少支出的金额合计，负数表示额外支出。未扣除放弃正常销售的净回款，不能直接当作利润。";
  const forecastNote = "按相同日销和推演月数重算，售罄后停止。只统计推演期内的费用，按未舍入金额汇总。";
  const note = (group: string) => (label: string, meaning: string, formula: string, steps: string[], showMonths = false): FieldNote =>
    ({ group, label, meaning, formula, steps, showMonths });
  const base = note("库存与仓储");
  const remove = note("库存移除");
  const liquidate = note("批量清货");
  const compare = note("方案对比");

  return {
    horizon: base("推演月数（1–24）", "从所填当前日期的月份开始，往后估算几个月的仓储费和老化费。想看一个季度就填 3，想看一年就填 12。留空或填 0 时暂停月度推演。",
      "每月预计销量 = 平均日销 × 30。03 对比各方案在同一期限内的持有费，04 展示不处理时每月的费用。", [
        horizonHint(input, r),
        pending || `不处理时，${stock} 件库存预计产生 ${dollars(hold)} 持有费。售罄当月按月均库存估算。`,
        "超过期限的余货不会自动批清。05 单独按清货天数推算，期末才把余货转入批清。",
      ], true),
    holding: base("未来持有费", "假设继续按当前日销销售，不移除也不批清，预计还要付给平台的仓储费用。" + forecastNote,
      "各月仓储费（含库容附加费）之和 + 各月老化费之和",
      pending ? [pending] : [`${stock} 件，日销 ${input.averageDailySales} 件，推演 ${r.forecastMonths} 个月，其中 ${r.forecast.length} 个月有库存。`,
        `${dollars(monthly)} + ${dollars(aged)} ≈ ${dollars(hold)}`], true),
    volume: base("库存总体积", "所有在库商品按包装外尺寸合计占用的空间，单位为立方英尺。",
      "包装长 × 宽 × 高（厘米）÷ 28,316.846592 × 库存件数",
      p.dimensionsValid ? [`${input.packageLengthCm} × ${input.packageWidthCm} × ${input.packageHeightCm} ÷ 28,316.846592 ≈ ${number(p.unitVolumeCuFt, 6)} ft³ / 件`,
        `${number(p.unitVolumeCuFt, 6)} × ${stock} ≈ ${number(r.totalVolume)} ft³`] : [missingPackage]),
    weight: base("计费重量与费档", "用单件包装尺寸及实重判定尺寸档。移除和批清按计费重查表，特殊处理商品按大件费档计费。",
      "先按尺寸档确定实重或体积重，再向上进位。标准件不足 1 lb 进至 0.1 lb，其余进至整磅。",
      p.valid ? [`实重　${input.actualWeightKg} kg × 2.20462262 ≈ ${number(p.actualWeightLb, 3)} lb`,
        `体积重　包装三边英寸乘积 ÷ 139 ≈ ${number(p.dimensionalWeightLb, 3)} lb${p.sizeTier === "oversize" ? "（次长边、最短边分别至少按 2 英寸）" : ""}`,
        `${p.sizeTierName}，${weightBasisLabel(p)}。${number(p.rawShippingWeightLb, 3)} lb → ${tier}`] : [missingPackage]),
    monthly: base("预计月仓储费", "假设当前库存整月不减少时需要支付的仓储费。下方逐月推演会按销量递减库存，所以首月金额可能更低。",
      "当前库存总体积 ×（基础费率 + 库容利用率附加费率）",
      p.valid ? [`${storageSeasonLabel(r.storageRates.season)} · ${p.sizeTierName} · ${input.dangerousGoods ? "危险品" : "普通商品"}`,
        `${number(r.totalVolume, 5)} ft³ × (${dollars(r.storageRates.baseRate)} + ${dollars(r.storageRates.utilizationRate)}) ≈ ${dollars(r.monthlyStorageFee)}`,
        "库容附加费只在普通商品符合条件、库龄超过 30 天并达到利用周数门槛时计入。"] : [missingPackage]),
    aging: base("当前老化库存费", "按今天的库龄与在库数量估算的一次附加费。未来推演会逐月重新判档，无需把这里的费用再加一次。",
      "按体积计费和按最低单件费计费，取较高值",
      !r.inventoryAgeReady ? [pending] : !p.valid ? [missingPackage] :
        [`${input.currentDate} 减去 ${input.inboundDate} 为 ${r.inventoryAgeDays} 天，适用 ${r.agedRates.ageBand}。`,
         `体积　${r.agedInventoryQuantity} × ${number(p.unitVolumeCuFt, 6)} × ${dollars(r.agedRates.volumeRate)} ≈ ${dollars(r.agedVolumeFee)}`,
         `最低收费　${r.agedInventoryQuantity} × ${dollars(r.agedRates.minimumPerUnit)} = ${dollars(r.agedMinimumFee)}，两者取高为 ${dollars(r.agedInventoryFee)}`]),
    value: base("当前库存货值", "按采购成本计算这批库存的金额，不含头程和仓储，也不能代表清货能收回多少钱。",
      "当前库存 × 单件采购成本", stock && input.unitCost ? [`${stock} × ${dollars(input.unitCost)} = ${dollars(r.remainingInventoryValue)}`] : ["请填写当前库存和单件采购成本。"]),
    forecast: base("每月持有费", "以每月 30 天估算销量，按月中库龄判档。首月用所选季节，后续月份跟随日历。",
      "月均库存 =（月初库存 + 月末库存）÷ 2。每月持有费 = 月仓储费 + 老化库存费。",
      pending ? [pending] : [`首月末　${stock} − ${input.averageDailySales} × 30，最低为 0，预计剩 ${number(r.forecast[0].closingInventory)} 件`,
        `月均 ${number(r.forecast[0].averageInventory)} 件，估计月中库龄 ${r.forecast[0].ageDays} 天。`,
        `首月　${dollars(r.forecast[0].storageFee)} + ${dollars(r.forecast[0].agedFee)} ≈ ${dollars(r.forecast[0].totalFee)}`], true),
    removalQty: remove("移除数量与剩余库存", "填现在准备从 FBA 退回或弃置的总件数。填 0 或留空就跳过移除方案。数量超过库存时，最多按现有库存计算。",
      "移除后仍计仓储费的件数 = 当前库存 − 实际移除数量", [
        stock && removed ? `${stock} − ${removed} = ${stock - removed} 件` : "例如库存 420 件，移除 210 件，剩余 210 件继续计费。",
        "若想对比同一批货退回和批清哪种划算，两边填相同数量。系统分别试算，不会把两次数量相加。",
      ]),
    exitMode: remove("退回仓库与弃置", "退回仓库后可以转售，弃置后没有商品可卖。两种方式都要考虑平台移除费。",
      "移除后净节省 = 少付的持有费 − 平台移除费。预计现金变化还要加上退回后的净回款。", [
        disposal ? "已选弃置，回款按 $0.00 计算，之前填的退回报价暂不参与计算。"
          : "已选退回仓库。还没有尾货商报价时，净回款可以留空，先看移除后净节省。",
        missingRemoval || `本次${mode} ${removed} 件，预计移除费 ${dollars(r.removalTotalFee)}。`,
      ]),
    special: remove("特殊处理商品", "仅在卖家后台认定为特殊处理商品时勾选。移除费和批清处理费按大件档估算，月仓储的尺寸档不变。",
      "特殊处理或危险品使用大件费档，其他商品按包装尺寸匹配。手填移除费只覆盖移除单价。", [
        input.dangerousGoods ? "危险品自动按特殊处理计费，不能参与批清。" : `当前移除与批清费档为${feeTierLabel(input, r)}。`,
        "箱包等类目的老化费豁免需要单独设置。",
      ]),
    fee: remove("单件移除费", "默认按尺寸档和计费重自动估算。若后台提供了每件实际移除费，可勾选后输入美元单价。手填时留空表示待填，填 0 表示免收，取消勾选恢复自动。",
      "自动按移除费档和计费重匹配，或使用手动单价", r.removalFeeReady ?
        [`${removalRateDetail(input, r)}，每件 ${dollars(r.removalFeePerUnit)}`] : [removalRateDetail(input, r)]),
    removalTotal: remove("预计总移除费用", "平台收取的移除费。页面用负号表示支出，计算净节省时只扣一次。",
      "实际移除数量 × 单件移除费", missingRemoval ? [missingRemoval] :
        [removalRateDetail(input, r), `${removed} × ${dollars(r.removalFeePerUnit)} = ${dollars(r.removalTotalFee)}，显示为 ${dollars(-r.removalTotalFee)}`]),
    afterRemoval: remove("剩余库存持有费", "移除后留在 FBA 的货物仍会产生的费用。" + forecastNote,
      "按剩余库存逐月累加仓储费与老化费", removeSteps.length > 1 ? [removeSteps[1]] : removeSteps, true),
    removalSaved: remove("预计节省的未来仓储费", savedMeaning, savedFormula, removeSteps, true),
    savings: remove("移除后净节省", "只算少付的仓储费抵扣移除费用后还剩多少。负数表示还要多花钱，未计入退回后转售收入。",
      "预计节省的未来仓储费 − 移除费用", r.removalNetSavings === null ? [pending || missingRemoval] :
        [removeSteps[2], `${dollars(r.removalHoldingSavings)} − ${dollars(r.removalTotalFee)} = ${dollars(r.removalNetSavings)}`]),
    perRemoval: remove("平均每件净节省", "把此次移除产生的净节省平摊至每件移除商品，不能直接用这个数去推算移除其他数量的节省额。",
      "移除后净节省 ÷ 实际移除数量", r.removalNetSavings === null ? [pending || missingRemoval] :
        [`${dollars(r.removalNetSavings)} ÷ ${removed} ≈ ${dollars(r.removalNetSavings / removed)} / 件`]),
    resale: remove(`${mode}后净回款 / 件`, disposal ? "弃置后没有可转售商品，按零回款计算。" : "例如尾货商报价 $5/件，海外仓和运输共 $1/件，就填 4。平台移除费由系统另扣。留空时只算净节省，确定没有回款才填 0。",
      disposal ? "弃置回款固定为 0" : "尾货商报价 − 海外仓、运输、翻新等单件费用",
      recovery === null ? [noReturn] : [`${dollars(recovery)} / 件 × ${removed} 件 = ${dollars(removed * recovery)}`]),
    removalCash: remove(`${mode}后的预计现金变化`, cashMeaning,
      "移除后净节省 + 移除数量 × 每件净回款", r.removalCashImpact === null || recovery === null ? [cashR] :
        [`${dollars(r.removalNetSavings)} + ${removed} × ${term(recovery)} = ${dollars(r.removalCashImpact)}`]),
    qty: liquidate("实际清货数量", "填现在准备交给 Amazon 批量清货的件数，留空或填 0 可跳过本方案。批清与移除分别从当前库存计算。05 按期限内卖剩的件数自动批清，不用这里的数量。",
      "填入的清货数量与当前库存取较小值", input.dangerousGoods ? [missingLiquidation] : [`清货申请 ${input.liquidationQuantity} 件，库存 ${stock} 件，按 ${qty} 件计算。`]),
    recovery: liquidate("平均售价与预计回收率", "预计清算商按平均售价的百分之几收货。填 7.5 表示 7.5%，页面上限为 15%。默认值仅供试算，可点下方百分比切换。",
      "未打折的 ASP × 回收率 = 单件毛回收。扣掉毛回收的 15% 佣金及处理费后，才是净回款。", [
        input.dangerousGoods ? missingLiquidation : recoveryHint(input),
        r.liquidationRecoveryReady ? netStep : "05 有余货时也用这个回收率。若按期售罄，则不需要回收率。",
      ]),
    gross: liquidate("预计毛回收", "清货尚未扣平台费用时的总报价。先将单件金额四舍五入至美分，再乘实际清货数量。",
      "单件毛回收 × 实际清货数量", r.liquidationRecoveryReady ? [grossStep, `${dollars(gross)} × ${qty} = ${dollars(r.liquidationGrossRecovery)}`] : [missingLiquidation]),
    referral: liquidate("清货佣金（15%）", "平台按每件毛回收额收取佣金。逐件四舍五入后再汇总，直接用总毛回收乘 15% 可能出现差额。",
      "单件毛回收 × 15%，取到美分后 × 清货数量", r.liquidationRecoveryReady ? [referralStep, `${dollars(commission)} × ${qty} = ${dollars(r.liquidationReferralFee)}`] : [missingLiquidation]),
    processing: liquidate("清货处理费", "平台按商品费档和计费重量逐件收取的处理费用。批清方案不再另扣库存移除费。",
      "单件清货处理费 × 清货数量", r.liquidationRecoveryReady ? [rateStep, `${dollars(processing)} × ${qty} = ${dollars(r.liquidationProcessingFee)}`] : [missingLiquidation]),
    platform: liquidate("平台费用合计", "批量清货时要从毛回收中扣除的两笔费用。下方净回款已扣除这笔合计。",
      "清货佣金 + 清货处理费", r.liquidationRecoveryReady ? [`${dollars(r.liquidationReferralFee)} + ${dollars(r.liquidationProcessingFee)} = ${dollars(r.liquidationAmazonFees)}`] : [missingLiquidation]),
    net: liquidate("预计批清净回款", "平台扣费后预计能结算给你的金额。负数表示费用超过毛回收。未扣采购和头程，也不含未来少付的仓储费。",
      "毛回收 − 清货佣金 − 清货处理费", r.liquidationRecoveryReady ? [
        grossStep, referralStep, rateStep, netStep,
        `合计　${dollars(r.liquidationGrossRecovery)} − ${dollars(r.liquidationReferralFee)} − ${dollars(r.liquidationProcessingFee)} = ${dollars(r.liquidationNetRecovery)}`,
      ] : [missingLiquidation]),
    clearSaved: liquidate("预计节省的未来仓储费", savedMeaning, savedFormula, clearSteps, true),
    clearCash: liquidate("批清后的预计现金变化", cashMeaning, "预计节省的未来仓储费 + 预计批清净回款", [cashL]),
    product: liquidate("采购成本合计", "本次清货商品已发生的采购成本。只在批清损益中扣除。",
      "单件采购成本 × 清货数量", r.liquidationConfigured ? [`${dollars(input.unitCost)} × ${qty} = ${dollars(r.liquidationProductCost)}`] : [missingCost]),
    freight: liquidate("头程成本合计", "商品从发货地到 FBA 仓库已发生的运输成本。确认没有费用时请填 0。",
      "单件头程成本 × 清货数量", r.liquidationConfigured ? [`${dollars(input.firstMileCostPerUnit ?? 0)} × ${qty} = ${dollars(r.liquidationFirstMileCost)}`] : [missingCost]),
    pnl: liquidate("批清损益", "这批货计入原采购和头程成本后的预计盈亏。负数表示亏损。未来少付的仓储费不计入本次损益。",
      "批清净回款 − 采购成本合计 − 头程成本合计", r.liquidationConfigured ? [
        `${dollars(r.liquidationNetRecovery)} − ${dollars(r.liquidationProductCost)} − ${dollars(r.liquidationFirstMileCost)} = ${dollars(r.liquidationPnl)}`,
        `${dollars(r.liquidationPnl)} ÷ ${qty} ≈ ${dollars(r.liquidationPnlPerUnit)} / 件`,
      ] : [missingCost]),
    remaining: compare("剩余库存", "分别计算两种方案下留在 FBA 的件数。两种方案互斥，不能将两边数量一起减掉。",
      "当前库存 − 本方案处理数量", [`${mode}　${stock} − ${removed} = ${stock - removed} 件`, input.dangerousGoods ? missingLiquidation : `批清　${stock} − ${qty} = ${stock - qty} 件`]),
    costs: compare("预计持有费", forecastNote, "剩余库存各月仓储费及老化费合计", pending ? [pending] :
      [`不处理　${dollars(hold)}`, `${mode}　${dollars(r.holdingAfterRemoval)}`, `批清　${dollars(r.holdingAfterLiquidation)}`], true),
    saved: compare("预计节省的未来仓储费", savedMeaning, savedFormula,
      [`${mode}　${removeSteps.at(-1)}`, `批清　${clearSteps.at(-1)}`], true),
    exit: compare("退出净收支", "仅看这次处理货物的直接收入与支出，暂时不加仓储节省额。",
      "退回或弃置扣除平台移除费，批清直接取平台净回款",
      [returnDue === null || recovery === null ? (missingRemoval || noReturn) : `${mode}　${removed} × ${term(recovery)} − ${dollars(r.removalTotalFee)} = ${dollars(returnDue)}`,
        r.liquidationRecoveryReady ? `批清　${netStep}` : missingLiquidation]),
    cash: compare("预计现金变化", cashMeaning, "预计节省的未来仓储费 + 退出净收支", [cashR, cashL]),
    threshold: compare("退回与批清的持平价", "处理相同件数时，两个方案省下的仓储费相同。退回后单件净回款超过持平价，退回更划算。",
      "单件移除费 + 单件批清净回款", disposal ? ["弃置没有转售回款，无需比较持平价。"] :
        r.removalBreakEvenRecoveryPerUnit === null ? [missingRemoval || missingLiquidation] :
          [`${dollars(r.removalFeePerUnit)} + ${term(r.liquidationNetRecoveryPerUnit)} = ${dollars(r.removalBreakEvenRecoveryPerUnit)} / 件`]),
  };
}

type FieldGuide = ReturnType<typeof buildFieldGuide>;
type FieldKey = keyof FieldGuide;

function holdingBreakdown(input: InventoryInput, result: InventoryResult) {
  const after = (count: number) => !count ? null : count === input.currentInventory ? [] :
    calculateInventoryCosts({ ...input, currentInventory: input.currentInventory - count,
      liquidationQuantity: 0, removalQuantity: 0 }).forecast;
  const removal = after(result.removalQuantity);
  const liquidation = result.removalQuantity === result.liquidationQuantity ? removal : after(result.liquidationQuantity);
  return result.forecast.map((row, index) => ({
    month: row.month,
    baseline: row.totalFee,
    removal: removal === null ? null : removal[index]?.totalFee ?? 0,
    liquidation: liquidation === null ? null : liquidation[index]?.totalFee ?? 0,
  }));
}

function HoldingBreakdown({ input, result }: { input: InventoryInput; result: InventoryResult }) {
  const rows = useMemo(() => holdingBreakdown(input, result), [input, result]);
  return (
    <div className="inventory-math-months">
      <table>
        <caption>各方案逐月持有费（美元）</caption>
        <thead><tr><th>月份</th><th>不处理</th><th>{input.removalMode === "dispose" ? "弃置" : "退回"}后</th><th>批清后</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.month}>
            <th>{row.month}</th><td>{dollars(row.baseline)}</td><td>{dollars(row.removal)}</td><td>{dollars(row.liquidation)}</td>
          </tr>)}
        </tbody>
        <tfoot><tr><th>合计</th><td>{dollars(result.projectedHoldingCost)}</td><td>{dollars(result.holdingAfterRemoval)}</td><td>{dollars(result.holdingAfterLiquidation)}</td></tr></tfoot>
      </table>
      <small>每月含仓储费和老化费。售罄后按 $0 计，未设置的方案显示“—”。合计使用未舍入金额，可能与逐项相加相差几美分。</small>
    </div>
  );
}

function FieldDialog({ guide, initial, input, result, onClose }: {
  guide: FieldGuide; initial: FieldKey; input: InventoryInput; result: InventoryResult; onClose: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(initial);
  const item = guide[selected];
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const keys = Object.keys(guide) as FieldKey[];
  return (
    <dialog className="inventory-math" ref={modal} aria-labelledby="math-label"
      onClose={event => { if (!event.currentTarget.open) onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) modal.current?.close(); }}>
      <div className="inventory-math-shell">
        <header><b><Info size={17} /> 字段说明与计算过程</b>
          <button type="button" aria-label="关闭字段说明" onClick={() => modal.current?.close()}><X size={19} /></button>
        </header>
        <select aria-label="切换说明字段" value={selected} onChange={e => setSelected(e.target.value as FieldKey)}>
          {Array.from(new Set(keys.map(k => guide[k].group))).map(group =>
            <optgroup label={group} key={group}>{keys.filter(k => guide[k].group === group).map(k =>
              <option key={k} value={k}>{group} · {guide[k].label}</option>)}</optgroup>)}
        </select>
        <div className="inventory-math-body" key={selected}>
          <h2 id="math-label">{item.label}</h2>
          <p>{item.meaning}</p>
          <div className="inventory-math-rule"><small>计算公式</small><strong>{item.formula}</strong></div>
          <h3>代入当前数据</h3>
          <ol>{item.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
          {item.showMonths && result.projectedHoldingCostReady && <HoldingBreakdown input={input} result={result} />}
        </div>
      </div>
    </dialog>
  );
}

export function buildSummaryRows(input: InventoryInput, result: InventoryResult, isDemo = false) {
  const recoveryPending = input.dangerousGoods ? "危险品不可批清" : "待补齐回收输入";
  const pnlPending = input.dangerousGoods ? recoveryPending : "待补齐损益输入";
  const packagePending = "待补齐包装参数";
  const profile = result.packageClassification;
  const removalReady = result.removalFeeReady;
  const forecastValue = (v: number | null) => v === null ? "—" : money(v);
  return [
    { 分区: "数据性质", 项目: "决策使用", 数值: isDemo ? "演示数据，不可用于决策" : "用户录入数据" },
    { 分区: "基础信息", 项目: "SKU", 数值: input.sku },
    { 分区: "基础信息", 项目: "ASIN", 数值: input.asin },
    { 分区: "基础信息", 项目: "产品名称", 数值: input.productName },
    { 分区: "基础信息", 项目: "当前库存", 数值: input.currentInventory },
    { 分区: "基础信息", 项目: "库存年龄（天）", 数值: result.inventoryAgeReady ? result.inventoryAgeDays : "待填写入仓日期" },
    { 分区: "基础信息", 项目: "日销（件）", 数值: input.averageDailySales ?? "待填写" },
    { 分区: "基础信息", 项目: "库存可售天数", 数值: input.averageDailySales === null ? "待填写日销" : daysOfSupply(result.daysOfSupply) },
    { 分区: "基础信息", 项目: "入仓日期", 数值: input.inboundDate },
    { 分区: "基础信息", 项目: "测算日期", 数值: input.currentDate },
    { 分区: "基础信息", 项目: "推演期（月）", 数值: result.forecastMonths || "待填写" },
    { 分区: "基础信息", 项目: "不处理的持有费（$）", 数值: result.projectedHoldingCostReady ? money(result.projectedHoldingCost) : result.forecastPending },
    { 分区: "包装自动判定", 项目: "包装尺寸（cm）", 数值: profile.dimensionsValid ? `${number(input.packageLengthCm)} × ${number(input.packageWidthCm)} × ${number(input.packageHeightCm)}` : packagePending },
    { 分区: "包装自动判定", 项目: "实际重量（kg）", 数值: profile.weightValid ? number(profile.actualWeightKg, 3) : packagePending },
    { 分区: "包装自动判定", 项目: "实际重量（lb）", 数值: profile.weightValid ? number(profile.actualWeightLb, 3) : packagePending },
    { 分区: "包装自动判定", 项目: "Amazon 计费体积（cu ft/件）", 数值: profile.dimensionsValid ? number(profile.unitVolumeCuFt, 4) : packagePending },
    { 分区: "包装自动判定", 项目: "Dimensional Weight（lb）", 数值: profile.valid ? number(profile.dimensionalWeightLb, 3) : packagePending },
    { 分区: "包装自动判定", 项目: "Size Tier", 数值: profile.valid ? profile.sizeTierName : packagePending },
    { 分区: "包装自动判定", 项目: "Amazon Shipping Weight（lb）", 数值: profile.valid ? number(profile.shippingWeightLb, 1) : packagePending },
    { 分区: "包装自动判定", 项目: "计费依据", 数值: weightBasisLabel(profile) },
    { 分区: "月仓储费", 项目: "Amazon 仓储季节", 数值: storageSeasonLabel(result.storageRates.season) },
    { 分区: "月仓储费", 项目: "基础费率（$/cu ft）", 数值: money(result.storageRates.baseRate) },
    { 分区: "月仓储费", 项目: "库存总体积（cu ft）", 数值: number(result.totalVolume) },
    { 分区: "月仓储费", 项目: "基础仓储费（$）", 数值: money(result.monthlyBaseStorageFee) },
    { 分区: "月仓储费", 项目: "库容利用率附加费（$）", 数值: money(result.monthlyUtilizationSurcharge) },
    { 分区: "月仓储费", 项目: "预计月仓储费（$）", 数值: money(result.monthlyStorageFee) },
    { 分区: "老化库存", 项目: "181–270 天豁免类目", 数值: input.agedSurchargeEarlyTierExempt ? "是（服饰/鞋/箱包/珠宝/手表）" : "否" },
    { 分区: "老化库存", 项目: "费率档位", 数值: result.agedCalculationReady ? result.agedRates.ageBand : "待填写入仓日期" },
    { 分区: "老化库存", 项目: "预计老化库存费用（$）", 数值: result.agedCalculationReady ? money(result.agedInventoryFee) : "待计算" },
    { 分区: "移除方案", 项目: "处理方式", 数值: input.removalMode === "dispose" ? "弃置" : "退回" },
    { 分区: "移除方案", 项目: "移除与批清费档", 数值: feeTierLabel(input, result) },
    { 分区: "移除方案", 项目: "移除费依据", 数值: removalRateDetail(input, result) },
    { 分区: "移除方案", 项目: "移除数量（件）", 数值: result.removalQuantity },
    { 分区: "移除方案", 项目: "移除后剩余（件）", 数值: input.currentInventory - result.removalQuantity },
    { 分区: "移除方案", 项目: "单件移除费（$）", 数值: removalReady ? money(result.removalFeePerUnit) : "待填写" },
    { 分区: "移除方案", 项目: "移除费支出（$）", 数值: removalReady && result.removalQuantity > 0 ? money(-result.removalTotalFee) : "待填写" },
    { 分区: "移除方案", 项目: "剩余库存持有费（$）", 数值: forecastValue(result.holdingAfterRemoval) },
    { 分区: "移除方案", 项目: "预计节省的未来仓储费（$）", 数值: forecastValue(result.removalHoldingSavings) },
    { 分区: "移除方案", 项目: "净节省（持有费节省减移除费，$）", 数值: forecastValue(result.removalNetSavings) },
    { 分区: "移除方案", 项目: "平均每件净节省（$）", 数值: result.removalNetSavings === null ? "—" : money(result.removalNetSavings / result.removalQuantity) },
    { 分区: "移除方案", 项目: "退回后净回款（未扣移除费，$/件）", 数值: forecastValue(result.removalRecoveryPerUnit) },
    { 分区: "移除方案", 项目: "计入回款后的现金变化（$）", 数值: forecastValue(result.removalCashImpact) },
    { 分区: "清货方案", 项目: "测算状态", 数值: result.liquidationConfigured ? "已计算批清损益" : result.liquidationRecoveryReady ? "已计算净回款" : recoveryPending },
    { 分区: "清货方案", 项目: "清货数量（件）", 数值: result.liquidationQuantity },
    { 分区: "清货方案", 项目: "ASP（$/件）", 数值: input.averageSellingPrice > 0 ? money(input.averageSellingPrice) : recoveryPending },
    { 分区: "清货方案", 项目: "回收率", 数值: `${number(input.recoveryRate * 100, 1)}%` },
    { 分区: "清货方案", 项目: "Amazon Shipping Weight（lb）", 数值: profile.valid ? number(profile.shippingWeightLb, 1) : recoveryPending },
    { 分区: "清货方案", 项目: "清货处理费（$/件）", 数值: result.liquidationRecoveryReady ? money(result.liquidationProcessingFeePerUnit) : recoveryPending },
    { 分区: "清货方案", 项目: "预计毛回收（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationGrossRecovery) : recoveryPending },
    { 分区: "清货方案", 项目: "清货佣金 15%（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationReferralFee) : recoveryPending },
    { 分区: "清货方案", 项目: "清货处理费合计（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationProcessingFee) : recoveryPending },
    { 分区: "清货方案", 项目: "Amazon 费用合计（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationAmazonFees) : recoveryPending },
    { 分区: "清货方案", 项目: "预计批清净回款（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationNetRecovery) : recoveryPending },
    { 分区: "清货方案", 项目: "批清净回款（$/件）", 数值: result.liquidationRecoveryReady ? money(result.liquidationNetRecoveryPerUnit) : recoveryPending },
    { 分区: "清货方案", 项目: "剩余库存持有费（$）", 数值: forecastValue(result.holdingAfterLiquidation) },
    { 分区: "清货方案", 项目: "预计节省的未来仓储费（$）", 数值: forecastValue(result.liquidationHoldingSavings) },
    { 分区: "清货方案", 项目: "计入回款后的现金变化（$）", 数值: forecastValue(result.liquidationCashImpact) },
    { 分区: "清货方案", 项目: "采购成本（$/件）", 数值: result.liquidationConfigured ? money(input.unitCost) : pnlPending },
    { 分区: "清货方案", 项目: "头程成本（$/件）", 数值: result.liquidationConfigured ? money(input.firstMileCostPerUnit ?? 0) : pnlPending },
    { 分区: "清货方案", 项目: "采购成本合计（$）", 数值: result.liquidationConfigured ? money(result.liquidationProductCost) : pnlPending },
    { 分区: "清货方案", 项目: "头程成本合计（$）", 数值: result.liquidationConfigured ? money(result.liquidationFirstMileCost) : pnlPending },
    { 分区: "清货方案", 项目: "批清损益/件（$）", 数值: result.liquidationConfigured ? money(result.liquidationPnlPerUnit) : pnlPending },
    { 分区: "清货方案", 项目: "批清损益合计（$）", 数值: result.liquidationConfigured ? money(result.liquidationPnl) : pnlPending },
    { 分区: "清货方案", 项目: "预计亏损（$，仅负损益）", 数值: result.liquidationConfigured ? money(result.liquidationLoss) : pnlPending },
    { 分区: "决策", 项目: "同量退回与批清持平所需净回款（$/件）", 数值: input.removalMode === "dispose" ? "不适用" : forecastValue(result.removalBreakEvenRecoveryPerUnit) },
    { 分区: "决策", 项目: "收支口径", 数值: "现金变化含本期节省的持有费和退出净收支，未扣放弃的销售回款。采购与头程只计入批清损益。" },
    { 分区: "决策", 项目: "建议动作", 数值: result.decisionTitle },
    { 分区: "决策", 项目: "判断依据", 数值: result.decisionReason },
    ...result.warnings.map((warning) => ({ 分区: "说明", 项目: "提示", 数值: warning })),
  ];
}

async function exportInventoryWorkbook(input: InventoryInput, result: InventoryResult, isDemo = false): Promise<void> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const rows = buildSummaryRows(input, result, isDemo);
  const summarySheet = XLSX.utils.json_to_sheet(rows);
  rows.forEach(({ 项目, 数值 }, index) => {
    if (项目.includes("$") && typeof 数值 === "string" && /^-?\d+\.\d+$/.test(数值)) {
      summarySheet[`C${index + 2}`] = { t: "n", v: Number(数值), z: "#,##0.00;[Red]-#,##0.00;0.00" };
    }
  });
  summarySheet["!cols"] = [{ wch: 18 }, { wch: 46 }, { wch: 110 }];
  const forecastSheet = XLSX.utils.json_to_sheet(result.forecast.map((row) => ({
    月份: row.month,
    仓储季节: storageSeasonLabel(row.storageSeason),
    月初库存: number(row.openingInventory),
    月末库存: number(row.closingInventory),
    平均库存: number(row.averageInventory),
    预计库龄天数: row.ageKnown ? row.ageDays : "待填写入仓日期",
    仓储费: money(row.storageFee),
    老化库存费: row.ageKnown ? money(row.agedFee) : "待计算",
    月度合计: row.ageKnown ? money(row.totalFee) : "待计算",
  })));
  forecastSheet["!cols"] = [12, 22, 14, 14, 14, 20, 14, 14, 14].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(workbook, summarySheet, "成本汇总");
  XLSX.utils.book_append_sheet(workbook, forecastSheet, "月度推演");
  const guide = Object.values(buildFieldGuide(input, result));
  const notes = XLSX.utils.json_to_sheet(guide.flatMap(item => item.steps.map((step, i) => ({
    分区: item.group, 字段: item.label, 字段含义: i ? "" : item.meaning, 计算公式: i ? "" : item.formula,
    本次计算: step,
  }))));
  notes["!cols"] = [16, 30, 94, 76, 96].map(wch => ({ wch }));
  notes["!autofilter"] = { ref: notes["!ref"]! };
  XLSX.utils.book_append_sheet(workbook, notes, "字段说明");
  if (result.projectedHoldingCostReady) {
    const comparisons = XLSX.utils.json_to_sheet(holdingBreakdown(input, result).map(row => ({
      月份: row.month, 不处理: row.baseline, [input.removalMode === "dispose" ? "弃置后" : "退回后"]: row.removal, 批清后: row.liquidation,
    })));
    for (const key of Object.keys(comparisons)) {
      if (comparisons[key].t === "n") comparisons[key].z = "#,##0.00";
    }
    comparisons["!cols"] = [16, 20, 20, 20].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(workbook, comparisons, "各方案逐月持有费");
  }
  XLSX.writeFile(workbook, "FBA_Inventory_Cost.xlsx");
}

async function exportInventoryCsv(input: InventoryInput, result: InventoryResult, isDemo = false): Promise<void> {
  const XLSX = await import("xlsx");
  const worksheet = XLSX.utils.json_to_sheet(buildSummaryRows(input, result, isDemo));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Inventory Cost");
  XLSX.writeFile(workbook, "FBA_Inventory_Cost.csv", { bookType: "csv" });
}

function InventoryCostSimulator() {
  const [input, setInput] = useState<InventoryInput>(() => createDefaultInput());
  const [clearanceVersion, setClearanceVersion] = useState(0);
  const [config, setConfig] = useState(() => createClearanceInput());
  const [copied, setCopied] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const result = useMemo(() => calculateInventoryCosts(input), [input]);
  const plan = useMemo(() => calculateClearance(input, config, result), [input, config, result]);
  const updateClearance = (changes: Partial<ClearanceInput>) => setConfig(current => ({ ...current, ...changes }));
  const clearanceProps = { input, plan, config, update: updateClearance };
  const guide = useMemo(() => buildFieldGuide(input, result), [input, result]);
  const [activeField, setActiveField] = useState<FieldKey | null>(null);
  const fieldHelp = (key: FieldKey, name: string) => (
    <button type="button" className="inventory-help input-help" aria-haspopup="dialog"
      aria-label={`查看${name}的填写说明`} title={guide[key].meaning} onClick={() => setActiveField(key)}>
      <Info size={15} aria-hidden="true" />
    </button>
  );
  const explain = (key: FieldKey, label?: string) => (
    <button type="button" className="inventory-help" aria-haspopup="dialog"
      aria-label={label === "字段说明与算式" ? label : `查看${guide[key].group}·${label ?? guide[key].label}的计算说明`}
      title={guide[key].meaning} onClick={() => setActiveField(key)}>
      {label ?? guide[key].label} <Info size={14} aria-hidden="true" />
    </button>
  );
  const packageProfile = result.packageClassification;
  const disposal = input.removalMode === "dispose";
  const removalConfigured = result.removalFeeReady && result.removalQuantity > 0;
  const removalLabel = disposal ? "弃置" : "退回";
  const baseline = result.projectedHoldingCostReady ? result.projectedHoldingCost : null;
  const remaining = result.forecast[result.forecast.length - 1]?.closingInventory ?? 0;
  const feeTier = feeTierLabel(input, result);
  const canMatchQuantities = !input.dangerousGoods && result.removalQuantity > 0 && result.removalQuantity !== result.liquidationQuantity;

  const maxForecastFee = Math.max(1, ...result.forecast.map((row) => row.totalFee));
  const missingPackageFields = [
    input.packageLengthCm > 0 ? "" : "包装长",
    input.packageWidthCm > 0 ? "" : "包装宽",
    input.packageHeightCm > 0 ? "" : "包装高",
    input.actualWeightKg > 0 ? "" : "实际重量",
  ].filter(Boolean);
  const packageStatusText = packageProfile.valid
    ? "包装参数已自动计算"
    : `还差：${missingPackageFields.join("、")}`;
  const liquidationStatusText = input.dangerousGoods ? "危险品不适用 FBA 批量清货"
    : !result.liquidationQuantity ? "请先填写清货数量"
    : !result.liquidationRecoveryReady ? "请补齐售价、回收率和包装参数"
    : "补齐采购和头程成本后可查看损益";

  const requirements = [
    { label: "当前库存大于 0", met: input.currentInventory > 0 },
    { label: "已填写日销（可为 0）", met: input.averageDailySales !== null },
    { label: "入仓日期与当前日期有效", met: result.inventoryAgeReady },
    { label: "包装长、宽、高均大于 0", met: input.packageLengthCm > 0 && input.packageWidthCm > 0 && input.packageHeightCm > 0 },
    { label: "含包装实际重量大于 0", met: input.actualWeightKg > 0 },
    { label: "已填推演月数（持有费与方案对比用）", met: input.forecastMonths > 0 },
    ...(result.removalQuantity > 0 ? [{ label: "已确定移除费", met: result.removalFeeReady }] : []),
    ...(result.liquidationQuantity > 0 ? [
      { label: "清货 ASP 大于 0", met: input.averageSellingPrice > 0 },
      { label: "已填写回收率", met: input.recoveryRate > 0 },
    ] : []),

  ];

  const update = (key: keyof InventoryInput, value: InventoryInput[keyof InventoryInput]) => {
    setInput((current) => ({ ...current, [key]: value } as InventoryInput));
  };

  const copyResult = async () => {
    const text = ["【FBA 库存成本推演 · 美元】",
      ...buildSummaryRows(input, result, isDemo).map(({ 分区, 项目, 数值 }) => `[${分区}] ${项目}　${数值}`),
    ].join("\n");

    await writeClipboard(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const loadDemo = () => {
    setInput(createDemoInput());
    setConfig(createClearanceInput(true));
    setClearanceVersion(version => version + 1);
    setIsDemo(true);
  };

  const reset = () => {
    setInput(createDefaultInput());
    setConfig(createClearanceInput());
    setClearanceVersion(version => version + 1);
    setIsDemo(false);
  };

  return (
    <main className="main-content inventory-main">
      {activeField && <FieldDialog guide={guide} initial={activeField} input={input} result={result} onClose={() => setActiveField(null)} />}
      <header className="topbar inventory-topbar">
        <div>
          <div className="eyebrow">板块三 · INVENTORY COST SIMULATOR</div>
          <h1>FBA 库存成本推演</h1>
          <p>月仓储费、老化库存、移除与批量清货决策</p>
        </div>
        <div className="inventory-top-actions">
          <button className="rule-link" type="button" onClick={() => window.print()}><Printer size={15} /> 打印</button>
          <a className="rule-link" href={OFFICIAL_STORAGE_RULE} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Amazon 官方规则</a>
        </div>
      </header>

      <ToolSetupPanel
        requirements={requirements}
        isDemo={isDemo}
        onLoadDemo={loadDemo}
        onReset={reset}
        title="库存成本推演输入准备"
        description="推演月数用于比较未来持有费。只做 05 清货品结论时可留空，改用该板块的清货期限。"
        demoMessage="当前库存、成本和退出方案均为演示数字，仅用于查看仓储、移除和清货的计算流程，不可直接用于库存处置决策。"
      />

      <div className="inventory-page">
        <div className="inventory-workspace">
          <section className="inventory-input-panel" aria-labelledby="inventory-input-title">
            <div className="panel-heading">
              <div><span>01</span><h2 id="inventory-input-title">库存参数</h2></div>
              <button className="icon-button" type="button" onClick={reset} title="清空数据"><RotateCcw size={17} /></button>
            </div>

            <div className="inventory-form-section">
              <div className="section-label"><Warehouse size={15} /> 产品基础信息</div>
              <div className="inventory-form-grid">
                <label className="field-label"><span>SKU</span><input value={input.sku} onChange={(event) => update("sku", event.target.value)} /></label>
                <label className="field-label"><span>ASIN</span><input value={input.asin} onChange={(event) => update("asin", event.target.value)} /></label>
                <label className="field-label full"><span>产品名称</span><input value={input.productName} onChange={(event) => update("productName", event.target.value)} /></label>
              </div>
            </div>

            <div className="inventory-form-section">
              <div className="section-label"><Gauge size={15} /> 库存与周转</div>
              <div className="inventory-form-grid">
                <label className="field-label"><span>当前库存（件）<RequiredBadge /></span><input type="number" min="0" step="1" value={numberInputValue(input.currentInventory)} onChange={(event) => update("currentInventory", integer(event.target.value))} /></label>
                <label className="field-label"><span>平均日销（可填 0）<RequiredBadge /></span><input type="number" min="0" step="0.01" value={input.averageDailySales ?? ""} onChange={(event) => update("averageDailySales", event.target.value === "" ? null : numeric(event.target.value))} /></label>
                <label className="field-label"><span>入仓日期<RequiredBadge /></span><input type="date" value={input.inboundDate} onChange={(event) => update("inboundDate", event.target.value)} /></label>
                <label className="field-label"><span>当前日期<RequiredBadge /></span><input type="date" value={input.currentDate} onChange={(event) => {
                  const currentDate = event.target.value;
                  setInput((current) => ({ ...current, currentDate, storageSeason: currentDate ? getStorageSeasonFromDate(currentDate) : current.storageSeason }));
                }} /></label>
              </div>
            </div>

            <section className="inventory-form-section inventory-pricing" aria-labelledby="inventory-pricing-title">
              <div className="section-label" id="inventory-pricing-title"><CircleDollarSign size={15} /> 售价与费用</div>
              <div className="inventory-form-grid">
                <label className="field-label full"><span>ASP / 平均售价（$/件）<RequiredBadge label="清货时必填" /></span>
                  <NumberInput id="inventory-asp" min={0.01} step={0.01} placeholder="填写打折前的平均售价"
                    value={input.averageSellingPrice} onRawChange={raw => update("averageSellingPrice", numeric(raw))} />
                </label>
                <label className="field-label"><span>采购成本（$/件）</span>
                  <NumberInput min={0} step={0.01} value={input.unitCost} onRawChange={raw => update("unitCost", numeric(raw))} />
                </label>
                <label className="field-label"><span>头程成本（$/件，可填 0）</span>
                  <NumberInput showZero min={0} step={0.01} value={input.firstMileCostPerUnit}
                    onRawChange={raw => update("firstMileCostPerUnit", raw === "" ? null : numeric(raw))} />
                </label>
              </div>
              <small className="exit-hint">批清毛回收按 ASP × 回收率计算，05 折后售价按 ASP × 折扣计算。采购和头程用于两种方案的损益。</small>
              <div className="inventory-sales-fees">以下费用仅用于 05 清货品结论</div>
              <ClearanceFeeFields {...clearanceProps} />
            </section>

            <div className="inventory-form-section">
              <div className="section-label"><Scale size={15} /> 单品包装与 Amazon 计费</div>
              <div className="inventory-form-grid">
                <label className="field-label"><span>包装长（cm）<RequiredBadge /></span><input type="number" min="0" step="0.1" value={numberInputValue(input.packageLengthCm)} onChange={(event) => update("packageLengthCm", numeric(event.target.value))} /></label>
                <label className="field-label"><span>包装宽（cm）<RequiredBadge /></span><input type="number" min="0" step="0.1" value={numberInputValue(input.packageWidthCm)} onChange={(event) => update("packageWidthCm", numeric(event.target.value))} /></label>
                <label className="field-label"><span>包装高（cm）<RequiredBadge /></span><input type="number" min="0" step="0.1" value={numberInputValue(input.packageHeightCm)} onChange={(event) => update("packageHeightCm", numeric(event.target.value))} /></label>
                <label className="field-label"><span>含包装实际重量（kg）<RequiredBadge /></span><input type="number" min="0" step="0.001" value={numberInputValue(input.actualWeightKg)} onChange={(event) => update("actualWeightKg", numeric(event.target.value))} /></label>
              </div>
              <small className="inventory-field-hint">三边无需按大小排序；系统会自动计算体积、Size Tier、Dimensional Weight 与 Shipping Weight。</small>

              <div className={`package-auto-panel ${packageProfile.valid ? "ready" : "pending"}`}>
                <div className="package-auto-heading"><span>自动判定结果</span><b>{packageProfile.valid ? "已计算" : packageStatusText}</b></div>
                <div className="package-auto-grid">
                  <div><small>Amazon 计费体积</small><strong>{packageProfile.dimensionsValid ? `${number(packageProfile.unitVolumeCuFt, 4)} ft³/件` : "—"}</strong></div>
                  <div><small>实际重量</small><strong>{packageProfile.weightValid ? `${number(packageProfile.actualWeightKg, 3)} kg / ${number(packageProfile.actualWeightLb, 2)} lb` : "—"}</strong></div>
                  <div><small>体积重</small><strong>{packageProfile.valid ? `${number(packageProfile.dimensionalWeightLb, 2)} lb` : "—"}</strong></div>
                  <div><small>Amazon Size Tier</small><strong>{packageProfile.valid ? packageProfile.sizeTierName : "—"}</strong></div>
                  <div className="shipping-weight-result"><small>计费重量（lb）</small><strong>{packageProfile.valid ? `${number(packageProfile.shippingWeightLb, packageProfile.shippingWeightLb < 1 ? 1 : 0)} lb` : "—"}</strong></div>
                  <div><small>计费依据</small><strong>{weightBasisLabel(packageProfile)}</strong></div>
                </div>
              </div>

              <label className="inventory-check-row">
                <input type="checkbox" checked={input.dangerousGoods} onChange={(event) => setInput((current) => ({ ...current, dangerousGoods: event.target.checked, utilizationEligible: event.target.checked ? false : current.utilizationEligible }))} />
                <span><b>危险品 / Hazmat</b><small>使用危险品仓储费和特殊处理移除费，停用批量清货</small></span>
              </label>
              <label className={`inventory-check-row ${input.dangerousGoods ? "disabled" : ""}`}>
                <input type="checkbox" disabled={input.dangerousGoods} checked={input.utilizationEligible} onChange={(event) => update("utilizationEligible", event.target.checked)} />
                <span><b>符合库容利用率附加费条件</b><small>专业账户、首票超过 365 天且体积和周转达到门槛</small></span>
              </label>
              {input.utilizationEligible && <label className="field-label"><span>历史库容利用率（周）</span><input type="number" min="0" step="0.1" value={numberInputValue(input.utilizationWeeks)} onChange={(event) => update("utilizationWeeks", numeric(event.target.value))} /></label>}

              <div className="storage-season-panel">
                <div className="storage-season-heading"><span>Amazon 月仓储季节</span><small>直接选择，系统按 Size Tier 自动匹配费率</small></div>
                <div className="tier-segment storage-season-segment" role="group" aria-label="Amazon 月仓储季节">
                  <button type="button" className={input.storageSeason === "offPeak" ? "active" : ""} aria-pressed={input.storageSeason === "offPeak"} onClick={() => update("storageSeason", "offPeak")}><b>淡季</b><small>1–9 月</small></button>
                  <button type="button" className={input.storageSeason === "peak" ? "active" : ""} aria-pressed={input.storageSeason === "peak"} onClick={() => update("storageSeason", "peak")}><b>旺季</b><small>10–12 月</small></button>
                </div>
                <p>{packageProfile.valid
                  ? `当前：${storageSeasonLabel(result.storageRates.season)} · ${input.dangerousGoods ? "危险品" : "普通商品"} · ${packageProfile.sizeTierName} · $${money(result.storageRates.baseRate)}/cu ft`
                  : `已选${input.storageSeason === "peak" ? "旺季" : "淡季"}；补齐包装尺寸与重量后自动匹配 Standard-size / Oversize 费率。`}</p>
                <small className="storage-season-forecast-note">当前月和推演首月按所选季节；后续月份按日历自动跨季。</small>
              </div>
              <label className="inventory-check-row">
                <input type="checkbox" checked={input.agedSurchargeEarlyTierExempt} onChange={(event) => update("agedSurchargeEarlyTierExempt", event.target.checked)} />
                <span><b>服饰 / 鞋 / 箱包 / 珠宝 / 手表</b><small>181–270 天老化库存附加费豁免；271 天起正常计费</small></span>
              </label>
              <div className="custom-rate-row">
                <label className="inventory-check-row compact">
                  <input type="checkbox" checked={input.customAgedRate !== null} onChange={(event) => update("customAgedRate", event.target.checked ? result.agedRates.volumeRate : null)} />
                  <span><b>手动老化库存体积费率</b><small>只覆盖 $/cu ft；366 天以上最低每件费仍保留</small></span>
                </label>
                {input.customAgedRate !== null && <label className="rate-input"><span>$ / cu ft</span><input type="number" min="0" step="0.01" value={input.customAgedRate} onChange={(event) => update("customAgedRate", numeric(event.target.value))} /></label>}
              </div>
            </div>

            <section className="inventory-form-section inventory-exit-inputs" aria-labelledby="inventory-exit-title">
              <div className="section-label" id="inventory-exit-title"><PackageMinus size={15} /> 库存处理方案
                <small>点击 ⓘ 查看填写说明</small>
              </div>
              <div className="inventory-horizon">
                <div className="field-label">
                  <span><label htmlFor="inventory-months">推演月数（1–24）</label>
                    {fieldHelp("horizon", "推演月数")}<RequiredBadge label="持有费必填" /></span>
                  <span id="inventory-months-purpose">从当前月份起，想看未来几个月的仓储费和老化费？</span>
                  <input id="inventory-months" type="number" min="1" max="24" step="1" placeholder="看一个季度填 3，看一年填 12"
                    aria-describedby="inventory-months-purpose inventory-horizon-hint"
                    value={numberInputValue(input.forecastMonths)} onChange={(event) => update("forecastMonths", integer(event.target.value))} />
                </div>
                <p id="inventory-horizon-hint">
                  {input.forecastMonths > 24 && "超过上限，按 24 个月计算。"}
                  {horizonHint(input, result)} <b>只做 05 可留空，另填清货天数。</b>
                </p>
              </div>
              <div className="field-label">
                <span><label htmlFor="inventory-remove-qty">移除数量（件）</label>{fieldHelp("removalQty", "移除数量")}</span>
                <input id="inventory-remove-qty" type="number" min="0" step="1" placeholder="准备退回或弃置的件数"
                  aria-describedby="inventory-remove-hint" value={numberInputValue(input.removalQuantity)}
                  onChange={(event) => update("removalQuantity", integer(event.target.value))} />
                <small className="exit-hint" id="inventory-remove-hint">
                  {result.removalQuantity > 0
                    ? `当前 ${input.currentInventory} 件，${removalLabel} ${result.removalQuantity} 件后，FBA 还剩 ${input.currentInventory - result.removalQuantity} 件。`
                    : "填现在要从 FBA 移出的件数。留空或填 0 跳过移除方案。"}
                </small>
              </div>
              <div className="field-label">
                <span>移除方式{fieldHelp("exitMode", "移除方式")}</span>
                <div className="tier-segment exit-mode" role="group" aria-label="库存移除方式" aria-describedby="inventory-mode-hint">
                  <button type="button" className={!disposal ? "active" : ""} aria-pressed={!disposal} onClick={() => update("removalMode", "return")}><b>退回仓库</b><small>收回货物，可转售</small></button>
                  <button type="button" className={disposal ? "active" : ""} aria-pressed={disposal} onClick={() => update("removalMode", "dispose")}><b>弃置</b><small>不退回，回款为 $0</small></button>
                </div>
                <div className={disposal ? "exit-choice is-disposal" : "exit-choice"} id="inventory-mode-hint" role="status">
                  {disposal ? <><b>弃置就是放弃这批货。</b>由 Amazon 处理，货物不退回，回款为 $0。平台移除费另计。</>
                    : <>Amazon 把货退到指定仓库，之后可自行转售。平台移除费另扣。</>}
                  {removalConfigured && <div>移除费 {result.removalQuantity} 件 × {dollars(result.removalFeePerUnit)}，预计支出 <b>{outcome(-result.removalTotalFee)}</b></div>}
                  <small>这里只做测算，不会向 Amazon 提交申请。</small>
                </div>
              </div>
              {!disposal && <div className="field-label">
                <span><label htmlFor="inventory-resale">退回后预计净回款（$/件，选填）</label>{fieldHelp("resale", "退回后预计净回款")}</span>
                <input id="inventory-resale" aria-describedby="inventory-resale-hint" type="number" step="0.01" placeholder="留空只算仓储净节省" value={input.removalRecoveryPerUnit ?? ""} onChange={(event) => update("removalRecoveryPerUnit", event.target.value === "" ? null : Number(event.target.value))} />
                <small className="exit-hint" id="inventory-resale-hint">每件报价减去运输、海外仓等后续费用。未知可留空，确定无回款填 0。无需再扣平台移除费。</small>
              </div>}
              <div className="exit-option">
                <label className="inventory-check-row">
                  <input type="checkbox" disabled={input.dangerousGoods} checked={input.dangerousGoods || !!input.specialHandling} onChange={(event) => update("specialHandling", event.target.checked)} />
                  <span><b>特殊处理商品</b><small>{input.dangerousGoods ? "危险品自动按特殊处理计费，不能批清。" : "按卖家后台认定勾选。移除与批清用大件费档，仓储尺寸不变。"}</small></span>
                </label>
                {fieldHelp("special", "特殊处理商品")}
              </div>
              <div className="custom-rate-row removal-rate-row">
                <div className="exit-option">
                  <label className="inventory-check-row">
                    <input type="checkbox" checked={input.customRemovalFee !== null} onChange={(event) => update("customRemovalFee", event.target.checked ? (packageProfile.valid ? result.removalFeePerUnit : undefined) : null)} />
                    <span><b>手动单件移除费</b><small>{input.customRemovalFee === null
                      ? "默认按尺寸和计费重估算。有后台实际单价时再勾选。"
                      : "填 0 表示免收，留空待填。取消勾选恢复自动。"}</small></span>
                  </label>
                  {fieldHelp("fee", "手动单件移除费")}
                </div>
                {input.customRemovalFee !== null && <label className="rate-input"><span>$ / 件</span><input aria-label="手动移除费金额" type="number" min="0" step="0.01" value={input.customRemovalFee ?? ""} onChange={(event) => update("customRemovalFee", event.target.value === "" ? undefined : numeric(event.target.value))} /></label>}
              </div>
              <div className="section-label exit-liquidation-title"><TrendingDown size={15} /> 批量清货对照</div>
              {input.dangerousGoods ? <p className="exit-hint">{liquidationStatusText}</p> : <>
                <small className="exit-hint">批清是将货交给清算商，扣费后可能有回款。与上方移除方案分开试算，比较时建议填相同件数。</small>
                <div className="field-label">
                  <span><label htmlFor="inventory-liquidate-qty">清货数量（件）</label>{fieldHelp("qty", "清货数量")}</span>
                  <input id="inventory-liquidate-qty" aria-describedby="inventory-liquidate-hint" type="number" min="0" step="1" placeholder="现在准备批清的件数" value={numberInputValue(input.liquidationQuantity)} onChange={(event) => update("liquidationQuantity", integer(event.target.value))} />
                  <small className="exit-hint" id="inventory-liquidate-hint">
                    {result.liquidationQuantity > 0 ? `批清 ${result.liquidationQuantity} 件后，FBA 还剩 ${input.currentInventory - result.liquidationQuantity} 件。` : "留空或填 0 跳过本方案。"}
                    05 自动按期末余货批清，不用这里的件数。
                  </small>
                </div>
                {canMatchQuantities && <button type="button" className="sync-exit-qty" onClick={() => update("liquidationQuantity", result.removalQuantity)}>按移除数量对比批清（{result.removalQuantity} 件）</button>}
                <div className="field-label">
                  <span><label htmlFor="inventory-recovery-rate">预计回收率（按售价）</label>{fieldHelp("recovery", "预计回收率")}</span>
                  <div className="percent-input"><input id="inventory-recovery-rate" aria-describedby="inventory-recovery-hint" type="number" min="0" max="15" step="0.1" value={numberInputValue(Number((input.recoveryRate * 100).toFixed(2)))} onChange={(event) => update("recoveryRate", Math.min(0.15, numeric(event.target.value) / 100))} /><b>%</b></div>
                  <small className="exit-hint" id="inventory-recovery-hint">{recoveryHint(input)} 05 有余货时也用这个比例。</small>
                </div>
                <div className="liquidation-rate-scenarios" aria-label="清货回收率情景">
                  <span>点击试算回收率</span>
                  {[0.05, 0.075, 0.10].map((rate) => <button className={Math.abs(input.recoveryRate - rate) < 0.0001 ? "active" : ""} type="button" key={rate} onClick={() => update("recoveryRate", rate)}>{number(rate * 100, rate === 0.075 ? 1 : 0)}%</button>)}
                </div>
              </>}
            </section>

          </section>

          <section className="inventory-results" aria-live="polite">
            <div className={`inventory-result-hero decision-${result.decision}`}>
              <div>
                <span className="result-kicker">{explain("holding", "不处理时的未来持有费")}</span>
                <div className="inventory-cost-total">{result.projectedHoldingCostReady ? dollars(result.projectedHoldingCost) : "待计算"}</div>
                <p>{baseline === null ? result.forecastPending : remaining > 0 ? `按 ${result.forecastMonths} 个月计算，期末预计剩余 ${Math.ceil(remaining)} 件，未含后续费用` : `按当前日销，预计第 ${result.forecast.length} 个月售罄，之后停止计费`}</p>
                <div className="fee-meta">
                  <span>库龄 {result.inventoryAgeReady ? `${result.inventoryAgeDays} 天` : "待填写"}</span>
                  <span>可售 {input.averageDailySales === null ? "待填日销" : daysOfSupply(result.daysOfSupply)}</span>
                  <span>{storageSeasonLabel(result.storageRates.season)}</span>
                </div>
              </div>
              <div className="decision-hero-block">
                <small>系统建议</small>
                <strong>{result.decisionTitle}</strong>
                <p>{result.decisionReason}</p>
              </div>
              <div className="inventory-hero-actions">
                <button type="button" onClick={copyResult}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "已复制" : "复制"}</button>
                <button type="button" onClick={() => exportInventoryWorkbook(input, result, isDemo)}><FileSpreadsheet size={15} /> Excel</button>
                <button type="button" onClick={() => exportInventoryCsv(input, result, isDemo)}><Download size={15} /> CSV</button>
              </div>
            </div>

            <div className="inventory-summary-grid">
              <div><span>{explain("volume")}</span><strong>{packageProfile.dimensionsValid ? <>{number(result.totalVolume)}<small> ft³</small></> : "—"}</strong></div>
              <div><span>{explain("monthly")}</span><strong>{packageProfile.valid ? dollars(result.monthlyStorageFee) : "—"}</strong></div>
              <div><span>{explain("aging")}</span><strong>{result.agedCalculationReady ? dollars(result.agedInventoryFee) : "—"}</strong></div>
              <div><span>{explain("value")}</span><strong>{input.unitCost && input.currentInventory ? dollars(result.remainingInventoryValue) : "—"}</strong></div>
            </div>

            <article className="inventory-section">
              <div className="inventory-section-heading">
                <div><span>01</span><div><h2>月仓储费推算</h2><p>当前库存 × 单件体积 × 月费率</p></div></div>
                <a href={OFFICIAL_STORAGE_RULE} target="_blank" rel="noreferrer">查看规则 <ExternalLink size={12} /></a>
              </div>
              <div className="inventory-metric-strip four">
                <div><small>当前库存</small><strong>{input.currentInventory} 件</strong></div>
                <div><small>单件体积（自动）</small><strong>{packageProfile.dimensionsValid ? `${number(packageProfile.unitVolumeCuFt, 4)} cu ft` : "—"}</strong></div>
                <div><small>基础费率</small><strong>${money(result.storageRates.baseRate)} / cu ft</strong></div>
                <div><small>库容附加费率</small><strong>${money(result.storageRates.utilizationRate)} / cu ft</strong></div>
              </div>
              <div className="inventory-invoice">
                <div><span>库存总体积</span><b>{packageProfile.dimensionsValid ? `${input.currentInventory} × ${number(packageProfile.unitVolumeCuFt, 4)} = ${number(result.totalVolume)} cu ft` : "待补齐包装尺寸"}</b></div>
                <div><span>基础月仓储费</span><b>{dollars(result.monthlyBaseStorageFee)}</b></div>
                <div><span>库容利用率附加费</span><b>{dollars(result.monthlyUtilizationSurcharge)}</b></div>
                <div className="total"><span>{explain("monthly", "预计当月仓储费")}</span><b>{dollars(result.monthlyStorageFee)}</b></div>
              </div>
            </article>

            <article className="inventory-section">
              <div className="inventory-section-heading">
                <div><span>02</span><div><h2>长期仓储费 / 老化库存</h2><p>按当前库龄匹配费率，体积费与最低每件费取较高值</p></div></div>
                <a href={OFFICIAL_AGED_INVENTORY_RULE} target="_blank" rel="noreferrer">2026 费率 <ExternalLink size={12} /></a>
              </div>
              <div className="aged-status-row">
                <div><Clock3 size={20} /><span><small>当前库龄</small><strong>{result.inventoryAgeReady ? `${result.inventoryAgeDays} 天` : "待填写入仓日期"}</strong></span></div>
                <div><CalendarDays size={20} /><span><small>计费档位</small><strong>{result.agedCalculationReady ? result.agedRates.ageBand : "待计算"}</strong></span></div>
                <div><Warehouse size={20} /><span><small>老化库存数量</small><strong>{result.agedCalculationReady ? `${result.agedInventoryQuantity} 件` : "—"}</strong></span></div>
              </div>
              <div className="aged-comparison">
                <div><small>体积口径</small><strong>{result.agedCalculationReady ? dollars(result.agedVolumeFee) : "—"}</strong><span>{result.agedCalculationReady ? packageProfile.dimensionsValid ? `${result.agedInventoryQuantity} × ${number(packageProfile.unitVolumeCuFt, 4)} × $${money(result.agedRates.volumeRate)}` : "待补齐包装尺寸" : "待填写入仓日期"}</span></div>
                <b>取较高值</b>
                <div><small>最低每件口径</small><strong>{result.agedCalculationReady ? dollars(result.agedMinimumFee) : "—"}</strong><span>{result.agedCalculationReady ? `${result.agedInventoryQuantity} × $${money(result.agedRates.minimumPerUnit)}` : "待填写入仓日期"}</span></div>
                <div className="aged-selected"><small>预计老化库存费</small><strong>{result.agedCalculationReady ? dollars(result.agedInventoryFee) : "—"}</strong></div>
              </div>
              {!result.agedCalculationReady && <p className="inventory-rule-note"><Info size={14} /> 请填写入仓日期；缺少日期时不把库存默认当作 0 天，也不推演老化库存费。</p>}
              {result.inventoryAgeReady && input.agedSurchargeEarlyTierExempt && result.inventoryAgeDays >= 181 && result.inventoryAgeDays <= 270 && <p className="inventory-rule-note"><Info size={14} /> 当前属于 181–270 天豁免档，服饰、鞋、箱包、珠宝和手表不收该档老化库存附加费。</p>}
              {input.customAgedRate === null && result.inventoryAgeReady && result.inventoryAgeDays >= 181 && result.inventoryAgeDays <= 365 && <p className="inventory-rule-note"><Info size={14} /> 181–365 天档位已内置；费率变化时可在左侧启用“手动老化库存体积费率”覆盖。</p>}
              <p className="inventory-rule-note neutral"><Info size={14} /> 当前按单一入仓日期估算；Amazon 实际按每月 15 日快照与 FIFO 库龄分布计费。</p>
            </article>

            <div className="inventory-guide-strip">
              <div><b>怎么看这笔账</b><p>批清净回款是平台扣费后的结算金额。加上未来少付的仓储费，得到预计现金变化。用净回款减去采购和头程，得到批清损益。</p></div>
              {explain("net", "字段说明与算式")}
            </div>
            <div className="exit-plan-grid">
              <article className="exit-plan removal-plan">
                <div className="exit-plan-title"><PackageMinus size={20} /><div><h2>库存移除方案 · {removalLabel}</h2><p>按移除后的剩余件数重新推演持有费</p></div></div>
                <div className="exit-plan-amount">
                  <span>{explain("savings", (result.removalNetSavings ?? 0) < 0 ? "移除后额外支出" : "移除后净节省")}</span>
                  <strong>{outcome(result.removalNetSavings)}</strong>
                  <small>{!result.removalQuantity ? "请填写移除数量" : !result.removalFeeReady ? removalRateDetail(input, result)
                    : result.forecastPending || `节省持有费 ${dollars(result.removalHoldingSavings)} − 移除费 ${dollars(result.removalTotalFee)}`}</small>
                </div>
                <dl>
                  <div><dt>{explain("removalQty", "移除 / 剩余")}</dt><dd>{result.removalQuantity} 件 / {input.currentInventory - result.removalQuantity} 件</dd></div>
                  <div><dt>{explain("weight", "计费档位")}</dt><dd>{feeTier} {packageProfile.valid && `· ${packageProfile.shippingWeightLb} lb`}</dd></div>
                  <div><dt>{explain("fee")}</dt><dd>{result.removalFeeReady ? dollars(result.removalFeePerUnit) : "—"}<small className="exit-rate-detail">{removalRateDetail(input, result)}</small></dd></div>
                  <div className="net"><dt>{explain("removalTotal")}</dt><dd>{removalConfigured ? outcome(-result.removalTotalFee) : "—"}</dd></div>
                  <div><dt>{explain("holding", "原库存持有费")}</dt><dd>{dollars(baseline)}</dd></div>
                  <div><dt>{explain("afterRemoval")}</dt><dd>{dollars(result.holdingAfterRemoval)}</dd></div>
                  <div className="math-inline"><dt>{explain("removalSaved", "预计节省的未来仓储费")}</dt><dd>{outcome(result.removalHoldingSavings)}</dd>
                    <small>{result.removalHoldingSavings === null ? "不处理时的持有费 − 剩余库存持有费" : `${dollars(baseline)} − ${dollars(result.holdingAfterRemoval)} ≈ ${dollars(result.removalHoldingSavings)}，仅为预计少付的费用`}</small>
                  </div>
                  <div><dt>{explain("perRemoval")}</dt><dd>{result.removalNetSavings === null ? "—" : outcome(result.removalNetSavings / result.removalQuantity)}</dd></div>
                  <div><dt>{explain("resale")}</dt><dd>{result.removalRecoveryPerUnit === null ? "未填写" : outcome(result.removalRecoveryPerUnit)}</dd></div>
                  <div className="net math-inline"><dt>{explain("removalCash", "预计现金变化")}</dt><dd>{outcome(result.removalCashImpact)}</dd>
                    <small>移除后净节省 + 回款合计</small>
                  </div>
                </dl>
                <p>{disposal ? "弃置后无可回收货值。请在提交前确认商品适合弃置。" : "退回后货权保留。净节省只计算少付的持有费与平台移除费。填写退回后净回款，可进一步对比批清。"}</p>
                <a href={OFFICIAL_REMOVAL_RULE} target="_blank" rel="noreferrer">Amazon 移除与弃置费率 <ExternalLink size={12} /></a>
              </article>


              <article className="exit-plan liquidation-plan">
                <div className="exit-plan-title"><TrendingDown size={20} /><div><h2>批量清货方案</h2><p>毛回收扣除佣金和处理费，采购与头程另算损益</p></div></div>
                <div className="exit-plan-amount">
                  <span>{explain("net")}</span>
                  <strong>{result.liquidationRecoveryReady ? outcome(result.liquidationNetRecovery) : "—"}</strong>
                  <small>{result.liquidationRecoveryReady ? <>{outcome(result.liquidationNetRecoveryPerUnit)} / 件 × {result.liquidationQuantity} 件 · 已扣佣金和处理费</> : liquidationStatusText}</small>
                  {result.liquidationRecoveryReady && <small>毛回收 {dollars(result.liquidationGrossRecovery)} − 佣金 {dollars(result.liquidationReferralFee)} − 处理费 {dollars(result.liquidationProcessingFee)}</small>}
                </div>

                <dl>
                  <div><dt>{explain("qty", "清货数量")}</dt><dd>{result.liquidationQuantity || "—"} 件</dd></div>
                  <div><dt>{explain("recovery", "平均售价 × 回收率")}</dt><dd>{input.averageSellingPrice > 0 ? `$${money(input.averageSellingPrice)} × ${Number((input.recoveryRate * 100).toFixed(2))}%` : "—"}</dd></div>
                  <div><dt>{explain("gross")}</dt><dd>{result.liquidationRecoveryReady ? outcome(result.liquidationGrossRecovery) : "—"}</dd></div>
                  <div><dt>{explain("referral")}</dt><dd>{result.liquidationRecoveryReady ? outcome(-result.liquidationReferralFee) : "—"}</dd></div>
                  <div><dt>{explain("processing")}</dt><dd>{result.liquidationRecoveryReady ? outcome(-result.liquidationProcessingFee) : "—"} <small>{result.liquidationRecoveryReady ? `(${packageProfile.shippingWeightLb} lb · $${money(result.liquidationProcessingFeePerUnit)}/件)` : ""}</small></dd></div>
                  <div><dt>{explain("platform")}</dt><dd>{result.liquidationRecoveryReady ? outcome(-result.liquidationAmazonFees) : "—"}</dd></div>
                  <div className="math-inline"><dt>{explain("clearSaved", "预计节省的未来仓储费")}</dt><dd>{outcome(result.liquidationHoldingSavings)}</dd>
                    <small>{result.liquidationHoldingSavings === null ? "不处理时的持有费 − 剩余库存持有费" : `${dollars(baseline)} − ${dollars(result.holdingAfterLiquidation)} ≈ ${dollars(result.liquidationHoldingSavings)}，仅为预计少付的费用`}</small>
                  </div>
                  <div className="net math-inline"><dt>{explain("clearCash", "预计现金变化")}</dt><dd>{outcome(result.liquidationCashImpact)}</dd>
                    <small>预计节省的仓储费 + 批清净回款</small>
                  </div>

                  <div><dt>{explain("product")}</dt><dd>{result.liquidationConfigured ? outcome(-result.liquidationProductCost) : "—"}</dd></div>
                  <div><dt>{explain("freight")}</dt><dd>{result.liquidationConfigured ? outcome(-result.liquidationFirstMileCost) : "—"}</dd></div>
                  <div className="net math-inline"><dt>{explain("pnl")}</dt><dd>{result.liquidationConfigured ? outcome(result.liquidationPnl) : "—"}<small className="exit-rate-detail">{result.liquidationConfigured && <>{outcome(result.liquidationPnlPerUnit)} / 件</>}</small></dd>
                    <small>批清净回款 − 采购成本 − 头程成本，不计仓储节省</small>
                  </div>
                </dl>
                <p>{result.liquidationConfigured ? "批清损益已扣采购和头程，不重复抵扣仓储费。实际回收以清算商结算为准。" : liquidationStatusText}</p>

                <a href={OFFICIAL_LIQUIDATION_RULE} target="_blank" rel="noreferrer">Amazon FBA Liquidations <ExternalLink size={12} /></a>
              </article>
            </div>

            <article className="inventory-section cost-summary-section">
              <div className="inventory-section-heading">
                <div><span>03</span><div><h2>库存处理方案对比</h2><p>以不处理为基准，按两种方案各自的剩余库存重算</p></div></div>
                {canMatchQuantities && <button className="sync-exit-qty" type="button" onClick={() => update("liquidationQuantity", result.removalQuantity)}>统一为 {result.removalQuantity} 件</button>}
              </div>
              <div className="exit-comparison">
                <table>
                  <thead><tr><th>项目</th><th>不处理</th><th>{removalLabel} {result.removalQuantity} 件</th><th>{input.dangerousGoods ? "不可批清" : `批清 ${result.liquidationQuantity} 件`}</th></tr></thead>
                  <tbody>
                    <tr><th>{explain("remaining")}</th><td>{input.currentInventory} 件</td><td>{result.removalQuantity ? `${input.currentInventory - result.removalQuantity} 件` : "—"}</td><td>{result.liquidationQuantity ? `${input.currentInventory - result.liquidationQuantity} 件` : "—"}</td></tr>
                    <tr><th>{explain("costs")}</th><td>{dollars(baseline)}</td><td>{dollars(result.holdingAfterRemoval)}</td><td>{dollars(result.holdingAfterLiquidation)}</td></tr>
                    <tr><th>{explain("saved", "预计节省仓储费")}</th><td>基准</td><td>{outcome(result.removalHoldingSavings)}</td><td>{outcome(result.liquidationHoldingSavings)}</td></tr>
                    <tr><th>{explain("exit")}</th><td>—</td><td>{!removalConfigured ? "—" : result.removalRecoveryPerUnit === null ? "待填净回款" : outcome(result.removalRecoveryPerUnit * result.removalQuantity - result.removalTotalFee)}</td><td>{result.liquidationRecoveryReady ? outcome(result.liquidationNetRecovery) : "—"}</td></tr>
                    <tr><th>{explain("cash")}</th><td>基准</td><td>{outcome(result.removalCashImpact)}</td><td>{outcome(result.liquidationCashImpact)}</td></tr>
                  </tbody>
                </table>
              </div>
              {!disposal && result.removalBreakEvenRecoveryPerUnit !== null && <p className="exit-break-even">
                <span>{explain("threshold", "同量持平价")}　退回后净回款达到 <strong>{outcome(result.removalBreakEvenRecoveryPerUnit)} / 件</strong> 即与批清持平</span>
                <small>平台移除费 {dollars(result.removalFeePerUnit)} 加上批清单件净回款 {outcome(result.liquidationNetRecoveryPerUnit)}。高于此金额，退回更划算。</small>
              </p>}
              <p className="inventory-rule-note neutral"><Info size={14} /> 预计现金变化 = 预计节省的未来仓储费 + 退出净收支。正数表示现金改善，未扣除放弃的销售回款。两个方案各自独立，不能相加。采购与头程只用于计算批清损益。</p>
            </article>


            <article className="inventory-section forecast-section">
              <div className="inventory-section-heading">
                <div><span>04</span><div><h2>{explain("forecast", "不处理时的月度持有费")}</h2><p>每月按 30 天销量和月均库存估算，首月按所选季节，后续按日历跨季</p></div></div>
                <strong>{result.projectedHoldingCostReady ? `合计 ${dollars(result.projectedHoldingCost)}` : "合计待计算"}</strong>
              </div>
              <div className="forecast-table-wrap">
                <table className="forecast-table">
                  <thead><tr><th>月份</th><th>月初库存</th><th>月末库存</th><th>预计库龄</th><th>仓储费</th><th>老化费</th><th>月度合计</th><th>成本趋势</th></tr></thead>
                  <tbody>
                    {result.forecast.map((row) => <tr key={row.month}>
                      <td><b>{row.month}</b><small className="forecast-season">{row.storageSeason === "peak" ? "旺季" : "淡季"}</small></td>
                      <td>{number(row.openingInventory)} 件</td>
                      <td>{number(row.closingInventory)} 件</td>
                      <td>{row.ageKnown ? `${row.ageDays} 天` : "—"}</td>
                      <td>{dollars(row.storageFee)}</td>
                      <td>{row.ageKnown ? dollars(row.agedFee) : "—"}</td>
                      <td><b>{row.ageKnown ? dollars(row.totalFee) : "—"}</b></td>
                      <td>{row.ageKnown ? <div className="forecast-bar"><i style={{ width: `${Math.max(2, (row.totalFee / maxForecastFee) * 100)}%` }} /></div> : "—"}</td>
                    </tr>)}
                  </tbody>
                </table>
                {result.forecast.length === 0 && <div className="empty-table">{result.forecastPending || "当前没有可推演库存。"}</div>}
              </div>
            </article>

            <article className={`decision-panel decision-${result.decision}`}>
              <Sparkles size={24} />
              <div><span>库存处理决策参考</span><h2>{result.decisionTitle}</h2><p>{result.decisionReason}</p></div>
              <div className="decision-comparison">
                <div><small>{explain("holding","原库存持有费")}</small><b>{dollars(baseline)}</b></div>
                <div><small>{explain("savings","移除净节省")}</small><b>{outcome(result.removalNetSavings)}</b></div>
                <div><small>{explain("net","批清净回款")}</small><b>{result.liquidationRecoveryReady ? outcome(result.liquidationNetRecovery) : "—"}</b></div>

              </div>
            </article>

            <ClearanceConclusion key={clearanceVersion} {...clearanceProps} base={result} copy={writeClipboard} />

            <div className="warning-list inventory-warnings">
              {result.warnings.map((warning) => <p key={warning}><AlertTriangle size={14} />{warning}</p>)}
            </div>

            <footer className="source-footer inventory-source-footer">
              <span>规则来源 · Amazon US 2026</span>
              <a href={OFFICIAL_STORAGE_RULE} target="_blank" rel="noreferrer">Monthly storage fees <ExternalLink size={12} /></a>
              <a href={OFFICIAL_AGED_INVENTORY_RULE} target="_blank" rel="noreferrer">Aged inventory surcharge <ExternalLink size={12} /></a>
              <a href={OFFICIAL_REMOVAL_RULE} target="_blank" rel="noreferrer">Removal & liquidation <ExternalLink size={12} /></a>
              <a href={OFFICIAL_LIQUIDATION_RULE} target="_blank" rel="noreferrer">FBA Liquidations P&amp;L <ExternalLink size={12} /></a>
            </footer>
          </section>
        </div>
      </div>
    </main>
  );
}

export default InventoryCostSimulator;
