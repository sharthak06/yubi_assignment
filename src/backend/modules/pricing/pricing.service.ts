import { WEEKENDS_ONLY, type BusinessCalendar } from "../../engine/calendar.ts";
import { formatIsoDate, isoToDay } from "../../engine/dates.ts";
import { DomainError, NotFoundError, ValidationError, type FieldIssue } from "../../engine/errors.ts";
import { analyzeExact } from "../../engine/exact-pricer.ts";
import { analyzeFast } from "../../engine/fast-pricer.ts";
import { buildPricingPlan, scheduleFor } from "../../engine/pricing-plan.ts";
import type { EngineName, PricingBasis, ZeroCurve } from "../../engine/types.ts";
import type { BondService } from "../bonds/bonds.interface.ts";
import type { CalendarRepository } from "../calendars/calendars.interface.ts";
import type { CurveRepository } from "../curves/curves.interface.ts";
import type { BatchItemResult, PriceRequest, PriceResult, Pricer, PricingService, StoredQuoteResult } from "./pricing.interface.ts";

const PRICERS: { exact: Pricer<string>; fast: Pricer<number> } = { exact: analyzeExact, fast: analyzeFast };

function basisFor(q: PriceRequest["quote"], curve: ZeroCurve | undefined): PricingBasis {
  if (curve !== undefined && q.cleanPrice !== undefined) return { kind: "priceVsCurve", cleanPrice: q.cleanPrice, curve };
  if (curve !== undefined) return { kind: "curve", curve, spread: (q.spreadBps ?? 0) / 10_000 };
  if (q.cleanPrice !== undefined) return { kind: "price", cleanPrice: q.cleanPrice };
  return { kind: "yield", yield: q.yield! }; // the schema guarantees one basis
}

export class DefaultPricingService implements PricingService {
  private readonly bonds: BondService;
  private readonly curves: CurveRepository;
  private readonly calendars: CalendarRepository;

  constructor(bonds: BondService, curves: CurveRepository, calendars: CalendarRepository) {
    this.bonds = bonds;
    this.curves = curves;
    this.calendars = calendars;
  }

  /** WEEKENDS is always known, so the schema's default calendar works without a calendars file entry. */
  private findCalendar(id: string): BusinessCalendar | undefined {
    return this.calendars.findCalendar(id) ?? (id === WEEKENDS_ONLY.id ? WEEKENDS_ONLY : undefined);
  }

  priceOne({ termSheet: t, quote: q, engine, shiftsBps }: PriceRequest): PriceResult {
    // Cross-entity checks the schema cannot do, all reported together (design D8).
    const issues: FieldIssue[] = [];
    const calendar = this.findCalendar(t.calendarId);
    if (calendar === undefined) issues.push({ path: "termSheet.calendarId", message: `unknown calendar ${t.calendarId}` });
    const curve = q.curveId === undefined ? undefined : this.curves.findCurve(q.curveId);
    if (q.curveId !== undefined && curve === undefined) issues.push({ path: "quote.curveId", message: `unknown curve ${q.curveId}` });
    if (q.yield !== undefined && !(1 + q.yield / t.frequency > 0)) {
      issues.push({ path: "quote.yield", message: `1 + yield / frequency must be > 0 (yield > ${-t.frequency})` });
    }

    let settlement = 0;
    if (calendar !== undefined) {
      // T+n: a trade date settles settlementDays business days later on the bond's calendar (design D15).
      settlement = q.tradeDate !== undefined ? calendar.addBusinessDays(isoToDay(q.tradeDate), t.settlementDays) : isoToDay(q.settlementDate!);
      if (settlement < isoToDay(t.issueDate) || settlement >= isoToDay(t.maturityDate)) {
        issues.push({
          path: q.tradeDate !== undefined ? "quote.tradeDate" : "quote.settlementDate",
          message: `settlement ${formatIsoDate(settlement)} must be on or after issueDate ${t.issueDate} and before maturityDate ${t.maturityDate}`,
        });
      }
    }
    if (issues.length > 0 || calendar === undefined) throw new ValidationError(issues);

    const plan = buildPricingPlan(t, scheduleFor(t, calendar), settlement);
    const analytics = PRICERS[engine](plan, basisFor(q, curve), shiftsBps);
    return { bondId: t.id, settlementDate: formatIsoDate(settlement), ...analytics };
  }

  priceBatch(items: ReadonlyArray<PriceRequest | DomainError>): BatchItemResult[] {
    return items.map((item) => {
      try {
        if (item instanceof DomainError) throw item;
        return { ok: true, result: this.priceOne(item) };
      } catch (error) {
        // A domain failure stays in its slot; anything else is a bug and must surface.
        if (!(error instanceof DomainError)) throw error;
        return { ok: false, error: { code: error.code, message: error.message, details: error.details } };
      }
    });
  }

  analyticsForBond(id: string, engine: EngineName = "exact"): PriceResult {
    const { termSheet, quote } = this.bonds.getBond(id);
    if (quote === null) throw new NotFoundError(`Bond ${id} has no stored quote`);
    return this.priceOne({ termSheet, quote, engine, shiftsBps: [] });
  }

  priceStoredQuotes(engine: EngineName = "exact"): StoredQuoteResult[] {
    const quotes = this.bonds.listQuotes();
    const requests = quotes.map(({ bondId, ...quote }): PriceRequest | DomainError => {
      try {
        return { termSheet: this.bonds.getBond(bondId).termSheet, quote, engine, shiftsBps: [] };
      } catch (error) {
        if (error instanceof DomainError) return error;
        throw error;
      }
    });
    return this.priceBatch(requests).map((r, i) => ({ bondId: quotes[i]!.bondId, ...r }));
  }
}
