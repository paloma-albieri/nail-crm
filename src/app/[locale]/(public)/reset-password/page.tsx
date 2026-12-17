import { getLocale, getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/layouts/auth-card";
import type { AppLocale } from "@/i18n/routing";
import { ResetPasswordForm } from "@/modules/auth";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

/** Reached from the recovery e-mail after /auth/confirm established a session. */
export default async function ResetPasswordPage() {
  const [t, locale] = await Promise.all([getTranslations("auth"), getLocale()]);
  return (
    <AuthCard title={t("resetTitle")}>
      <ResetPasswordForm locale={locale as AppLocale} />
    </AuthCard>
  );
}
