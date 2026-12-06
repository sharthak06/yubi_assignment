import { z } from "zod";
import { currencyCode, listOf } from "../../shared/common.schema.ts";

export const curveSchema = z.object({
  id: z.string().min(1),
  currency: currencyCode,
  pillars: z
    .array(z.object({ tenor: z.number().positive(), rate: z.number().gt(-1) }))
    .min(1)
    .refine((ps) => ps.every((p, i) => i === 0 || p.tenor > ps[i - 1]!.tenor), "tenors must be strictly increasing"),
});

export const curvesFileSchema = listOf(curveSchema);
