import fc from "fast-check";
import { describe, it } from "vitest";
import { dec } from "../../src/backend/engine/exact-decimal.ts";
import { exactYield, prepareExact } from "../../src/backend/engine/exact-pricer.ts";
import { fastDirty, fastYield, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { EXACT_RUNS, bondArb, yieldArb } from "../helpers.ts";

// Separate file from yield-parity.test.ts so vitest runs the two slow exact-engine suites in parallel.
describe("exact vs fast parity (yield basis)", () => {
  it(`solved yields agree within 1e-9 (${EXACT_RUNS} runs)`, () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan }, y) => {
        const fp = prepareFast(plan);
        const target = fastDirty(fp, y);
        const exact = exactYield(prepareExact(plan), dec(target)).toNumber();
        return Math.abs(fastYield(fp, target) - exact) <= 1e-9;
      }),
      { numRuns: EXACT_RUNS },
    );
  });
});
