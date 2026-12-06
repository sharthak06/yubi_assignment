# Bond pricing engine

A deterministic bond pricing engine for Yubi Engineering Campus Challenge Problem 1. It prices fixed-coupon bonds from a yield, a clean price or a zero curve. It reports clean and dirty prices, accrued interest, the cash-flow schedule and risk figures: Macaulay and modified duration, convexity, DV01, yield elasticity and rate-shift scenarios.

Two engines give the same answers:
- **exact**: `decimal.js` with 40 significant digits. This is the reference.
- **fast**: `Float64Array`, for throughput.

A parity suite keeps them within 1e-9 per 100 face. The same services run behind an HTTP API, a CLI batch runner and a React UI.

## One-command run

```sh
docker build -t bond-engine . && docker run --rm bond-engine
```

This builds the image (installs pinned dependencies with `npm ci` and builds the web UI). It then runs `npm run evaluate`:
1. typecheck (server and web)
2. the full test suite: 27 files, 175 tests
3. the CLI batch on `data/`, which writes `out/results.json`
4. the benchmark, which writes `out/bench-results.json`

The run exits non-zero if any step fails. Measured on a 4-core / 8-thread laptop (Ryzen 5 3550H, Docker Desktop on WSL2): a cold `docker build` takes about 94 s and `docker run` takes 82–137 s.

Without Docker (Node 24; tested on 24.12.0):

```sh
npm ci
npm run build:web     # only needed for the UI
npm run evaluate
```

## Web UI and HTTP API

```sh
docker build --target runtime -t bond-engine:runtime . && docker run --rm -p 3000:3000 bond-engine:runtime
# or reuse the evaluation image: docker run --rm -p 3000:3000 bond-engine npm run serve
# or, without Docker: npm run build:web && npm run serve
```

The `Dockerfile` is multi-stage. The default (last) stage, `evaluate`, keeps the devDependencies, because typecheck, tests and the benchmark need them (566 MB). The `runtime` stage holds only production dependencies, the backend, `data/` and the built UI (365 MB, of which 323 MB is the Node base image). It runs as the non-root `node` user with a read-only `/app` and a `/health` healthcheck.

Open <http://localhost:3000>. Pick a sample bond, or enter a term sheet. Choose a basis (yield, clean price or curve) and an engine. You get prices, risk figures, the cash-flow table, a price–yield chart and a −200…+200 bp shift slider. The UI does no maths: every number comes from the API.

```sh
curl localhost:3000/health
curl localhost:3000/v1/bonds
curl localhost:3000/v1/bonds/GSEC-2034/analytics
curl localhost:3000/v1/curves

# Price one bond from a yield, with two shift scenarios
curl -X POST localhost:3000/v1/price -H 'content-type: application/json' -d '{
  "termSheet": { "id": "DEMO", "currency": "INR", "faceValue": 1000000, "couponRate": 0.0725,
    "frequency": 2, "issueDate": "2024-03-15", "maturityDate": "2034-03-15", "dayCount": "30/360" },
  "quote": { "settlementDate": "2025-01-28", "yield": 0.0695 },
  "engine": "exact",
  "shiftsBps": [-100, 50]
}'

# Batch: one result per item, in order; a bad item returns an error and the others still price
curl -X POST localhost:3000/v1/price/batch -H 'content-type: application/json' -d '{ "items": [
  { "termSheet": { "id": "A", "currency": "USD", "faceValue": 100, "couponRate": 0.05, "frequency": 2,
      "issueDate": "2025-01-15", "maturityDate": "2030-01-15", "dayCount": "ACT/ACT-ICMA" },
    "quote": { "settlementDate": "2025-07-15", "cleanPrice": 98.5 }, "engine": "fast" },
  { "termSheet": { "id": "B", "currency": "USD", "faceValue": 100, "couponRate": 0.05, "frequency": 2,
      "issueDate": "2025-01-15", "maturityDate": "2030-01-15", "dayCount": "ACT/366" },
    "quote": { "settlementDate": "2025-07-15", "yield": 0.05 } }
] }'
```

| Route | Purpose |
|---|---|
| `GET /health` | `{"status":"ok"}` |
| `POST /v1/price` | Price one term sheet + quote. Optional `engine` (`exact` default, `fast`) and `shiftsBps` (≤ 50 shifts, each within ±1000) |
| `POST /v1/price/batch` | `{ "items": [...] }`, 1 to 10,000 items, errors isolated per item |
| `GET /v1/bonds`, `/v1/bonds/:id`, `/v1/bonds/:id/analytics` | Loaded bonds, a term sheet + stored quote, and that bond priced |
| `GET /v1/curves` | Loaded zero curves |

Every error has the body `{"error":{"code","message","details"}}`:

| Code | Status | When |
|---|---|---|
| `VALIDATION_ERROR` | 400 | `details` lists every failing field path |
| `BOND_NOT_FOUND` | 404 | Unknown bond id |
| `NO_SOLUTION` | 422 | No yield or Z-spread in the search range |
| `NOT_FOUND` | 404 | Unknown route |
| `PAYLOAD_TOO_LARGE` | 413 | Body over 10 MB |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | A body `content-type` the server has no parser for (e.g. XML). `text/plain` is parsed, then fails validation with a 400. |
| `INTERNAL_ERROR` | 500 | Unexpected failure; no stack trace is returned |

