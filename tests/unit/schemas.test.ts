import { describe, expect, it } from "vitest";
import { ValidationError } from "../../src/backend/engine/errors.ts";
import { calendarSchema } from "../../src/backend/modules/calendars/calendars.schema.ts";
import { curveSchema } from "../../src/backend/modules/curves/curves.schema.ts";
import { quoteSchema, termSheetSchema } from "../../src/backend/modules/bonds/bonds.schema.ts";
import { MAX_BATCH, parseBatchRequest, parsePriceRequest } from "../../src/backend/modules/pricing/pricing.schema.ts";
import { parseWith } from "../../src/backend/shared/common.schema.ts";
import { term } from "../helpers.ts";

/** The ValidationError's details, or a failure if nothing was thrown. */
function issues(fn: () => unknown): { path: string; message: string }[] {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    return (e as ValidationError).details;
  }
  throw new Error("expected a ValidationError");
}
const paths = (fn: () => unknown) => issues(fn).map((i) => i.path);

const sheet = (over: Record<string, unknown> = {}) => parseWith(termSheetSchema, { ...term(), ...over });
const quote = (over: Record<string, unknown>) => parseWith(quoteSchema, { bondId: "T", settlementDate: "2024-07-01", ...over });

describe("term sheet schema", () => {
  it("accepts a valid term sheet unchanged", () => {
    expect(sheet()).toEqual(term());
  });

  it("defaults the optional fields", () => {
    const { businessDayConvention, endOfMonth, stubType, calendarId, settlementDays, ...required } = term();
    expect(parseWith(termSheetSchema, required)).toEqual(term());
  });

  it.each([
    ["dayCount", { dayCount: "ACT/366" }],
    ["frequency", { frequency: 3 }],
    ["maturityDate", { issueDate: "2025-01-01", maturityDate: "2024-01-01" }],
    ["faceValue", { faceValue: -100 }],
    ["maturityDate", { maturityDate: "2025-02-30" }],
    ["issueDate", { issueDate: "2023-02-29" }],
    ["settlementDays", { settlementDays: 6 }],
    ["couponRate", { couponRate: 1.5 }],
    ["firstCouponDate", { firstCouponDate: "2024-01-01" }],
    ["firstCouponDate", { firstCouponDate: "2034-01-02" }],
  ])("rejects bad %s", (path, over) => {
    expect(paths(() => sheet(over))).toEqual([path]);
  });

  it("accepts a zero-coupon bond and a leap day in a leap year", () => {
    expect(sheet({ couponRate: 0, issueDate: "2024-02-29" }).couponRate).toBe(0);
  });

  it("reports every failing field at once, including cross-field rules", () => {
    expect(paths(() => sheet({ faceValue: -100, dayCount: "ACT/366" })).sort()).toEqual(["dayCount", "faceValue"]);
    expect(paths(() => sheet({ faceValue: -100, issueDate: "2035-01-01" })).sort()).toEqual(["faceValue", "maturityDate"]);
  });
});

describe("quote schema", () => {
  it("accepts each basis, and a curve with a price for the Z-spread", () => {
    expect(quote({ yield: 0.07 }).yield).toBe(0.07);
    expect(quote({ cleanPrice: 99 }).cleanPrice).toBe(99);
    expect(quote({ curveId: "C", spreadBps: 125 }).spreadBps).toBe(125);
    expect(quote({ curveId: "C", cleanPrice: 99 }).curveId).toBe("C");
    expect(parseWith(quoteSchema, { bondId: "T", tradeDate: "2024-08-30", yield: 0.07 }).tradeDate).toBe("2024-08-30");
  });

  it("rejects yield together with cleanPrice", () => {
    expect(issues(() => quote({ yield: 0.07, cleanPrice: 99 }))[0]!.message).toMatch(/exactly one pricing basis/);
  });

  it("rejects a quote with no basis", () => {
    expect(issues(() => quote({}))[0]!.message).toMatch(/pricing basis is required/);
  });

  it("rejects both trade and settlement date", () => {
    expect(issues(() => quote({ tradeDate: "2024-07-01", yield: 0.07 }))[0]!.message).toMatch(/exactly one of settlementDate or tradeDate/);
  });

  it.each([0, -1])("rejects clean price %d", (cleanPrice) => {
    expect(paths(() => quote({ cleanPrice }))).toEqual(["cleanPrice"]);
  });

  it("rejects a spread without a curve, or with a price", () => {
    expect(paths(() => quote({ yield: 0.07, spreadBps: 10 }))).toEqual(["spreadBps"]);
    expect(paths(() => quote({ curveId: "C", cleanPrice: 99, spreadBps: 10 }))).toEqual(["spreadBps"]);
  });
});

