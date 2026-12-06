import { describe, expect, it } from "vitest";
import { shiftCurve, toExactCurve, zeroRate, zeroRateExact } from "../../src/backend/engine/curve.ts";
import { dec } from "../../src/backend/engine/exact-decimal.ts";
import { analyzeExact } from "../../src/backend/engine/exact-pricer.ts";
import { analyzeFast, curvePass, curveZt, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { Dec } from "../../src/backend/engine/exact-decimal.ts";
import type { ZeroCurve } from "../../src/backend/engine/types.ts";
import { plan, term } from "../helpers.ts";

const curve: ZeroCurve = { id: "C", currency: "INR", pillars: [{ tenor: 1, rate: 0.06 }, { tenor: 3, rate: 0.07 }, { tenor: 10, rate: 0.072 }] };
const tenors = curve.pillars.map((p) => p.tenor);
const rates = curve.pillars.map((p) => p.rate);

describe("zero curve interpolation", () => {
  it("reproduces pillars exactly and interpolates linearly", () => {
    curve.pillars.forEach((p) => expect(zeroRate(tenors, rates, p.tenor)).toBe(p.rate));
    expect(zeroRate(tenors, rates, 2)).toBeCloseTo(0.065, 15);
    expect(zeroRateExact(toExactCurve(curve), dec(2)).toString()).toBe("0.065");
    expect(zeroRateExact(toExactCurve(curve), dec(3)).toString()).toBe("0.07");
  });

  it("extrapolates flat beyond both ends; a single pillar is flat", () => {
    expect(zeroRate(tenors, rates, 0.25)).toBe(0.06);
    expect(zeroRate(tenors, rates, 40)).toBe(0.072);
    expect(zeroRate([5], [0.04], 0.1)).toBe(0.04);
    expect(zeroRate([5], [0.04], 30)).toBe(0.04);
  });
});

describe("curve pricing", () => {
  // Zero-coupon, paying 730 days (2.0 ACT/365F years) after settlement.
  const zero = plan(term({ couponRate: 0, frequency: 1, issueDate: "2024-01-01", maturityDate: "2025-12-31" }), "2024-01-01");
  const flat5: ZeroCurve = { id: "FLAT5", currency: "INR", pillars: [{ tenor: 1, rate: 0.05 }] };

  it("discounts a single flow on a flat 5% curve to 100 e^-0.10", () => {
    const exact = analyzeExact(zero, { kind: "curve", curve: flat5, spread: 0 }, []);
    expect(exact.perHundred.dirty).toBe(new Dec(100).mul(new Dec("-0.1").exp()).toFixed(10));
    const fast = analyzeFast(zero, { kind: "curve", curve: flat5, spread: 0 }, []);
    expect(fast.perHundred.dirty).toBeCloseTo(100 * Math.exp(-0.1), 12);
  });

  it("reports the implied yield and curve DV01 with a curve price", () => {
    const p = plan(term(), "2024-03-12");
    const r = analyzeFast(p, { kind: "curve", curve, spread: 0 }, []);
    const back = analyzeFast(p, { kind: "yield", yield: r.yield }, []);
    expect(back.perHundred.dirty).toBeCloseTo(r.perHundred.dirty, 9);
    expect(r.curve!.curveDv01).toBeGreaterThan(0);
    expect(r.curve!.curveDv01Amount).toBeCloseTo(r.curve!.curveDv01, 12); // face 100
  });

  it("round-trips a 125 bp Z-spread within 1e-8 in both engines", () => {
    const p = plan(term(), "2024-03-12");
    const priced = analyzeFast(p, { kind: "curve", curve, spread: 0.0125 }, []);
    const fast = analyzeFast(p, { kind: "priceVsCurve", cleanPrice: priced.perHundred.clean, curve }, []);
    expect(Math.abs(fast.curve!.spread - 0.0125)).toBeLessThanOrEqual(1e-8);
    const pricedExact = analyzeExact(p, { kind: "curve", curve, spread: 0.0125 }, []);
    const exact = analyzeExact(p, { kind: "priceVsCurve", cleanPrice: Number(pricedExact.perHundred.clean), curve }, []);
    expect(Math.abs(Number(exact.curve!.spread) - 0.0125)).toBeLessThanOrEqual(1e-8);
  });

  it("gives a positive Z-spread for a price below the curve", () => {
    const p = plan(term(), "2024-03-12");
    const onCurve = analyzeFast(p, { kind: "curve", curve, spread: 0 }, []).perHundred.clean;
    expect(analyzeFast(p, { kind: "priceVsCurve", cleanPrice: onCurve - 2, curve }, []).curve!.spread).toBeGreaterThan(0);
  });

  it("a parallel bump equals the same spread", () => {
    const fp = prepareFast(plan(term(), "2024-03-12"));
    const bumped = curvePass(fp, curveZt(fp, shiftCurve(curve, 0.003)), 0).p;
    expect(Math.abs(bumped - curvePass(fp, curveZt(fp, curve), 0.003).p)).toBeLessThanOrEqual(1e-12);
  });
});
