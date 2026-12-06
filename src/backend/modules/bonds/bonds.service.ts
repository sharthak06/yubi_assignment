import { NotFoundError } from "../../engine/errors.ts";
import type { BondRecord, BondRepository, BondService, StoredQuote } from "./bonds.interface.ts";

export class DefaultBondService implements BondService {
  private readonly bonds: BondRepository;

  constructor(bonds: BondRepository) {
    this.bonds = bonds;
  }

  listBonds(): string[] {
    return this.bonds.listTermSheets().map((t) => t.id);
  }

  listQuotes(): readonly StoredQuote[] {
    return this.bonds.listQuotes();
  }

  getBond(id: string): BondRecord {
    const termSheet = this.bonds.findTermSheet(id);
    if (termSheet === undefined) throw new NotFoundError(`Bond ${id} is not loaded`);
    return { termSheet, quote: this.bonds.findQuote(id) ?? null };
  }
}
