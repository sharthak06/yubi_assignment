import { toExactCurve, zeroRateExact } from "./curve.ts";
import { formatIsoDate } from "./dates.ts";
import { NoSolutionError } from "./errors.ts";
import { Dec, dec, fixed10 } from "./exact-decimal.ts";
import type { PricingPlan } from "./pricing-plan.ts";
import { impactExact, riskExact, type Sums } from "./risk.ts";
import type { Analytics, CurveAnalytics, PricingBasis, ZeroCurve } from "./types.ts";

/**
 * Exact reference engine: decimal.js at 40 significant digits, half-even. No binary floating point
 * touches the calculation: inputs enter through their decimal strings, day counts are integers.
 * Formulas deliberately duplicate the fast engine (design D4) so the parity test is a real cross-check.
 */
export interface ExactPlan {
  amounts: Dec[];
  times: Dec[];
  w: Dec;
  f: Dec;
  couponRate: Dec;
  accrued: Dec;
}

const ONE_BP = dec("0.0001");

export function prepareExact(plan: PricingPlan): ExactPlan {
  const c100 = dec(plan.couponRate).mul(100);
  const amounts = plan.flows.map((fl) => {
    const coupon = c100.mul(fl.couponFactor.num).div(fl.couponFactor.den);
    return fl.principal ? coupon.add(100) : coupon;
  });
  const first = plan.flows[0]!.couponFactor;
  return {
    amounts,
    times: plan.flows.map((fl) => new Dec(fl.paymentDays).div(365)),
    w: new Dec(plan.w.num).div(plan.w.den),
    f: new Dec(plan.frequency),
    couponRate: dec(plan.couponRate),
    accrued: c100.mul(first.num).mul(plan.accrued.num).div(new Dec(first.den).mul(plan.accrued.den)),
  };
}

/** One pass: P, S1 = sum e PV, S2 = sum e(e+1) PV with e = w + k. One non-integer pow per bond. */
export function yieldPassExact(ep: ExactPlan, y: Dec): Sums<Dec> {
  const v = y.div(ep.f).add(1).pow(-1);
  let df = v.pow(ep.w);
  let p = new Dec(0);
  let s1 = new Dec(0);
  let s2 = new Dec(0);
  ep.amounts.forEach((amt, k) => {
    if (!amt.isZero()) {
      const pv = amt.mul(df);
      const e = ep.w.add(k);
      p = p.add(pv);
      s1 = s1.add(e.mul(pv));
      s2 = s2.add(e.mul(e.add(1)).mul(pv));
    }
    df = df.mul(v);
  });
  return { p, s1, s2 };
}

/** Dirty price only: the lean loop used for repricing and parity checks. */
export function exactDirty(ep: ExactPlan, y: Dec): Dec {
  const v = y.div(ep.f).add(1).pow(-1);
  let df = v.pow(ep.w);
  let p = new Dec(0);
  for (const amt of ep.amounts) {
    if (!amt.isZero()) p = p.add(amt.mul(df));
    df = df.mul(v);
  }
  return p;
}

interface ExactSolve {
  lo: Dec;
  hi: Dec;
  guess: Dec;
  what: string;
}

const TOL_F = new Dec("1e-28");
const TOL_X = new Dec("1e-30");

/** Decimal twin of solver.ts: safeguarded Newton on a strictly decreasing g. */
function solveDecreasingExact(g: (x: Dec) => { value: Dec; slope: Dec }, o: ExactSolve): Dec {
  let lo = o.lo;
  let hi = o.hi;
  if (g(lo).value.lt(0) || g(hi).value.gt(0)) {
    throw new NoSolutionError(`No ${o.what} in [${lo.toString()}, ${hi.toString()}] reproduces the target price`);
  }
  let x = Dec.min(Dec.max(o.guess, lo), hi);
  let step = hi.sub(lo);
  for (let i = 0; i < 200; i++) {
    const { value, slope } = g(x);
    if (value.abs().lte(TOL_F)) return x;
    if (value.isPos()) lo = x;
    else hi = x;
    const previousStep = step;
    let next = slope.isZero() ? lo.add(hi).div(2) : x.sub(value.div(slope));
    if (next.lte(lo) || next.gte(hi) || value.mul(2).abs().gt(previousStep.mul(slope).abs())) next = lo.add(hi).div(2);
    step = next.sub(x);
    if (step.abs().lte(TOL_X) || hi.sub(lo).lte(TOL_X)) return next;
    x = next;
  }
  return x;
}

/** Textbook YTM approximation (C + (100 - P)/n) / ((100 + P)/2), in Decimal: only Newton's start. */
function yieldGuess(ep: ExactPlan, dirtyTarget: Dec): Dec {
  const years = ep.w.add(ep.amounts.length - 1).div(ep.f);
  return ep.couponRate.mul(100).add(new Dec(100).sub(dirtyTarget).div(years)).div(dirtyTarget.add(100).div(2));
}

export function exactYield(ep: ExactPlan, dirtyTarget: Dec): Dec {
  return solveDecreasingExact(
    (y) => {
      const s = yieldPassExact(ep, y);
      return { value: s.p.sub(dirtyTarget), slope: s.s1.neg().div(ep.f.add(y)) };
    },
    { lo: ep.f.neg().add("1e-9"), hi: new Dec(100), guess: yieldGuess(ep, dirtyTarget), what: "yield" },
  );
}

