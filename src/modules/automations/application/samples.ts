import "server-only";
import type { TemplateVariable } from "../domain/render";
import { templateValues, type AppLocale } from "../domain/templates";

/** Example values for the editor preview (fictional client; real business name and timezone). */
export function sampleValues(input: {
  locale: AppLocale;
  businessName: string;
  timezone: string;
  now: Date;
}): Record<TemplateVariable, string> {
  const start = new Date(input.now.getTime() + 3 * 24 * 3600 * 1000);
  start.setUTCMinutes(0, 0, 0);
  return templateValues({
    locale: input.locale,
    timezone: input.timezone,
    clientName: input.locale === "ja-JP" ? "山田 花子" : "Ana",
    businessName: input.businessName,
    startAt: start,
    services: [{ "pt-BR": "Alongamento em gel", "ja-JP": "ジェルネイル" }],
  });
}
