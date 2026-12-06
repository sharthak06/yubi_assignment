import type {
  BusinessDayConvention,
  DayCountConvention,
  EngineName,
  StubType,
} from "../../../backend/engine/types.ts";

// The API's own types, so the UI cannot drift from what the server sends.
export type { BatchItemResult, PriceRequest, PriceResult } from "../../../backend/modules/pricing/pricing.interface.ts";
export type { BondRecord } from "../../../backend/modules/bonds/bonds.interface.ts";
export type { CashFlowRow, EngineName, PriceImpact, ZeroCurve } from "../../../backend/engine/types.ts";
export {
  BUSINESS_DAY_CONVENTIONS,
  DAY_COUNT_CONVENTIONS,
  FREQUENCIES,
  STUB_TYPES,
} from "../../../backend/engine/types.ts";

export type DateMode = "settlement" | "trade";
export type Basis = "yield" | "price" | "curve";

/** The form as typed: numbers stay text until the request is built, so half-typed input survives. */
export interface PricingForm {
  termSheet: {
    id: string;
    currency: string;
    faceValue: string;
    couponPct: string;
    frequency: string;
    issueDate: string;
    maturityDate: string;
    firstCouponDate: string;
    dayCount: DayCountConvention;
    businessDayConvention: BusinessDayConvention;
    calendarId: string;
    endOfMonth: boolean;
    stubType: StubType;
    settlementDays: string;
  };
  dateMode: DateMode;
  date: string;
  basis: Basis;
  yieldPct: string;
  cleanPrice: string;
  /** Required for the curve basis; optional with a clean price (then the API solves the Z-spread). */
  curveId: string;
  spreadBps: string;
  engine: EngineName;
}
