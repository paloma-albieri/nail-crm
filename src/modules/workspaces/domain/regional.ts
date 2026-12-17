import type { AppLocale } from "@/i18n/routing";

export const COUNTRIES = ["JP", "BR"] as const;
export type CountryCode = (typeof COUNTRIES)[number];

export const CURRENCIES = ["JPY", "BRL"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

/**
 * Supported IANA timezones per country. Japan has a single zone; Brazil has several (no DST since 2019,
 * but the engine still converts through IANA rules so history and future changes stay correct).
 */
export const TIMEZONES_BY_COUNTRY: Record<CountryCode, readonly string[]> = {
  JP: ["Asia/Tokyo"],
  BR: [
    "America/Sao_Paulo",
    "America/Bahia",
    "America/Fortaleza",
    "America/Recife",
    "America/Maceio",
    "America/Belem",
    "America/Araguaina",
    "America/Santarem",
    "America/Manaus",
    "America/Cuiaba",
    "America/Campo_Grande",
    "America/Porto_Velho",
    "America/Boa_Vista",
    "America/Rio_Branco",
    "America/Eirunepe",
    "America/Noronha",
  ],
};

export const COUNTRY_DEFAULTS: Record<CountryCode, { currency: CurrencyCode; timezone: string; locale: AppLocale }> = {
  JP: { currency: "JPY", timezone: "Asia/Tokyo", locale: "ja-JP" },
  BR: { currency: "BRL", timezone: "America/Sao_Paulo", locale: "pt-BR" },
};

/**
 * First-guess regional settings for a new workspace, from the professional's UI language.
 * Only a starting point: country, language, currency and timezone stay independent (BR-010),
 * e.g. a Brazilian professional working in Japan uses pt-BR UI with JP / JPY / Asia/Tokyo.
 */
export function defaultRegionalSettings(uiLocale: string) {
  const country: CountryCode = uiLocale === "ja-JP" ? "JP" : "BR";
  return { countryCode: country, ...COUNTRY_DEFAULTS[country] };
}

export function isTimezoneForCountry(country: CountryCode, timezone: string): boolean {
  return TIMEZONES_BY_COUNTRY[country].includes(timezone);
}
