import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ValidationError } from "../../src/backend/engine/errors.ts";
import { JsonBondRepository } from "../../src/backend/modules/bonds/bonds.repository.ts";
import { DefaultBondService } from "../../src/backend/modules/bonds/bonds.service.ts";
import { JsonCalendarRepository } from "../../src/backend/modules/calendars/calendars.repository.ts";
import { JsonCurveRepository } from "../../src/backend/modules/curves/curves.repository.ts";
import { DefaultPricingService } from "../../src/backend/modules/pricing/pricing.service.ts";
import { d, term } from "../helpers.ts";

const dir = mkdtempSync(join(tmpdir(), "bond-repo-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function file(name: string, content: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
}

const quotes = file("quotes.json", [{ bondId: "T", settlementDate: "2024-07-01", yield: 0.07 }]);

describe("JSON repositories", () => {
  it("loads a valid file", () => {
    const repo = new JsonBondRepository(file("terms.json", [term()]), quotes);
    expect(repo.findTermSheet("T")).toEqual(term());
    expect(repo.findQuote("T")?.yield).toBe(0.07);
    expect(repo.findTermSheet("NOPE")).toBeUndefined();
  });

  it("names a missing file", () => {
    const path = join(dir, "missing.json");
    expect(() => new JsonCurveRepository(path)).toThrow(`Cannot read ${path}: file not found`);
  });

  it("names a malformed file", () => {
    const path = file("broken.json", "[{ not json");
    expect(() => new JsonBondRepository(path, quotes)).toThrow(`Invalid JSON in ${path}`);
  });

  it("names a file whose content fails validation, with every field", () => {
    const path = file("bad-terms.json", [term({ faceValue: -1 }), term()]);
    try {
      new JsonBondRepository(path, quotes);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).message).toBe(`Invalid data in ${path}`);
      expect((e as ValidationError).details.map((i) => i.path).sort()).toEqual(["0.faceValue", "1.id"]);
    }
  });

  it("builds engine calendars from the calendar file", () => {
    // Friday-Saturday weekend plus a Sunday holiday: Thu 2025-01-23 + 1 business day = Mon 2025-01-27
    const repo = new JsonCalendarRepository(file("cals.json", [{ id: "X", weekendDays: [5, 6], holidays: ["2025-01-26"] }]));
    expect(repo.findCalendar("X")?.addBusinessDays(d("2025-01-23"), 1)).toBe(d("2025-01-27"));
  });
});

describe("bundled sample data", () => {
  const bondRepo = new JsonBondRepository("data/term-sheets.json", "data/quotes.json");
  const curves = new JsonCurveRepository("data/curves.json");
  const calendars = new JsonCalendarRepository("data/calendars.json");
  const pricing = new DefaultPricingService(new DefaultBondService(bondRepo), curves, calendars);

  it("loads every file", () => {
    expect(bondRepo.listTermSheets().length).toBeGreaterThanOrEqual(8);
    expect(curves.listCurves().map((c) => c.id)).toEqual(["INR-GSEC", "USD-UST"]);
    expect(["WEEKENDS", "IN-NSE", "US-SIFMA"].every((id) => calendars.findCalendar(id))).toBe(true);
  });

  it("covers every day count, frequency, stub type and EOM", () => {
    const t = bondRepo.listTermSheets();
    expect(new Set(t.map((x) => x.dayCount)).size).toBe(5);
    expect([...new Set(t.map((x) => x.frequency))].sort((a, b) => a - b)).toEqual([1, 2, 4, 12]);
    expect(new Set(t.map((x) => x.stubType))).toEqual(new Set(["SHORT_FRONT", "LONG_FRONT"]));
    expect(t.some((x) => x.endOfMonth) && t.some((x) => x.couponRate === 0) && t.some((x) => x.firstCouponDate)).toBe(true);
  });

  it("prices every sample quote; only the deliberately invalid one fails", () => {
    const out = pricing.priceBatch(
      bondRepo.listQuotes().map((q) => ({ termSheet: bondRepo.findTermSheet(q.bondId)!, quote: q, engine: "exact" as const, shiftsBps: [] })),
    );
    const failed = out.flatMap((o, i) => (o.ok ? [] : [{ i, paths: o.error.details.map((d) => d.path) }]));
    expect(failed).toEqual([{ i: out.length - 1, paths: ["quote.settlementDate"] }]);
    const gsec = out[0]!;
    expect(gsec.ok && gsec.result.settlementDate).toBe("2025-01-28"); // T+1 over the 2025-01-27 holiday
  });
});
