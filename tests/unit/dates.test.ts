import { describe, expect, it } from "vitest";
import { addMonths, formatIsoDate, fromDayNumber, isEndOfMonth, parseIsoDate, toDayNumber, weekday } from "../../src/backend/engine/dates.ts";
import { d, iso } from "../helpers.ts";

describe("dates", () => {
  it("accepts leap day only in leap years", () => {
    expect(parseIsoDate("2024-02-29")).not.toBeNull();
    expect(parseIsoDate("2023-02-29")).toBeNull();
    expect(parseIsoDate("1900-02-29")).toBeNull();
    expect(parseIsoDate("2000-02-29")).not.toBeNull();
  });

  it("rejects impossible or malformed dates without rolling", () => {
    for (const s of ["2025-02-30", "2025-13-01", "2025-00-10", "2025-1-01", "2025-01-01T00:00", ""]) {
      expect(parseIsoDate(s)).toBeNull();
    }
  });

  it("round-trips every day from 1900 to 2200", () => {
    const start = toDayNumber(1900, 1, 1);
    const end = toDayNumber(2200, 12, 31);
    const mismatches: number[] = [];
    for (let n = start; n <= end; n++) {
      const c = fromDayNumber(n);
      if (toDayNumber(c.y, c.m, c.d) !== n || parseIsoDate(formatIsoDate(n)) !== n) mismatches.push(n);
    }
    expect(mismatches).toEqual([]);
  });

  it("knows the epoch and weekdays", () => {
    expect(toDayNumber(1970, 1, 1)).toBe(0);
    expect(weekday(d("2024-08-31"))).toBe(6); // Saturday
    expect(weekday(d("2024-09-02"))).toBe(1); // Monday
  });

  it("adds months with month-end clamping", () => {
    expect(iso(addMonths(d("2024-01-31"), 1))).toBe("2024-02-29");
    expect(iso(addMonths(d("2025-08-31"), -6))).toBe("2025-02-28");
    expect(iso(addMonths(d("2025-08-31"), -12))).toBe("2024-08-31");
    expect(iso(addMonths(d("2024-03-15"), -15))).toBe("2022-12-15");
    expect(isEndOfMonth(d("2024-02-29"))).toBe(true);
    expect(isEndOfMonth(d("2025-02-28"))).toBe(true);
    expect(isEndOfMonth(d("2024-02-28"))).toBe(false);
  });
});
