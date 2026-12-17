import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EmptyState } from "@/components/shared/state-panels";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/modules/auth";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("dashboard") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const [user, t, params] = await Promise.all([requireUser(locale), getTranslations(), searchParams]);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-medium">
          {user.displayName ? t("dashboard.greeting", { name: user.displayName }) : t("dashboard.greetingFallback")}
        </h1>
        {user.email ? (
          <p className="text-muted-foreground mt-1 text-sm">{t("dashboard.signedInAs", { email: user.email })}</p>
        ) : null}
      </div>
      {params.passwordUpdated ? <Alert tone="success">{t("auth.passwordUpdated")}</Alert> : null}
      <EmptyState title={t("dashboard.setupTitle")} description={t("dashboard.setupBody")} />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-40" />
    </div>
  );
}
