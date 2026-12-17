/** Locale-aware display names from the runtime (no hard-coded country/currency/weekday strings). */
export function countryName(locale: string, code: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
}

export function currencyName(locale: string, code: string): string {
  const name = new Intl.DisplayNames([locale], { type: "currency" }).of(code) ?? code;
  return `${name} (${code})`;
}

export function languageName(locale: string, code: string): string {
  return new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;
}

export function timezoneLabel(locale: string, timeZone: string): string {
  const city = timeZone.split("/").pop()?.replaceAll("_", " ") ?? timeZone;
  const generic = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "longGeneric" })
    .formatToParts(new Date(Date.UTC(2026, 0, 1)))
    .find((p) => p.type === "timeZoneName")?.value;
  return generic ? `${city} — ${generic}` : city;
}

/** 2026-01-04 is a Sunday, so day 0..6 maps to Sunday..Saturday. */
export function weekdayName(locale: string, weekday: number, style: "long" | "short" = "long"): string {
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, 0, 4 + weekday)),
  );
}
