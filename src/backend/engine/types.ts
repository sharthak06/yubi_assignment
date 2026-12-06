export const FREQUENCIES = [1, 2, 4, 12] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const DAY_COUNT_CONVENTIONS = ["30/360", "30E/360", "ACT/360", "ACT/365F", "ACT/ACT-ICMA"] as const;
export type DayCountConvention = (typeof DAY_COUNT_CONVENTIONS)[number];

export const BUSINESS_DAY_CONVENTIONS = ["UNADJUSTED", "FOLLOWING", "MODIFIED_FOLLOWING", "PRECEDING"] as const;
export type BusinessDayConvention = (typeof BUSINESS_DAY_CONVENTIONS)[number];

export const STUB_TYPES = ["SHORT_FRONT", "LONG_FRONT"] as const;
export type StubType = (typeof STUB_TYPES)[number];

/** A bond term sheet as it arrives at the edge (ISO date strings). */
export interface TermSheet {
  id: string;
  currency: string;
  faceValue: number;
  couponRate: number;
  frequency: Frequency;
  issueDate: string;
  maturityDate: string;
  firstCouponDate?: string | undefined;
  dayCount: DayCountConvention;
  businessDayConvention: BusinessDayConvention;
  calendarId: string;
  endOfMonth: boolean;
  stubType: StubType;
  settlementDays: number;
}

export interface Quote {
  bondId: string;
  settlementDate?: string | undefined;
  tradeDate?: string | undefined;
  yield?: number | undefined;
  cleanPrice?: number | undefined;
  curveId?: string | undefined;
  spreadBps?: number | undefined;
}

export interface HolidayCalendar {
  id: string;
  /** 0 = Sunday ... 6 = Saturday */
  weekendDays: number[];
  holidays: string[];
}

export interface CurvePillar {
  tenor: number;
  rate: number;
}

/** Continuously compounded zero curve. */
export interface ZeroCurve {
  id: string;
  currency: string;
  pillars: CurvePillar[];
}

/** An integer ratio num/den. Shared by both engines so dates and day counts are exact. */
export interface Ratio {
  num: number;
  den: number;
}

export type EngineName = "exact" | "fast";

/** What the quote fixes; the engine solves for the rest. Spreads are decimals (0.0125 = 125 bp). */
export type PricingBasis =
  | { kind: "yield"; yield: number }
  | { kind: "price"; cleanPrice: number }
  | { kind: "curve"; curve: ZeroCurve; spread: number }
  | { kind: "priceVsCurve"; cleanPrice: number; curve: ZeroCurve };

export interface CashFlowRow<N> {
  accrualStart: string;
  accrualEnd: string;
  paymentDate: string;
  stub: boolean;
  coupon: N;
  principal: N;
  presentValue: N;
}

export interface PriceTriple<N> {
  dirty: N;
  clean: N;
  accrued: N;
}

export interface PriceImpact<N> {
  shiftBps: number;
  estimated: N;
  /** null when the shifted yield breaks the compounding floor 1 + y/f > 0. */
  exact: N | null;
  difference: N | null;
}

export interface CurveAnalytics<N> {
  curveId: string;
  /** Constant spread over the curve as a decimal: the given spread, or the solved Z-spread. */
  spread: N;
  curveDv01: N;
  curveDv01Amount: N;
}

/** Exact engine: decimal strings (10 dp, half-even). Fast engine: JSON numbers. */
export interface Analytics<N> {
  engine: EngineName;
  yield: N;
  perHundred: PriceTriple<N>;
  amounts: PriceTriple<N>;
  risk: {
    macaulayDuration: N;
    modifiedDuration: N;
    convexity: N;
    dv01: N;
    dv01Amount: N;
    yieldElasticity: N;
  };
  curve: CurveAnalytics<N> | null;
  priceImpacts: PriceImpact<N>[];
  cashFlows: CashFlowRow<N>[];
}
