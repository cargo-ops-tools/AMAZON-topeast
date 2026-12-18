import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Clock3,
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
} from "lucide-react";
import {
  calculateInventoryCosts,
  getStorageSeasonFromDate,
  type InventoryInput,
  type InventoryResult,
} from "./lib/inventory";
import { numberInputValue } from "./lib/input";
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

function signedMoney(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}$${money(Math.abs(value))}`;
}

function outflowMoney(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const cost = Math.max(0, value);
  return cost > 0 ? `−$${money(cost)}` : "$0.00";
}

function amount(value: number | null, signed = false): string {
  if (value === null) return "—";
  return signed ? signedMoney(value) : `$${money(value)}`;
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

async function writeClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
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
    { 分区: "移除方案", 项目: "可省持有费（$）", 数值: forecastValue(result.removalHoldingSavings) },
    { 分区: "移除方案", 项目: "净节省（持有费节省减移除费，$）", 数值: forecastValue(result.removalNetSavings) },
    { 分区: "移除方案", 项目: "平均每件净节省（$）", 数值: result.removalNetSavings === null ? "—" : money(result.removalNetSavings / result.removalQuantity) },
    { 分区: "移除方案", 项目: "退回后净回款（未扣移除费，$/件）", 数值: forecastValue(result.removalRecoveryPerUnit) },
    { 分区: "移除方案", 项目: "计入回款后的现金变化（$）", 数值: forecastValue(result.removalCashImpact) },
    { 分区: "清货方案", 项目: "测算状态", 数值: result.liquidationConfigured ? "已计算批清损益" : result.liquidationRecoveryReady ? "已计算净回款" : recoveryPending },
    { 分区: "清货方案", 项目: "清货数量（件）", 数值: result.liquidationQuantity },
    { 分区: "清货方案", 项目: "ASP（$/件）", 数值: input.averageSellingPrice > 0 ? money(input.averageSellingPrice) : recoveryPending },
    { 分区: "清货方案", 项目: "回收率", 数值: `${number(input.recoveryRate * 100, 1)}%` },
    { 分区: "清货方案", 项目: "Amazon Shipping Weight（lb）", 数值: profile.valid ? number(profile.shippingWeightLb, 1) : recoveryPending },
    { 分区: "清货方案", 项目: "Processing fee（$/件）", 数值: result.liquidationRecoveryReady ? money(result.liquidationProcessingFeePerUnit) : recoveryPending },
    { 分区: "清货方案", 项目: "预计毛回收（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationGrossRecovery) : recoveryPending },
    { 分区: "清货方案", 项目: "Referral fee 15%（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationReferralFee) : recoveryPending },
    { 分区: "清货方案", 项目: "Processing fee 合计（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationProcessingFee) : recoveryPending },
    { 分区: "清货方案", 项目: "Amazon 费用合计（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationAmazonFees) : recoveryPending },
    { 分区: "清货方案", 项目: "预计净回收（$）", 数值: result.liquidationRecoveryReady ? money(result.liquidationNetRecovery) : recoveryPending },
    { 分区: "清货方案", 项目: "批清净回款（$/件）", 数值: result.liquidationRecoveryReady ? money(result.liquidationNetRecoveryPerUnit) : recoveryPending },
    { 分区: "清货方案", 项目: "剩余库存持有费（$）", 数值: forecastValue(result.holdingAfterLiquidation) },
    { 分区: "清货方案", 项目: "可省持有费（$）", 数值: forecastValue(result.liquidationHoldingSavings) },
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
  const [copied, setCopied] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const result = useMemo(() => calculateInventoryCosts(input), [input]);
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
    { label: "未来持有成本推演月数大于 0", met: input.forecastMonths > 0 },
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
    setIsDemo(true);
  };

  const reset = () => {
    setInput(createDefaultInput());
    setIsDemo(false);
  };

  return (
    <main className="main-content inventory-main">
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
        description="基础库存、库龄、包装和推演周期齐全后，才能形成完整持有成本判断。"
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
                <label className="field-label"><span>ASP / 平均售价（$/件）<RequiredBadge label="清货时必填" /></span><input type="number" min="0" step="0.01" value={numberInputValue(input.averageSellingPrice)} onChange={(event) => update("averageSellingPrice", numeric(event.target.value))} /></label>
                <label className="field-label"><span>采购成本（$/件）<RequiredBadge label="批清损益用" /></span><input type="number" min="0" step="0.01" value={numberInputValue(input.unitCost)} onChange={(event) => update("unitCost", numeric(event.target.value))} /></label>
                <label className="field-label"><span>头程成本（$/件，可填 0）<RequiredBadge label="批清损益用" /></span><input type="number" min="0" step="0.01" value={input.firstMileCostPerUnit ?? ""} onChange={(event) => update("firstMileCostPerUnit", event.target.value === "" ? null : numeric(event.target.value))} /></label>
                <label className="field-label"><span>入仓日期<RequiredBadge /></span><input type="date" value={input.inboundDate} onChange={(event) => update("inboundDate", event.target.value)} /></label>
                <label className="field-label"><span>当前日期<RequiredBadge /></span><input type="date" value={input.currentDate} onChange={(event) => {
                  const currentDate = event.target.value;
                  setInput((current) => ({ ...current, currentDate, storageSeason: currentDate ? getStorageSeasonFromDate(currentDate) : current.storageSeason }));
                }} /></label>
              </div>
            </div>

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
                  <div><small>Dimensional Weight</small><strong>{packageProfile.valid ? `${number(packageProfile.dimensionalWeightLb, 2)} lb` : "—"}</strong></div>
                  <div><small>Amazon Size Tier</small><strong>{packageProfile.valid ? packageProfile.sizeTierName : "—"}</strong></div>
                  <div className="shipping-weight-result"><small>Shipping Weight</small><strong>{packageProfile.valid ? `${number(packageProfile.shippingWeightLb, packageProfile.shippingWeightLb < 1 ? 1 : 0)} lb` : "—"}</strong></div>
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

            <div className="inventory-form-section">
              <div className="section-label"><PackageMinus size={15} /> 库存处理方案</div>
              <div className="inventory-form-grid">
                <label className="field-label"><span>推演月数（1–24）<RequiredBadge /></span><input type="number" min="1" max="24" step="1" value={numberInputValue(input.forecastMonths)} onChange={(event) => update("forecastMonths", integer(event.target.value))} /></label>
                <label className="field-label"><span>移除数量（件）</span><input type="number" min="0" step="1" value={numberInputValue(input.removalQuantity)} onChange={(event) => update("removalQuantity", integer(event.target.value))} /></label>
              </div>
              {input.forecastMonths > 24 && <small className="exit-hint">本次按上限 24 个月推演。</small>}
              <div className="tier-segment exit-mode" role="group" aria-label="库存移除方式">
                <button type="button" className={!disposal ? "active" : ""} aria-pressed={!disposal} onClick={() => update("removalMode", "return")}><b>退回仓库</b><small>可另行销售</small></button>
                <button type="button" className={disposal ? "active" : ""} aria-pressed={disposal} onClick={() => update("removalMode", "dispose")}><b>弃置</b><small>回款按 0 计</small></button>
              </div>
              {!disposal && <label className="field-label">
                <span>退回后预计净回款（$/件，选填）</span>
                <input type="number" step="0.01" placeholder="留空只算仓储净节省" value={input.removalRecoveryPerUnit ?? ""} onChange={(event) => update("removalRecoveryPerUnit", event.target.value === "" ? null : Number(event.target.value))} />
                <small className="exit-hint">填尾货商报价扣掉海外仓、运输等后续费用的金额。平台移除费由系统另扣。</small>
              </label>}
              <label className="inventory-check-row">
                <input type="checkbox" disabled={input.dangerousGoods} checked={input.dangerousGoods || !!input.specialHandling} onChange={(event) => update("specialHandling", event.target.checked)} />
                <span><b>特殊处理商品</b><small>按后台认定勾选。移除与批清用大件费档，仓储尺寸不变。箱包库龄豁免与此项独立。</small></span>
              </label>
              <div className="custom-rate-row removal-rate-row">
                <label className="inventory-check-row compact">
                  <input type="checkbox" checked={input.customRemovalFee !== null} onChange={(event) => update("customRemovalFee", event.target.checked ? (packageProfile.valid ? result.removalFeePerUnit : undefined) : null)} />
                  <span><b>手动单件移除费</b><small>可填 0，关闭后自动匹配费率</small></span>
                </label>
                {input.customRemovalFee !== null && <label className="rate-input"><span>$ / 件</span><input aria-label="手动移除费金额" type="number" min="0" step="0.01" value={input.customRemovalFee ?? ""} onChange={(event) => update("customRemovalFee", event.target.value === "" ? undefined : numeric(event.target.value))} /></label>}
              </div>
              <div className="section-label"><TrendingDown size={15} /> 批量清货对照</div>
              {input.dangerousGoods ? <p className="exit-hint">{liquidationStatusText}</p> : <>
                <div className="inventory-form-grid">
                  <label className="field-label"><span>清货数量（件）</span><input type="number" min="0" step="1" value={numberInputValue(input.liquidationQuantity)} onChange={(event) => update("liquidationQuantity", integer(event.target.value))} /></label>
                  <label className="field-label"><span>预计回收率（按 ASP）</span><div className="percent-input"><input type="number" min="0" max="15" step="0.1" value={numberInputValue(Number((input.recoveryRate * 100).toFixed(2)))} onChange={(event) => update("recoveryRate", Math.min(0.15, numeric(event.target.value) / 100))} /><b>%</b></div></label>
                </div>
                {canMatchQuantities && <button type="button" className="sync-exit-qty" onClick={() => update("liquidationQuantity", result.removalQuantity)}>按移除数量对比批清（{result.removalQuantity} 件）</button>}
                <div className="liquidation-rate-scenarios" aria-label="清货回收率情景">
                  <span>快速情景</span>
                  {[0.05, 0.075, 0.10].map((rate) => <button className={Math.abs(input.recoveryRate - rate) < 0.0001 ? "active" : ""} type="button" key={rate} onClick={() => update("recoveryRate", rate)}>{number(rate * 100, rate === 0.075 ? 1 : 0)}%</button>)}
                </div>
              </>}
            </div>

          </section>

          <section className="inventory-results" aria-live="polite">
            <div className={`inventory-result-hero decision-${result.decision}`}>
              <div>
                <span className="result-kicker">未来持有成本推演</span>
                <div className="inventory-cost-total">{result.projectedHoldingCostReady ? <><sup>$</sup>{money(result.projectedHoldingCost)}</> : "待计算"}</div>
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
              <div><span>库存总体积</span><strong>{number(result.totalVolume)}<small> cu ft</small></strong></div>
              <div><span>预计月仓储费</span><strong>${money(result.monthlyStorageFee)}</strong></div>
              <div><span>当前老化库存费</span><strong className={result.agedCalculationReady && result.agedInventoryFee > 0 ? "warning-text" : "success-text"}>{result.agedCalculationReady ? `$${money(result.agedInventoryFee)}` : "—"}</strong></div>
              <div><span>当前库存货值</span><strong>${money(result.remainingInventoryValue)}</strong></div>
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
                <div><span>基础月仓储费</span><b>${money(result.monthlyBaseStorageFee)}</b></div>
                <div><span>Storage Utilization Surcharge</span><b>${money(result.monthlyUtilizationSurcharge)}</b></div>
                <div className="total"><span>预计当月仓储费</span><b>${money(result.monthlyStorageFee)}</b></div>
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
                <div><small>体积口径</small><strong>{result.agedCalculationReady ? `$${money(result.agedVolumeFee)}` : "—"}</strong><span>{result.agedCalculationReady ? packageProfile.dimensionsValid ? `${result.agedInventoryQuantity} × ${number(packageProfile.unitVolumeCuFt, 4)} × $${money(result.agedRates.volumeRate)}` : "待补齐包装尺寸" : "待填写入仓日期"}</span></div>
                <b>取较高值</b>
                <div><small>最低每件口径</small><strong>{result.agedCalculationReady ? `$${money(result.agedMinimumFee)}` : "—"}</strong><span>{result.agedCalculationReady ? `${result.agedInventoryQuantity} × $${money(result.agedRates.minimumPerUnit)}` : "待填写入仓日期"}</span></div>
                <div className="aged-selected"><small>预计老化库存费</small><strong>{result.agedCalculationReady ? `$${money(result.agedInventoryFee)}` : "—"}</strong></div>
              </div>
              {!result.agedCalculationReady && <p className="inventory-rule-note"><Info size={14} /> 请填写入仓日期；缺少日期时不把库存默认当作 0 天，也不推演老化库存费。</p>}
              {result.inventoryAgeReady && input.agedSurchargeEarlyTierExempt && result.inventoryAgeDays >= 181 && result.inventoryAgeDays <= 270 && <p className="inventory-rule-note"><Info size={14} /> 当前属于 181–270 天豁免档，服饰、鞋、箱包、珠宝和手表不收该档老化库存附加费。</p>}
              {input.customAgedRate === null && result.inventoryAgeReady && result.inventoryAgeDays >= 181 && result.inventoryAgeDays <= 365 && <p className="inventory-rule-note"><Info size={14} /> 181–365 天档位已内置；费率变化时可在左侧启用“手动老化库存体积费率”覆盖。</p>}
              <p className="inventory-rule-note neutral"><Info size={14} /> 当前按单一入仓日期估算；Amazon 实际按每月 15 日快照与 FIFO 库龄分布计费。</p>
            </article>

            <div className="exit-plan-grid">
              <article className="exit-plan removal-plan">
                <div className="exit-plan-title"><PackageMinus size={20} /><div><h2>库存移除方案 · {removalLabel}</h2><p>按移除后的剩余件数重新推演持有费</p></div></div>
                <div className={`exit-plan-amount ${result.removalNetSavings === null ? "pending" : result.removalNetSavings < 0 ? "extra-cost" : ""}`}>
                  <span>{(result.removalNetSavings ?? 0) < 0 ? "移除后额外支出" : "移除后净节省"}</span>
                  <strong>{amount(result.removalNetSavings, true)}</strong>
                  <small>{!result.removalQuantity ? "请填写移除数量" : !result.removalFeeReady ? removalRateDetail(input, result)
                    : result.forecastPending || `节省持有费 ${amount(result.removalHoldingSavings)} − 移除费 ${amount(result.removalTotalFee)}`}</small>
                </div>
                <dl>
                  <div><dt>移除 / 剩余</dt><dd>{result.removalQuantity} 件 / {input.currentInventory - result.removalQuantity} 件</dd></div>
                  <div><dt>计费档位</dt><dd>{feeTier} {packageProfile.valid && `· ${packageProfile.shippingWeightLb} lb`}</dd></div>
                  <div><dt>单件移除费</dt><dd>{result.removalFeeReady ? amount(result.removalFeePerUnit) : "—"}<small className="exit-rate-detail">{removalRateDetail(input, result)}</small></dd></div>
                  <div className="net"><dt>预计总移除费用</dt><dd>{removalConfigured ? outflowMoney(result.removalTotalFee) : "—"}</dd></div>
                  <div><dt>原库存持有费</dt><dd>{amount(baseline)}</dd></div>
                  <div><dt>剩余库存持有费</dt><dd>{amount(result.holdingAfterRemoval)}</dd></div>
                  <div><dt>可省持有费</dt><dd>{amount(result.removalHoldingSavings)}</dd></div>
                  <div><dt>平均每件净节省</dt><dd>{result.removalNetSavings === null ? "—" : signedMoney(result.removalNetSavings / result.removalQuantity)}</dd></div>
                  <div><dt>{removalLabel}后净回款 / 件</dt><dd>{result.removalRecoveryPerUnit === null ? "未填写" : signedMoney(result.removalRecoveryPerUnit)}</dd></div>
                  <div className="net"><dt>计入回款后的现金变化</dt><dd>{amount(result.removalCashImpact, true)}</dd></div>
                </dl>
                <p>{disposal ? "弃置后无可回收货值。请在提交前确认商品适合弃置。" : "退回后货权保留。净节省只计算少付的持有费与平台移除费。填写退回后净回款，可进一步对比批清。"}</p>
                <a href={OFFICIAL_REMOVAL_RULE} target="_blank" rel="noreferrer">Amazon 移除与弃置费率 <ExternalLink size={12} /></a>
              </article>


              <article className={`exit-plan liquidation-plan ${result.liquidationRecoveryReady ? "is-ready" : "is-pending"}`}>
                <div className="exit-plan-title"><TrendingDown size={20} /><div><h2>批量清货方案</h2><p>毛回收扣除佣金和处理费，采购与头程另算损益</p></div></div>
                <div className={`exit-plan-amount ${result.liquidationRecoveryReady && result.liquidationNetRecovery >= 0 ? "pnl-positive" : "pnl-negative"}`}>
                  <span>预计批清净回款</span>
                  <strong>{result.liquidationRecoveryReady ? signedMoney(result.liquidationNetRecovery) : "—"}</strong>
                  <small>{result.liquidationRecoveryReady ? `${signedMoney(result.liquidationNetRecoveryPerUnit)} / 件 · ${feeTier}` : liquidationStatusText}</small>
                </div>

                <dl>
                  <div><dt>计算数量</dt><dd>{result.liquidationQuantity || "—"} 件</dd></div>
                  <div><dt>ASP × 回收率</dt><dd>{input.averageSellingPrice > 0 ? `$${money(input.averageSellingPrice)} × ${number(input.recoveryRate * 100, 1)}%` : "—"}</dd></div>
                  <div><dt>预计毛回收</dt><dd>{result.liquidationRecoveryReady ? signedMoney(result.liquidationGrossRecovery) : "—"}</dd></div>
                  <div><dt>15% Referral fee</dt><dd>{result.liquidationRecoveryReady ? `−$${money(result.liquidationReferralFee)}` : "—"}</dd></div>
                  <div><dt>Processing fee</dt><dd>{result.liquidationRecoveryReady ? `−$${money(result.liquidationProcessingFee)}` : "—"} <small>{result.liquidationRecoveryReady ? `(${packageProfile.shippingWeightLb} lb · $${money(result.liquidationProcessingFeePerUnit)}/件)` : ""}</small></dd></div>
                  <div><dt>Amazon 费用合计</dt><dd>{result.liquidationRecoveryReady ? `−$${money(result.liquidationAmazonFees)}` : "—"}</dd></div>
                  <div><dt>可省持有费</dt><dd>{amount(result.liquidationHoldingSavings)}</dd></div>
                  <div className="net"><dt>计入回款后的现金变化</dt><dd>{amount(result.liquidationCashImpact, true)}</dd></div>

                  <div><dt>采购成本</dt><dd>{result.liquidationConfigured ? `−$${money(result.liquidationProductCost)}` : "—"}</dd></div>
                  <div><dt>头程成本</dt><dd>{result.liquidationConfigured ? `−$${money(result.liquidationFirstMileCost)}` : "—"}</dd></div>
                  <div className="net"><dt>批清损益</dt><dd>{result.liquidationConfigured ? signedMoney(result.liquidationPnl) : "—"}<small className="exit-rate-detail">{result.liquidationConfigured && `${signedMoney(result.liquidationPnlPerUnit)} / 件`}</small></dd></div>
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
                    <tr><th>剩余库存</th><td>{input.currentInventory} 件</td><td>{result.removalQuantity ? `${input.currentInventory - result.removalQuantity} 件` : "—"}</td><td>{result.liquidationQuantity ? `${input.currentInventory - result.liquidationQuantity} 件` : "—"}</td></tr>
                    <tr><th>预计持有费</th><td>{amount(baseline)}</td><td>{amount(result.holdingAfterRemoval)}</td><td>{amount(result.holdingAfterLiquidation)}</td></tr>
                    <tr><th>可省持有费</th><td>基准</td><td>{amount(result.removalHoldingSavings)}</td><td>{amount(result.liquidationHoldingSavings)}</td></tr>
                    <tr><th>退出净收支</th><td>—</td><td>{!removalConfigured ? "—" : result.removalRecoveryPerUnit === null ? "待填净回款" : signedMoney(result.removalRecoveryPerUnit * result.removalQuantity - result.removalTotalFee)}</td><td>{result.liquidationRecoveryReady ? signedMoney(result.liquidationNetRecovery) : "—"}</td></tr>
                    <tr><th>预计现金变化</th><td>基准</td><td>{amount(result.removalCashImpact, true)}</td><td>{amount(result.liquidationCashImpact, true)}</td></tr>
                  </tbody>
                </table>
              </div>
              {!disposal && result.removalBreakEvenRecoveryPerUnit !== null && <p className="exit-break-even">
                <span>同样处理一件，退回后净回款达到 <strong>{signedMoney(result.removalBreakEvenRecoveryPerUnit).replace(/^\+/, "")} / 件</strong> 即与批清持平</span>
                <small>平台移除费 {amount(result.removalFeePerUnit)} 加上批清单件净回款 {signedMoney(result.liquidationNetRecoveryPerUnit)}。高于此金额，退回更划算。</small>
              </p>}
              <p className="inventory-rule-note neutral"><Info size={14} /> 现金变化 = 可省持有费 + 退出净收支。正数表示现金改善，未扣除放弃的销售回款。两个方案各自独立，不能相加。采购与头程只用于计算批清损益。</p>
            </article>


            <article className="inventory-section forecast-section">
              <div className="inventory-section-heading">
                <div><span>04</span><div><h2>不处理时的月度持有费</h2><p>每月按 30 天销量和月均库存估算，首月按所选季节，后续按日历跨季</p></div></div>
                <strong>{result.projectedHoldingCostReady ? `合计 $${money(result.projectedHoldingCost)}` : "合计待计算"}</strong>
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
                      <td>${money(row.storageFee)}</td>
                      <td>{row.ageKnown ? `$${money(row.agedFee)}` : "—"}</td>
                      <td><b>{row.ageKnown ? `$${money(row.totalFee)}` : "—"}</b></td>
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
                <div><small>原库存持有费</small><b>{amount(baseline)}</b></div>
                <div><small>移除净节省</small><b>{amount(result.removalNetSavings, true)}</b></div>
                <div><small>批清净回款</small><b>{result.liquidationRecoveryReady ? signedMoney(result.liquidationNetRecovery) : "—"}</b></div>

              </div>
            </article>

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
