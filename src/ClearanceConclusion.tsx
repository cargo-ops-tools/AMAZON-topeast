import { useMemo, useState } from "react";
import { Check, Copy, Plus, X } from "lucide-react";
import NumberInput from "./NumberInput";
import { RequiredBadge } from "./ToolSetupPanel";
import {
  buildClearanceCsv, calculateClearance, createClearanceInput, discountedPrice,
  type ClearanceCell, type ClearanceDetail,
} from "./lib/clearance";
import { roundCurrency, type InventoryInput, type InventoryResult } from "./lib/inventory";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", currencySign: "accounting" });
function dollars(value: number | null | undefined) {
  return value != null && Number.isFinite(value) ? usd.format(value || 0) : "—";
}

function readNumber(raw: string) {
  return raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw);
}

function discountLabel(value: number | null) {
  if (value === null) return "—";
  if (value <= 0 || value > 1) return String(value);
  return value === 1 ? "原价" : `${Number((value * 10).toPrecision(12))} 折`;
}

function combination(detail: ClearanceDetail) {
  return `${detail.dailySales} 件/天 × ${discountLabel(detail.discount)}`;
}

function tone(net?: number) {
  return !net ? "" : net > 0 ? "clearance-gain" : "clearance-loss";
}

function ScenarioFields({ discount = false, values, onChange }: {
  discount?: boolean;
  values: (number | null)[];
  onChange: (values: (number | null)[]) => void;
}) {
  const label = discount ? "折扣档位" : "日销档位";
  return (
    <fieldset className="clearance-scenarios">
      <legend>{label} <small>{discount ? "0.8 表示八折，1 表示原价" : "件/天，可填 0 或小数"}</small></legend>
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

function ClearanceBreakdown({ cell, fee, base }: {
  cell: ClearanceCell; fee: number | null; base: InventoryResult;
}) {
  const r = cell.result;
  if (!r) return <p className="clearance-notice" role="status">{cell.reason}</p>;
  return (
    <section className="clearance-detail" aria-label="组合明细">
      <h3>{combination(r)}<span>{r.remaining ? `期末转批清 ${r.remaining} 件` : "按期售罄"}</span></h3>
      <dl>
        <div><dt>折后售价</dt><dd>{dollars(r.price)}</dd></div>
        <div><dt>售出件数</dt><dd>{r.sold} 件</dd></div>
        <div><dt>剩余库存</dt><dd>{r.remaining} 件</dd></div>
        <div><dt>实际清完天数{r.remaining > 0 && "（含批清）"}</dt><dd>{Number(r.days.toFixed(2)) || "< 0.01"} 天</dd></div>
        <div><dt>售出部分净利</dt><dd>{dollars(r.salesProfit)}</dd></div>
        <div><dt>批清净回款</dt><dd>{dollars(r.liquidationNetRecovery)}</dd></div>
        <div><dt>批清损益</dt><dd>{dollars(r.liquidationPnl)}</dd></div>
        <div><dt>清货期持有费</dt><dd>{dollars(r.holdingCost)}</dd></div>
        <div><dt>FBA 配送费 / 件</dt><dd>{dollars(fee)}</dd></div>
        <div><dt>站外发帖</dt><dd>{dollars(r.offSiteFee)}</dd></div>
        <div><dt>净损益</dt><dd className={tone(r.netPnl)}>{dollars(r.netPnl)}</dd></div>
        <div><dt>亏损额</dt><dd>{dollars(r.loss)}</dd></div>
      </dl>
      <p>售出 {r.sold} 件{r.sold > 0 && `，每件净利 ${dollars(r.unitProfit)}`}。
        {r.remaining > 0 && `批清 ${r.remaining} 件，每件净回款 ${dollars(base.liquidationNetRecoveryPerUnit)}，再扣采购和头程得到批清损益。`}
        净损益 = {dollars(r.salesProfit)} + {dollars(r.liquidationPnl)} − {dollars(r.holdingCost)} − {dollars(r.offSiteFee)} = {dollars(r.netPnl)}。
      </p>
    </section>
  );
}

function ClearanceFormulas() {
  return (
    <details className="clearance-formulas">
      <summary>字段说明与算式</summary>
      <p><b>销售数量</b>　当前库存 N，期限 D 天，日销 v。售出件数 Q = min(N, ⌊v × D + 10⁻⁹⌋)，期末转批清 R = N − Q。日销为 0 时整批留到期末。实际清完天数取 D 和 N ÷ v 中较小值，未售罄时含期末批清。</p>
      <p><b>销售净利</b>　折后售价 P = 原价 × 折扣。每件净利 = P ×（1 − 佣金率 − 广告占比）− 采购 − 头程 − FBA 配送费。先将折后售价和每件净利分别取到美分，再乘售出件数。</p>
      <p><b>期末批清</b>　每件毛回收 = ASP × 回收率。每件净回款 = 毛回收 − 毛回收的 15% − 按费档和计费重收取的处理费。毛回收、佣金和净回款逐项取到美分。批清损益 = R ×（每件净回款 − 采购 − 头程）。特殊处理按大件档，危险品不能批清。R 大于 0 时缺少正数 ASP 或回收率，整格显示“—”。</p>
      <p><b>清货期持有费</b>　每 30 天扣减 30 × v 件，月均库存取期初与期末的平均，末期保留 R 件。首月按所选季节，之后随日历切换。第 i 月库龄取当前库龄 + 30 × i + 15（i 从 0 起）。仓储费含适用的库容附加费，满 181 天按原规则计老化费。尾月两项按实际天数 ÷ 30 折算，售罄即停，汇总后取到美分。</p>
      <p><b>净损益</b>　售出部分净利 + 批清损益 − 清货期持有费 − 站外发帖金额。站外费用每个组合扣一次。亏损额 = max(0, −净损益)。最优组合按净损益最高选取，最小亏损相同时优先取净损益较高者。</p>
      <p><b>按期售罄</b>　需达成日销 = N ÷ D，门槛向上保留两位小数。单位保本折后价 =（采购 + 头程 + 配送费）÷（1 − 佣金率 − 广告占比），不含持有费和站外发帖。分母不为正时无保本价。</p>
    </details>
  );
}

export default function ClearanceConclusion({ input, base, isDemo, copy }: {
  input: InventoryInput; base: InventoryResult; isDemo: boolean; copy: (text: string) => Promise<boolean>;
}) {
  const [config, setConfig] = useState(() => createClearanceInput(isDemo));
  const [selection, setSelection] = useState<[number, number] | null>(null);
  const [showLoss, setShowLoss] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const plan = useMemo(() => calculateClearance(input, config, base), [input, config, base]);
  const { rows, best, bestOnTime, requiredDailySales, fulfillmentFee, breakEvenPrice } = plan;
  const { dailySalesScenarios, discountScenarios, clearanceDays, listPrice } = config;
  const selected = selection && rows[selection[0]]?.[selection[1]];
  const threshold = requiredDailySales === null ? "—" : `${Math.ceil(requiredDailySales * 100 - 1e-9) / 100} 件/天`;
  const insufficient = requiredDailySales !== null && dailySalesScenarios.every(v =>
    v === null || v * (clearanceDays ?? 0) + 1e-9 < input.currentInventory);
  const reasons = [...new Set(rows.flat().map(cell => cell.reason).filter(Boolean))];
  const auto = config.fulfillmentFee === null;
  const update = (changes: Partial<typeof config>) => setConfig(current => ({ ...current, ...changes }));
  const copyCsv = async () => {
    const ok = await copy(buildClearanceCsv(rows)).catch(() => false);
    setCopyStatus(ok ? "已复制" : "复制失败，请检查剪贴板权限");
    window.setTimeout(() => setCopyStatus(""), 2400);
  };

  return (
    <article className="inventory-section clearance-section" aria-labelledby="clearance-title">
      <div className="inventory-section-heading">
        <div><span>05</span><div><h2 id="clearance-title">清货品结论</h2>
          <p>按折后价销售，期末剩余库存转入 FBA 批量清货。比较整批库存的净损益。</p>
        </div></div>
        <button type="button" className="sync-exit-qty" onClick={copyCsv}>
          {copyStatus === "已复制" ? <Check size={15} /> : <Copy size={15} />}{copyStatus || "复制 Excel CSV"}
        </button>
      </div>

      <div className="inventory-form-section clearance-inputs">
        <div className="inventory-form-grid">
          <label className="field-label"><span>原价（$/件）<RequiredBadge label="必填" /></span>
            <NumberInput required min={0.01} step={0.01} showZero value={listPrice} placeholder="日常售价"
              onRawChange={raw => update({ listPrice: readNumber(raw) })} />
          </label>
          <label className="field-label"><span>清货期限（天）<RequiredBadge label="必填" /></span>
            <NumberInput required min={1} max={365} step={1} showZero value={clearanceDays} placeholder="1–365"
              onRawChange={raw => update({ clearanceDays: readNumber(raw) })} />
          </label>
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
          <div className="field-label">
            <span><label htmlFor="clearance-fba">FBA 配送费（$/件）</label>
              {auto ? <small>自动</small> : <button className="clearance-auto" type="button"
                onClick={() => update({ fulfillmentFee: null })}>恢复自动</button>}
            </span>
            <NumberInput id="clearance-fba" showZero min={0} step={0.01} placeholder="可手动填写"
              value={auto ? fulfillmentFee : config.fulfillmentFee}
              onRawChange={raw => update({ fulfillmentFee: readNumber(raw) ?? undefined })} />
          </div>
        </div>
        <small className="exit-hint">
          {auto ? plan.automatic
            ? `配送按${plan.automatic.label}、${input.dangerousGoods ? "危险品" : "非服装"}及原价档估算，含基础费的 3.5% 燃油费和适用处理费。默认符合低价资格，跨价格档可手改。`
            : "填入原价、包装和当前日期后自动估算配送费。日期超出内置费率范围时请手填。"
            : "所有折扣共用手填配送费。"}
          {" "}单位保本折后价 <b>{dollars(breakEvenPrice)}</b>。批清仍按 ASP 和回收率计算。
        </small>
        <ScenarioFields values={dailySalesScenarios} onChange={values => {
          setSelection(null);
          update({ dailySalesScenarios: values });
        }} />
        <ScenarioFields discount values={discountScenarios} onChange={values => {
          setSelection(null);
          update({ discountScenarios: values });
        }} />
      </div>

      <div className="clearance-summary">
        <div><span>最优组合 · 净损益</span><strong className={tone(best?.netPnl)}>{dollars(best?.netPnl)}</strong>
          <small>{best && combination(best)}</small></div>
        <div><span>按期清完 · 最优净损益</span><strong className={tone(bestOnTime?.netPnl)}>{dollars(bestOnTime?.netPnl)}</strong>
          <small>{bestOnTime ? combination(bestOnTime) : insufficient ? "日销未达标" : "待补齐参数"}</small></div>
        <div><span>最小亏损额</span><strong>{dollars(best?.loss)}</strong><small>{best && combination(best)}</small></div>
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
          <thead><tr><th scope="col">日销 ＼ 折扣</th>
            {discountScenarios.map((discount, j) => <th scope="col" key={j}>
              {discountLabel(discount)}
              <small>{listPrice && listPrice > 0 && discount && discount > 0 && discount <= 1
                ? dollars(discountedPrice(listPrice, discount)) : "—"}</small>
            </th>)}
          </tr></thead>
          <tbody>{rows.map((row, i) => <tr key={i}>
            <th scope="row">{dailySalesScenarios[i] ?? "—"} 件/天</th>
            {row.map((cell, j) => {
              const r = cell.result;
              const active = selected === cell;
              const value = showLoss ? r?.loss : r?.netPnl;
              const description = r ? `${combination(r)}，${showLoss ? "亏损额" : "净损益"} ${dollars(value)}，剩余 ${r.remaining} 件` : cell.reason;
              return <td key={j}>
                <button type="button" className={tone(showLoss && r ? -r.loss : r?.netPnl)}
                  data-best={!!r && best === r} aria-expanded={active} title={description}
                  aria-label={`${r && best === r ? "最优组合，" : ""}${description}`}
                  onClick={() => setSelection(active ? null : [i, j])}>{dollars(value)}</button>
              </td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
      {selected && <ClearanceBreakdown cell={selected} fee={fulfillmentFee} base={base} />}
      <ClearanceFormulas />
    </article>
  );
}
