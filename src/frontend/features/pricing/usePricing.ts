import { useCallback, useRef, useState } from "react";
import { ApiError, isAbort } from "../../shared/api-client.ts";
import { CHART_GRID_BPS, priceBatch, priceBond, toPriceRequest, yieldGridRequests } from "./pricing.api.ts";
import type { PriceResult, PricingForm } from "./pricing.types.ts";

/** One priced grid point: its shift from the current yield and the API's result there. */
export interface GridPoint {
  bps: number;
  result: PriceResult;
}

export type ChartState = { status: "loading" } | { status: "done"; points: GridPoint[] } | { status: "error"; message: string };

/**
 * Pricing is two calls: the bond (with the shift grid), then the 61-point batch for the chart.
 * A new pricing aborts the one in flight, so an old answer can never overwrite a newer one.
 */
export function usePricing() {
  const [result, setResult] = useState<PriceResult | null>(null);
  const [chart, setChart] = useState<ChartState | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const inFlight = useRef<AbortController | null>(null);

  const price = useCallback(async (form: PricingForm): Promise<PriceResult | null> => {
    inFlight.current?.abort();
    const ac = new AbortController();
    inFlight.current = ac;
    const req = toPriceRequest(form);
    setLoading(true);
    setError(null);

    let priced: PriceResult;
    try {
      priced = await priceBond(req, ac.signal);
    } catch (e) {
      if (isAbort(e)) return null;
      // Old figures would describe other inputs: clear them (spec: no stale results after an error).
      setResult(null);
      setChart(null);
      setLoading(false);
      setError(e instanceof ApiError ? e : new ApiError("UNKNOWN", String(e), 0));
      return null;
    }
    setResult(priced);
    setChart({ status: "loading" });
    setLoading(false);

    try {
      const items = await priceBatch(yieldGridRequests(req, priced), ac.signal);
      // A grid point past the compounding floor fails in its slot; the chart just skips it.
      const points = items.flatMap((item, i) => (item.ok ? [{ bps: CHART_GRID_BPS[i]!, result: item.result }] : []));
      setChart({ status: "done", points });
    } catch (e) {
      if (!isAbort(e)) setChart({ status: "error", message: (e as Error).message });
    }
    return priced;
  }, []);

  return { result, chart, error, loading, price };
}
