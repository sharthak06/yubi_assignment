import type { Frequency } from "../../../backend/engine/types.ts";
import { apiFetch } from "../../shared/api-client.ts";
import { movePoint } from "../../shared/format.ts";
import type { BatchItemResult, BondRecord, EngineName, PriceRequest, PriceResult, PricingForm } from "./pricing.types.ts";

const steps = (from: number, to: number, step: number): number[] =>
  Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);

/** Sent with every pricing: the slider moves over these without a new request (41 ≤ the API's 50). */
export const SHIFT_GRID_BPS = steps(-200, 200, 10);
/** The price–yield chart: 61 points over ±300 bp, priced in one batch call. */
export const CHART_GRID_BPS = steps(-300, 300, 10);

export const priceBond = (req: PriceRequest, signal?: AbortSignal): Promise<PriceResult> =>
  apiFetch<PriceResult>("/v1/price", { body: req, signal });

export const priceBatch = (items: PriceRequest[], signal?: AbortSignal): Promise<BatchItemResult[]> =>
  apiFetch<{ items: BatchItemResult[] }>("/v1/price/batch", { body: { items }, signal }).then((r) => r.items);

/** Blank text becomes NaN, which JSON sends as null, so the API names the empty field. */
const toNumber = (text: string): number => (text.trim() === "" ? Number.NaN : Number(text));
const optional = (text: string): string | undefined => (text.trim() === "" ? undefined : text.trim());

export function toPriceRequest(form: PricingForm, shiftsBps: number[] = SHIFT_GRID_BPS): PriceRequest {
  const t = form.termSheet;
  const basis =
    form.basis === "yield"
      ? { yield: movePoint(form.yieldPct, -2) }
      : form.basis === "price"
        ? { cleanPrice: toNumber(form.cleanPrice), curveId: optional(form.curveId) }
        : { curveId: form.curveId, spreadBps: form.spreadBps.trim() === "" ? undefined : toNumber(form.spreadBps) };
  return {
    termSheet: {
      id: t.id,
      currency: t.currency,
      faceValue: toNumber(t.faceValue),
      couponRate: movePoint(t.couponPct, -2),
      frequency: Number(t.frequency) as Frequency,
      issueDate: t.issueDate,
      maturityDate: t.maturityDate,
      firstCouponDate: optional(t.firstCouponDate),
      dayCount: t.dayCount,
      businessDayConvention: t.businessDayConvention,
      calendarId: t.calendarId,
      endOfMonth: t.endOfMonth,
      stubType: t.stubType,
      settlementDays: toNumber(t.settlementDays),
    },
    quote: { [form.dateMode === "settlement" ? "settlementDate" : "tradeDate"]: form.date, ...basis },
    engine: form.engine,
    shiftsBps,
  };
}

/** The chart's batch: the same bond on the priced settlement date, at each yield of the grid. */
export function yieldGridRequests(req: PriceRequest, result: PriceResult): PriceRequest[] {
  const centre = Number(result.yield);
  return CHART_GRID_BPS.map((bps) => ({
    ...req,
    quote: { settlementDate: result.settlementDate, yield: centre + bps / 10_000 },
    shiftsBps: [],
  }));
}

/** A loaded bond and its stored quote, as form text. A bond without a quote starts at par on its issue date. */
export function formFromRecord({ termSheet: t, quote: q }: BondRecord, engine: EngineName): PricingForm {
  const couponPct = String(movePoint(t.couponRate, 2));
  return {
    termSheet: {
      id: t.id,
      currency: t.currency,
      faceValue: String(t.faceValue),
      couponPct,
      frequency: String(t.frequency),
      issueDate: t.issueDate,
      maturityDate: t.maturityDate,
      firstCouponDate: t.firstCouponDate ?? "",
      dayCount: t.dayCount,
      businessDayConvention: t.businessDayConvention,
      calendarId: t.calendarId,
      endOfMonth: t.endOfMonth,
      stubType: t.stubType,
      settlementDays: String(t.settlementDays),
    },
    dateMode: q?.tradeDate ? "trade" : "settlement",
    date: q?.tradeDate ?? q?.settlementDate ?? t.issueDate,
    basis: q?.yield !== undefined ? "yield" : q?.cleanPrice !== undefined ? "price" : q?.curveId ? "curve" : "yield",
    yieldPct: q?.yield !== undefined ? String(movePoint(q.yield, 2)) : couponPct,
    cleanPrice: q?.cleanPrice !== undefined ? String(q.cleanPrice) : "100",
    curveId: q?.curveId ?? "",
    spreadBps: q?.spreadBps !== undefined ? String(q.spreadBps) : "",
    engine,
  };
}
