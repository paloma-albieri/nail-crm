/**
 * Money is stored as integer minor units (BR-020).
 * JPY has 0 decimals; BRL has 2 (cents).
 */
export const currencies = ["JPY", "BRL"] as const;
export type Currency = (typeof currencies)[number];

export type Money = { amountMinor: number; currency: Currency };

const MINOR_DIGITS: Record<Currency, number> = { JPY: 0, BRL: 2 };

export function minorUnitDigits(currency: Currency): number {
  return MINOR_DIGITS[currency];
}

export function assertValidMoney(money: Money): void {
  if (!Number.isSafeInteger(money.amountMinor)) {
    throw new RangeError("amountMinor must be a safe integer");
  }
  if (!currencies.includes(money.currency)) {
    throw new RangeError(`unsupported currency: ${String(money.currency)}`);
  }
}

/** Converts a major-unit decimal string (e.g. "79.90") to minor units without floating point errors. */
export function parseMajorToMinor(input: string, currency: Currency): number {
  const digits = minorUnitDigits(currency);
  const normalized = input.trim().replace(",", ".");
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`);
  if (!pattern.test(normalized)) throw new RangeError(`invalid amount for ${currency}: ${input}`);
  const [whole = "0", fraction = ""] = normalized.split(".");
  const minor = BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, "0") || "0");
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("amount too large");
  return Number(minor);
}

/** Formats money for display. The viewer locale controls separators; the currency controls decimals. */
export function formatMoney(money: Money, locale: string): string {
  assertValidMoney(money);
  const digits = minorUnitDigits(money.currency);
  const major = money.amountMinor / 10 ** digits;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: money.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(major);
}
