import type { Quote, TermSheet } from "../../engine/types.ts";

/** A stored quote always names its bond. */
export type StoredQuote = Quote & { bondId: string };

export interface BondRecord {
  termSheet: TermSheet;
  quote: StoredQuote | null;
}

/** Loaded, already-validated term sheets and market quotes. */
export interface BondRepository {
  listTermSheets(): readonly TermSheet[];
  findTermSheet(id: string): TermSheet | undefined;
  listQuotes(): readonly StoredQuote[];
  /** The first stored quote for the bond. */
  findQuote(bondId: string): StoredQuote | undefined;
}

export interface BondService {
  listBonds(): string[];
  /** Every stored market quote, in file order. */
  listQuotes(): readonly StoredQuote[];
  /** Throws NotFoundError for an unknown id. */
  getBond(id: string): BondRecord;
}
