import { fromDayNumber, isoToDay, weekday, type DayNumber } from "./dates.ts";
import type { BusinessDayConvention, HolidayCalendar } from "./types.ts";

export class BusinessCalendar {
  readonly id: string;
  private readonly weekend: ReadonlySet<number>;
  private readonly holidays: ReadonlySet<DayNumber>;

  constructor(id: string, weekendDays: readonly number[], holidays: readonly DayNumber[]) {
    this.id = id;
    this.weekend = new Set(weekendDays);
    this.holidays = new Set(holidays);
  }

  static from(cal: HolidayCalendar): BusinessCalendar {
    return new BusinessCalendar(cal.id, cal.weekendDays, cal.holidays.map(isoToDay));
  }

  isBusinessDay(n: DayNumber): boolean {
    return !this.weekend.has(weekday(n)) && !this.holidays.has(n);
  }

  private roll(n: DayNumber, step: 1 | -1): DayNumber {
    let d = n;
    while (!this.isBusinessDay(d)) d += step;
    return d;
  }

  adjust(n: DayNumber, convention: BusinessDayConvention): DayNumber {
    switch (convention) {
      case "UNADJUSTED":
        return n;
      case "FOLLOWING":
        return this.roll(n, 1);
      case "PRECEDING":
        return this.roll(n, -1);
      case "MODIFIED_FOLLOWING": {
        const next = this.roll(n, 1);
        return fromDayNumber(next).m === fromDayNumber(n).m ? next : this.roll(n, -1);
      }
    }
  }

  /** T+n: advance n business days. With n = 0, roll forward to a business day. */
  addBusinessDays(n: DayNumber, count: number): DayNumber {
    if (count === 0) return this.roll(n, 1);
    let d = n;
    for (let left = count; left > 0; ) {
      d += 1;
      if (this.isBusinessDay(d)) left -= 1;
    }
    return d;
  }
}

/** Saturday and Sunday only; used when a term sheet names no calendar. */
export const WEEKENDS_ONLY = new BusinessCalendar("WEEKENDS", [0, 6], []);
