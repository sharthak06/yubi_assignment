import { BusinessCalendar } from "../../engine/calendar.ts";
import { parseWith } from "../../shared/common.schema.ts";
import { readJsonFile } from "../../shared/json-file.ts";
import type { CalendarRepository } from "./calendars.interface.ts";
import { calendarsFileSchema } from "./calendars.schema.ts";

/** Holiday calendars, turned into engine calendars once at load (holiday strings parsed a single time). */
export class JsonCalendarRepository implements CalendarRepository {
  private readonly byId: ReadonlyMap<string, BusinessCalendar>;

  constructor(path: string) {
    const calendars = readJsonFile(path, (raw) => parseWith(calendarsFileSchema, raw));
    this.byId = new Map(calendars.map((c) => [c.id, BusinessCalendar.from(c)]));
  }

  findCalendar(id: string): BusinessCalendar | undefined {
    return this.byId.get(id);
  }
}
