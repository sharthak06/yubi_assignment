import { zeroRate } from "./curve.ts";
import { formatIsoDate } from "./dates.ts";
import { DomainError } from "./errors.ts";
import type { PricingPlan } from "./pricing-plan.ts";
import { impactFast, riskFast, type Sums } from "./risk.ts";
import { solveDecreasing } from "./solver.ts";
import type { Analytics, CurveAnalytics, PricingBasis, ZeroCurve } from "./types.ts";

/** IEEE-754 double engine. Cash flows are flattened into typed arrays, per 100 face. */
export interface FastPlan {
  amounts: Float64Array;
  /** Curve time of each flow: ACT/365F years from settlement to payment. */
  times: Float64Array;
  w: number;
  f: number;
  couponRate: number;
  accrued: number;
}

export function prepareFast(plan: PricingPlan): FastPlan {
  const c100 = 100 * plan.couponRate;
  const n = plan.flows.length;
  const amounts = new Float64Array(n);
  const times = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const fl = plan.flows[k]!;
    amounts[k] = (c100 * fl.couponFactor.num) / fl.couponFactor.den + (fl.principal ? 100 : 0);
    times[k] = fl.paymentDays / 365;
  }
  const first = plan.flows[0]!.couponFactor;
  return {
    amounts,
    times,
    w: plan.w.num / plan.w.den,
    f: plan.frequency,
    couponRate: plan.couponRate,
    accrued: (((c100 * first.num) / first.den) * plan.accrued.num) / plan.accrued.den,
  };
}

/** One pass: P, S1 = sum e PV, S2 = sum e(e+1) PV with e = w + k. */
export function yieldPass(fp: FastPlan, y: number): Sums<number> {
  const v = 1 / (1 + y / fp.f);
  let df = Math.pow(v, fp.w);
  let p = 0;
  let s1 = 0;
  let s2 = 0;
  const a = fp.amounts;
  for (let k = 0; k < a.length; k++) {
    const amt = a[k]!;
    if (amt !== 0) {
      // skip zero coupons: 0 x Infinity would be NaN near the bracket edge
      const pv = amt * df;
      const e = fp.w + k;
      p += pv;
      s1 += e * pv;
      s2 += e * (e + 1) * pv;
    }
    df *= v;
  }
  return { p, s1, s2 };
}

export function fastDirty(fp: FastPlan, y: number): number {
  return yieldPass(fp, y).p;
}

/** Textbook YTM approximation (C + (100 - P)/n) / ((100 + P)/2): only a starting point for Newton. */
function yieldGuess(fp: FastPlan, dirtyTarget: number): number {
  const years = (fp.w + fp.amounts.length - 1) / fp.f;
  return (100 * fp.couponRate + (100 - dirtyTarget) / years) / ((100 + dirtyTarget) / 2);
}

/** Yield reproducing a dirty price, on [-f + 1e-9, 100]. */
export function fastYield(fp: FastPlan, dirtyTarget: number): number {
  return solveDecreasing(
    (y) => {
      const s = yieldPass(fp, y);
      return { value: s.p - dirtyTarget, slope: -s.s1 / (fp.f * (1 + y / fp.f)) };
    },
    { lo: -fp.f + 1e-9, hi: 100, guess: yieldGuess(fp, dirtyTarget), tolF: 1e-12, tolX: 1e-15, what: "yield" },
  );
}

/** z(t_k) * t_k for each flow; independent of the spread, so computed once per curve. */
export function curveZt(fp: FastPlan, curve: ZeroCurve): Float64Array {
  const tenors = curve.pillars.map((p) => p.tenor);
  const rates = curve.pillars.map((p) => p.rate);
  return fp.times.map((t) => zeroRate(tenors, rates, t) * t);
}

/** Dirty price on the curve with spread s, and dP/ds. Discount factor exp(-(z(t)+s) t). */
export function curvePass(fp: FastPlan, zt: Float64Array, s: number): { p: number; dp: number } {
  let p = 0;
  let dp = 0;
  for (let k = 0; k < fp.amounts.length; k++) {
    const t = fp.times[k]!;
    const pv = fp.amounts[k]! * Math.exp(-zt[k]! - s * t);
    p += pv;
    dp -= t * pv;
  }
  return { p, dp };
}

export function fastZSpread(fp: FastPlan, zt: Float64Array, dirtyTarget: number): number {
  return solveDecreasing(
    (s) => {
      const r = curvePass(fp, zt, s);
      return { value: r.p - dirtyTarget, slope: r.dp };
    },
    { lo: -1, hi: 10, guess: 0, tolF: 1e-12, tolX: 1e-15, what: "Z-spread" },
  );
}

