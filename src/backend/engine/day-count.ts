import { fromDayNumber, type DayNumber } from "./dates.ts";
import type { DayCountConvention, Ratio } from "./types.ts";

/** The notional coupon period an accrual sits in (needed by ACT/ACT-ICMA). */
export interface ReferencePeriod {
  start: DayNumber;
  end: DayNumber;
  frequency: number;
}

export interface DayCounter {
  readonly convention: DayCountConvention;
  /** Day count between a and b in this convention's own day measure (actual or 30/360 days). */
  days(a: DayNumber, b: DayNumber): number;
  /** Year fraction as an exact integer ratio. */
  yearFraction(a: DayNumber, b: DayNumber, ref?: ReferencePeriod): Ratio;
}

export function actualDays(a: DayNumber, b: DayNumber): number {
  return b - a;
}

function days360(a: DayNumber, b: DayNumber, eurobond: boolean): number {
  const p = fromDayNumber(a);
  const q = fromDayNumber(b);
  let d1 = p.d;
  let d2 = q.d;
  if (d1 === 31) d1 = 30;
  if (d2 === 31 && (eurobond || d1 === 30)) d2 = 30;
  return 360 * (q.y - p.y) + 30 * (q.m - p.m) + (d2 - d1);
}

function fixed(convention: DayCountConvention, days: (a: DayNumber, b: DayNumber) => number, den: number): DayCounter {
  return { convention, days, yearFraction: (a, b) => ({ num: days(a, b), den }) };
}

export const DAY_COUNTERS: Readonly<Record<DayCountConvention, DayCounter>> = {
  "30/360": fixed("30/360", (a, b) => days360(a, b, false), 360),
  "30E/360": fixed("30E/360", (a, b) => days360(a, b, true), 360),
  "ACT/360": fixed("ACT/360", actualDays, 360),
  "ACT/365F": fixed("ACT/365F", actualDays, 365),
  "ACT/ACT-ICMA": {
    convention: "ACT/ACT-ICMA",
    days: actualDays,
    yearFraction(a, b, ref) {
      if (!ref) throw new Error("ACT/ACT-ICMA needs a reference period");
      return { num: b - a, den: ref.frequency * (ref.end - ref.start) };
    },
  },
};

export function ratioValue(r: Ratio): number {
  return r.num / r.den;
}

export function addRatios(a: Ratio, b: Ratio): Ratio {
  if (a.den === b.den) return { num: a.num + b.num, den: a.den };
  return { num: a.num * b.den + b.num * a.den, den: a.den * b.den };
}
