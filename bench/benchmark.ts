/**
 * Seeded benchmark of both pricing engines. Prints a summary table, writes out/bench-results.json,
 * and exits 1 if the fast engine breaches parity with the exact engine on the sampled batch.
 * Single-bond latencies include building the schedule and pricing plan from the term sheet.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { arch, availableParallelism, cpus, release, type } from "node:os";
import { dirname } from "node:path";
import { WEEKENDS_ONLY } from "../src/backend/engine/calendar.ts";
import { addMonths, formatIsoDate, toDayNumber } from "../src/backend/engine/dates.ts";
import { dec } from "../src/backend/engine/exact-decimal.ts";
import { analyzeExact, exactDirty, exactYield, prepareExact } from "../src/backend/engine/exact-pricer.ts";
import { analyzeFast, fastDirty, fastYield, packBonds, prepareFast, priceBatchFlat } from "../src/backend/engine/fast-pricer.ts";
import { buildPricingPlan, scheduleFor, type PricingPlan } from "../src/backend/engine/pricing-plan.ts";
import { BUSINESS_DAY_CONVENTIONS, DAY_COUNT_CONVENTIONS, FREQUENCIES, STUB_TYPES, type TermSheet, type ZeroCurve } from "../src/backend/engine/types.ts";

const SEED = Number(process.env.BENCH_SEED ?? 20261206);
// Exact-engine counts are small because decimal.js is slow (a Z-spread solve takes ~50 ms); they keep the run under 60 s.
const SIZES = { fastSamples: 10_000, exactSamples: 300, exactCurveSamples: 40, batchBonds: 100_000, batchChunk: 1_000, paritySamples: 1_000, warmup: 200 };
const PARITY_TOLERANCE = 1e-9; // per 100 face
const OUT = "out/bench-results.json";

/** Deterministic PRNG (mulberry32): the same seed always yields the same bonds. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(SEED);
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;

// A realistic upward-sloping curve; the benchmark measures speed, not market levels.
const CURVE: ZeroCurve = {
  id: "BENCH",
  currency: "INR",
  pillars: [0.25, 0.5, 1, 2, 3, 5, 7, 10, 15, 30].map((tenor, i) => ({ tenor, rate: 0.056 + i * 0.0015 })),
};

interface Case {
  term: TermSheet;
  settlement: number;
  yield: number;
}

/** Random bond up to 30 years, every convention, settled somewhere inside its life. */
function generateCase(i: number): Case {
  const issue = int(toDayNumber(2005, 1, 1), toDayNumber(2030, 12, 31));
  const maturity = Math.max(issue + 30, addMonths(issue, int(6, 360)) + int(-20, 20));
  const term: TermSheet = {
    id: `B${i}`,
    currency: "INR",
    faceValue: 100,
    couponRate: int(0, 1500) / 10_000,
    frequency: pick(FREQUENCIES),
    issueDate: formatIsoDate(issue),
    maturityDate: formatIsoDate(maturity),
    dayCount: pick(DAY_COUNT_CONVENTIONS),
    businessDayConvention: pick(BUSINESS_DAY_CONVENTIONS),
    calendarId: "WEEKENDS",
    endOfMonth: rand() < 0.5,
    stubType: pick(STUB_TYPES),
    settlementDays: 1,
  };
  return { term, settlement: issue + int(0, maturity - issue - 1), yield: int(-100, 1500) / 10_000 };
}

const planOf = (c: Case): PricingPlan => buildPricingPlan(c.term, scheduleFor(c.term, WEEKENDS_ONLY), c.settlement);

interface Result {
  name: string;
  engine: "fast" | "exact";
  samples: number;
  p50Us: number;
  p95Us: number;
  p99Us: number;
  maxUs: number;
  bondsPerSec: number;
}

function summarize(name: string, engine: "fast" | "exact", latenciesUs: number[], bonds: number, totalUs: number): Result {
  const s = [...latenciesUs].sort((a, b) => a - b);
  const q = (p: number) => round(s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]!);
  return { name, engine, samples: s.length, p50Us: q(0.5), p95Us: q(0.95), p99Us: q(0.99), maxUs: round(s.at(-1)!), bondsPerSec: Math.round((bonds / totalUs) * 1e6) };
}

const round = (x: number) => Math.round(x * 100) / 100;
const nowUs = () => Number(process.hrtime.bigint()) / 1000;
let sink = 0; // consumed results stop the JIT from removing the measured work

/** Times fn once per case after a warm-up that is not recorded. */
function measure(name: string, engine: "fast" | "exact", cases: readonly Case[], fn: (c: Case) => number): Result {
  const warmup = Math.min(SIZES.warmup, Math.ceil(cases.length / 5));
  for (let i = 0; i < warmup; i++) sink += fn(cases[i % cases.length]!);
  const lat: number[] = [];
  const start = nowUs();
  for (const c of cases) {
    const t0 = nowUs();
    sink += fn(c);
    lat.push(nowUs() - t0);
  }
  return summarize(name, engine, lat, cases.length, nowUs() - start);
}

const wallStart = nowUs();
const fastCases = Array.from({ length: SIZES.fastSamples }, (_, i) => generateCase(i));
const exactCases = fastCases.slice(0, SIZES.exactSamples);
// Prices to solve from are produced by the fast engine at each case's yield, so every solve has a root.
const dirtyOf = (c: Case) => fastDirty(prepareFast(planOf(c)), c.yield);
const targets = new Map(fastCases.map((c) => [c, dirtyOf(c)]));
const cleanTargets = new Map(fastCases.map((c) => [c, analyzeFast(planOf(c), { kind: "curve", curve: CURVE, spread: c.yield / 10 }, []).perHundred.clean]));

