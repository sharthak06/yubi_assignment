import type { Dec } from "./exact-decimal.ts";

/**
 * Yield risk from one discounting pass. With PV_k = CF_k (1+y/f)^-(w+k) and e_k = w+k:
 *   P = sum PV_k,  S1 = sum e_k PV_k,  S2 = sum e_k (e_k+1) PV_k
 *   Macaulay = S1 / (f P)                 (t_k = e_k / f)
 *   Modified = Macaulay / (1+y/f)
 *   Convexity = S2 / (f^2 P (1+y/f)^2)    (= sum t(t+1/f) PV / (P (1+y/f)^2))
 *   DV01 = Modified x P x 1e-4,  Elasticity = -Modified x y
 */
export interface Risk<N> {
  macaulayDuration: N;
  modifiedDuration: N;
  convexity: N;
  dv01: N;
  yieldElasticity: N;
}

export interface Sums<N> {
  p: N;
  s1: N;
  s2: N;
}

export function riskFast(s: Sums<number>, y: number, f: number): Risk<number> {
  const v = 1 / (1 + y / f);
  const mac = s.s1 / (f * s.p);
  const mod = mac * v;
  return {
    macaulayDuration: mac,
    modifiedDuration: mod,
    convexity: (s.s2 * v * v) / (f * f * s.p),
    dv01: mod * s.p * 1e-4,
    yieldElasticity: y === 0 ? 0 : -mod * y,
  };
}

export function riskExact(s: Sums<Dec>, y: Dec, f: Dec): Risk<Dec> {
  const v = y.div(f).add(1).pow(-1);
  const mac = s.s1.div(f.mul(s.p));
  const mod = mac.mul(v);
  return {
    macaulayDuration: mac,
    modifiedDuration: mod,
    convexity: s.s2.mul(v).mul(v).div(f.mul(f).mul(s.p)),
    dv01: mod.mul(s.p).mul("1e-4"),
    yieldElasticity: y.isZero() ? y.abs() : mod.mul(y).neg(),
  };
}

/** Second-order price-change estimate: P(-D_mod dy + C dy^2 / 2). */
export function impactFast(p: number, r: Risk<number>, dy: number): number {
  return p * (-r.modifiedDuration * dy + 0.5 * r.convexity * dy * dy);
}

export function impactExact(p: Dec, r: Risk<Dec>, dy: Dec): Dec {
  return p.mul(r.modifiedDuration.neg().mul(dy).add(r.convexity.mul(dy).mul(dy).div(2)));
}
