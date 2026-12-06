import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { WEEKENDS_ONLY } from "../../src/backend/engine/calendar.ts";
import { buildCashFlows } from "../../src/backend/engine/cash-flows.ts";
import { addMonths, toDayNumber } from "../../src/backend/engine/dates.ts";
import { buildSchedule } from "../../src/backend/engine/schedule.ts";
import { BUSINESS_DAY_CONVENTIONS, DAY_COUNT_CONVENTIONS, FREQUENCIES, STUB_TYPES } from "../../src/backend/engine/types.ts";

export const scheduleTermsArb = fc
  .record({
    issue: fc.integer({ min: toDayNumber(1990, 1, 1), max: toDayNumber(2060, 12, 31) }),
    months: fc.integer({ min: 1, max: 50 * 12 }),
    extraDays: fc.integer({ min: -27, max: 27 }),
    frequency: fc.constantFrom(...FREQUENCIES),
    endOfMonth: fc.boolean(),
    stubType: fc.constantFrom(...STUB_TYPES),
    dayCount: fc.constantFrom(...DAY_COUNT_CONVENTIONS),
  })
  .map(({ issue, months, extraDays, ...rest }) => ({ issue, maturity: Math.max(issue + 1, addMonths(issue, months) + extraDays), ...rest }));

describe("schedule properties", () => {
  it("periods are contiguous, increasing, issue-to-maturity, with principal only at the end", () => {
    fc.assert(
      fc.property(scheduleTermsArb, fc.constantFrom(...BUSINESS_DAY_CONVENTIONS), (t, bdc) => {
        const periods = buildSchedule(t);
        expect(periods[0]!.start).toBe(t.issue);
        expect(periods.at(-1)!.end).toBe(t.maturity);
        // Plain loop checks: vitest's expect is too slow to call per period x 10k runs.
        const broken = periods.findIndex((p, i) => p.end <= p.start || (i > 0 && (p.start !== periods[i - 1]!.end || p.stub)));
        expect(broken).toBe(-1);
        const flows = buildCashFlows(periods, WEEKENDS_ONLY, bdc);
        expect(flows.filter((f) => f.principal)).toHaveLength(1);
        expect(flows.at(-1)!.principal).toBe(true);
        const regular = flows.filter((f) => !f.stub);
        expect(regular.every((f) => f.couponFactor.num * t.frequency === f.couponFactor.den)).toBe(true);
      }),
      { numRuns: 10_000 },
    );
  });
});
