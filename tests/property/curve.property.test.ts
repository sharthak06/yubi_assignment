import fc from "fast-check";
import { describe, it } from "vitest";
import { shiftCurve } from "../../src/backend/engine/curve.ts";
import { curvePass, curveZt, fastZSpread, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { bondArb, curveArb, spreadArb } from "../helpers.ts";

describe("curve properties (fast engine, 10,000 bonds)", () => {
  it("a parallel bump d equals pricing with spread d, within 1e-12", () => {
    fc.assert(
      fc.property(bondArb(), curveArb, fc.integer({ min: -100, max: 100 }), ({ plan }, curve, bp) => {
        const fp = prepareFast(plan);
        const d = bp / 10_000;
        return Math.abs(curvePass(fp, curveZt(fp, shiftCurve(curve, d)), 0).p - curvePass(fp, curveZt(fp, curve), d).p) <= 1e-12;
      }),
      { numRuns: 10_000 },
    );
  });

  it("dirty price strictly decreases as the spread rises", () => {
    fc.assert(
      fc.property(bondArb(), curveArb, spreadArb, ({ plan }, curve, s) => {
        const fp = prepareFast(plan);
        const zt = curveZt(fp, curve);
        return curvePass(fp, zt, s).p > curvePass(fp, zt, s + 1e-4).p;
      }),
      { numRuns: 10_000 },
    );
  });

  it("Z-spread round-trips within 1e-8", () => {
    fc.assert(
      fc.property(bondArb(), curveArb, spreadArb, ({ plan, maturity }, curve, s) => {
        fc.pre(maturity - plan.settlement >= 30);
        const fp = prepareFast(plan);
        const zt = curveZt(fp, curve);
        return Math.abs(fastZSpread(fp, zt, curvePass(fp, zt, s).p) - s) <= 1e-8;
      }),
      { numRuns: 10_000 },
    );
  });
});
