import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toDayNumber } from "../../src/backend/engine/dates.ts";
import { DAY_COUNTERS, actualDays } from "../../src/backend/engine/day-count.ts";
import { DAY_COUNT_CONVENTIONS } from "../../src/backend/engine/types.ts";

const MIN = toDayNumber(1950, 1, 1);
const MAX = toDayNumber(2150, 12, 31);
const day = fc.integer({ min: MIN, max: MAX });
const ordered3 = fc.tuple(day, day, day).map((xs) => xs.sort((a, b) => a - b) as [number, number, number]);

describe("day-count properties", () => {
  it("zero-length is 0 and ordered intervals are non-negative", () => {
    fc.assert(
      fc.property(fc.constantFrom(...DAY_COUNT_CONVENTIONS), ordered3, (conv, [a, b, c]) => {
        const ref = { start: a, end: c + 1, frequency: 2 };
        const c0 = DAY_COUNTERS[conv];
        expect(c0.yearFraction(a, a, ref).num).toBe(0);
        expect(c0.yearFraction(a, b, ref).num).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 10_000 },
    );
  });

  it("ACT/360, ACT/365F and ICMA (one reference period) are additive", () => {
    fc.assert(
      fc.property(fc.constantFrom("ACT/360", "ACT/365F", "ACT/ACT-ICMA" as const), ordered3, (conv, [a, b, c]) => {
        const ref = { start: a, end: c + 1, frequency: 2 };
        const yf = (x: number, y: number) => DAY_COUNTERS[conv].yearFraction(x, y, ref);
        // Integer ratios share a denominator, so additivity is exact (stronger than the 1e-15 tolerance).
        expect(yf(a, c).den).toBe(yf(a, b).den);
        expect(yf(a, c).num).toBe(yf(a, b).num + yf(b, c).num);
      }),
      { numRuns: 10_000 },
    );
  });

  it("actual day counts do not depend on the host time zone", () => {
    const a = toDayNumber(2024, 3, 9);
    const b = toDayNumber(2024, 11, 4); // spans both US DST transitions
    const original = process.env.TZ;
    const results: number[] = [];
    try {
      for (const tz of ["UTC", "Asia/Kolkata", "America/New_York"]) {
        process.env.TZ = tz;
        results.push(actualDays(a, b), actualDays(toDayNumber(2024, 1, 1), toDayNumber(2025, 1, 1)));
      }
    } finally {
      process.env.TZ = original;
    }
    expect(new Set(results.filter((_, i) => i % 2 === 0))).toEqual(new Set([240]));
    expect(new Set(results.filter((_, i) => i % 2 === 1))).toEqual(new Set([366]));
  });
});
