import { Decimal } from "decimal.js";

/** The exact engine's number type: 40 significant digits, round half-even. */
export const Dec = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
export type Dec = Decimal;

/** JSON numbers go through their shortest decimal string, so 0.0725 is exactly 0.0725. */
export const dec = (x: number | string): Dec => new Dec(typeof x === "number" ? String(x) : x);

export const fixed10 = (x: Dec): string => x.toFixed(10);
