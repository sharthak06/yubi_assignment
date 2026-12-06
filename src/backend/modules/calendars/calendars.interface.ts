import type { BusinessCalendar } from "../../engine/calendar.ts";

export interface CalendarRepository {
  findCalendar(id: string): BusinessCalendar | undefined;
}
