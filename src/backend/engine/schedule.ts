import { addMonths, endOfMonth, isEndOfMonth, type DayNumber } from "./dates.ts";
import { DAY_COUNTERS, addRatios } from "./day-count.ts";
import { ValidationError } from "./errors.ts";
import type { DayCountConvention, Ratio, StubType } from "./types.ts";

export interface ScheduleTerms {
  issue: DayNumber;
  maturity: DayNumber;
  frequency: number;
  endOfMonth: boolean;
  firstCoupon?: DayNumber | undefined;
  stubType: StubType;
  dayCount: DayCountConvention;
}

/** One accrual period. Dates are unadjusted. */
export interface Period {
  start: DayNumber;
  end: DayNumber;
  /** Start of the regular (or, for a stub, notional) period ending at `end`. */
  refStart: DayNumber;
  stub: boolean;
  /** Coupon as a fraction of face x rate: 1/f when regular, the day-count year fraction when a stub. */
  couponFactor: Ratio;
}

/**
 * Backward schedule from maturity. Roll date k is maturity - k*(12/f) months, always computed from
 * maturity (never from the previous date) so the day of month cannot drift.
 */
export function buildSchedule(t: ScheduleTerms): Period[] {
  const step = 12 / t.frequency;
  const eom = t.endOfMonth && isEndOfMonth(t.maturity);
  const roll = (k: number): DayNumber => {
    const d = addMonths(t.maturity, -k * step);
    return eom ? endOfMonth(d) : d;
  };

  const stop = t.firstCoupon ?? t.issue;
  let k = 0;
  while (roll(k) > stop) k += 1;
  // Roll dates roll(k-1) ... roll(0) lie strictly after `stop`; roll(k) <= stop.

  let firstEndIndex: number; // roll index where the first period ends
  if (t.firstCoupon !== undefined) {
    if (roll(k) !== t.firstCoupon) {
      throw ValidationError.field("firstCouponDate", "first coupon date must fall on the coupon roll back from maturity");
    }
    firstEndIndex = k;
  } else {
    firstEndIndex = k - 1;
    const isStub = roll(k) !== t.issue;
    if (isStub && t.stubType === "LONG_FRONT" && firstEndIndex >= 1) firstEndIndex -= 1;
  }

  const periods: Period[] = [];
  const firstEnd = roll(firstEndIndex);
  const firstRefStart = roll(firstEndIndex + 1);
  const firstIsStub = t.issue !== firstRefStart;
  periods.push({
    start: t.issue,
    end: firstEnd,
    refStart: firstRefStart,
    stub: firstIsStub,
    couponFactor: firstIsStub ? stubFactor(t, firstEndIndex, roll) : { num: 1, den: t.frequency },
  });
  for (let j = firstEndIndex - 1; j >= 0; j -= 1) {
    periods.push({ start: roll(j + 1), end: roll(j), refStart: roll(j + 1), stub: false, couponFactor: { num: 1, den: t.frequency } });
  }
  return periods;
}

/** Year fraction of the irregular first period [issue, roll(endIndex)]. */
function stubFactor(t: ScheduleTerms, endIndex: number, roll: (k: number) => DayNumber): Ratio {
  const counter = DAY_COUNTERS[t.dayCount];
  if (t.dayCount !== "ACT/ACT-ICMA") return counter.yearFraction(t.issue, roll(endIndex));
  // ICMA: sum the fractions of each notional regular period the stub overlaps.
  let total: Ratio = { num: 0, den: 1 };
  for (let i = endIndex; ; i += 1) {
    const notionalStart = roll(i + 1);
    const notionalEnd = roll(i);
    const from = Math.max(t.issue, notionalStart);
    total = addRatios(total, counter.yearFraction(from, notionalEnd, { start: notionalStart, end: notionalEnd, frequency: t.frequency }));
    if (notionalStart <= t.issue) return total;
  }
}
