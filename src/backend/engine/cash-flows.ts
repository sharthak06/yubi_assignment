import type { BusinessCalendar } from "./calendar.ts";
import type { DayNumber } from "./dates.ts";
import type { Period } from "./schedule.ts";
import type { BusinessDayConvention, Ratio } from "./types.ts";

export interface CashFlow {
  accrualStart: DayNumber;
  accrualEnd: DayNumber;
  refStart: DayNumber;
  /** Business-day adjusted; accrual dates stay unadjusted. */
  paymentDate: DayNumber;
  stub: boolean;
  /** Coupon per unit of face x coupon rate. */
  couponFactor: Ratio;
  /** True only for the final period, which also repays face. */
  principal: boolean;
}

export function buildCashFlows(periods: readonly Period[], calendar: BusinessCalendar, convention: BusinessDayConvention): CashFlow[] {
  return periods.map((p, i) => ({
    accrualStart: p.start,
    accrualEnd: p.end,
    refStart: p.refStart,
    paymentDate: calendar.adjust(p.end, convention),
    stub: p.stub,
    couponFactor: p.couponFactor,
    principal: i === periods.length - 1,
  }));
}

/** Coupon amount in currency (display/tests; engines use their own number types). */
export function couponAmount(cf: CashFlow, faceValue: number, couponRate: number): number {
  return (faceValue * couponRate * cf.couponFactor.num) / cf.couponFactor.den;
}
