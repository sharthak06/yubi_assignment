import { NoSolutionError } from "./errors.ts";

export interface Evaluation {
  value: number;
  slope: number;
}

export interface SolveOptions {
  lo: number;
  hi: number;
  guess: number;
  /** Stop when |g(x)| <= tolF. */
  tolF: number;
  /** Stop when the step or the bracket is below tolX. */
  tolX: number;
  maxIter?: number;
  what: string;
}

/**
 * Root of a strictly decreasing g on [lo, hi]: safeguarded Newton (Numerical Recipes "rtsafe").
 * Newton steps use the analytic slope. A step that leaves the bracket, is not finite, or would not
 * halve the residual (|2g| > |previous step x slope|) becomes a bisection step instead, so the
 * iteration can neither diverge, return NaN, nor crawl along a steep exponential flank.
 */
export function solveDecreasing(g: (x: number) => Evaluation, o: SolveOptions): number {
  let lo = o.lo;
  let hi = o.hi;
  if (!(g(lo).value >= 0) || !(g(hi).value <= 0)) {
    throw new NoSolutionError(`No ${o.what} in [${lo}, ${hi}] reproduces the target price`);
  }
  let x = Math.min(Math.max(o.guess, lo), hi);
  let step = hi - lo;
  for (let i = 0; i < (o.maxIter ?? 200); i++) {
    const { value, slope } = g(x);
    if (Math.abs(value) <= o.tolF) return x;
    if (value > 0) lo = x;
    else hi = x;
    const previousStep = step;
    let next = x - value / slope;
    if (!Number.isFinite(next) || next <= lo || next >= hi || Math.abs(2 * value) > Math.abs(previousStep * slope)) {
      next = lo + (hi - lo) / 2;
    }
    step = next - x;
    if (Math.abs(step) <= o.tolX * Math.max(1, Math.abs(x)) || hi - lo <= o.tolX) return next;
    x = next;
  }
  return x; // bracket has shrunk to float noise
}
