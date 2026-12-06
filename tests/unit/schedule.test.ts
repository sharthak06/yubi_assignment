import { describe, expect, it } from "vitest";
import { ValidationError } from "../../src/backend/engine/errors.ts";
import { WEEKENDS_ONLY } from "../../src/backend/engine/calendar.ts";
import { buildCashFlows, couponAmount } from "../../src/backend/engine/cash-flows.ts";
import { buildSchedule, type ScheduleTerms } from "../../src/backend/engine/schedule.ts";
import { d, iso } from "../helpers.ts";

const base = (over: Partial<ScheduleTerms>): ScheduleTerms => ({
  issue: d("2024-06-15"),
  maturity: d("2026-06-15"),
  frequency: 2,
  endOfMonth: false,
  stubType: "SHORT_FRONT",
  dayCount: "ACT/ACT-ICMA",
  ...over,
});

const ends = (t: ScheduleTerms) => buildSchedule(t).map((p) => iso(p.end));

describe("schedule", () => {
  it("builds a regular semi-annual schedule", () => {
    const periods = buildSchedule(base({}));
    expect(periods.map((p) => iso(p.end))).toEqual(["2024-12-15", "2025-06-15", "2025-12-15", "2026-06-15"]);
    expect(periods.every((p) => !p.stub)).toBe(true);
  });

  it("does not drift the day of month", () => {
    const e = ends(base({ issue: d("2023-08-31"), maturity: d("2025-08-31") }));
    expect(e).toContain("2025-02-28");
    expect(e).toContain("2024-08-31");
  });

  it("applies the end-of-month rule", () => {
    const on = buildSchedule(base({ issue: d("2023-08-31"), maturity: d("2025-02-28"), endOfMonth: true }));
    expect(on.map((p) => iso(p.start))).toEqual(["2023-08-31", "2024-02-29", "2024-08-31"]);
    const off = buildSchedule(base({ issue: d("2023-08-28"), maturity: d("2025-02-28"), endOfMonth: false }));
    expect(off.map((p) => iso(p.start))).toEqual(["2023-08-28", "2024-02-28", "2024-08-28"]);
  });

  it("builds a short front stub", () => {
    const [first] = buildSchedule(base({ issue: d("2024-01-15") }));
    expect(iso(first!.start)).toBe("2024-01-15");
    expect(iso(first!.end)).toBe("2024-06-15");
    expect(first!.stub).toBe(true);
    expect(iso(first!.refStart)).toBe("2023-12-15");
    // ICMA: 152 days of a 183-day notional period, semi-annual
    expect(first!.couponFactor).toEqual({ num: 152, den: 366 });
  });

  it("builds a long front stub", () => {
    const periods = buildSchedule(base({ issue: d("2024-01-15"), stubType: "LONG_FRONT" }));
    expect(iso(periods[0]!.start)).toBe("2024-01-15");
    expect(iso(periods[0]!.end)).toBe("2024-12-15");
    expect(periods[0]!.stub).toBe(true);
    const f = periods[0]!.couponFactor;
    expect(f.num / f.den).toBeCloseTo(152 / 366 + 0.5, 15);
    expect(periods).toHaveLength(4);
  });

  it("honours a first coupon date on the roll and rejects one off it", () => {
    const p = buildSchedule(base({ issue: d("2024-02-01"), firstCoupon: d("2024-12-15") }));
    expect(iso(p[0]!.end)).toBe("2024-12-15");
    expect(p[0]!.stub).toBe(true);
    expect(() => buildSchedule(base({ issue: d("2024-02-01"), firstCoupon: d("2024-12-14") }))).toThrow(ValidationError);
  });
});

describe("cash flows", () => {
  it("pays face x c / f on regular periods and principal only at maturity", () => {
    const flows = buildCashFlows(buildSchedule(base({})), WEEKENDS_ONLY, "UNADJUSTED");
    expect(couponAmount(flows[1]!, 1_000_000, 0.0725)).toBe(36250);
    expect(flows.map((f) => f.principal)).toEqual([false, false, false, true]);
  });

  it("zero-coupon bonds pay only the redemption", () => {
    const flows = buildCashFlows(buildSchedule(base({})), WEEKENDS_ONLY, "UNADJUSTED");
    expect(flows.every((f) => couponAmount(f, 100, 0) === 0)).toBe(true);
  });

  it("adjusts payment dates but not accrual dates", () => {
    const flows = buildCashFlows(buildSchedule(base({ issue: d("2023-08-31"), maturity: d("2025-08-31") })), WEEKENDS_ONLY, "MODIFIED_FOLLOWING");
    const aug = flows.find((f) => iso(f.accrualEnd) === "2024-08-31")!;
    expect(iso(aug.paymentDate)).toBe("2024-08-30");
    const fol = buildCashFlows(buildSchedule(base({ issue: d("2023-08-31"), maturity: d("2025-08-31") })), WEEKENDS_ONLY, "FOLLOWING");
    expect(iso(fol.find((f) => iso(f.accrualEnd) === "2024-08-31")!.paymentDate)).toBe("2024-09-02");
  });
});
