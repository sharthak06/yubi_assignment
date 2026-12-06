import { Dec, dec } from "./exact-decimal.ts";
import type { ZeroCurve } from "./types.ts";

/** Linear interpolation on zero rate; flat extrapolation beyond both ends. Tenors are sorted. */
export function zeroRate(tenors: ArrayLike<number>, rates: ArrayLike<number>, t: number): number {
  const n = tenors.length;
  if (t <= tenors[0]!) return rates[0]!;
  if (t >= tenors[n - 1]!) return rates[n - 1]!;
  let i = 1;
  while (tenors[i]! < t) i++;
  const t0 = tenors[i - 1]!;
  const r0 = rates[i - 1]!;
  return r0 + ((rates[i]! - r0) * (t - t0)) / (tenors[i]! - t0);
}

export interface ExactCurve {
  tenors: Dec[];
  rates: Dec[];
}

export function toExactCurve(c: ZeroCurve): ExactCurve {
  return { tenors: c.pillars.map((p) => dec(p.tenor)), rates: c.pillars.map((p) => dec(p.rate)) };
}

export function zeroRateExact(c: ExactCurve, t: Dec): Dec {
  const n = c.tenors.length;
  if (t.lte(c.tenors[0]!)) return c.rates[0]!;
  if (t.gte(c.tenors[n - 1]!)) return c.rates[n - 1]!;
  let i = 1;
  while (c.tenors[i]!.lt(t)) i++;
  const t0 = c.tenors[i - 1]!;
  const r0 = c.rates[i - 1]!;
  return r0.add(c.rates[i]!.sub(r0).mul(t.sub(t0)).div(c.tenors[i]!.sub(t0)));
}

/** Every zero rate moved by d (a parallel bump). */
export function shiftCurve(c: ZeroCurve, d: number): ZeroCurve {
  return { ...c, pillars: c.pillars.map((p) => ({ tenor: p.tenor, rate: p.rate + d })) };
}

export { Dec };
