import { bp, num, pct } from "../../../shared/format.ts";
import type { PriceResult } from "../pricing.types.ts";

type Value = string | number;

/** One figure; the title carries the API's unrounded value, so a reader can check it against the response. */
export function Figure({ label, value, shown, sub }: { label: string; value: Value; shown: string; sub?: string | undefined }) {
  return (
    <div className="figure">
      <dt>{label}</dt>
      <dd title={String(value)}>{shown}</dd>
      {sub && <dd className="figure__sub">{sub}</dd>}
    </div>
  );
}

export function ResultsPanel({ result, currency, isZSpread }: { result: PriceResult; currency: string; isZSpread: boolean }) {
  const { perHundred: p, amounts: a, risk: r, curve: c } = result;
  const amount = (v: Value) => `${currency} ${num(v, 2)}`;
  return (
    <section className="sheet" aria-labelledby="results-title">
      <div className="sheet__head">
        <h2 id="results-title">{result.bondId}</h2>
        <p className="sheet__meta">
          {result.engine === "exact" ? "Exact engine (decimal)" : "Fast engine (float)"}. Prices per 100 face; amounts in {currency}.
        </p>
      </div>
      <dl className="figures">
        <Figure label="Clean price" value={p.clean} shown={num(p.clean, 4)} sub={amount(a.clean)} />
        <Figure label="Yield" value={result.yield} shown={pct(result.yield)} />
        <Figure label="Dirty price" value={p.dirty} shown={num(p.dirty, 4)} sub={amount(a.dirty)} />
        <Figure label="Accrued interest" value={p.accrued} shown={num(p.accrued, 4)} sub={amount(a.accrued)} />
        <Figure label="Settlement date" value={result.settlementDate} shown={result.settlementDate} />
      </dl>
      <dl className="figures figures--risk">
        <Figure label="Macaulay duration" value={r.macaulayDuration} shown={`${num(r.macaulayDuration, 4)} y`} />
        <Figure label="Modified duration" value={r.modifiedDuration} shown={`${num(r.modifiedDuration, 4)} y`} />
        <Figure label="Convexity" value={r.convexity} shown={`${num(r.convexity, 4)} y²`} />
        <Figure label="DV01 (per 100)" value={r.dv01} shown={num(r.dv01, 6)} sub={amount(r.dv01Amount)} />
        <Figure label="Yield elasticity" value={r.yieldElasticity} shown={num(r.yieldElasticity, 4)} />
      </dl>
      {c && (
        <dl className="figures figures--risk">
          <Figure label="Curve" value={c.curveId} shown={c.curveId} />
          <Figure label={isZSpread ? "Z-spread" : "Spread over curve"} value={c.spread} shown={bp(c.spread)} />
          <Figure label="Curve DV01 (per 100)" value={c.curveDv01} shown={num(c.curveDv01, 6)} sub={amount(c.curveDv01Amount)} />
        </dl>
      )}
    </section>
  );
}

export function ResultsSkeleton() {
  return (
    <section className="sheet" aria-hidden="true">
      <div className="sheet__head">
        <div className="skeleton" style={{ width: "10rem" }} />
      </div>
      <div className="figures">
        {Array.from({ length: 5 }, (_, i) => (
          <div className="figure" key={i}>
            <div className="skeleton" style={{ width: "60%", height: "0.9em" }} />
            <div className="skeleton" />
          </div>
        ))}
      </div>
    </section>
  );
}
