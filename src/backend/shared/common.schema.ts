import { z } from "zod";
import { parseIsoDate } from "../engine/dates.ts";
import { ValidationError, type FieldIssue } from "../engine/errors.ts";

/** YYYY-MM-DD that is a real calendar date (2023-02-29 fails, nothing is rolled). */
export const isoDate = z.string().refine((s) => parseIsoDate(s) !== null, "must be a real calendar date in YYYY-MM-DD form");

export const currencyCode = z.string().regex(/^[A-Z]{3}$/, "must be a 3-letter currency code");

/** Day number of a field that may not have parsed (cross-field checks also run when other fields failed). */
export const dayOf = (v: unknown): number | null => (typeof v === "string" ? parseIsoDate(v) : null);

/** Lets an object-level check run alongside field errors, so one response lists every failing field. */
export const whenObject = { when: (p: { value: unknown }) => typeof p.value === "object" && p.value !== null };

/** A data file: an array of entities whose ids are unique. */
export function listOf<S extends z.ZodType<{ id: string }>>(entity: S) {
  return z.array(entity).superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, i) => {
      if (seen.has(item.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: `duplicate id ${item.id}` });
      seen.add(item.id);
    });
  });
}

export function issuesOf(error: z.ZodError, prefix = ""): FieldIssue[] {
  return error.issues.map((i) => ({
    path: [prefix, ...i.path.map(String)].filter(Boolean).join(".") || "(root)",
    message: i.message,
  }));
}

/** Parse, or throw one ValidationError listing every issue as {path, message}. */
export function parseWith<S extends z.ZodType>(schema: S, input: unknown, prefix = ""): z.output<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  throw new ValidationError(issuesOf(r.error, prefix));
}
