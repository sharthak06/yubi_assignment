// Display formatting only: no figure is computed here, only rounded or rescaled for reading.

type Figure = string | number | null | undefined;

export const MISSING = "–";

/**
 * Moves the decimal point on the number's own text ("4.1", -2 → 0.041), so a typed percent becomes
 * the same double as the literal and never 0.040999999999999995. Empty or junk text gives NaN.
 */
export function movePoint(value: string | number, places: number): number {
  const text = String(value).trim().toLowerCase();
  if (text === "") return Number.NaN;
  const [mantissa, exponent = "0"] = text.split("e");
  return Number(`${mantissa}e${Number(exponent) + places}`);
}

const formatters = new Map<string, Intl.NumberFormat>();
function formatter(dp: number, sign: "negative" | "exceptZero"): Intl.NumberFormat {
  const key = `${dp}${sign}`;
  let f = formatters.get(key);
  if (!f) {
    // Half-even, like the exact engine; a decimal string is rounded as written, not via a double.
    f = new Intl.NumberFormat("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp, roundingMode: "halfEven", signDisplay: sign });
    formatters.set(key, f);
  }
  return f;
}

function finite(v: Figure): v is string | number {
  return v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
}

/** Grouped, fixed decimals, a true minus sign. Exact-engine strings and fast-engine numbers alike. */
export function num(v: Figure, dp: number): string {
  if (!finite(v)) return MISSING;
  return formatter(dp, "negative").format(v as Intl.StringNumericLiteral).replace("-", "−");
}

/** Like num, with "+" on positive values: for changes. */
export function signed(v: Figure, dp: number): string {
  if (!finite(v)) return MISSING;
  return formatter(dp, "exceptZero").format(v as Intl.StringNumericLiteral).replace("-", "−");
}

/** A decimal rate (0.0725) as a percent ("7.2500%"). */
export const pct = (v: Figure, dp = 4): string => (finite(v) ? `${num(movePoint(v, 2), dp)}%` : MISSING);

/** A decimal spread (0.0125) in basis points ("125.00 bp"). */
export const bp = (v: Figure, dp = 2): string => (finite(v) ? `${num(movePoint(v, 4), dp)} bp` : MISSING);
