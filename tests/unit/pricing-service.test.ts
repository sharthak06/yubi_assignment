import { describe, expect, it } from "vitest";
import { BusinessCalendar } from "../../src/backend/engine/calendar.ts";
import { DomainError, NotFoundError, ValidationError } from "../../src/backend/engine/errors.ts";
import type { ZeroCurve } from "../../src/backend/engine/types.ts";
import type { BondRepository, StoredQuote } from "../../src/backend/modules/bonds/bonds.interface.ts";
import { DefaultBondService } from "../../src/backend/modules/bonds/bonds.service.ts";
import type { CalendarRepository } from "../../src/backend/modules/calendars/calendars.interface.ts";
import type { CurveRepository } from "../../src/backend/modules/curves/curves.interface.ts";
import { DefaultCurveService } from "../../src/backend/modules/curves/curves.service.ts";
import type { PriceRequest } from "../../src/backend/modules/pricing/pricing.interface.ts";
import { DefaultPricingService } from "../../src/backend/modules/pricing/pricing.service.ts";
import { term } from "../helpers.ts";

const BOND = term({ id: "GSEC-2034" });
const QUOTES: StoredQuote[] = [{ bondId: "GSEC-2034", settlementDate: "2024-07-01", yield: 0.07 }];
const CURVES: ZeroCurve[] = [{ id: "FLAT5", currency: "INR", pillars: [{ tenor: 1, rate: 0.05 }] }];
const CALENDARS = [BusinessCalendar.from({ id: "IN-NSE", weekendDays: [0, 6], holidays: ["2025-01-26", "2025-01-27"] })];

const bondRepo: BondRepository = {
  listTermSheets: () => [BOND],
  findTermSheet: (id) => (id === BOND.id ? BOND : undefined),
  listQuotes: () => QUOTES,
  findQuote: (id) => QUOTES.find((q) => q.bondId === id),
};
const curveRepo: CurveRepository = { listCurves: () => CURVES, findCurve: (id) => CURVES.find((c) => c.id === id) };
const calendarRepo: CalendarRepository = { findCalendar: (id) => CALENDARS.find((c) => c.id === id) };

const bonds = new DefaultBondService(bondRepo);
const pricing = new DefaultPricingService(bonds, curveRepo, calendarRepo);

const req = (quote: PriceRequest["quote"], over: Partial<PriceRequest> = {}): PriceRequest => ({
  termSheet: BOND,
  quote,
  engine: "exact",
  shiftsBps: [],
  ...over,
});

function paths(fn: () => unknown): string[] {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    return (e as ValidationError).details.map((i) => i.path);
  }
  throw new Error("expected a ValidationError");
}

describe("bond and curve services", () => {
  it("lists and gets bonds", () => {
    expect(bonds.listBonds()).toEqual(["GSEC-2034"]);
    expect(bonds.getBond("GSEC-2034")).toEqual({ termSheet: BOND, quote: QUOTES[0] });
    expect(() => bonds.getBond("NOPE")).toThrow(NotFoundError);
  });

  it("lists curves", () => {
    expect(new DefaultCurveService(curveRepo).listCurves()).toEqual(CURVES);
  });
});

describe("pricing service", () => {
  it("prices a par bond by yield on a coupon date", () => {
    const r = pricing.priceOne(req({ settlementDate: "2024-07-01", yield: 0.07 }));
    expect(r.bondId).toBe("GSEC-2034");
    expect(r.settlementDate).toBe("2024-07-01");
    expect(r.perHundred.clean).toBe("100.0000000000");
  });

  it("solves the yield from a price, and the Z-spread when a curve comes with it", () => {
    const r = pricing.priceOne(req({ settlementDate: "2024-07-01", cleanPrice: 100, curveId: "FLAT5" }, { engine: "fast" }));
    expect(r.yield as number).toBeCloseTo(0.07, 10);
    expect(r.curve?.curveId).toBe("FLAT5");
    expect(r.curve!.spread as number).toBeGreaterThan(0);
  });

  it("prices off a curve with a spread and returns shifts in order", () => {
    const r = pricing.priceOne(req({ settlementDate: "2024-07-01", curveId: "FLAT5", spreadBps: 125 }, { shiftsBps: [-100, 50] }));
    expect(r.curve!.spread).toBe("0.0125000000");
    expect(r.priceImpacts.map((p) => p.shiftBps)).toEqual([-100, 50]);
  });

  it("derives T+1 settlement over a weekend and over a holiday", () => {
    expect(pricing.priceOne(req({ tradeDate: "2024-08-30", yield: 0.07 })).settlementDate).toBe("2024-09-02");
    const nse = { ...BOND, calendarId: "IN-NSE" };
    expect(pricing.priceOne(req({ tradeDate: "2025-01-24", yield: 0.07 }, { termSheet: nse })).settlementDate).toBe("2025-01-28");
  });

  it("rejects unknown calendar and curve, and a yield below the floor, all at once", () => {
    const t = { ...BOND, calendarId: "XX-UNKNOWN" };
    expect(paths(() => pricing.priceOne(req({ settlementDate: "2024-07-01", curveId: "NOPE" }, { termSheet: t })))).toEqual([
      "termSheet.calendarId",
      "quote.curveId",
    ]);
    expect(paths(() => pricing.priceOne(req({ settlementDate: "2024-07-01", yield: -2 })))).toEqual(["quote.yield"]);
  });

  it("rejects settlement on maturity or before issue", () => {
    expect(paths(() => pricing.priceOne(req({ settlementDate: "2034-01-01", yield: 0.07 })))).toEqual(["quote.settlementDate"]);
    expect(paths(() => pricing.priceOne(req({ settlementDate: "2023-12-29", yield: 0.07 })))).toEqual(["quote.settlementDate"]);
  });

  it("rejects a trade date whose derived settlement reaches maturity", () => {
    // Friday 2033-12-30 + 1 business day = Monday 2034-01-02, after maturity 2034-01-01
    expect(paths(() => pricing.priceOne(req({ tradeDate: "2033-12-30", yield: 0.07 })))).toEqual(["quote.tradeDate"]);
  });

  it("isolates failures in a mixed batch, in input order", () => {
    const good = req({ settlementDate: "2024-07-01", yield: 0.07 });
    const out = pricing.priceBatch([
      good,
      ValidationError.field("termSheet.dayCount", "bad"),
      req({ settlementDate: "2034-01-01", yield: 0.07 }),
      req({ settlementDate: "2024-07-01", cleanPrice: 1e-9 }),
      good,
    ]);
    expect(out.map((o) => (o.ok ? "ok" : o.error.code))).toEqual(["ok", "VALIDATION_ERROR", "VALIDATION_ERROR", "NO_SOLUTION", "ok"]);
    expect(out[1]).toEqual({ ok: false, error: { code: "VALIDATION_ERROR", message: "Input validation failed", details: [{ path: "termSheet.dayCount", message: "bad" }] } });
  });

  it("prices a stored bond, and 404s an unknown one", () => {
    expect(pricing.analyticsForBond("GSEC-2034").perHundred.clean).toBe("100.0000000000");
    expect(() => pricing.analyticsForBond("NOPE")).toThrow(NotFoundError);
    expect(() => pricing.analyticsForBond("NOPE")).toThrow(DomainError);
  });
});
