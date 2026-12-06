import { z } from "zod";
import { BUSINESS_DAY_CONVENTIONS, DAY_COUNT_CONVENTIONS, FREQUENCIES, STUB_TYPES, type Quote } from "../../engine/types.ts";
import { currencyCode, dayOf, isoDate, listOf, whenObject } from "../../shared/common.schema.ts";

export const termSheetSchema = z
  .object({
    id: z.string().min(1),
    currency: currencyCode,
    faceValue: z.number().positive(),
    couponRate: z.number().min(0).max(1),
    frequency: z.literal(FREQUENCIES),
    issueDate: isoDate,
    maturityDate: isoDate,
    firstCouponDate: isoDate.optional(),
    dayCount: z.enum(DAY_COUNT_CONVENTIONS),
    businessDayConvention: z.enum(BUSINESS_DAY_CONVENTIONS).default("UNADJUSTED"),
    calendarId: z.string().min(1).default("WEEKENDS"),
    endOfMonth: z.boolean().default(false),
    stubType: z.enum(STUB_TYPES).default("SHORT_FRONT"),
    settlementDays: z.number().int().min(0).max(5).default(1),
  })
  .superRefine((t, ctx) => {
    const issue = dayOf(t.issueDate);
    const maturity = dayOf(t.maturityDate);
    if (issue === null || maturity === null) return;
    if (maturity <= issue) ctx.addIssue({ code: "custom", path: ["maturityDate"], message: "must be after issueDate" });
    const first = dayOf(t.firstCouponDate);
    if (first !== null && (first <= issue || first > maturity)) {
      ctx.addIssue({ code: "custom", path: ["firstCouponDate"], message: "must be after issueDate and on or before maturityDate" });
    }
  }, whenObject);

/** Quote fields without the bond id: a price request carries its term sheet instead. */
export const quoteShape = {
  settlementDate: isoDate.optional(),
  tradeDate: isoDate.optional(),
  yield: z.number().optional(),
  cleanPrice: z.number().positive().optional(),
  curveId: z.string().min(1).optional(),
  spreadBps: z.number().optional(),
};

/** Exactly one date; exactly one basis (curveId may join cleanPrice for a Z-spread); spread only on a curve price. */
export function quoteRules(q: Omit<Quote, "bondId">, ctx: z.RefinementCtx): void {
  if ((q.settlementDate === undefined) === (q.tradeDate === undefined)) {
    ctx.addIssue({ code: "custom", path: [], message: "exactly one of settlementDate or tradeDate is required" });
  }
  const bases = [q.yield, q.cleanPrice, q.curveId].filter((v) => v !== undefined).length;
  if (bases === 0) {
    ctx.addIssue({ code: "custom", path: [], message: "a pricing basis is required: one of yield, cleanPrice or curveId" });
  } else if (q.yield !== undefined && bases > 1) {
    ctx.addIssue({ code: "custom", path: [], message: "exactly one pricing basis is required: yield cannot be combined with cleanPrice or curveId" });
  }
  if (q.spreadBps !== undefined && (q.curveId === undefined || q.cleanPrice !== undefined)) {
    ctx.addIssue({ code: "custom", path: ["spreadBps"], message: "only allowed with curveId and no cleanPrice (with a price the spread is solved)" });
  }
}

export const quoteSchema = z.object({ bondId: z.string().min(1), ...quoteShape }).superRefine(quoteRules, whenObject);

export const termSheetsFileSchema = listOf(termSheetSchema);
/** Several quotes may share a bond, so no uniqueness here. */
export const quotesFileSchema = z.array(quoteSchema);
