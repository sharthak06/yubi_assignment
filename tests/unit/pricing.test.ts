import { describe, expect, it } from "vitest";
import { NoSolutionError } from "../../src/backend/engine/errors.ts";
import { dec } from "../../src/backend/engine/exact-decimal.ts";
import { analyzeExact, exactDirty, exactYield, prepareExact } from "../../src/backend/engine/exact-pricer.ts";
import { analyzeFast, analyzeFastBatch, fastDirty, fastYield, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { plan, term } from "../helpers.ts";

describe("pricing plan", () => {
  it("w is 91/182 mid-period under ACT/ACT-ICMA", () => {
    const p = plan(term({ issueDate: "2024-01-01" }), "2024-04-01");
    expect(p.w).toEqual({ num: 91, den: 182 });
    expect(p.accrued).toEqual({ num: 91, den: 182 });
  });

  it("w is 152/183 at issue inside a short front stub", () => {
    const p = plan(term({ issueDate: "2024-01-15", maturityDate: "2026-06-15" }), "2024-01-15");
    expect(p.w).toEqual({ num: 152, den: 183 });
    expect(p.flows[0]!.stub).toBe(true);
  });

  it("settlement on a coupon date excludes that coupon", () => {
    const p = plan(term(), "2024-07-01");
    expect(p.flows[0]!.accrualStart).toBe(p.settlement);
    expect(p.w).toEqual({ num: 184, den: 184 }); // w = 1 (2024-07-01 to 2025-01-01)
    expect(p.accrued.num).toBe(0);
    expect(p.flows).toHaveLength(19);
  });
});

describe("exact engine", () => {
  it("prices a par bond on a coupon date at exactly 100", () => {
    const r = analyzeExact(plan(term(), "2024-07-01"), { kind: "yield", yield: 0.07 }, []);
    expect(r.perHundred.clean).toBe("100.0000000000");
    expect(r.perHundred.accrued).toBe("0.0000000000");
  });

  it("prices premium and discount bonds", () => {
    const p = plan(term(), "2024-07-01");
    expect(Number(analyzeExact(p, { kind: "yield", yield: 0.06 }, []).perHundred.clean)).toBeGreaterThan(100);
    expect(Number(analyzeExact(p, { kind: "yield", yield: 0.08 }, []).perHundred.clean)).toBeLessThan(100);
  });

  it("accrues 1.0 under 30/360 sixty days into a 6% semi-annual period", () => {
    const t = term({ couponRate: 0.06, dayCount: "30/360", issueDate: "2024-01-15", maturityDate: "2029-01-15" });
    expect(analyzeExact(plan(t, "2024-03-15"), { kind: "yield", yield: 0.06 }, []).perHundred.accrued).toBe("1.0000000000");
  });

  it("solves 95.25 on a 10-year 7% bond to within 1e-10", () => {
    const p = plan(term(), "2024-03-12");
    const ep = prepareExact(p);
    const y = exactYield(ep, dec(95.25).add(ep.accrued));
    expect(exactDirty(ep, y).sub(ep.accrued).sub(95.25).abs().toNumber()).toBeLessThanOrEqual(1e-10);
    const r = analyzeExact(p, { kind: "price", cleanPrice: 95.25 }, []);
    expect(r.perHundred.clean).toBe("95.2500000000");
    expect(r.yield).toBe(y.toFixed(10));
  });

  it("returns a negative yield for prices above the undiscounted flows", () => {
    const r = analyzeExact(plan(term({ couponRate: 0.02 }), "2024-07-01"), { kind: "price", cleanPrice: 130 }, []);
    expect(Number(r.yield)).toBeLessThan(0);
  });

  it("raises NoSolutionError for prices outside the search range", () => {
    expect(() => analyzeExact(plan(term(), "2024-07-01"), { kind: "price", cleanPrice: 0.001 }, [])).toThrow(NoSolutionError);
    expect(() => analyzeExact(plan(term(), "2033-12-31"), { kind: "price", cleanPrice: 200 }, [])).toThrow(NoSolutionError);
  });
});

describe("fast engine", () => {
  it("matches the exact cases within float tolerance", () => {
    const par = analyzeFast(plan(term(), "2024-07-01"), { kind: "yield", yield: 0.07 }, []);
    expect(par.perHundred.clean).toBeCloseTo(100, 12);
    const fp = prepareFast(plan(term(), "2024-03-12"));
    const y = fastYield(fp, 95.25 + fp.accrued);
    expect(Math.abs(fastDirty(fp, y) - fp.accrued - 95.25)).toBeLessThanOrEqual(1e-10);
    expect(analyzeFast(plan(term({ couponRate: 0.02 }), "2024-07-01"), { kind: "price", cleanPrice: 130 }, []).yield).toBeLessThan(0);
    expect(() => analyzeFast(plan(term(), "2024-07-01"), { kind: "price", cleanPrice: 0.001 }, [])).toThrow(NoSolutionError);
    expect(() => analyzeFast(plan(term(), "2033-12-31"), { kind: "price", cleanPrice: 200 }, [])).toThrow(NoSolutionError);
  });

  it("isolates a failing bond inside a batch, by input index", () => {
    const p = plan(term(), "2024-07-01");
    const items = Array.from({ length: 1000 }, (_, i) => ({ plan: p, basis: { kind: "price" as const, cleanPrice: i === 437 ? 0.001 : 90 + (i % 20) } }));
    const out = analyzeFastBatch(items);
    expect(out).toHaveLength(1000);
    expect(out.filter((o) => o.ok)).toHaveLength(999);
    const bad = out[437]!;
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toBeInstanceOf(NoSolutionError);
  });
});
