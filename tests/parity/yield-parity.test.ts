import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { dec } from "../../src/backend/engine/exact-decimal.ts";
import { exactDirty, prepareExact } from "../../src/backend/engine/exact-pricer.ts";
import { fastDirty, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { SEED } from "../setup.ts";
import { bondArb, yieldArb } from "../helpers.ts";

console.log(`parity seed ${SEED}`);

describe("exact vs fast parity (yield basis)", () => {
  it("dirty prices agree within 1e-9 per 100 face over 10,000 random bonds", () => {
    let worst = 0;
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan }, y) => {
        const diff = Math.abs(fastDirty(prepareFast(plan), y) - exactDirty(prepareExact(plan), dec(y)).toNumber());
        worst = Math.max(worst, diff);
        return diff <= 1e-9;
      }),
      { numRuns: 10_000 },
    );
    console.log(`worst dirty-price gap ${worst.toExponential(2)}`);
  });
});
