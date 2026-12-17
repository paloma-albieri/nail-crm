"use client";

import { useLocale, useTranslations } from "next-intl";
import { Suspense, useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { locales, type AppLocale } from "@/i18n/routing";

const LABELS: Record<AppLocale, string> = { "pt-BR": "Português", "ja-JP": "日本語" };

/** The pathname is request data on dynamic routes, so the interactive switcher streams in under Suspense. */
export function LanguageSwitcher() {
  return (
    <Suspense fallback={<SwitcherSelect disabled />}>
      <InteractiveSwitcher />
    </Suspense>
  );
}

function InteractiveSwitcher() {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <SwitcherSelect
      disabled={pending}
      onChange={(next) => startTransition(() => router.replace(pathname, { locale: next }))}
    />
  );
}

function SwitcherSelect({ disabled, onChange }: { disabled: boolean; onChange?: (locale: AppLocale) => void }) {
  const t = useTranslations("common");
  const locale = useLocale();
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only">{t("language")}</span>
      <select
        className="border-input bg-surface min-h-9 rounded-md border px-2 text-sm"
        value={locale}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value as AppLocale)}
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
