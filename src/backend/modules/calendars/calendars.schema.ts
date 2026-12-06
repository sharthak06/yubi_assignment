import { z } from "zod";
import { isoDate, listOf } from "../../shared/common.schema.ts";

export const calendarSchema = z.object({
  id: z.string().min(1),
  /** 0 = Sunday ... 6 = Saturday */
  weekendDays: z.array(z.number().int().min(0).max(6)),
  holidays: z.array(isoDate),
});

export const calendarsFileSchema = listOf(calendarSchema);
