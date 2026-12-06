# Architecture and code layout

This file is the rule book for where code goes. Every new file follows it.
If a change needs a different layout, update this file in the same change.

## Stack

| Part | Tech |
|---|---|
| Backend | Node 24 (runs `.ts` directly), TypeScript, Fastify, zod |
| Pricing math | Plain TypeScript; `decimal.js` for the exact engine, `Float64Array` for the fast engine |
| Frontend | React + Vite |
| Tests | vitest + fast-check |

## Folder layout

The assignment requires `src/` and `tests/` at the repo root, so the frontend/backend split lives inside `src/`.

```
src/
  backend/
    engine/                  pure pricing math: no HTTP, no files, no zod
      dates.ts               ISO date <-> integer day number
      day-count.ts           30/360, 30E/360, ACT/360, ACT/365F, ACT/ACT-ICMA
      calendar.ts            business days, date adjustment, T+n
      schedule.ts            coupon dates, stubs, end-of-month
      cash-flows.ts          coupon and principal per period
      pricing-plan.ts        settlement -> remaining flows + accrued
      solver.ts              safeguarded Newton (fast engine)
      exact-decimal.ts       decimal.js setup (precision 40, half-even)
      exact-pricer.ts        exact engine: price, yield, curve, Z-spread
      fast-pricer.ts         fast engine: same results as numbers, plus batch
      risk.ts                duration, convexity, DV01, elasticity, shifts
      curve.ts               zero-curve interpolation
      errors.ts              DomainError, ValidationError, NotFoundError, NoSolutionError
      types.ts               TermSheet, Quote, Analytics and other engine types

    modules/                 one folder per feature
      bonds/
        bonds.interface.ts   types + contracts (BondRepository, BondService)
        bonds.schema.ts      zod schemas for term sheets and stored quotes
        bonds.repository.ts  reads data/term-sheets.json and data/quotes.json
        bonds.service.ts     list bonds, get one bond
        bonds.controller.ts  GET /v1/bonds, /v1/bonds/:id, /v1/bonds/:id/analytics
      curves/                same five files; GET /v1/curves
      calendars/             interface, schema, repository (no HTTP route, so no controller or service)
      pricing/
        pricing.interface.ts PricingService contract, request and result types
        pricing.schema.ts    zod schemas for price and batch requests
        pricing.service.ts   T+n settlement, picks engine and basis, batch isolation
        pricing.controller.ts POST /v1/price, POST /v1/price/batch

    shared/                  used by several modules, owned by none
      common.schema.ts       zod pieces every schema shares (ISO date, currency) + parseWith -> ValidationError
      json-file.ts           read + validate a JSON file, errors name the file
      error-handler.ts       maps errors to {"error":{"code","message","details"}}

    container.ts             creates every repository, service and controller (the only `new` site; guarded by a test)
                             + the Controller contract: register(app) adds a feature's routes
    app.ts                   buildApp(container): Fastify instance, routes, static frontend
    server.ts                entry point: listen on PORT
    cli.ts                   entry point: batch-price the data/ files to out/results.json

  frontend/                  React + Vite (own tsconfig.json and vite.config.ts)
    index.html
    main.tsx                 mounts App; imports the bundled fonts and styles
    App.tsx                  top bar + two-pane workbench; keeps ?bond= in the URL
    styles/
      tokens.css             Almanac theme tokens, light and dark via light-dark()
      base.css               base rules: focus ring, overflow, reduced motion
      app.css                layout, controls, tables, charts
    features/
      pricing/
        components/          BondForm, ResultsPanel, CashFlowTable, PriceYieldChart, ShiftScenario
        pricing.api.ts       calls for /v1/price and /v1/price/batch + form <-> request builders
        pricing.types.ts     form state; response types re-exported from the backend (import type)
        usePricing.ts        one price call + one batch call, cancels stale requests
      bonds/
        bonds.api.ts         calls for /v1/bonds
      curves/
        curves.api.ts        calls for /v1/curves
    shared/
      api-client.ts          fetch wrapper; turns the error body into field errors
      format.ts              display formatting only
      ThemeToggle.tsx        light / dark / system, saved in localStorage

tests/                       at the root, as the assignment requires
  unit/                      one file per engine part, hand-checked values; schemas and services with in-memory repositories
  edge/                      leap days, month-end, stubs, zero coupon, negative yields
  property/                  fast-check invariants over 10,000 random bonds
  parity/                    exact engine vs fast engine
  integration/               modules through Fastify inject, and the CLI
  helpers.ts, setup.ts

bench/benchmark.ts           latency and throughput numbers
Dockerfile                   multi-stage: default target `evaluate` (npm run evaluate), `runtime` (slim server)
README.md, SUBMISSION.md     run instructions; the 8-section write-up
data/                        sample term sheets, quotes, calendars, curves
```

