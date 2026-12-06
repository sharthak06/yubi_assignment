import { describe, expect, it } from "vitest";
import { dec } from "../../src/backend/engine/exact-decimal.ts";
import { analyzeExact, exactDirty, prepareExact } from "../../src/backend/engine/exact-pricer.ts";
import { analyzeFast, fastDirty, fastYield, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { plan, term } from "../helpers.ts";

describe("pricing edge cases", () => {
  it("settles one day before maturity", () => {
    const p = plan(term(), "2033-12-31");
    expect(p.flows).toHaveLength(1);
    expect(p.w.num).toBe(1);
    const y = 0.07;
    const fp = prepareFast(p);
    const expected = 103.5 * Math.pow(1 + y / 2, -p.w.num / p.w.den);
    expect(fastDirty(fp, y)).toBeCloseTo(expected, 12);
    const clean = fastDirty(fp, y) - fp.accrued;
    expect(fastDirty(fp, fastYield(fp, clean + fp.accrued)) - fp.accrued).toBeCloseTo(clean, 9);
    const ex = analyzeExact(p, { kind: "price", cleanPrice: clean }, []);
    expect(Number(ex.perHundred.clean)).toBeCloseTo(clean, 9);
  });

  it("prices a zero-coupon bond as one discounted redemption", () => {
    const p = plan(term({ couponRate: 0 }), "2024-07-01");
    const r = analyzeExact(p, { kind: "yield", yield: 0.05 }, []);
    expect(r.perHundred.accrued).toBe("0.0000000000");
    const n = p.flows.length;
    expect(Number(r.perHundred.dirty)).toBeCloseTo(100 * Math.pow(1.025, -n), 10);
  });

  it("handles a leap-day settlement and negative yields in both engines", () => {
    const p = plan(term({ issueDate: "2023-08-31", maturityDate: "2033-08-31", endOfMonth: true }), "2024-02-29");
    const a = analyzeExact(p, { kind: "yield", yield: -0.005 }, []);
    const b = analyzeFast(p, { kind: "yield", yield: -0.005 }, []);
    expect(Number(a.perHundred.dirty)).toBeCloseTo(b.perHundred.dirty, 9);
    expect(Number(a.perHundred.accrued)).toBe(0); // 2024-02-29 is a coupon date under the EOM rule
  });

  it("exact engine keeps more digits than float (no binary floating point)", () => {
    const ep = prepareExact(plan(term(), "2024-03-12"));
    expect(exactDirty(ep, dec("0.07")).precision()).toBeGreaterThanOrEqual(34);
  });
});
