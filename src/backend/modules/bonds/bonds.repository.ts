import type { TermSheet } from "../../engine/types.ts";
import { parseWith } from "../../shared/common.schema.ts";
import { readJsonFile } from "../../shared/json-file.ts";
import type { BondRepository, StoredQuote } from "./bonds.interface.ts";
import { quotesFileSchema, termSheetsFileSchema } from "./bonds.schema.ts";

/** Term sheets and quotes loaded once, at construction, from JSON files. */
export class JsonBondRepository implements BondRepository {
  private readonly termSheets: readonly TermSheet[];
  private readonly quotes: readonly StoredQuote[];
  private readonly byId: ReadonlyMap<string, TermSheet>;

  constructor(termSheetsPath: string, quotesPath: string) {
    this.termSheets = readJsonFile(termSheetsPath, (raw) => parseWith(termSheetsFileSchema, raw));
    this.quotes = readJsonFile(quotesPath, (raw) => parseWith(quotesFileSchema, raw));
    this.byId = new Map(this.termSheets.map((t) => [t.id, t]));
  }

  listTermSheets(): readonly TermSheet[] {
    return this.termSheets;
  }

  findTermSheet(id: string): TermSheet | undefined {
    return this.byId.get(id);
  }

  listQuotes(): readonly StoredQuote[] {
    return this.quotes;
  }

  findQuote(bondId: string): StoredQuote | undefined {
    return this.quotes.find((q) => q.bondId === bondId);
  }
}
