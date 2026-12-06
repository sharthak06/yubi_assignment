import { describe, expect, it } from "vitest";
import { DAY_COUNTERS, actualDays } from "../../src/backend/engine/day-count.ts";
import { d } from "../helpers.ts";

describe("day counts", () => {
  it("counts actual days across a leap year", () => {
    expect(actualDays(d("2024-01-01"), d("2025-01-01"))).toBe(366);
  });

  it("30/360 bond basis keeps D2=31 when D1 < 30", () => {
    expect(DAY_COUNTERS["30/360"].days(d("2024-02-28"), d("2024-08-31"))).toBe(183);
    expect(DAY_COUNTERS["30/360"].yearFraction(d("2024-02-28"), d("2024-08-31"))).toEqual({ num: 183, den: 360 });
  });

  it("30/360 adjusts both month-ends", () => {
    expect(DAY_COUNTERS["30/360"].days(d("2024-01-31"), d("2024-03-31"))).toBe(60);
  });

  it("30E/360 always caps D2", () => {
    expect(DAY_COUNTERS["30E/360"].days(d("2024-02-28"), d("2024-08-31"))).toBe(182);
  });

  it("ACT/360 and ACT/365F", () => {
    expect(DAY_COUNTERS["ACT/360"].yearFraction(d("2024-01-01"), d("2024-07-01"))).toEqual({ num: 182, den: 360 });
    expect(DAY_COUNTERS["ACT/365F"].yearFraction(d("2024-01-01"), d("2025-01-01"))).toEqual({ num: 366, den: 365 });
  });

  it("ACT/ACT-ICMA full period is exactly 1/f whatever its length", () => {
    const icma = DAY_COUNTERS["ACT/ACT-ICMA"];
    for (const [s, e] of [["2024-01-01", "2024-07-01"], ["2024-02-29", "2024-08-29"], ["2023-08-31", "2024-02-29"], ["2024-03-01", "2024-09-01"]] as const) {
      const r = icma.yearFraction(d(s), d(e), { start: d(s), end: d(e), frequency: 2 });
      expect(r.num / r.den).toBe(0.5);
    }
  });

  it("ACT/ACT-ICMA half of a 182-day period is 0.25", () => {
    const start = d("2024-01-01");
    const end = d("2024-07-01"); // 182 days
    const r = DAY_COUNTERS["ACT/ACT-ICMA"].yearFraction(start, start + 91, { start, end, frequency: 2 });
    expect(r).toEqual({ num: 91, den: 364 });
    expect(r.num / r.den).toBe(0.25);
  });

  it("is zero from a date to itself for every convention", () => {
    const a = d("2024-05-31");
    for (const c of Object.values(DAY_COUNTERS)) {
      expect(c.yearFraction(a, a, { start: a, end: a + 182, frequency: 2 }).num).toBe(0);
    }
  });
});
