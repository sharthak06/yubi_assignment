import { useRef } from "react";
import { MISSING, num, pct, signed } from "../../../shared/format.ts";
import type { PriceImpact, PriceResult } from "../pricing.types.ts";
import type { ChartState } from "../usePricing.ts";
import { niceTicks, useWidth } from "./PriceYieldChart.tsx";
import { Figure } from "./ResultsPanel.tsx";

const bpsLabel = (bps: number) => (bps === 0 ? "0 bp" : `${bps > 0 ? "+" : "−"}${Math.abs(bps)} bp`);

const H = 150;
const M = { top: 12, right: 12, bottom: 28, left: 56 };

/**
 * The estimate's error at every shift, from the API's own `difference` values. On the price chart this
 * gap is under a pixel, so it gets its own scale: the curve the convexity term cannot quite follow.
 */
function DifferenceChart({ impacts, shiftBps }: { impacts: ReadonlyArray<PriceImpact<string | number>>; shiftBps: number }) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box, 300);
  const pts = impacts.flatMap((i) => (i.difference === null ? [] : [{ x: i.shiftBps, y: Number(i.difference), raw: i.difference }]));
  if (pts.length < 2) return null;

  const ys = pts.map((p) => p.y);
  const lo = Math.min(0, ...ys);
  const hi = Math.max(0, ...ys);
  const pad = (hi - lo) * 0.1 || 0.001;
  const [y0, y1] = [lo - pad, hi + pad];
  const sx = (v: number) => M.left + ((v + 200) / 400) * (width - M.left - M.right);
  const sy = (v: number) => M.top + (1 - (v - y0) / (y1 - y0)) * (H - M.top - M.bottom);
  const yTicks = niceTicks(y0, y1);
  const current = pts.find((p) => p.x === shiftBps);
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;

  return (
    <figure className="chart" ref={box}>
      <figcaption className="field__label">Estimate minus exact, per 100, at every shift</figcaption>
      <svg
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        role="img"
        aria-label={`Estimate minus exact price change: ${signed(first.raw, 4)} at ${bpsLabel(first.x)}, ${signed(last.raw, 4)} at ${bpsLabel(last.x)}.`}
      >
        {yTicks.ticks.map((v) => (
          <g key={v}>
            <line className="grid" x1={M.left} x2={width - M.right} y1={sy(v)} y2={sy(v)} />
            <text className="axis-label" x={M.left - 6} y={sy(v)} dy="0.32em" textAnchor="end">
              {num(v, yTicks.dp)}
            </text>
          </g>
        ))}
        {([[-200, "start"], [0, "middle"], [200, "end"]] as const).map(([b, anchor]) => (
          <text key={b} className="axis-label" x={sx(b)} y={H - 8} textAnchor={anchor}>
            {bpsLabel(b)}
          </text>
        ))}
        <path className="series" d={pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join("")} />
        {current && <circle className="marker" cx={sx(current.x)} cy={sy(current.y)} r={5} />}
      </svg>
    </figure>
  );
}

interface Props {
  result: PriceResult;
  chart: ChartState | null;
  shiftBps: number;
  onShift: (bps: number) => void;
}

/** The slider only picks among shifts the API already priced (the request's shift grid), so moving it sends nothing. */
export function ShiftScenario({ result, chart, shiftBps, onShift }: Props) {
  const impact = result.priceImpacts.find((i) => i.shiftBps === shiftBps);
  const point = chart?.status === "done" ? chart.points.find((p) => p.bps === shiftBps) : undefined;
  const label = bpsLabel(shiftBps);
  const exactMissing = impact !== undefined && impact.exact === null;

  return (
    <section className="sheet shift" aria-labelledby="shift-title">
      <div className="sheet__head">
        <h2 id="shift-title">Rate shift</h2>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="shift">
          Parallel yield shift
        </label>
        <output className="shift__value" htmlFor="shift">
          {label}
        </output>
        <input id="shift" type="range" min={-200} max={200} step={10} value={shiftBps} aria-valuetext={label} onChange={(e) => onShift(Number(e.target.value))} />
        <div className="shift__scale" aria-hidden="true">
          <span>−200</span>
          <span>0</span>
          <span>+200</span>
        </div>
      </div>
      <dl className="figures">
        <Figure label="Shifted yield" value={point?.result.yield ?? ""} shown={point ? pct(point.result.yield) : MISSING} />
        <Figure label="Estimated change" value={impact?.estimated ?? ""} shown={signed(impact?.estimated, 4)} />
        <Figure label="Exact change" value={impact?.exact ?? ""} shown={exactMissing ? "Not defined" : signed(impact?.exact, 4)} />
        <Figure label="Difference (estimate − exact)" value={impact?.difference ?? ""} shown={signed(impact?.difference, 4)} />
      </dl>
      <DifferenceChart impacts={result.priceImpacts} shiftBps={shiftBps} />
      <p className="note">
        {exactMissing
          ? "The shifted yield breaks the compounding floor (1 + y/f must stay above 0), so no exact price exists there."
          : "Price changes per 100 face. The estimate uses modified duration and convexity; the exact change reprices the bond at the shifted yield."}
      </p>
    </section>
  );
}
