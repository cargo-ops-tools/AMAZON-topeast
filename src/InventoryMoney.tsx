type Amount = number | null | undefined;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

// Keep the displayed sign and color in sync for sub-cent amounts, including negative zero.
function displayAmount(value: Amount) {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.abs(value) < 0.005 ? 0 : value;
}

export function dollars(value: Amount) {
  const visible = displayAmount(value);
  return visible === null ? "—" : usd.format(visible);
}

export function moneyTone(value: Amount) {
  const visible = displayAmount(value);
  return !visible ? "money-neutral" : visible > 0 ? "money-gain" : "money-loss";
}

// Rates, prices and cost estimates use dollars() without the cash-flow colors.
export function outcome(value: Amount) {
  return <span className={`inventory-money ${moneyTone(value)}`}>{dollars(value)}</span>;
}
