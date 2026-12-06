import fc from "fast-check";
import { describe, it } from "vitest";
import { analyzeFast, fastDirty, prepareFast } from "../../src/backend/engine/fast-pricer.ts";
import { bondArb, yieldArb } from "../helpers.ts";

const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

describe("risk properties (10,000 bonds)", () => {
  it("DV01 matches the central difference within 1e-4 relative", () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan }, y) => {
        const fp = prepareFast(plan);
        const fd = (fastDirty(fp, y - 1e-4) - fastDirty(fp, y + 1e-4)) / 2;
        return rel(analyzeFast(plan, { kind: "yield", yield: y }, []).risk.dv01, fd) <= 1e-4;
      }),
      { numRuns: 10_000 },
    );
  });

  it("convexity matches the second difference (h = 1e-4) within 1e-3 relative, for >= 1 year left", () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan, maturity }, y) => {
        fc.pre(maturity - plan.settlement >= 365);
        const fp = prepareFast(plan);
        const h = 1e-4;
        const p0 = fastDirty(fp, y);
        const second = (fastDirty(fp, y + h) + fastDirty(fp, y - h) - 2 * p0) / (p0 * h * h);
        return rel(analyzeFast(plan, { kind: "yield", yield: y }, []).risk.convexity, second) <= 1e-3;
      }),
      { numRuns: 10_000 },
    );
  });

  it("Macaulay duration lies between the first and last cash-flow times; convexity > 0", () => {
    fc.assert(
      fc.property(bondArb(), yieldArb, ({ plan }, y) => {
        const fp = prepareFast(plan);
        const { risk } = analyzeFast(plan, { kind: "yield", yield: y }, []);
        const firstIdx = Array.from(fp.amounts).findIndex((a) => a !== 0);
        const tFirst = (fp.w + firstIdx) / fp.f;
        const tLast = (fp.w + fp.amounts.length - 1) / fp.f;
        const eps = 1e-12 * Math.max(1, tLast);
        const within = risk.macaulayDuration >= tFirst - eps && risk.macaulayDuration <= tLast + eps;
        const nonZero = Array.from(fp.amounts).filter((a) => a !== 0).length;
        const strict = nonZero === 1 || (risk.macaulayDuration > tFirst + eps && risk.macaulayDuration < tLast - eps);
        return within && strict && risk.convexity > 0;
      }),
      { numRuns: 10_000 },
    );
  });

  it("the +50 bp duration-plus-convexity estimate is within 1% on 10-year bonds", () => {
    const tenYear = bondArb({ maxMonths: 120 }).filter(({ maturity, plan }) => maturity - plan.settlement >= 9.5 * 365);
    fc.assert(
      fc.property(tenYear, fc.integer({ min: 0, max: 150_000 }), ({ plan }, yu) => {
        const imp = analyzeFast(plan, { kind: "yield", yield: yu / 1_000_000 }, [50]).priceImpacts[0]!;
        return Math.abs(imp.estimated - imp.exact!) <= 0.01 * Math.abs(imp.exact!);
      }),
      { numRuns: 1_000 },
    );
  });
});
