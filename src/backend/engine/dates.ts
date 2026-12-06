/**
 * Civil dates as integer day numbers (days since 1970-01-01), never JS Date,
 * so no time zone or DST can shift a date. Algorithms: H. Hinnant, "chrono-Compatible
 * Low-Level Date Algorithms".
 */
export type DayNumber = number;

export interface CivilDate {
  y: number;
  m: number;
  d: number;
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function daysInMonth(y: number, m: number): number {
  return m === 2 && isLeapYear(y) ? 29 : MONTH_DAYS[m - 1]!;
}

export function toDayNumber(y: number, m: number, d: number): DayNumber {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function fromDayNumber(n: DayNumber): CivilDate {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

/** Add calendar months, clamping the day to the target month's length (Jan 31 + 1m = Feb 28/29). */
export function addMonths(n: DayNumber, months: number): DayNumber {
  const { y, m, d } = fromDayNumber(n);
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = total - ty * 12 + 1;
  return toDayNumber(ty, tm, Math.min(d, daysInMonth(ty, tm)));
}

export function endOfMonth(n: DayNumber): DayNumber {
  const { y, m } = fromDayNumber(n);
  return toDayNumber(y, m, daysInMonth(y, m));
}

export function isEndOfMonth(n: DayNumber): boolean {
  return endOfMonth(n) === n;
}

/** 0 = Sunday ... 6 = Saturday. 1970-01-01 was a Thursday. */
export function weekday(n: DayNumber): number {
  return (((n + 4) % 7) + 7) % 7;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse YYYY-MM-DD; returns null for anything that is not a real calendar date. */
export function parseIsoDate(s: string): DayNumber | null {
  const match = ISO.exec(s);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return toDayNumber(y, m, d);
}

/** Parse a date already validated at the trust boundary. */
export function isoToDay(s: string): DayNumber {
  const n = parseIsoDate(s);
  if (n === null) throw new Error(`Invalid ISO date reached the domain: ${s}`);
  return n;
}

export function formatIsoDate(n: DayNumber): string {
  const { y, m, d } = fromDayNumber(n);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
