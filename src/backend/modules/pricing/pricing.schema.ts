import { z } from "zod";
import { ValidationError } from "../../engine/errors.ts";
import { issuesOf, parseWith, whenObject } from "../../shared/common.schema.ts";
import { quoteRules, quoteShape, termSheetSchema } from "../bonds/bonds.schema.ts";
import type { PriceRequest } from "./pricing.interface.ts";

export const MAX_BATCH = 10_000;

export const priceRequestSchema = z.object({
  termSheet: termSheetSchema,
  quote: z.object(quoteShape).superRefine(quoteRules, whenObject),
  engine: z.enum(["exact", "fast"]).default("exact"),
  shiftsBps: z.array(z.number().min(-1000).max(1000)).max(50).default([]),
});

const batchSchema = z.object({
  items: z
    .array(z.unknown())
    .min(1, "a batch needs at least 1 item")
    .max(MAX_BATCH, `a batch holds at most ${MAX_BATCH} items`),
});

export const parsePriceRequest = (body: unknown): PriceRequest => parseWith(priceRequestSchema, body);

/** The envelope must be valid; each item is checked on its own so one bad item keeps its slot as an error. */
export function parseBatchRequest(body: unknown): Array<PriceRequest | ValidationError> {
  return parseWith(batchSchema, body).items.map((item) => {
    const r = priceRequestSchema.safeParse(item);
    return r.success ? r.data : new ValidationError(issuesOf(r.error));
  });
}