## CLI batch

```sh
npm run batch                                   # data/ -> out/results.json
npm run batch -- --terms my-terms.json --quotes my-quotes.json --out out/mine.json
```

Flags: `--terms`, `--quotes`, `--calendars`, `--curves`, `--out`. The output is deterministic: two runs on the same input give byte-identical files. A bad quote becomes an item-level error. A missing or malformed input file exits non-zero, names the file and writes nothing.

## Architecture

```
HTTP (Fastify)          CLI (cli.ts)           React UI (src/frontend)
   │                       │                        │ fetch /v1/*
   ▼                       │                        ▼
<feature>.controller.ts    │      parse with <feature>.schema.ts (zod), stay thin
   │                       │
   └──────────┬────────────┘
              ▼
<feature>.service.ts       T+n settlement, choose basis and engine, cross-field checks, batch isolation
              │
              ├─► <feature>.repository.ts   JSON files in data/, validated on load (behind interfaces)
              ▼
engine/                    pure maths: dates, day counts, calendar, schedule, cash flows,
                           exact pricer (decimal.js), fast pricer (Float64Array), solver, risk, curve
```

- `container.ts` is the only place that calls `new`. It wires repositories → services → controllers, so HTTP and CLI use the same objects and give the same numbers.
- `engine/` is pure: its only import outside itself is `decimal.js` (no Fastify, zod or `fs`).
- Dates are integer day numbers, never JS `Date`.

Folder rules and the full layout are in [`ARCHITECTURE.md`](ARCHITECTURE.md). Design trade-offs are summarised in [`SUBMISSION.md`](SUBMISSION.md).

## Data formats

All dates are ISO `YYYY-MM-DD`. Sample files are in `data/`.

**Term sheet** (`data/term-sheets.json`, an array):

| Field | Values |
|---|---|
| `id`, `currency` | strings (currency is a 3-letter code) |
| `faceValue` | > 0 |
| `couponRate` | decimal 0–1 (`0.0725` = 7.25%); 0 means a zero-coupon bond |
| `frequency` | 1, 2, 4 or 12 |
| `issueDate`, `maturityDate`, `firstCouponDate?` | maturity after issue; first coupon in (issue, maturity] |
| `dayCount` | `30/360`, `30E/360`, `ACT/360`, `ACT/365F`, `ACT/ACT-ICMA` |
| `businessDayConvention?` | `UNADJUSTED` (default), `FOLLOWING`, `MODIFIED_FOLLOWING`, `PRECEDING` |
| `calendarId?` | a loaded calendar, default `WEEKENDS` |
| `endOfMonth?` | default `false` |
| `stubType?` | `SHORT_FRONT` (default) or `LONG_FRONT` |
| `settlementDays?` | 0–5, default 1 (T+n) |

**Quote** (`data/quotes.json`): `bondId`, then exactly one of `settlementDate` or `tradeDate`, then one pricing basis:
- `yield`: an annual rate compounded at the coupon frequency
- `cleanPrice`: per 100 face. Add a `curveId` to also solve the Z-spread.
- `curveId`: price off a curve, with an optional `spreadBps`

In `POST /v1/price` the quote has no `bondId`, because the term sheet travels with it.

**Calendar** (`data/calendars.json`): `{ "id", "weekendDays": [0, 6], "holidays": ["2025-01-26", ...] }`. Weekdays count from 0 = Sunday.

**Zero curve** (`data/curves.json`): `{ "id", "currency", "pillars": [{ "tenor": 1, "rate": 0.0575 }, ...] }`. Tenors are in years and strictly increasing. Rates are continuously compounded. The curve is linear between pillars and flat beyond the ends.

## Tests

`npm test` runs vitest. fast-check uses the fixed seed `20261206`; set `FC_SEED` to explore other cases, and `EXACT_RUNS` to change run counts for the slow exact engine.

| Folder | What it covers |
|---|---|
| `tests/unit` | Each day count, calendar rule, schedule rule (EOM, short and long stubs, no day drift), pricer (par, solver to 1e-10, negative yield, out-of-range price), risk figure, curve, schema and service, against hand-checked values. `unit/frontend` covers the UI's API client, request builders and formatting. |
| `tests/edge` | Settlement one day before maturity, zero-coupon bonds, leap-day settlement with negative yields, and the exact engine's extra digits over float |
| `tests/property` | Seeded random bonds, 10,000 per invariant for most (1,000 for determinism and the +50 bp estimate, 300 on the exact engine): schedule contiguity, day-count additivity, dirty = clean + accrued, monotonic price, round trips, DV01 and convexity vs finite differences, curve bump = spread |
| `tests/parity` | Exact vs fast engine over 10,000 random bonds (yield basis) and 10,000 bonds + curves (curve basis), within 1e-9 |
| `tests/integration` | Every HTTP route and error code through Fastify `inject`, the CLI (determinism, missing files, HTTP/CLI parity), repositories, static UI serving, and the rule that only `container.ts` calls `new` |

## Benchmark

`npm run bench` prints p50/p95/p99/max latency and throughput for each workload, the fast-vs-exact speedup, and the environment. It writes `out/bench-results.json`. It also checks 1,000 sampled batch results against the exact engine and fails on any gap above 1e-9. The numbers are in [`SUBMISSION.md`](SUBMISSION.md).
