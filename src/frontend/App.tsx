import { useCallback, useEffect, useState } from "react";
import { getBond, listBonds } from "./features/bonds/bonds.api.ts";
import { listCurves } from "./features/curves/curves.api.ts";
import { BondForm, FIELD_PATHS, Segmented } from "./features/pricing/components/BondForm.tsx";
import { CashFlowTable } from "./features/pricing/components/CashFlowTable.tsx";
import { PriceYieldChart } from "./features/pricing/components/PriceYieldChart.tsx";
import { ResultsPanel, ResultsSkeleton } from "./features/pricing/components/ResultsPanel.tsx";
import { ShiftScenario } from "./features/pricing/components/ShiftScenario.tsx";
import { formFromRecord } from "./features/pricing/pricing.api.ts";
import type { BondRecord, EngineName, PricingForm, ZeroCurve } from "./features/pricing/pricing.types.ts";
import { usePricing } from "./features/pricing/usePricing.ts";
import { ApiError, isAbort, type FieldErrors } from "./shared/api-client.ts";
import { num, pct } from "./shared/format.ts";
import { ThemeToggle } from "./shared/ThemeToggle.tsx";

const NO_ERRORS: FieldErrors = {};
const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError("UNKNOWN", String(e), 0));

const ERROR_TITLES: Record<string, string> = {
  VALIDATION_ERROR: "Check the highlighted fields",
  NO_SOLUTION: "No solution for this quote",
  CONNECTION: "Server unreachable",
};

function ErrorBanner({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  // Issues with no field on screen (cross-field or root) are listed here instead.
  const unplaced = Object.entries(error.fieldErrors).filter(([path]) => !FIELD_PATHS.has(path));
  return (
    <section className="banner" aria-labelledby="error-title">
      <h2 id="error-title">{ERROR_TITLES[error.code] ?? "Pricing failed"}</h2>
      <p>{error.message}</p>
      {unplaced.length > 0 && (
        <ul>
          {unplaced.map(([path, message]) => (
            <li key={path}>
              {path}: {message}
            </li>
          ))}
        </ul>
      )}
      {error.code === "CONNECTION" && (
        <div>
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </section>
  );
}

export function App() {
  const [bondIds, setBondIds] = useState<string[] | null>(null);
  const [records, setRecords] = useState<ReadonlyMap<string, BondRecord>>(new Map());
  const [curves, setCurves] = useState<ZeroCurve[]>([]);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [bondId, setBondId] = useState("");
  const [form, setForm] = useState<PricingForm | null>(null);
  const [pricedForm, setPricedForm] = useState<PricingForm | null>(null);
  const [shiftBps, setShiftBps] = useState(100);
  const { result, chart, error, loading, price } = usePricing();

  const run = useCallback(
    (f: PricingForm) => {
      setPricedForm(f);
      void price(f);
    },
    [price],
  );

  const choose = useCallback(
    (id: string, recs: ReadonlyMap<string, BondRecord>, engine: EngineName) => {
      const rec = recs.get(id);
      if (!rec) return;
      const f = formFromRecord(rec, engine);
      setBondId(id);
      setForm(f);
      run(f);
      // The chosen bond lives in the URL, so a link reopens it.
      const url = new URL(window.location.href);
      url.searchParams.set("bond", id);
      window.history.replaceState(null, "", url);
    },
    [run],
  );

  // Startup: the bond list, every bond record (the picker and the calendar list need them), and the curves.
  const load = useCallback(() => {
    const ac = new AbortController();
    setLoadError(null);
    (async () => {
      const [ids, curveList] = await Promise.all([listBonds(ac.signal), listCurves(ac.signal)]);
      const recs = await Promise.all(ids.map((id) => getBond(id, ac.signal)));
      const map = new Map(ids.map((id, i) => [id, recs[i]!]));
      setBondIds(ids);
      setRecords(map);
      setCurves(curveList);
      const wanted = new URLSearchParams(window.location.search).get("bond");
      const first = wanted !== null && map.has(wanted) ? wanted : ids[0];
      if (first !== undefined) choose(first, map, "exact");
    })().catch((e: unknown) => {
      if (!isAbort(e)) setLoadError(asApiError(e));
    });
    return ac;
  }, [choose]);

  useEffect(() => {
    const ac = load();
    return () => ac.abort();
  }, [load]);

  const calendars = [...new Set([...[...records.values()].map((r) => r.termSheet.calendarId), ...(form ? [form.termSheet.calendarId] : [])])].sort();
  const stale = result !== null && form !== pricedForm && !loading;
  const currency = pricedForm?.termSheet.currency ?? "";
  const announcement = error
    ? `${ERROR_TITLES[error.code] ?? "Pricing failed"}. ${error.message}`
    : result
      ? `Priced ${result.bondId}: clean price ${num(result.perHundred.clean, 4)}, yield ${pct(result.yield)}, settles ${result.settlementDate}.`
      : "";

  return (
    <>
      <header className="topbar">
        <div className="shell topbar__inner">
          <h1>Bond pricing</h1>
          <label className="field">
            <span className="field__label">Bond</span>
            <select className="input" value={bondId} disabled={!bondIds?.length} onChange={(e) => choose(e.target.value, records, form?.engine ?? "exact")}>
              {bondId === "" && <option value="">Loading bonds</option>}
              {bondIds?.map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          {form && (
            <Segmented<EngineName>
              legend="Engine"
              name="engine"
              value={form.engine}
              options={[["exact", "Exact"], ["fast", "Fast"]]}
              onChange={(engine) => {
                const f = { ...form, engine };
                setForm(f);
                run(f);
              }}
            />
          )}
          <ThemeToggle />
          <button type="submit" form="bond-form" className="btn btn--primary" aria-busy={loading} disabled={!form}>
            {loading ? "Pricing…" : "Price"}
          </button>
        </div>
      </header>

      <main className="shell workbench">
        {form ? (
          <BondForm form={form} errors={error?.fieldErrors ?? NO_ERRORS} curves={curves} calendars={calendars} onChange={setForm} onSubmit={() => run(form)} />
        ) : (
          <div className="rail" aria-hidden="true">
            <div className="skeleton skeleton--block" />
          </div>
        )}

        <div className="results" aria-busy={loading}>
          {loadError && <ErrorBanner error={loadError} onRetry={load} />}
          {error && <ErrorBanner error={error} onRetry={() => form && run(form)} />}
          {stale && <p className="note">Inputs changed since this pricing. Press Price to update the figures.</p>}
          {result ? (
            <>
              <ResultsPanel result={result} currency={currency} isZSpread={pricedForm?.basis === "price"} />
              <div className="analysis">
                {chart && <PriceYieldChart result={result} chart={chart} shiftBps={shiftBps} />}
                <ShiftScenario result={result} chart={chart} shiftBps={shiftBps} onShift={setShiftBps} />
              </div>
              <CashFlowTable rows={result.cashFlows} currency={currency} />
            </>
          ) : bondIds?.length === 0 ? (
            <section className="sheet empty">
              <h2>No bonds are loaded</h2>
              <p>Add term sheets to data/term-sheets.json, restart the server, then reload this page.</p>
            </section>
          ) : (
            !error && !loadError && <ResultsSkeleton />
          )}
        </div>
      </main>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </>
  );
}
