# Bond pricing engine

Read `ARCHITECTURE.md` before adding or moving code: it defines the feature-module layout, the request flow and the rules every file follows.

The plan lives in `openspec/changes/bond-pricing-engine/` (proposal, specs, design, tasks). It is git-ignored: local only, not in the pushed repo.

## Commands

- `npm run typecheck`: `tsc --noEmit` for the backend and for `src/frontend`
- `npm test`: vitest (set `EXACT_RUNS` / `FC_SEED` to change exact-engine run counts and the random seed)
- `npm run build:web`: build the UI to `dist/frontend` (needed before `serve` shows the UI)
- `npm run serve`: HTTP API + frontend on `PORT` (default 3000)
- `npm run batch`: price `data/` to `out/results.json`
- `npm run bench`: benchmarks
- `npm run evaluate`: everything the grader runs (typecheck, test, batch, bench)
- Docker: `docker build -t bond-engine . && docker run --rm bond-engine` (evaluate); `--target runtime` for the slim server image