function curveAnalytics(fp: FastPlan, zt: Float64Array, s: number, curveId: string, scale: number): CurveAnalytics<number> {
  const dv01 = (curvePass(fp, zt, s - 1e-4).p - curvePass(fp, zt, s + 1e-4).p) / 2;
  return { curveId, spread: s, curveDv01: dv01, curveDv01Amount: dv01 * scale };
}

export function analyzeFast(plan: PricingPlan, basis: PricingBasis, shiftsBps: readonly number[]): Analytics<number> {
  const fp = prepareFast(plan);
  const scale = plan.faceValue / 100;
  let y: number;
  let dirty: number;
  let curve: CurveAnalytics<number> | null = null;
  switch (basis.kind) {
    case "yield":
      y = basis.yield;
      dirty = fastDirty(fp, y);
      break;
    case "price":
      dirty = basis.cleanPrice + fp.accrued;
      y = fastYield(fp, dirty);
      break;
    case "curve": {
      const zt = curveZt(fp, basis.curve);
      dirty = curvePass(fp, zt, basis.spread).p;
      y = fastYield(fp, dirty);
      curve = curveAnalytics(fp, zt, basis.spread, basis.curve.id, scale);
      break;
    }
    case "priceVsCurve": {
      const zt = curveZt(fp, basis.curve);
      dirty = basis.cleanPrice + fp.accrued;
      y = fastYield(fp, dirty);
      curve = curveAnalytics(fp, zt, fastZSpread(fp, zt, dirty), basis.curve.id, scale);
      break;
    }
  }

  const sums = yieldPass(fp, y);
  const risk = riskFast(sums, y, fp.f);
  const clean = dirty - fp.accrued;
  const v = 1 / (1 + y / fp.f);
  let df = Math.pow(v, fp.w);
  const c = plan.faceValue * plan.couponRate;
  const cashFlows = plan.flows.map((fl, k) => {
    const row = {
      accrualStart: formatIsoDate(fl.accrualStart),
      accrualEnd: formatIsoDate(fl.accrualEnd),
      paymentDate: formatIsoDate(fl.paymentDate),
      stub: fl.stub,
      coupon: (c * fl.couponFactor.num) / fl.couponFactor.den,
      principal: fl.principal ? plan.faceValue : 0,
      presentValue: fp.amounts[k]! * df * scale,
    };
    df *= v;
    return row;
  });

  return {
    engine: "fast",
    yield: y,
    perHundred: { dirty, clean, accrued: fp.accrued },
    amounts: { dirty: dirty * scale, clean: clean * scale, accrued: fp.accrued * scale },
    risk: { ...risk, dv01Amount: risk.dv01 * scale },
    curve,
    priceImpacts: shiftsBps.map((bps) => {
      const dy = bps / 10_000;
      const estimated = impactFast(sums.p, risk, dy);
      const exact = 1 + (y + dy) / fp.f > 0 ? fastDirty(fp, y + dy) - sums.p : null;
      return { shiftBps: bps, estimated, exact, difference: exact === null ? null : estimated - exact };
    }),
    cashFlows,
  };
}

export type BatchOutcome = { ok: true; value: Analytics<number> } | { ok: false; error: DomainError };

/** Batch API: one outcome per input, in input order; a domain failure is confined to its item. */
export function analyzeFastBatch(items: ReadonlyArray<{ plan: PricingPlan; basis: PricingBasis }>): BatchOutcome[] {
  return items.map(({ plan, basis }) => {
    try {
      return { ok: true, value: analyzeFast(plan, basis, []) };
    } catch (error) {
      if (error instanceof DomainError) return { ok: false, error };
      throw error;
    }
  });
}

/**
 * Throughput kernel: dirty prices for many bonds from flattened arrays (no per-bond objects).
 * offsets[i]..offsets[i+1] index bond i's amounts.
 */
export interface PackedBonds {
  amounts: Float64Array;
  offsets: Int32Array;
  w: Float64Array;
  f: Float64Array;
}

export function packBonds(plans: readonly FastPlan[]): PackedBonds {
  const offsets = new Int32Array(plans.length + 1);
  plans.forEach((p, i) => (offsets[i + 1] = offsets[i]! + p.amounts.length));
  const amounts = new Float64Array(offsets[plans.length]!);
  plans.forEach((p, i) => amounts.set(p.amounts, offsets[i]!));
  return { amounts, offsets, w: Float64Array.from(plans, (p) => p.w), f: Float64Array.from(plans, (p) => p.f) };
}

export function priceBatchFlat(b: PackedBonds, yields: Float64Array, out = new Float64Array(yields.length)): Float64Array {
  for (let i = 0; i < yields.length; i++) {
    const v = 1 / (1 + yields[i]! / b.f[i]!);
    let df = Math.pow(v, b.w[i]!);
    let p = 0;
    for (let k = b.offsets[i]!; k < b.offsets[i + 1]!; k++) {
      p += b.amounts[k]! * df;
      df *= v;
    }
    out[i] = p;
  }
  return out;
}
