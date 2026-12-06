import { formatIsoDate, isoToDay, type DayNumber } from "../src/backend/engine/dates.ts";

export const d = (iso: string): DayNumber => isoToDay(iso);
export const iso = (n: DayNumber): string => formatIsoDate(n);

/** Deterministic PRNG (mulberry32) for generated fixtures. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

import fc from "fast-check";
import { WEEKENDS_ONLY } from "../src/backend/engine/calendar.ts";
import { addMonths, toDayNumber } from "../src/backend/engine/dates.ts";
import { dec } from "../src/backend/engine/exact-decimal.ts";
import { curvePassExact, curveZtExact, prepareExact } from "../src/backend/engine/exact-pricer.ts";
import { curvePass, curveZt, prepareFast } from "../src/backend/engine/fast-pricer.ts";
import { buildPricingPlan, scheduleFor, type PricingPlan } from "../src/backend/engine/pricing-plan.ts";
import { BUSINESS_DAY_CONVENTIONS, DAY_COUNT_CONVENTIONS, FREQUENCIES, STUB_TYPES, type TermSheet } from "../src/backend/engine/types.ts";

export function term(over: Partial<TermSheet> = {}): TermSheet {
  return {
    id: "T",
    currency: "INR",
    faceValue: 100,
    couponRate: 0.07,
    frequency: 2,
    issueDate: "2024-01-01",
    maturityDate: "2034-01-01",
    dayCount: "ACT/ACT-ICMA",
    businessDayConvention: "UNADJUSTED",
    calendarId: "WEEKENDS",
    endOfMonth: false,
    stubType: "SHORT_FRONT",
    settlementDays: 1,
    ...over,
  };
}

export function plan(t: TermSheet, settlement: string): PricingPlan {
  return buildPricingPlan(t, scheduleFor(t, WEEKENDS_ONLY), d(settlement));
}

/** Number of runs for suites that drive the slow exact engine; override with EXACT_RUNS. */
export const EXACT_RUNS = Number(process.env.EXACT_RUNS ?? 500);

export interface MaturityLimits {
  maxMonths: number;
  frequencies?: readonly (1 | 2 | 4 | 12)[];
}

/** Random valid bond + settlement: maturities up to 50y, coupons 0-20%, every convention. */
export function bondArb({ maxMonths, frequencies = FREQUENCIES }: MaturityLimits = { maxMonths: 600 }) {
  return fc
    .record({
      issue: fc.integer({ min: toDayNumber(2000, 1, 1), max: toDayNumber(2040, 12, 31) }),
      months: fc.integer({ min: 1, max: maxMonths }),
      extraDays: fc.integer({ min: -27, max: 27 }),
      couponBp: fc.integer({ min: 0, max: 2000 }),
      frequency: fc.constantFrom(...frequencies),
      dayCount: fc.constantFrom(...DAY_COUNT_CONVENTIONS),
      bdc: fc.constantFrom(...BUSINESS_DAY_CONVENTIONS),
      stubType: fc.constantFrom(...STUB_TYPES),
      endOfMonth: fc.boolean(),
      settleU: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
    })
    .map((r) => {
      const maturity = Math.max(r.issue + 2, addMonths(r.issue, r.months) + r.extraDays);
      const t = term({
        couponRate: r.couponBp / 10_000,
        frequency: r.frequency,
        issueDate: iso(r.issue),
        maturityDate: iso(maturity),
        dayCount: r.dayCount,
        businessDayConvention: r.bdc,
        stubType: r.stubType,
        endOfMonth: r.endOfMonth,
      });
      const settlement = r.issue + Math.floor(r.settleU * (maturity - r.issue));
      return { term: t, settlement, maturity, plan: buildPricingPlan(t, scheduleFor(t, WEEKENDS_ONLY), settlement) };
    });
}

/** Yields from -1% to 30%, in whole hundredths of a basis point. */
export const yieldArb = fc.integer({ min: -10_000, max: 300_000 }).map((x) => x / 1_000_000);

/** Random valid zero curve: 1-12 pillars, increasing tenors in (0, 50], rates -1% to 15%. */
export const curveArb = fc
  .uniqueArray(fc.integer({ min: 1, max: 600 }), { minLength: 1, maxLength: 12 })
  .chain((months) =>
    fc.array(fc.integer({ min: -100, max: 1500 }), { minLength: months.length, maxLength: months.length }).map((bps) => ({
      id: "RAND",
      currency: "INR",
      pillars: [...months].sort((a, b) => a - b).map((m, i) => ({ tenor: m / 12, rate: bps[i]! / 10_000 })),
    })),
  );

/** Short bonds (<= 10y, annual or semi-annual) keep the slow exact-engine curve suites inside the time budget. */
export const shortBondArb = () => bondArb({ maxMonths: 120, frequencies: [1, 2] });

export const spreadArb = fc.integer({ min: -200, max: 500 }).map((bp) => bp / 10_000);

/** Exact vs fast curve dirty price within 1e-9 per 100 face; shared by the curve-parity shards. */
export const curveDirtyParity = () =>
  fc.property(shortBondArb(), curveArb, spreadArb, ({ plan }, curve, s) => {
    const fp = prepareFast(plan);
    const ep = prepareExact(plan);
    const fast = curvePass(fp, curveZt(fp, curve), s).p;
    const exact = curvePassExact(ep, curveZtExact(ep, curve), dec(s)).p.toNumber();
    return Math.abs(fast - exact) <= 1e-9;
  });
