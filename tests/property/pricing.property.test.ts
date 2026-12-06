import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { analyzeFast, fastDirty, fastYield, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { analyzeExact } from "../../src/backend/engine/exact-pricer.ts";
import { EXACT_RUNS, bondArb, yieldArb } from "../helpers.ts";

describe("pricing invariants (fast engine, 10,000 bonds)", () => {
  it("dirty = clean + accrued, and accrued is within [0, coupon]", () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan, term }, y) => {
        const r = analyzeFast(plan, { kind: "yield", yield: y }, []);
        const { dirty, clean, accrued } = r.perHundred;
        if (Math.abs(dirty - (clean + accrued)) > 1e-12) return false;
        const coupon = (100 * plan.couponRate * plan.flows[0]!.couponFactor.num) / plan.flows[0]!.couponFactor.den;
        if (accrued < 0 || accrued > coupon + 1e-12) return false;
        // Strictly below the coupon. 30/360 conventions are the documented exception: they count the
        // 31st as the 30th, so e.g. Jul 31 can accrue a full coupon for a period ending Aug 1.
        return coupon === 0 || accrued < coupon || term.dayCount.startsWith("30");
      }),
      { numRuns: 10_000 },
    );
  });

  it("dirty price strictly decreases as yield rises", () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan }, y) => {
        const fp = prepareFast(plan);
        return fastDirty(fp, y) > fastDirty(fp, y + 1e-4);
      }),
      { numRuns: 10_000 },
    );
  });

  it("yield -> price -> yield within 1e-8 (at least 30 days to maturity)", () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan, maturity }, y) => {
        fc.pre(maturity - plan.settlement >= 30);
        const fp = prepareFast(plan);
        return Math.abs(fastYield(fp, fastDirty(fp, y)) - y) <= 1e-8;
      }),
      { numRuns: 10_000 },
    );
  });

  it("price -> yield -> price within 1e-9 per 100 face", () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan }, y) => {
        const fp = prepareFast(plan);
        const clean = fastDirty(fp, y) - fp.accrued;
        const back = fastDirty(fp, fastYield(fp, clean + fp.accrued)) - fp.accrued;
        return Math.abs(back - clean) <= 1e-9;
      }),
      { numRuns: 10_000 },
    );
  });

  it("is deterministic: the same input gives identical output", () => {
    fc.assert(
      fc.property(bondArb({ maxMonths: 120 }), yieldArb, ({ plan }, y) => {
        const basis = { kind: "yield" as const, yield: y };
        expect(JSON.stringify(analyzeFast(plan, basis, [-100, 50]))).toBe(JSON.stringify(analyzeFast(plan, basis, [-100, 50])));
      }),
      { numRuns: 1_000 },
    );
  });
});

describe(`pricing invariants (exact engine, ${EXACT_RUNS} bonds)`, () => {
  it("dirty = clean + accrued exactly, and price -> yield -> price round-trips", () => {
    fc.assert(
      fc.property(bondArb({ maxMonths: 360 }), yieldArb, ({ plan }, y) => {
        const r = analyzeExact(plan, { kind: "yield", yield: y }, []);
        const { dirty, clean, accrued } = r.perHundred;
        expect(Number(dirty)).toBeCloseTo(Number(clean) + Number(accrued), 9);
        const back = analyzeExact(plan, { kind: "price", cleanPrice: Number(clean) }, []);
        expect(back.perHundred.clean).toBe(clean);
      }),
      { numRuns: Math.min(EXACT_RUNS, 300) },
    );
  });
});
