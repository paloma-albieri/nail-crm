import { getLocale, getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/layouts/auth-card";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { SignUpForm } from "@/modules/auth";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("registerTitle") };
}

export default async function RegisterPage() {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  return (
    <AuthCard
      title={t("auth.registerTitle")}
      subtitle={t("auth.registerSubtitle")}
      footer={
        <>
          {t("auth.haveAccount")}{" "}
          <Link href="/login" className="text-primary underline">
            {t("nav.login")}
          </Link>
        </>
      }
    >
      <SignUpForm locale={locale as AppLocale} />
    </AuthCard>
  );
}
