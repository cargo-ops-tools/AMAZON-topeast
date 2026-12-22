import { useState } from "react";
import { Check, Copy, Plus, X } from "lucide-react";
import NumberInput from "./NumberInput";
import { RequiredBadge } from "./ToolSetupPanel";
import {
  buildClearanceCsv, type calculateClearance, type ClearanceInput,
  type ClearanceCell, type ClearanceDetail,
} from "./lib/clearance";
import { FULFILLMENT_FEE_PERIOD_INFO } from "./lib/fbaFulfillment";
import { roundCurrency, type InventoryInput, type InventoryResult } from "./lib/inventory";
import { dollars, moneyTone, outcome } from "./InventoryMoney";

type ClearanceProps = {
  input: InventoryInput;
  plan: ReturnType<typeof calculateClearance>;
  config: ClearanceInput;
  update: (changes: Partial<ClearanceInput>) => void;
};

function readNumber(raw: string) {
  return raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw);
}

function discountLabel(value: number | null) {
  if (value === null) return "—";
  if (value <= 0 || value > 1) return String(value);
  return value === 1 ? "不打折" : `${Number((value * 10).toPrecision(12))} 折`;
}

function combination(detail: ClearanceDetail) {
  return `${detail.dailySales} 件/天 × ${discountLabel(detail.discount)}`;
}

function ScenarioFields({ discount = false, values, onChange }: {
  discount?: boolean;
  values: (number | null)[];
  onChange: (values: (number | null)[]) => void;
}) {
  const label = discount ? "折扣档位" : "日销档位";
  return (
    <fieldset className="clearance-scenarios">
      <legend>{label} <small>{discount ? "0.8 表示八折，1 表示不打折" : "件/天，可填 0 或小数"}</small></legend>
      <div>
        {values.map((value, i) => (
          <div className="clearance-slot" key={i}>
            <NumberInput showZero aria-label={`${label} ${i + 1}`} min={0} max={discount ? 1 : undefined}
              step="any" value={value}
              aria-invalid={value === null || value < 0 || (discount && (value === 0 || value > 1))}
              onRawChange={raw => onChange(values.map((v, j) => i === j ? readNumber(raw) : v))} />
            <button type="button" aria-label={`删除${label} ${i + 1}`} disabled={values.length === 1}
              onClick={() => onChange(values.filter((_, j) => i !== j))}><X size={13} /></button>
          </div>
        ))}
        <button className="sync-exit-qty" type="button" aria-label={`新增${label}`} onClick={() => onChange([...values, null])}>
          <Plus size={14} /> 加一档
        </button>
      </div>
    </fieldset>
  );
}

function billableDays(days: number) {
  return `${Number(days.toFixed(2)) || "< 0.01"} 天`;
}

