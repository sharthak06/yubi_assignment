import { describe, expect, it } from "vitest";
import { BusinessCalendar, WEEKENDS_ONLY } from "../../src/backend/engine/calendar.ts";
import { d, iso } from "../helpers.ts";

const nse = BusinessCalendar.from({ id: "IN-NSE", weekendDays: [0, 6], holidays: ["2025-01-26", "2025-01-27"] });

describe("business calendar", () => {
  it("adjusts a Saturday under each convention", () => {
    const sat = d("2024-08-31");
    expect(iso(WEEKENDS_ONLY.adjust(sat, "MODIFIED_FOLLOWING"))).toBe("2024-08-30");
    expect(iso(WEEKENDS_ONLY.adjust(sat, "FOLLOWING"))).toBe("2024-09-02");
    expect(iso(WEEKENDS_ONLY.adjust(sat, "PRECEDING"))).toBe("2024-08-30");
    expect(iso(WEEKENDS_ONLY.adjust(sat, "UNADJUSTED"))).toBe("2024-08-31");
  });

  it("treats listed holidays as non-business days and skips them", () => {
    expect(nse.isBusinessDay(d("2025-01-26"))).toBe(false);
    expect(nse.isBusinessDay(d("2025-01-27"))).toBe(false); // Monday holiday
    expect(iso(nse.adjust(d("2025-01-27"), "FOLLOWING"))).toBe("2025-01-28");
  });

  it("derives T+n settlement", () => {
    expect(iso(WEEKENDS_ONLY.addBusinessDays(d("2024-08-30"), 1))).toBe("2024-09-02");
    expect(iso(nse.addBusinessDays(d("2025-01-24"), 1))).toBe("2025-01-28");
    expect(iso(WEEKENDS_ONLY.addBusinessDays(d("2024-08-31"), 0))).toBe("2024-09-02");
    expect(iso(WEEKENDS_ONLY.addBusinessDays(d("2024-08-29"), 0))).toBe("2024-08-29");
    expect(iso(WEEKENDS_ONLY.addBusinessDays(d("2024-08-29"), 2))).toBe("2024-09-02");
  });
});