/** z(t_k) * t_k per flow, independent of the spread. */
export function curveZtExact(ep: ExactPlan, curve: ZeroCurve): Dec[] {
  const c = toExactCurve(curve);
  return ep.times.map((t) => zeroRateExact(c, t).mul(t));
}

export function curvePassExact(ep: ExactPlan, zt: readonly Dec[], s: Dec): { p: Dec; dp: Dec } {
  let p = new Dec(0);
  let dp = new Dec(0);
  ep.amounts.forEach((amt, k) => {
    const t = ep.times[k]!;
    const pv = amt.mul(zt[k]!.add(s.mul(t)).neg().exp());
    p = p.add(pv);
    dp = dp.sub(t.mul(pv));
  });
  return { p, dp };
}

export function exactZSpread(ep: ExactPlan, zt: readonly Dec[], dirtyTarget: Dec): Dec {
  return solveDecreasingExact(
    (s) => {
      const r = curvePassExact(ep, zt, s);
      return { value: r.p.sub(dirtyTarget), slope: r.dp };
    },
    { lo: new Dec(-1), hi: new Dec(10), guess: new Dec(0), what: "Z-spread" },
  );
}

function curveAnalytics(ep: ExactPlan, zt: readonly Dec[], s: Dec, curveId: string, scale: Dec): CurveAnalytics<string> {
  const dv01 = curvePassExact(ep, zt, s.sub(ONE_BP)).p.sub(curvePassExact(ep, zt, s.add(ONE_BP)).p).div(2);
  return { curveId, spread: fixed10(s), curveDv01: fixed10(dv01), curveDv01Amount: fixed10(dv01.mul(scale)) };
}

export function analyzeExact(plan: PricingPlan, basis: PricingBasis, shiftsBps: readonly number[]): Analytics<string> {
  const ep = prepareExact(plan);
  const scale = dec(plan.faceValue).div(100);
  let y: Dec;
  let dirty: Dec;
  let curve: CurveAnalytics<string> | null = null;
  switch (basis.kind) {
    case "yield":
      y = dec(basis.yield);
      dirty = exactDirty(ep, y);
      break;
    case "price":
      dirty = dec(basis.cleanPrice).add(ep.accrued);
      y = exactYield(ep, dirty);
      break;
    case "curve": {
      const zt = curveZtExact(ep, basis.curve);
      const s = dec(basis.spread);
      dirty = curvePassExact(ep, zt, s).p;
      y = exactYield(ep, dirty);
      curve = curveAnalytics(ep, zt, s, basis.curve.id, scale);
      break;
    }
    case "priceVsCurve": {
      const zt = curveZtExact(ep, basis.curve);
      dirty = dec(basis.cleanPrice).add(ep.accrued);
      y = exactYield(ep, dirty);
      curve = curveAnalytics(ep, zt, exactZSpread(ep, zt, dirty), basis.curve.id, scale);
      break;
    }
  }

  const sums = yieldPassExact(ep, y);
  const risk = riskExact(sums, y, ep.f);
  const clean = dirty.sub(ep.accrued);
  const v = y.div(ep.f).add(1).pow(-1);
  let df = v.pow(ep.w);
  const c = dec(plan.faceValue).mul(dec(plan.couponRate));
  const cashFlows = plan.flows.map((fl, k) => {
    const row = {
      accrualStart: formatIsoDate(fl.accrualStart),
      accrualEnd: formatIsoDate(fl.accrualEnd),
      paymentDate: formatIsoDate(fl.paymentDate),
      stub: fl.stub,
      coupon: fixed10(c.mul(fl.couponFactor.num).div(fl.couponFactor.den)),
      principal: fixed10(fl.principal ? dec(plan.faceValue) : new Dec(0)),
      presentValue: fixed10(ep.amounts[k]!.mul(df).mul(scale)),
    };
    df = df.mul(v);
    return row;
  });

  return {
    engine: "exact",
    yield: fixed10(y),
    perHundred: { dirty: fixed10(dirty), clean: fixed10(clean), accrued: fixed10(ep.accrued) },
    amounts: { dirty: fixed10(dirty.mul(scale)), clean: fixed10(clean.mul(scale)), accrued: fixed10(ep.accrued.mul(scale)) },
    risk: {
      macaulayDuration: fixed10(risk.macaulayDuration),
      modifiedDuration: fixed10(risk.modifiedDuration),
      convexity: fixed10(risk.convexity),
      dv01: fixed10(risk.dv01),
      dv01Amount: fixed10(risk.dv01.mul(scale)),
      yieldElasticity: fixed10(risk.yieldElasticity),
    },
    curve,
    priceImpacts: shiftsBps.map((bps) => {
      const dy = new Dec(bps).div(10_000);
      const shifted = y.add(dy);
      const estimated = impactExact(sums.p, risk, dy);
      const exact = shifted.div(ep.f).add(1).isPos() ? exactDirty(ep, shifted).sub(sums.p) : null;
      return {
        shiftBps: bps,
        estimated: fixed10(estimated),
        exact: exact === null ? null : fixed10(exact),
        difference: exact === null ? null : fixed10(estimated.sub(exact)),
      };
    }),
    cashFlows,
  };
}
