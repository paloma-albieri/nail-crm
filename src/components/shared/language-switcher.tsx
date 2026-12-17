"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { locales, type AppLocale } from "@/i18n/routing";

const LABELS: Record<AppLocale, string> = { "pt-BR": "Português", "ja-JP": "日本語" };

export function LanguageSwitcher() {
  const t = useTranslations("common");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only">{t("language")}</span>
      <select
        className="border-input bg-surface min-h-9 rounded-md border px-2 text-sm"
        value={locale}
        disabled={pending}
        onChange={(e) => startTransition(() => router.replace(pathname, { locale: e.target.value as AppLocale }))}
      >
        {locales.map((l) => (
          <option key={l} value={l} lang={l}>
            {LABELS[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