describe("curve and calendar schemas", () => {
  const curve = (pillars: unknown) => parseWith(curveSchema, { id: "C", currency: "INR", pillars });

  it("rejects unsorted tenors naming pillars", () => {
    expect(paths(() => curve([1, 5, 2].map((tenor) => ({ tenor, rate: 0.05 }))))).toEqual(["pillars"]);
  });

  it("accepts a single pillar", () => {
    expect(curve([{ tenor: 1, rate: 0.05 }]).pillars).toHaveLength(1);
  });

  it("rejects empty pillars, a zero tenor and a rate of -1", () => {
    expect(paths(() => curve([]))).toEqual(["pillars"]);
    expect(paths(() => curve([{ tenor: 0, rate: -1 }])).sort()).toEqual(["pillars.0.rate", "pillars.0.tenor"]);
  });

  it("validates calendars", () => {
    const cal = { id: "IN-NSE", weekendDays: [0, 6], holidays: ["2025-01-26"] };
    expect(parseWith(calendarSchema, cal)).toEqual(cal);
    expect(paths(() => parseWith(calendarSchema, { ...cal, weekendDays: [7], holidays: ["2025-02-30"] })).sort()).toEqual([
      "holidays.0",
      "weekendDays.0",
    ]);
  });
});

describe("price requests", () => {
  const body = (over: Record<string, unknown> = {}) => ({ termSheet: term(), quote: { settlementDate: "2024-07-01", yield: 0.07 }, ...over });

  it("defaults engine and shifts", () => {
    const r = parsePriceRequest(body());
    expect(r.engine).toBe("exact");
    expect(r.shiftsBps).toEqual([]);
  });

  it("prefixes nested paths", () => {
    expect(paths(() => parsePriceRequest(body({ termSheet: { ...term(), faceValue: -100 } })))).toEqual(["termSheet.faceValue"]);
  });

  it("limits shifts to 50 within +-1000 bp", () => {
    expect(parsePriceRequest(body({ shiftsBps: [-1000, 1000] })).shiftsBps).toEqual([-1000, 1000]);
    expect(paths(() => parsePriceRequest(body({ shiftsBps: [1001] })))).toEqual(["shiftsBps.0"]);
    expect(paths(() => parsePriceRequest(body({ shiftsBps: Array(51).fill(1) })))).toEqual(["shiftsBps"]);
  });

  it("isolates an invalid batch item in its slot", () => {
    const bad = body({ termSheet: { ...term(), dayCount: "ACT/366" } });
    const [a, b, c] = parseBatchRequest({ items: [body(), bad, body()] });
    expect(a).not.toBeInstanceOf(ValidationError);
    expect((b as ValidationError).details.map((i) => i.path)).toEqual(["termSheet.dayCount"]);
    expect(c).not.toBeInstanceOf(ValidationError);
  });

  it("rejects an empty or oversized batch", () => {
    expect(paths(() => parseBatchRequest({ items: [] }))).toEqual(["items"]);
    expect(issues(() => parseBatchRequest({ items: Array(MAX_BATCH + 1).fill(body()) }))[0]!.message).toMatch(/at most 10000/);
  });
});
