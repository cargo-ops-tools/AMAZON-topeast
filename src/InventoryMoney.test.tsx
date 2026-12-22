import { describe, expect, it } from "vitest";
import { dollars, moneyTone } from "./InventoryMoney";

describe("inventory amounts", () => {
  it.each([
    [-2151.54, "-$2,151.54", "money-loss"],
    [2151.54, "$2,151.54", "money-gain"],
    [-0.005, "-$0.01", "money-loss"],
    [-0.004, "$0.00", "money-neutral"],
    [0.004, "$0.00", "money-neutral"],
    [-0, "$0.00", "money-neutral"],
    [null, "—", "money-neutral"],
    [undefined, "—", "money-neutral"],
    [NaN, "—", "money-neutral"],
    [Infinity, "—", "money-neutral"],
  ] as const)("keeps the sign and color consistent for %s", (value, label, tone) => {
    expect(dollars(value)).toBe(label);
    expect(moneyTone(value)).toBe(tone);
  });
});