## How a request flows

```
HTTP request
  -> <feature>.controller.ts   parse the body with <feature>.schema.ts, call the service
  -> <feature>.service.ts      business steps; loads data through repository interfaces
  -> <feature>.repository.ts   reads JSON files (behind an interface, so tests can pass in-memory data)
  -> engine/                   pure math, returns numbers
  <- controller sends the JSON response; errors go through shared/error-handler.ts
```

The CLI (`cli.ts`) uses the same services from `container.ts`, so HTTP and CLI always give the same numbers.

## Rules

1. **The engine stays pure.** `engine/` never imports from `modules/`, `shared/`, Fastify, zod or `node:fs`. That is why it can be tested with 10,000 random bonds in seconds.
2. **One feature = one folder** in `modules/`, with files named `<feature>.<role>.ts`. The roles are `interface`, `schema`, `repository`, `service` and `controller`. Leave out a role a feature doesn't need (calendars have no route, so no controller or service).
3. **Controllers stay thin:** validate, call the service, return. No business logic and no math.
4. **Services depend on interfaces, not classes.** A service receives what it needs (another module's repository or service) through its constructor, typed by that module's `*.interface.ts`. It never imports a concrete class from another module.
5. **Only `container.ts` calls `new`** on repositories, services and controllers. No DI library; it is one readable file.
6. **zod lives only in `*.schema.ts`.** Input is checked once, at the edge; the engine receives already-valid typed values.
7. **The frontend never does pricing math.** Every number on screen comes from the API. Frontend code is grouped by feature too, with `shared/` for code used by several features.
8. **Dates are integer day numbers inside the engine**, never JS `Date` (time zones can shift a date by a day).
9. **Node runs the `.ts` files directly**, so only erasable TypeScript syntax is allowed: no `enum`, no `namespace`, no constructor parameter properties. Imports use the `.ts` extension.

## Layout history

The first version (2026-12-06) used a layer-first layout: `src/domain`, `src/application`, `src/infrastructure`, `src/interfaces`.
It was changed the same day to the feature-module layout above, because it matches how the author works and has to defend the code.
Only the engine had been written at that point, so the change was a move, with no logic changed.

| Old path | New path |
|---|---|
| `src/domain/*.ts` (all 14 files) | `src/backend/engine/*.ts` |
| `src/application/ports.ts` (planned) | `modules/<feature>/<feature>.interface.ts` |
| `src/application/schemas.ts` (planned) | `modules/<feature>/<feature>.schema.ts` |
| `src/application/pricing.service.ts` (planned) | `modules/pricing/pricing.service.ts` (+ `bonds.service.ts`, `curves.service.ts`) |
| `src/infrastructure/json-file.repositories.ts` (planned) | `modules/<feature>/<feature>.repository.ts` + `shared/json-file.ts` |
| `src/interfaces/http/server.ts` (planned) | `src/backend/app.ts` |
| `src/interfaces/http/pricing.controller.ts` (planned) | `modules/<feature>/<feature>.controller.ts` |
| `src/interfaces/http/main.ts` (planned) | `src/backend/server.ts` |
| `src/interfaces/cli/run-batch.ts` (planned) | `src/backend/cli.ts` |
| `src/composition-root.ts` (planned) | `src/backend/container.ts` |
| `web/` (planned) | `src/frontend/` |
| `tests/interfaces/` (planned) | `tests/integration/` |
