import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthCard } from "@/components/layouts/auth-card";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { SignInForm } from "@/modules/auth";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("loginTitle") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations();
  return (
    <AuthCard
      title={t("auth.loginTitle")}
      subtitle={t("auth.loginSubtitle")}
      footer={
        <>
          {t("auth.noAccount")}{" "}
          <Link href="/register" className="text-primary underline">
            {t("nav.register")}
          </Link>
        </>
      }
    >
      <Suspense fallback={<Skeleton className="h-64" />}>
        <LoginFormWithParams searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function LoginFormWithParams({ searchParams }: { searchParams: SearchParams }) {
  const [params, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations()]);
  const next = typeof params.next === "string" ? params.next : undefined;
  return (
    <div className="space-y-4">
      {params.signedOut ? <Alert tone="success">{t("auth.logoutDone")}</Alert> : null}
      {params.error === "link" ? <Alert tone="destructive">{t("auth.linkInvalid")}</Alert> : null}
      <SignInForm locale={locale as AppLocale} next={next} />
    </div>
  );
}
