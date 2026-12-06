import fc from "fast-check";
import { describe, it } from "vitest";
import { dec } from "../../src/backend/engine/exact-decimal.ts";
import { curveZtExact, exactZSpread, prepareExact } from "../../src/backend/engine/exact-pricer.ts";
import { curvePass, curveZt, fastZSpread, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { SEED } from "../setup.ts";
import { EXACT_RUNS, curveArb, curveDirtyParity, shortBondArb, spreadArb } from "../helpers.ts";

describe("exact vs fast parity (curve basis)", () => {
  // The 10,000 runs are split over two files (seeds SEED and SEED + 1) so vitest runs them in parallel.
  it("curve dirty prices agree within 1e-9 per 100 face over 10,000 random bonds and curves (shard 1 of 2: 5,000 runs)", () => {
    fc.assert(curveDirtyParity(), { numRuns: 5_000, seed: SEED });
  });

  it(`Z-spreads agree within 1e-9 (${Math.min(EXACT_RUNS, 200)} runs)`, () => {
    fc.assert(
      fc.property(shortBondArb(), curveArb, spreadArb, ({ plan }, curve, s) => {
        const fp = prepareFast(plan);
        const ep = prepareExact(plan);
        const zt = curveZt(fp, curve);
        const target = curvePass(fp, zt, s).p;
        const exact = exactZSpread(ep, curveZtExact(ep, curve), dec(target)).toNumber();
        return Math.abs(fastZSpread(fp, zt, target) - exact) <= 1e-9;
      }),
      { numRuns: Math.min(EXACT_RUNS, 200) },
    );
  });
});
