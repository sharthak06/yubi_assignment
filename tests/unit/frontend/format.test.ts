import { describe, expect, it } from "vitest";
import { bp, MISSING, movePoint, num, pct, signed } from "../../../src/frontend/shared/format.ts";

describe("movePoint", () => {
  it("gives the same double as the literal, unlike multiplying", () => {
    expect(movePoint("4.1", -2)).toBe(0.041);
    expect(4.1 / 100).not.toBe(0.041);
    expect(movePoint(0.041, 2)).toBe(4.1);
    expect(movePoint("0.0725000000", 2)).toBe(7.25);
  });

  it("handles negatives and exponent notation", () => {
    expect(movePoint("-0.0015", 2)).toBe(-0.15);
    expect(movePoint(1e-7, 2)).toBe(0.00001);
  });

  it("turns blank or junk into NaN", () => {
    expect(movePoint("", -2)).toBeNaN();
    expect(movePoint("  ", -2)).toBeNaN();
    expect(movePoint("abc", -2)).toBeNaN();
  });
});

describe("num", () => {
  it("rounds half-even on the decimal string as written", () => {
    expect(num("100.12345", 4)).toBe("100.1234");
    expect(num("100.12355", 4)).toBe("100.1236");
    expect(num("1.0000000000", 2)).toBe("1.00");
  });

  it("groups thousands and uses a true minus, never −0", () => {
    expect(num(1234567.891, 2)).toBe("1,234,567.89");
    expect(num(-6.41, 2)).toBe("−6.41");
    expect(num("-0.0000001", 2)).toBe("0.00");
  });

  it("shows a dash for missing values", () => {
    for (const v of [null, undefined, "", Number.NaN, Number.POSITIVE_INFINITY]) expect(num(v, 2)).toBe(MISSING);
  });
});

describe("units", () => {
  it("formats rates, spreads and changes", () => {
    expect(pct("0.0695000000")).toBe("6.9500%");
    expect(pct(-0.0015, 2)).toBe("−0.15%");
    expect(bp("0.0125000000")).toBe("125.00 bp");
    expect(signed(0.14, 2)).toBe("+0.14");
    expect(signed(-0.14, 2)).toBe("−0.14");
    expect(signed(0, 2)).toBe("0.00");
    expect(pct(null)).toBe(MISSING);
  });
});
