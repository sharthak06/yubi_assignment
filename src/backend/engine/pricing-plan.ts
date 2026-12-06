import type { BusinessCalendar } from "./calendar.ts";
import { buildCashFlows, type CashFlow } from "./cash-flows.ts";
import { isoToDay, type DayNumber } from "./dates.ts";
import { DAY_COUNTERS } from "./day-count.ts";
import { buildSchedule } from "./schedule.ts";
import type { Ratio, TermSheet } from "./types.ts";

export interface PlanFlow extends CashFlow {
  /** Actual days from settlement to the payment date (at least 1); curve time is paymentDays / 365. */
  paymentDays: number;
}

/**
 * Everything both engines need, with dates and day counts already reduced to exact integers.
 * Only discounting is left to the engines.
 */
export interface PricingPlan {
  faceValue: number;
  couponRate: number;
  frequency: number;
  settlement: DayNumber;
  /** Fraction of the current (or notional) period left at settlement. Can exceed 1 inside a long stub. */
  w: Ratio;
  /** Fraction of the current period's coupon accrued at settlement. */
  accrued: Ratio;
  /** Remaining flows; flows[0] belongs to the current period. */
  flows: PlanFlow[];
}

export function scheduleFor(term: TermSheet, calendar: BusinessCalendar): CashFlow[] {
  const periods = buildSchedule({
    issue: isoToDay(term.issueDate),
    maturity: isoToDay(term.maturityDate),
    frequency: term.frequency,
    endOfMonth: term.endOfMonth,
    firstCoupon: term.firstCouponDate === undefined ? undefined : isoToDay(term.firstCouponDate),
    stubType: term.stubType,
    dayCount: term.dayCount,
  });
  return buildCashFlows(periods, calendar, term.businessDayConvention);
}

/** Caller guarantees issue <= settlement < maturity. */
export function buildPricingPlan(term: TermSheet, cashFlows: readonly CashFlow[], settlement: DayNumber): PricingPlan {
  const current = cashFlows.findIndex((cf) => cf.accrualEnd > settlement);
  if (current < 0) throw new Error("settlement is on or after maturity");
  const cf = cashFlows[current]!;
  const days = DAY_COUNTERS[term.dayCount].days;
  const periodDays = days(cf.accrualStart, cf.accrualEnd);
  return {
    faceValue: term.faceValue,
    couponRate: term.couponRate,
    frequency: term.frequency,
    settlement,
    // An unpaid flow is never discounted for zero time (30/360 counts the 30th to the 31st as 0 days).
    w: { num: Math.max(1, days(settlement, cf.accrualEnd)), den: days(cf.refStart, cf.accrualEnd) },
    // A 30/360 period can measure 0 days (e.g. the 30th to the 31st): nothing accrues in it.
    accrued: periodDays === 0 ? { num: 0, den: 1 } : { num: days(cf.accrualStart, settlement), den: periodDays },
    // PRECEDING / MODIFIED_FOLLOWING can pull a payment onto or before settlement; keep it >= 1 day away.
    flows: cashFlows.slice(current).map((f) => ({ ...f, paymentDays: Math.max(1, f.paymentDate - settlement) })),
  };
}
