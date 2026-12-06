import { describe, expect, it } from "vitest";
import type { BondRecord } from "../../../src/backend/modules/bonds/bonds.interface.ts";
import { parsePriceRequest } from "../../../src/backend/modules/pricing/pricing.schema.ts";
import {
  CHART_GRID_BPS,
  formFromRecord,
  SHIFT_GRID_BPS,
  toPriceRequest,
  yieldGridRequests,
} from "../../../src/frontend/features/pricing/pricing.api.ts";
import type { PriceResult } from "../../../src/frontend/features/pricing/pricing.types.ts";
import { term } from "../../helpers.ts";

const record = (quote: BondRecord["quote"], over = {}): BondRecord => ({ termSheet: term({ couponRate: 0.041, ...over }), quote });

describe("grids", () => {
  it("fit the API's limits", () => {
    expect(SHIFT_GRID_BPS).toHaveLength(41);
    expect(SHIFT_GRID_BPS.at(0)).toBe(-200);
    expect(SHIFT_GRID_BPS.at(-1)).toBe(200);
    expect(CHART_GRID_BPS).toHaveLength(61);
    expect(CHART_GRID_BPS.at(0)).toBe(-300);
  });
});

describe("form ↔ request", () => {
  it("a loaded bond round-trips to the same term sheet and quote, and passes the API schema", () => {
    const rec = record({ bondId: "T", tradeDate: "2024-07-01", yield: 0.041 });
    const req = toPriceRequest(formFromRecord(rec, "fast"));
    expect(req.termSheet).toEqual({ ...rec.termSheet, firstCouponDate: undefined });
    expect(req.quote).toEqual({ tradeDate: "2024-07-01", yield: 0.041 });
    expect(req.engine).toBe("fast");
    expect(req.shiftsBps).toEqual(SHIFT_GRID_BPS);
    expect(() => parsePriceRequest(JSON.parse(JSON.stringify(req)))).not.toThrow();
  });

  it("picks the basis from the stored quote", () => {
    const price = formFromRecord(record({ bondId: "T", settlementDate: "2024-07-01", cleanPrice: 98.75, curveId: "USD-UST" }), "exact");
    expect(price).toMatchObject({ basis: "price", dateMode: "settlement", cleanPrice: "98.75", curveId: "USD-UST" });
    expect(toPriceRequest(price).quote).toEqual({ settlementDate: "2024-07-01", cleanPrice: 98.75, curveId: "USD-UST" });

    const curve = formFromRecord(record({ bondId: "T", settlementDate: "2024-07-01", curveId: "INR-GSEC", spreadBps: 125 }), "exact");
    expect(curve.basis).toBe("curve");
    expect(toPriceRequest(curve).quote).toEqual({ settlementDate: "2024-07-01", curveId: "INR-GSEC", spreadBps: 125 });
  });

  it("a bond with no stored quote starts at its coupon on its issue date", () => {
    expect(formFromRecord(record(null), "exact")).toMatchObject({ basis: "yield", yieldPct: "4.1", date: "2024-01-01", dateMode: "settlement" });
  });

  it("a clean price without a curve sends no curveId; a blank spread is left out", () => {
    const form = formFromRecord(record({ bondId: "T", settlementDate: "2024-07-01", cleanPrice: 99 }), "exact");
    expect(toPriceRequest(form).quote).toEqual({ settlementDate: "2024-07-01", cleanPrice: 99 });
    expect(toPriceRequest({ ...form, basis: "curve", curveId: "C", spreadBps: " " }).quote).toEqual({ settlementDate: "2024-07-01", curveId: "C" });
  });

  it("a blank number reaches the API as null, so the API names that field", () => {
    const form = formFromRecord(record(null), "exact");
    const sent = JSON.parse(JSON.stringify(toPriceRequest({ ...form, termSheet: { ...form.termSheet, faceValue: "" } })));
    expect(sent.termSheet.faceValue).toBeNull();
    expect(() => parsePriceRequest(sent)).toThrow(expect.objectContaining({ details: [expect.objectContaining({ path: "termSheet.faceValue" })] }));
  });
});

describe("yieldGridRequests", () => {
  it("prices the same bond at 61 yields around the result, on its settlement date, without shifts", () => {
    const req = toPriceRequest(formFromRecord(record({ bondId: "T", tradeDate: "2024-07-01", cleanPrice: 99 }), "exact"));
    const grid = yieldGridRequests(req, { yield: "0.0500000000", settlementDate: "2024-07-02" } as PriceResult);
    expect(grid).toHaveLength(61);
    expect(grid[0]?.quote).toEqual({ settlementDate: "2024-07-02", yield: 0.05 - 0.03 });
    expect(grid[30]?.quote.yield).toBe(0.05);
    expect(grid.every((g) => g.shiftsBps.length === 0 && g.termSheet === req.termSheet)).toBe(true);
  });
});
