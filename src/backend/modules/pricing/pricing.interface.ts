import type { DomainError, FieldIssue } from "../../engine/errors.ts";
import type { PricingPlan } from "../../engine/pricing-plan.ts";
import type { Analytics, EngineName, PricingBasis, Quote, TermSheet } from "../../engine/types.ts";

/** Both engines satisfy this: analyzeExact is Pricer<string>, analyzeFast is Pricer<number>. */
export type Pricer<N> = (plan: PricingPlan, basis: PricingBasis, shiftsBps: readonly number[]) => Analytics<N>;

export interface PriceRequest {
  termSheet: TermSheet;
  /** The bond id is the term sheet's; a stored quote's bondId is ignored here. */
  quote: Omit<Quote, "bondId">;
  engine: EngineName;
  shiftsBps: number[];
}

export type PriceResult = { bondId: string; settlementDate: string } & (Analytics<string> | Analytics<number>);

export interface ErrorBody {
  code: string;
  message: string;
  details: FieldIssue[];
}

export type BatchItemResult = { ok: true; result: PriceResult } | { ok: false; error: ErrorBody };

/** A batch result labelled with the stored quote's bond, so failed items still say which bond they were. */
export type StoredQuoteResult = { bondId: string } & BatchItemResult;

export interface PricingService {
  /** Throws ValidationError, NoSolutionError. */
  priceOne(req: PriceRequest): PriceResult;
  /**
   * One result per item, in input order. An item that already failed validation at the edge
   * arrives as its error and is reported in its slot.
   */
  priceBatch(items: ReadonlyArray<PriceRequest | DomainError>): BatchItemResult[];
  /** Prices a loaded bond with its stored quote. Throws NotFoundError. */
  analyticsForBond(id: string, engine?: EngineName): PriceResult;
  /** Prices every stored quote, in file order; a quote for an unloaded bond fails in its slot. */
  priceStoredQuotes(engine?: EngineName): StoredQuoteResult[];
}
