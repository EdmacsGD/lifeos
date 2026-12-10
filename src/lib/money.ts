const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: number, currency: string, options: { signed?: boolean; compact?: boolean } = {}) {
  const key = `${currency}:${options.compact ? "c" : ""}:${options.signed ? "s" : ""}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        notation: options.compact ? "compact" : "standard",
        signDisplay: options.signed ? "exceptZero" : "auto",
        maximumFractionDigits: options.compact ? 1 : 2,
      });
    } catch {
      fmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    formatters.set(key, fmt);
  }
  return fmt.format(amount);
}

/**
 * Parses what people type into an amount field: "12,50", "12.50", "1 234,50",
 * "1,234.50", "EUR 12". Returns null for anything that is not a positive amount.
 */
export function parseAmount(input: string): number | null {
  let s = input.replace(/[^\d.,-]/g, "");
  if (!s || s.includes("-")) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    // Both present: the one that comes last is the decimal separator.
    const decimal = lastComma > lastDot ? "," : ".";
    const thousands = decimal === "," ? "." : ",";
    s = s.split(thousands).join("").replace(decimal, ".");
  } else if (lastComma !== -1) {
    // Only commas: "12,5" or "12,50" is a decimal, "1,234" is thousands.
    const decimals = s.length - lastComma - 1;
    s = decimals > 0 && decimals <= 2 && s.indexOf(",") === lastComma ? s.replace(",", ".") : s.split(",").join("");
  } else if (lastDot !== -1 && s.indexOf(".") !== lastDot) {
    // Several dots means they group thousands: "1.234.567".
    s = s.split(".").join("");
  }
  const value = Number(s);
  if (!Number.isFinite(value) || value <= 0 || value >= 1e10) return null;
  return Math.round(value * 100) / 100;
}

export const CURRENCIES: { code: string; name: string }[] = [
  { code: "EUR", name: "Euro" },
  { code: "USD", name: "US dollar" },
  { code: "GBP", name: "British pound" },
  { code: "NOK", name: "Norwegian krone" },
  { code: "SEK", name: "Swedish krona" },
  { code: "DKK", name: "Danish krone" },
  { code: "PLN", name: "Polish zloty" },
  { code: "CHF", name: "Swiss franc" },
  { code: "CZK", name: "Czech koruna" },
  { code: "HUF", name: "Hungarian forint" },
  { code: "UAH", name: "Ukrainian hryvnia" },
  { code: "TRY", name: "Turkish lira" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "AUD", name: "Australian dollar" },
  { code: "NZD", name: "New Zealand dollar" },
  { code: "JPY", name: "Japanese yen" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "KRW", name: "South Korean won" },
  { code: "INR", name: "Indian rupee" },
  { code: "BRL", name: "Brazilian real" },
  { code: "MXN", name: "Mexican peso" },
  { code: "ZAR", name: "South African rand" },
];
