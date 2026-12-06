**Submission Header:** Problem 1 – High-Precision Bond Pricing Engine

**Candidate Name:** Sharthak Singh

**Institution & Roll Identifier:** VIT Bhopal University | 23BCE10712

**GitHub Repository Link:** https://github.com/sharthak06/yubi_assignment

**Target Commit Hash:** 4ab35b7653b7fe4d560aa33f55ae346abff2b8a8

## 1. Problem Definition

Turn a term sheet plus a quote (yield, price or zero curve) into price, accrued interest, cash flows and risk: deterministic, exact to market convention, fast in batch. I read "price elasticity of demand" as the **yield elasticity of price**, (dP/P)/(dy/y) = −D_mod·y, backed by duration, convexity, DV01 and shift scenarios.

## 2. Solution Approach with usecase

1. The user submits a term sheet and quote (API, CLI or UI).
2. zod reports every bad field at once; the service checks the settlement window and referenced ids.
3. A trade date becomes a settlement date via T+n business days.
4. The engine builds the schedule and prices it. A price input is solved for yield, or for Z-spread when a curve is given.
5. The response returns prices, risk, flows and shifts; a bad batch item fails alone.

Trade-offs:
- Two engines with duplicated formulas, so a formula bug cannot pass the parity test.
- Integer day numbers, so time zones cannot shift dates.
- JSON files, so it runs offline.

## 3. User Interface Design

A React + Vite page, served offline by the same server:
- **Left pane:** bond picker, the full term-sheet form, trade or settlement date, basis, engine.
- **Right pane:** figures with units, a cash-flow table with stub markers, an SVG price–yield curve (61-point batch call), and a ±200 bp slider showing estimate vs exact.

Field errors show inline; dark mode; `?bond=` in the URL. It does no maths.

## 4. System Architecture & Technical Approach

- **Yield pricing:** dirty = Σ CFₖ(1+y/f)^−(w+k). ICMA stubs use the notional period.
- **Curve pricing:** each flow is discounted at exp(−(z(t)+s)t), with z linear between pillars and flat at the ends. A parallel curve bump therefore equals a spread.
- **Schedules:** rolled backward from maturity by k·12/f months (no drift), with EOM, stubs and business-day rules.
- **Solver:** bracketed safeguarded Newton (`rtsafe`); always a root or `NO_SOLUTION`.
- **Engines:** the exact one uses `decimal.js` (40 digits, half-even). The fast one loops over `Float64Array`s.
- **Layout:** feature modules over a pure `engine/`, wired by one container.

## 5. Invariants, Concurrency & Edge Conditions

Tested invariants (most over 10,000 seeded random bonds):
- exact/fast parity within 1e-9
- dirty = clean + accrued, and 0 ≤ accrued ≤ coupon
- price monotonic in yield and in spread
- yield ↔ price round trips
- DV01 and convexity match finite differences
- schedules contiguous
- day counts additive and the same in every time zone
- byte-identical CLI output

Edge cases: leap days, 30/360 month-ends, stubs, zero coupon, negative yields, settlement one day before maturity, extreme prices (422), malformed JSON, 20 MB bodies (413), oversized batches. Batches are capped at 10,000 items to bound event-loop blocking.

## 6. Empirical Benchmarks & Performance Metrics

Docker, Node 24.12.0, Linux/WSL2, Ryzen 5 3550H (4C/8T). Seeded bonds up to 50 years, all conventions, no warm-up.

| Workload | exact p50 | fast p50 | fast p99 | speedup |
|---|---|---|---|---|
| price from yield | 1,139 µs | 41 µs | 1,227 µs | 27.6× |
| yield from price | 8,531 µs | 39 µs | 645 µs | 219× |
| price + risk | 2,720 µs | 74 µs | 3,980 µs | 36.5× |
| curve + Z-spread | 43,073 µs | 87 µs | 2,601 µs | 495× |

- **Batch of 100k:** the kernel runs at 1.89 M bonds/s; with schedule generation, 4,605 bonds/s.
- **Parity under load:** the worst gap across 1,000 samples is 5.06e-12.
- **One-command run:** 94 s cold build, then 82–137 s to run.

## 7. Trade-Off Analysis & Scalability Limits

- The exact engine trades speed (28–495× slower) for correctness.
- Schedules are rebuilt per request, not cached.

10× bottlenecks: CPU-bound batches on one event loop, schedule generation, JSON serialization. Remediation:
- a `worker_threads` pool that shards batches
- a schedule cache keyed by term-sheet hash
- streamed responses
- a Rust/WASM SIMD kernel, keeping the decimal engine as the CI oracle

## 8. AI Assistance Audit Log

**Tools:** Claude Code (Claude Opus) for specs, code, tests and docs, reviewed against spec scenarios.

**Bug 1: yield solver.** The first solver omitted rtsafe's guard: bisect when a Newton step would not halve the residual. A property test caught a price 0.0025 too high near 0% yield, where Newton steps crawled without converging. Adding the guard (`|2g| > |prevStep·slope|` forces bisection) to both engines fixed it.

**Bug 2: repository test.** The AI hand-computed a day number in a repository test and got it wrong. The test now uses the `d()` date helper.