function ClearanceBreakdown({ cell, base }: {
  cell: ClearanceCell; base: InventoryResult;
}) {
  const r = cell.result;
  if (!r) return <p className="clearance-notice" role="status">{cell.reason}</p>;
  return (
    <section className="clearance-detail" aria-label="组合明细">
      <h3>{combination(r)}<span>{r.remaining ? `期末转批清 ${r.remaining} 件` : "按期售罄"}</span></h3>
      <dl>
        <div><dt>折后售价</dt><dd>{dollars(r.price)}</dd></div>
        <div><dt>FBA 配送费 / 件</dt><dd>{dollars(r.fulfillmentFee)}</dd></div>
        <div><dt>单件售出净利</dt><dd>{outcome(r.unitProfit)}</dd></div>
        <div><dt>本档单位保本折后价</dt><dd>{dollars(r.breakEvenPrice)}</dd></div>
        <div><dt>售出件数</dt><dd>{r.sold} 件</dd></div>
        <div><dt>剩余库存</dt><dd>{r.remaining} 件</dd></div>
        <div><dt>实际清完天数{r.remaining > 0 && "（含批清）"}</dt><dd>{billableDays(r.days)}</dd></div>
        <div><dt>批清净回款</dt><dd>{outcome(r.liquidationNetRecovery)}</dd></div>
        <div><dt>仓储费（含库容附加费）</dt><dd>{dollars(r.storageFee)}</dd></div>
        <div><dt>老化费</dt><dd>{dollars(r.agedFee)}</dd></div>
        <div><dt>清货期持有费</dt><dd>{dollars(r.holdingCost)}</dd></div>
        <div><dt>站外发帖</dt><dd>{dollars(r.offSiteFee)}</dd></div>
        <div><dt>售出部分净利</dt><dd>{outcome(r.salesProfit)}</dd></div>
        <div><dt>批清损益</dt><dd>{outcome(r.liquidationPnl)}</dd></div>
        <div><dt>净损益</dt><dd>{outcome(r.netPnl)}</dd></div>
        <div><dt>亏损额</dt><dd>{outcome(-r.loss)}</dd></div>
      </dl>
      <p>售出 {r.sold} 件，售出净利 {outcome(r.salesProfit)}。
        {r.remaining > 0 && <>批清 {r.remaining} 件，每件净回款 {outcome(base.liquidationNetRecoveryPerUnit)}，扣除采购和头程后批清损益 {outcome(r.liquidationPnl)}。</>}
        再扣持有费 {dollars(r.holdingCost)} 和站外发帖 {dollars(r.offSiteFee)}，净损益 {outcome(r.netPnl)}。
      </p>
      <details className="clearance-periods">
        <summary>查看持有费分段 · 仓储 {dollars(r.storageFee)} + 老化 {dollars(r.agedFee)} = {dollars(r.holdingCost)}</summary>
        <div className="clearance-table-wrap">
          <table aria-label="清货期持有费分段">
            <thead><tr><th>计费日期</th><th>天数</th><th>仓储档（$/ft³·月）</th><th>库龄档</th><th>仓储费</th><th>老化费</th></tr></thead>
            <tbody>{r.holdingPeriods.map(period => (
              <tr key={period.start}>
                <th scope="row">{period.start}{period.start !== period.end && ` 至 ${period.end.slice(5)}`}</th>
                <td>{billableDays(period.days)}</td>
                <td>{period.season === "peak" ? "旺季" : "淡季"} {dollars(period.storageRate)}</td>
                <td>{period.ageBand}</td>
                <td>{dollars(roundCurrency(period.storageFee))}</td>
                <td>{dollars(roundCurrency(period.agedFee))}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p>按实际日期逐日估算，遇到月初或费率变化分段。仓储费和老化费分别汇总后取到美分，分段显示值相加可能有尾差。</p>
      </details>
    </section>
  );
}

function ClearanceFormulas() {
  return (
    <details className="clearance-formulas">
      <summary>字段说明与算式</summary>
      <p><b>销售数量</b>　当前库存 N，期限 D 天，日销 v。售出件数 Q = min(N, ⌊v × D + 10⁻⁹⌋)，期末转批清 R = N − Q。日销为 0 时整批留到期末。实际清完天数取 D 和 N ÷ v 中较小值，未售罄时含期末批清。</p>
      <p><b>销售净利</b>　折后售价 P = ASP × 折扣，单件成本 C = 采购 + 头程，两者分别取到美分。单件售出净利 = P ×（1 − 佣金率 − 广告占比）− C − 本列配送费，取到美分后乘售出件数。</p>
      <p><b>配送费</b>　按当前日期选费表，再按折后价选档。自动费用含基础费的 3.5% 燃油费和适用处理费。符合资格且低于 $10 用低价档，$10 至 $50 用普通档，超过 $50 用高价档。2027 费表可取消低价资格，低于 $10 时改用普通档。手填金额适用于全部折扣，填 0 代表免配送费，清空恢复自动。</p>
      <p><b>期末批清</b>　每件毛回收 = ASP × 回收率。每件净回款 = 毛回收 − 毛回收的 15% − 按费档和计费重收取的处理费。毛回收、佣金和净回款逐项取到美分。批清损益 = R ×（每件净回款 − C）。特殊处理按大件档，危险品不能批清。所有组合均需填写正数 ASP。R 大于 0 时还需正数回收率。</p>
      <p><b>清货期持有费</b>　从当前日期当天起，按每天期初与期末库存的平均值计算，余货 R 持有至批清。月费率按实际计费天数 ÷ 30 折算，售罄即停。仓储按日历切换，10 月 1 日进入旺季，1 月 1 日恢复淡季，另计适用的库容附加费。05 不沿用手选季节。</p>
      <p><b>老化费</b>　首日按当前库龄，此后每天加 1。满 181 天后，单件月费取体积费与最低每件费的较高值，沿用豁免和手动费率设置。仓储费与老化费分别汇总取到美分，相加得到持有费。逐日估算与实际账单的库龄快照可能存在差异。</p>
      <p><b>净损益</b>　售出部分净利 + 批清损益 − 清货期持有费 − 站外发帖金额。每个组合只扣一次站外费，日销为 0 也扣。亏损额 = max(0, −净损益)。页面用负号标记亏损，CSV 的亏损额列保留非负数值。最优组合按净损益最高选取，最小亏损相同时优先取净损益较高者。</p>
      <p><b>按期售罄</b>　需达成日销 = N ÷ D，门槛向上保留两位小数。单位保本折后价 =（C + 本列配送费）÷（1 − 佣金率 − 广告占比），不含持有费、批清损益和站外发帖。分母不为正时无保本价。若售价跨档，需按新档配送费重算。</p>
    </details>
  );
}

function feeRange(plan: ClearanceProps["plan"]) {
  const fees = plan.columns.flatMap(col => col.fulfillmentFee === null ? [] : [col.fulfillmentFee]);
  return !fees.length ? "—" : Math.min(...fees) === Math.max(...fees)
    ? dollars(fees[0]) : `${dollars(Math.min(...fees))} – ${dollars(Math.max(...fees))}`;
}

export function ClearanceFeeFields({ input, plan, config, update }: ClearanceProps) {
  const auto = config.fulfillmentFee == null;
  const { period } = plan;
  const range = feeRange(plan);
  return (
    <>
      <div className="inventory-form-grid">
        <div className="field-label">
          <span><label htmlFor="clearance-fba">FBA 配送费（$/件）</label>
            {auto ? <small>自动</small> : <button className="clearance-auto" type="button"
              onClick={() => update({ fulfillmentFee: null })}>恢复自动</button>}
          </span>
          <NumberInput id="clearance-fba" showZero min={0} step={0.01}
            placeholder={range === "—" ? "可手动填写" : range} value={config.fulfillmentFee}
            aria-describedby="inventory-fba-hint" onRawChange={raw => update({ fulfillmentFee: readNumber(raw) })} />
        </div>
        <label className="field-label"><span>站外发帖金额（$）</span>
          <NumberInput min={0} step={0.01} showZero value={config.offSiteFee}
            onRawChange={raw => update({ offSiteFee: readNumber(raw) })} />
        </label>
        {(["referralFeeRate", "adRate"] as const).map(key => (
          <label className="field-label" key={key}><span>{key === "adRate" ? "广告投入占比" : "销售佣金率"}（%）</span>
            <NumberInput min={0} max={100} step={0.01} showZero
              value={config[key] === null ? null : roundCurrency(config[key] * 100)}
              onRawChange={raw => update({ [key]: raw === "" ? null : roundCurrency(Number(raw)) / 100 })} />
          </label>
        ))}
      </div>
      {auto && period && period !== "2026-peak" && (
        <label className="clearance-eligibility">
          <input type="checkbox" checked={config.lowPriceFbaEligible}
            onChange={event => update({ lowPriceFbaEligible: event.target.checked })} />
          符合低价 FBA 资格
          <small>汽车用品、小型家电、电脑、乐器及媒体类请取消勾选。仅影响折后价低于 $10 的列。</small>
        </label>
      )}
      <small className="exit-hint" id="inventory-fba-hint">
        {auto ? period
          ? `配送费按各档折后价自动匹配（${FULFILLMENT_FEE_PERIOD_INFO[period].label}，${input.dangerousGoods ? "危险品" : "非服装"}）。可手填覆盖。`
          : "请填写当前日期。日期超出内置费率范围时，请手填配送费。"
          : "所有折扣共用手填配送费，清空恢复自动。"}
        站外发帖每个方案只扣一次。
      </small>
    </>
  );
}

function percent(value: number | null) {
  return value === null ? "—" : `${roundCurrency(value * 100)}%`;
}

export default function ClearanceConclusion({ input, plan, config, update, base, copy }: ClearanceProps & {
  base: InventoryResult; copy: (text: string) => Promise<boolean>;
}) {
  const [selection, setSelection] = useState<[number, number] | null>(null);
  const [showLoss, setShowLoss] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const { rows, columns, best, bestOnTime, requiredDailySales } = plan;
  const { dailySalesScenarios, discountScenarios, clearanceDays } = config;
  const bestLoss = best ? -best.loss : null;
  const selected = selection && rows[selection[0]]?.[selection[1]];
  const threshold = requiredDailySales === null ? "—" : `${Math.ceil(requiredDailySales * 100 - 1e-9) / 100} 件/天`;
  const insufficient = requiredDailySales !== null && dailySalesScenarios.every(v =>
    v === null || v * (clearanceDays ?? 0) + 1e-9 < input.currentInventory);
  const reasons = [...new Set(rows.flat().map(cell => cell.reason).filter(Boolean))];
  const copyCsv = async () => {
    const ok = await copy(buildClearanceCsv(rows)).catch(() => false);
    setCopyStatus(ok ? "已复制" : "复制失败，请检查剪贴板权限");
    window.setTimeout(() => setCopyStatus(""), 2400);
  };

  return (
    <article className="inventory-section clearance-section" aria-labelledby="clearance-title">
      <div className="inventory-section-heading">
        <div><span>05</span><div><h2 id="clearance-title">清货品结论</h2>
          <p>按 ASP 打折销售，期末余货按未打折的 ASP × 回收率估算毛回收，再扣批清费用。清货期限不受推演月数影响。</p>
        </div></div>
        <button type="button" className="sync-exit-qty" onClick={copyCsv}>
          {copyStatus === "已复制" ? <Check size={15} /> : <Copy size={15} />}{copyStatus || "复制 Excel CSV"}
        </button>
      </div>

      <div className="inventory-form-section clearance-inputs">
        <div className="clearance-setup">
          <label className="field-label"><span>清货期限（天）<RequiredBadge label="必填" /></span>
            <NumberInput required min={1} max={365} step={1} showZero value={clearanceDays} placeholder="1–365"
              onRawChange={raw => update({ clearanceDays: readNumber(raw) })} />
          </label>
          <div className="clearance-fee-summary">
            <div><b>ASP {input.averageSellingPrice > 0 ? dollars(input.averageSellingPrice) : "待填"}</b>
              <span>配送 {config.fulfillmentFee == null ? feeRange(plan) : dollars(config.fulfillmentFee)} / 件</span>
              <span>佣金 {percent(config.referralFeeRate)}</span><span>广告 {percent(config.adRate)}</span>
              <span>站外 {dollars(config.offSiteFee)}</span>
            </div>
            <button className="sync-exit-qty" type="button"
              onClick={() => document.getElementById("inventory-asp")?.focus()}>修改售价与费用</button>
          </div>
        </div>
        <ScenarioFields values={dailySalesScenarios} onChange={values => {
          setSelection(null);
          update({ dailySalesScenarios: values });
        }} />
        <ScenarioFields discount values={discountScenarios} onChange={values => {
          setSelection(null);
          update({ discountScenarios: values });
        }} />
      </div>

      <p className="clearance-assumptions">日销与折扣独立设定，降价不会自动增加销量。请核对推荐折扣下能否达到对应日销。持有费按实际日期和库龄逐日估算。</p>
      <div className="clearance-summary">
        <div><span>最优组合 · 净损益</span><strong>{outcome(best?.netPnl)}</strong>
          <small>{best && combination(best)}</small></div>
        <div><span>按期清完 · 最优净损益</span><strong>{outcome(bestOnTime?.netPnl)}</strong>
          <small>{bestOnTime ? combination(bestOnTime) : insufficient ? "日销未达标" : "待补齐参数"}</small></div>
        <div><span>最小亏损额</span><strong>{outcome(bestLoss)}</strong><small>{best && combination(best)}</small></div>
        <div><span>需达成日销</span><strong>{threshold}</strong>
          <small>{requiredDailySales !== null && `${input.currentInventory} 件 ÷ ${clearanceDays} 天`}</small></div>
      </div>
      {insufficient && <p className="clearance-notice">按当前档位无法在期限内清完，需日销 ≥ {threshold}。</p>}
      {reasons.length > 0 && <p className="clearance-notice">“—” 表示暂不可算。{reasons.join(" ")}</p>}

      <div className="clearance-toolbar">
        <span>点击金额查看明细，金框标出净损益最高的组合。</span>
        <div className="tier-segment" role="group" aria-label="矩阵显示方式">
          {["净损益", "亏损额"].map((label, index) =>
            <button type="button" key={label} className={showLoss === !!index ? "active" : ""}
              aria-pressed={showLoss === !!index} onClick={() => setShowLoss(!!index)}>{label}</button>)}
        </div>
      </div>
      <div className="clearance-table-wrap">
        <table aria-label={`清货品${showLoss ? "亏损额" : "净损益"}矩阵`}>
          <thead><tr><th scope="col">日销 ＼ 折扣<small>折后售价</small><small>配送费 / 件</small><small>本档保本价</small></th>
            {columns.map(({ discount, price, fulfillmentFee, breakEvenPrice }, j) => <th scope="col" key={j}>
              {discountLabel(discount)}<small>{dollars(price)}</small>
              <small>{dollars(fulfillmentFee)}</small>
              <small>{dollars(breakEvenPrice)}</small>
            </th>)}
          </tr></thead>
          <tbody>{rows.map((row, i) => <tr key={i}>
            <th scope="row">{dailySalesScenarios[i] ?? "—"} 件/天</th>
            {row.map((cell, j) => {
              const r = cell.result;
              const active = selected === cell;
              const value = showLoss && r ? -r.loss : r?.netPnl;
              const description = r ? `${combination(r)}，${showLoss ? "亏损额" : "净损益"} ${dollars(value)}，剩余 ${r.remaining} 件` : cell.reason;
              return <td key={j}>
                <button type="button" className={moneyTone(value)}
                  data-best={!!r && best === r} aria-expanded={active} title={description}
                  aria-label={`${r && best === r ? "最优组合，" : ""}${description}`}
                  onClick={() => setSelection(active ? null : [i, j])}>{dollars(value)}</button>
              </td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
      {selected && <ClearanceBreakdown cell={selected} base={base} />}
      <ClearanceFormulas />
    </article>
  );
}
