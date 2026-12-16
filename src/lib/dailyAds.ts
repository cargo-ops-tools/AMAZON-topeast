import { calculateSalesPlan, type SalesPlanAssumptions } from "./salesPlan";

// Calculate once with the monthly model. Divide totals by the actual calendar
// days, leaving its per-unit costs, percentages and missing values untouched.
export function calculateDailyAds(
  assumptions: SalesPlanAssumptions,
  month: string,
  targetDailyUnits: number,
  naturalOrderShare: number,
  cpo: number,
  cpc: number,
  otherVariableCostRateOverride: number | null = null,
) {
  const [m] = calculateSalesPlan(assumptions, [{
    id: "daily", month, stage: "", action: "", targetDailyUnits,
    naturalOrderShare, cpo, cpc, otherVariableCostRateOverride,
  }]).months;
  const daily = (value: number | null) => value === null ? null : value / m.days;
  return {
    q: targetDailyUnits, s: naturalOrderShare, cpo, cpc,
    nat: daily(m.naturalUnits), ad: daily(m.adUnits),
    sp: daily(m.adSpend), click: daily(m.adClicks), sale: daily(m.salesRevenue),
    before: daily(m.profitBeforeAds), gp: daily(m.monthlyProfit),
    be: m.monthlyBreakEvenCpo, m,
  };
}
