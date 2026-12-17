import { minorUnitDigits, type Currency } from "@/lib/money";
import type { Addon, Service } from "../application/queries";
import type { AddonInput, ServiceInput } from "../schemas";

/** Minor units → editable major-unit string ("12000" for JPY, "79,90"/"79.90" for BRL). */
export function minorToInput(minor: number | null, currency: Currency, locale: string): string {
  if (minor === null) return "";
  const digits = minorUnitDigits(currency);
  if (digits === 0) return String(minor);
  const whole = Math.floor(minor / 10 ** digits);
  const fraction = String(minor % 10 ** digits).padStart(digits, "0");
  return `${whole}${locale === "pt-BR" ? "," : "."}${fraction}`;
}

export function serviceDefaults(s: Service | null, locale: string, currency: Currency): ServiceInput {
  return {
    namePt: s?.name["pt-BR"] ?? "",
    nameJa: s?.name["ja-JP"] ?? "",
    descriptionPt: s?.description["pt-BR"] ?? "",
    descriptionJa: s?.description["ja-JP"] ?? "",
    price: minorToInput(s?.priceMinor ?? null, currency, locale),
    requiresManualQuote: s?.requiresManualQuote ?? false,
    durationMinutes: s?.durationMinutes ?? 60,
    bufferMinutes: s?.bufferMinutes ?? 0,
    maintenanceIntervalDays: s?.maintenanceIntervalDays ?? "",
    isActive: s?.isActive ?? true,
    addonIds: s?.addonIds ?? [],
    ...(s ? { expectedVersion: s.version } : {}),
  };
}

export function addonDefaults(a: Addon | null, locale: string, currency: Currency): AddonInput {
  return {
    namePt: a?.name["pt-BR"] ?? "",
    nameJa: a?.name["ja-JP"] ?? "",
    price: minorToInput(a?.priceMinor ?? null, currency, locale),
    durationMinutes: a?.durationMinutes ?? 0,
    isActive: a?.isActive ?? true,
    ...(a ? { expectedVersion: a.version } : {}),
  };
}
