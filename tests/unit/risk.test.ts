import { describe, expect, it } from "vitest";
import { analyzeExact } from "../../src/backend/engine/exact-pricer.ts";
import { analyzeFast } from "../../src/backend/engine/fast-pricer.ts";
import { plan, term } from "../helpers.ts";

describe("risk analytics", () => {
  it("zero-coupon Macaulay duration is (w + n - 1) / f", () => {
    const p = plan(term({ couponRate: 0 }), "2024-03-12");
    const w = p.w.num / p.w.den;
    const n = p.flows.length;
    const r = analyzeFast(p, { kind: "yield", yield: 0.06 }, []);
    expect(r.risk.macaulayDuration).toBeCloseTo((w + n - 1) / 2, 12);
    expect(Number(analyzeExact(p, { kind: "yield", yield: 0.06 }, []).risk.macaulayDuration)).toBeCloseTo((w + n - 1) / 2, 10);
  });

  it("modified duration is below Macaulay for positive yields; DV01 = D_mod x P x 1e-4", () => {
    const r = analyzeFast(plan(term(), "2024-03-12"), { kind: "yield", yield: 0.07 }, []);
    expect(r.risk.modifiedDuration).toBeLessThan(r.risk.macaulayDuration);
    expect(r.risk.dv01).toBeCloseTo(r.risk.modifiedDuration * r.perHundred.dirty * 1e-4, 15);
    expect(r.risk.convexity).toBeGreaterThan(0);
  });

  it("elasticity is 0 at zero yield and negative for positive yields", () => {
    const p = plan(term(), "2024-03-12");
    expect(analyzeFast(p, { kind: "yield", yield: 0 }, []).risk.yieldElasticity).toBe(0);
    expect(analyzeExact(p, { kind: "yield", yield: 0 }, []).risk.yieldElasticity).toBe("0.0000000000");
    const r = analyzeFast(p, { kind: "yield", yield: 0.07 }, []);
    expect(r.risk.yieldElasticity).toBeLessThan(0);
    expect(r.risk.yieldElasticity).toBeCloseTo(-r.risk.modifiedDuration * 0.07, 15);
  });

  it("reports one price impact per shift, in order, with estimate and exact change", () => {
    const p = plan(term(), "2024-03-12");
    const fast = analyzeFast(p, { kind: "yield", yield: 0.07 }, [-100, 50]);
    expect(fast.priceImpacts.map((i) => i.shiftBps)).toEqual([-100, 50]);
    expect(fast.priceImpacts[0]!.exact).toBeGreaterThan(0);
    expect(fast.priceImpacts[1]!.exact).toBeLessThan(0);
    const exact = analyzeExact(p, { kind: "yield", yield: 0.07 }, [-100, 50]);
    exact.priceImpacts.forEach((imp, i) => expect(Number(imp.exact)).toBeCloseTo(fast.priceImpacts[i]!.exact!, 9));
    expect(Number(exact.risk.convexity)).toBeCloseTo(fast.risk.convexity, 9);
    expect(Number(exact.risk.dv01Amount)).toBeCloseTo(fast.risk.dv01Amount, 9);
  });
});
