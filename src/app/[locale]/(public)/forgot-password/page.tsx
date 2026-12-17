import { getLocale, getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/layouts/auth-card";
import type { AppLocale } from "@/i18n/routing";
import { ForgotPasswordForm } from "@/modules/auth";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage() {
  const [t, locale] = await Promise.all([getTranslations("auth"), getLocale()]);
  return (
    <AuthCard title={t("forgotTitle")} subtitle={t("forgotSubtitle")}>
      <ForgotPasswordForm locale={locale as AppLocale} />
    </AuthCard>
  );
}
