/**
 * Financial utility functions using integer paise to avoid floating-point inaccuracies.
 * 1 INR = 100 paise.
 */

/**
 * Safely parses a rupee amount (number or string like "1234.56") into integer paise
 * using string splitting so IEEE-754 floating point drift never occurs.
 */
export function rupeesToPaise(input: number | string): number {
  const raw = typeof input === "number" ? input.toFixed(2) : input.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid monetary amount: "${input}"`);
  }
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  const paddedFrac = fracPart.padEnd(2, "0");
  const paise = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Monetary amount out of safe integer range: "${input}"`);
  }
  return negative ? -paise : paise;
}

/**
 * Converts integer paise to rupees string with 2 decimal places (e.g. 12500 -> "125.00").
 */
export function paiseToRupeesString(paise: number): string {
  if (!Number.isInteger(paise)) {
    throw new Error(`Expected integer paise, received: ${paise}`);
  }
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${negative ? "-" : ""}${whole}.${String(frac).padStart(2, "0")}`;
}

/**
 * Formats integer paise for display (e.g. 400000 -> "₹4,000" or "₹4,000.50").
 */
export function formatCurrency(paise: number, currency = "INR"): string {
  const absPaise = Math.abs(paise);
  const hasFraction = absPaise % 100 !== 0;
  const rupees = paise / 100;

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    }).format(rupees);
  } catch {
    const sign = paise < 0 ? "-" : "";
    return `${sign}${currency} ${paiseToRupeesString(absPaise)}`;
  }
}
