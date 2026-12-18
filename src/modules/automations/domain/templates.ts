import jaJP from "../../../../messages/ja-JP.json";
import ptBR from "../../../../messages/pt-BR.json";
import type { TemplateVariable } from "./render";
import type { AutomationKey } from "./rules";

/**
 * Automation texts (docs/AUTOMATION_ENGINE.md §6). Platform defaults live in messages/*.json (`automationDefaults`);
 * a workspace may override the text per key and locale. Variables are filled at send time with the client's locale
 * and the workspace timezone. Pure: no I/O. Server-side only (imports both message catalogues).
 */
export type AppLocale = "pt-BR" | "ja-JP";

const DEFAULTS: Record<AppLocale, Record<AutomationKey | "rescheduleHint", string>> = {
  "pt-BR": ptBR.automationDefaults,
  "ja-JP": jaJP.automationDefaults,
};

export function defaultTemplate(key: AutomationKey, locale: AppLocale): string {
  return DEFAULTS[locale][key];
}

export type RenderInput = {
  locale: AppLocale;
  timezone: string;
  clientName: string;
  businessName: string;
  startAt: Date;
  /** Service names as stored on the appointment (localized maps). */
  services: Array<Record<string, string> | string>;
};

function serviceName(name: Record<string, string> | string, locale: AppLocale): string {
  if (typeof name === "string") return name;
  return name[locale] ?? name[locale === "pt-BR" ? "ja-JP" : "pt-BR"] ?? Object.values(name)[0] ?? "";
}

export function templateValues(input: RenderInput): Record<TemplateVariable, string> {
  const { locale, timezone } = input;
  const date =
    locale === "ja-JP"
      ? new Intl.DateTimeFormat("ja-JP", {
          timeZone: timezone,
          month: "long",
          day: "numeric",
          weekday: "short",
        }).format(input.startAt)
      : new Intl.DateTimeFormat("pt-BR", {
          timeZone: timezone,
          weekday: "long",
          day: "2-digit",
          month: "2-digit",
        }).format(input.startAt);
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(input.startAt);
  const names = input.services.map((s) => serviceName(s, locale)).filter(Boolean);
  return {
    client_name: input.clientName.trim(),
    service_list: names.join(locale === "ja-JP" ? "、" : ", "),
    date,
    time,
    business_name: input.businessName,
    reschedule_hint: DEFAULTS[locale].rescheduleHint,
  };
}
