import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { num, pct } from "../../../shared/format.ts";
import type { PriceResult } from "../pricing.types.ts";
import type { ChartState, GridPoint } from "../usePricing.ts";

const H = 300;
const M = { top: 16, right: 20, bottom: 40, left: 64 };

/** The element's width, so SVG text keeps its size instead of scaling with a viewBox. */
export function useWidth(ref: RefObject<HTMLElement | null>, fallback: number): number {
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => entry && setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/** 3 to 6 round gridline values (steps of 1, 2 or 5 × 10^k) across [lo, hi]: axis layout only. */
export function niceTicks(lo: number, hi: number): { ticks: number[]; dp: number } {
  const raw = (hi - lo) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const first = Math.ceil(lo / step);
  const ticks: number[] = [];
  for (let i = first; i * step <= hi + step * 1e-9; i++) ticks.push(i * step);
  return { ticks, dp: Math.max(0, -Math.floor(Math.log10(step))) };
}

const bpsLabel = (bps: number) => (bps === 0 ? "0 bp" : `${bps > 0 ? "+" : "−"}${Math.abs(bps)} bp`);

interface Props {
  result: PriceResult;
  chart: ChartState;
  shiftBps: number;
}

export function PriceYieldChart({ result, chart, shiftBps }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box, 640);
  const [hover, setHover] = useState<GridPoint | null>(null);

  let body;
  if (chart.status === "loading") body = <div className="skeleton skeleton--block" aria-hidden="true" />;
  else if (chart.status === "error") body = <p className="note">The curve could not be drawn: {chart.message}</p>;
  else if (chart.points.length < 2) body = <p className="note">Too few yields around this one could be priced to draw a curve.</p>;
  else {
    const pts = chart.points.map((p) => ({ ...p, x: Number(p.result.yield), y: Number(p.result.perHundred.clean) }));
    const at = (bps: number) => pts.find((p) => p.bps === bps);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const pad = (Math.max(...ys) - Math.min(...ys)) * 0.06 || 1;
    const [y0, y1] = [Math.min(...ys) - pad, Math.max(...ys) + pad];
    const sx = (v: number) => M.left + ((v - x0) / (x1 - x0 || 1)) * (width - M.left - M.right);
    const sy = (v: number) => M.top + (1 - (v - y0) / (y1 - y0)) * (H - M.top - M.bottom);
    const line = (ps: ReadonlyArray<{ x: number; y: number }>) => ps.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join("");
    const yTicks = niceTicks(y0, y1);
    const xTicks = [-300, -200, -100, 0, 100, 200, 300].flatMap((b) => at(b) ?? []);
    const now = at(0);
    const shifted = shiftBps !== 0 ? at(shiftBps) : undefined;
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;

    const onMove = (e: PointerEvent<SVGSVGElement>) => {
      const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
      let best = pts[0]!;
      for (const p of pts) if (Math.abs(sx(p.x) - px) < Math.abs(sx(best.x) - px)) best = p;
      setHover(best);
    };
    const hovered = hover && pts.find((p) => p.bps === hover.bps);

    body = (
      <>
        <svg
          width={width}
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          role="img"
          aria-label={`Price–yield curve for ${result.bondId}: the clean price goes from ${num(first.result.perHundred.clean, 2)} at ${pct(first.result.yield, 2)} to ${num(last.result.perHundred.clean, 2)} at ${pct(last.result.yield, 2)}.`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {yTicks.ticks.map((v) => (
            <g key={v}>
              <line className="grid" x1={M.left} x2={width - M.right} y1={sy(v)} y2={sy(v)} />
              <text className="axis-label" x={M.left - 8} y={sy(v)} dy="0.32em" textAnchor="end">
                {num(v, yTicks.dp)}
              </text>
            </g>
          ))}
          {xTicks.map((p) => (
            <text key={p.bps} className="axis-label" x={sx(p.x)} y={H - M.bottom + 18} textAnchor="middle">
              {pct(p.result.yield, 2)}
            </text>
          ))}
          <text className="axis-label" x={width - M.right} y={H - 4} textAnchor="end">
            Yield
          </text>
          {shifted && <line className="shift-line" x1={sx(shifted.x)} x2={sx(shifted.x)} y1={M.top} y2={H - M.bottom} />}
          <path className="series" d={line(pts)} />
          {hovered && <line className="crosshair" x1={sx(hovered.x)} x2={sx(hovered.x)} y1={M.top} y2={H - M.bottom} />}
          {shifted && (
            <>
              <circle className="marker" cx={sx(shifted.x)} cy={sy(shifted.y)} r={5} />
              {/* Below-left, away from the falling curve and from the "Priced" label above-right. */}
              <text className="point-label" x={sx(shifted.x) - 10} y={sy(shifted.y) + 20} textAnchor="end">
                {bpsLabel(shiftBps)}: {num(shifted.result.perHundred.clean, 2)}
              </text>
            </>
          )}
          {now && (
            <>
              <circle className="marker" cx={sx(now.x)} cy={sy(now.y)} r={6} />
              <text className="point-label" x={sx(now.x) + 10} y={sy(now.y) - 10}>
                Priced: {pct(now.result.yield, 2)}, {num(now.result.perHundred.clean, 2)}
              </text>
            </>
          )}
          {hovered && <circle className="marker" cx={sx(hovered.x)} cy={sy(hovered.y)} r={4} />}
        </svg>
        {hovered && (
          <div
            className="tooltip"
            style={{ transform: `translate(${sx(hovered.x)}px, ${sy(hovered.y)}px) translate(${sx(hovered.x) > width - 180 ? "calc(-100% - 12px)" : "12px"}, calc(-100% - 8px))` }}
          >
            {bpsLabel(hovered.bps)}: yield {pct(hovered.result.yield)}, clean {num(hovered.result.perHundred.clean, 4)}
          </div>
        )}
        <details>
          <summary>Show the curve as a table</summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col" className="num">Shift</th>
                  <th scope="col" className="num">Yield</th>
                  <th scope="col" className="num">Clean price</th>
                </tr>
              </thead>
              <tbody>
                {pts.map((p) => (
                  <tr key={p.bps}>
                    <td className="num">{bpsLabel(p.bps)}</td>
                    <td className="num">{pct(p.result.yield)}</td>
                    <td className="num">{num(p.result.perHundred.clean, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </>
    );
  }

  return (
    <section className="sheet" aria-labelledby="chart-title">
      <div className="sheet__head">
        <h2 id="chart-title">Price–yield curve</h2>
        <p className="sheet__meta">Clean price at 61 yields, ±300 bp, one batch call</p>
      </div>
      <div className="chart" ref={box}>
        {body}
      </div>
    </section>
  );
}