const results: Result[] = [
  measure("price from yield", "exact", exactCases, (c) => exactDirty(prepareExact(planOf(c)), dec(c.yield)).toNumber()),
  measure("price from yield", "fast", fastCases, (c) => fastDirty(prepareFast(planOf(c)), c.yield)),
  measure("yield from price", "exact", exactCases, (c) => exactYield(prepareExact(planOf(c)), dec(targets.get(c)!)).toNumber()),
  measure("yield from price", "fast", fastCases, (c) => fastYield(prepareFast(planOf(c)), targets.get(c)!)),
  measure("full analytics (price + risk)", "exact", exactCases, (c) => analyzeExact(planOf(c), { kind: "yield", yield: c.yield }, []).cashFlows.length),
  measure("full analytics (price + risk)", "fast", fastCases, (c) => analyzeFast(planOf(c), { kind: "yield", yield: c.yield }, []).risk.dv01),
  measure("curve price + Z-spread solve", "exact", exactCases.slice(0, SIZES.exactCurveSamples), (c) => analyzeExact(planOf(c), { kind: "priceVsCurve", cleanPrice: cleanTargets.get(c)!, curve: CURVE }, []).cashFlows.length),
  measure("curve price + Z-spread solve", "fast", fastCases, (c) => analyzeFast(planOf(c), { kind: "priceVsCurve", cleanPrice: cleanTargets.get(c)!, curve: CURVE }, []).risk.dv01),
];

// Batch: 100k bonds through the flat kernel, timed per chunk; latency is per bond (chunk time / chunk size).
const batchCases = Array.from({ length: SIZES.batchBonds }, (_, i) => generateCase(SIZES.fastSamples + i));
const batchStart = nowUs();
const plans = batchCases.map(planOf);
const packed = packBonds(plans.map(prepareFast));
const yields = Float64Array.from(batchCases, (c) => c.yield);
const setupUs = nowUs() - batchStart;
priceBatchFlat(packed, yields); // warm-up
const prices = new Float64Array(yields.length);
const perBond: number[] = [];
const kernelStart = nowUs();
for (let lo = 0; lo < yields.length; lo += SIZES.batchChunk) {
  const hi = Math.min(lo + SIZES.batchChunk, yields.length);
  const t0 = nowUs();
  const part = priceBatchFlat({ ...packed, offsets: packed.offsets.subarray(lo), w: packed.w.subarray(lo), f: packed.f.subarray(lo) }, yields.subarray(lo, hi));
  perBond.push((nowUs() - t0) / (hi - lo));
  prices.set(part, lo);
}
const kernelUs = nowUs() - kernelStart;
results.push(summarize("batch 100k (pricing kernel)", "fast", perBond, yields.length, kernelUs));
results.push(summarize("batch 100k (schedule + plan + price)", "fast", perBond.map((x) => x + setupUs / yields.length), yields.length, kernelUs + setupUs));

// Parity under load: a seeded sample of batch results re-priced by the exact engine.
let worstGap = 0;
const breaches: string[] = [];
for (let n = 0; n < SIZES.paritySamples; n++) {
  const i = Math.floor(rand() * yields.length);
  const gap = Math.abs(prices[i]! - exactDirty(prepareExact(plans[i]!), dec(yields[i]!)).toNumber());
  worstGap = Math.max(worstGap, gap);
  if (gap > PARITY_TOLERANCE) breaches.push(`${batchCases[i]!.term.id}: gap ${gap.toExponential(2)}`);
}

const speedup = Object.fromEntries(
  results
    .filter((r) => r.engine === "exact")
    .map((ex) => [ex.name, round(ex.p50Us / results.find((r) => r.engine === "fast" && r.name === ex.name)!.p50Us)]),
);
const environment = {
  runtime: `node ${process.version}`,
  os: `${type()} ${release()} ${arch()}`,
  cpu: cpus()[0]?.model.trim() ?? "unknown",
  logicalCores: availableParallelism(),
  seed: SEED,
  sizes: SIZES,
};
const parity = { samples: SIZES.paritySamples, tolerancePer100: PARITY_TOLERANCE, worstGap, breaches };

console.log(`environment: ${environment.runtime} | ${environment.os} | ${environment.cpu} x${environment.logicalCores} | seed ${SEED}`);
console.table(results.map(({ name, engine, samples, p50Us, p95Us, p99Us, maxUs, bondsPerSec }) => ({ workload: name, engine, samples, "p50 µs": p50Us, "p95 µs": p95Us, "p99 µs": p99Us, "max µs": maxUs, "bonds/s": bondsPerSec })));
console.log(`fast-vs-exact speedup (p50): ${Object.entries(speedup).map(([k, v]) => `${k} ${v}x`).join(", ")}`);
console.log(`parity: ${parity.samples} sampled batch bonds, worst gap ${worstGap.toExponential(2)} per 100 face (limit ${PARITY_TOLERANCE})`);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify({ environment, results, speedup, parity }, null, 2)}\n`);
console.log(`wrote ${OUT} in ${((nowUs() - wallStart) / 1e6).toFixed(1)} s (checksum ${sink.toFixed(0)})`);

if (breaches.length > 0) {
  console.error(`PARITY BREACH in ${breaches.length} bonds:\n${breaches.slice(0, 20).join("\n")}`);
  process.exit(1);
}
