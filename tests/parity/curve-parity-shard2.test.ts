import fc from "fast-check";
import { describe, it } from "vitest";
import { SEED } from "../setup.ts";
import { curveDirtyParity } from "../helpers.ts";

describe("exact vs fast parity (curve basis)", () => {
  it("curve dirty prices agree within 1e-9 per 100 face over 10,000 random bonds and curves (shard 2 of 2: 5,000 runs)", () => {
    fc.assert(curveDirtyParity(), { numRuns: 5_000, seed: SEED + 1 });
  });
});
