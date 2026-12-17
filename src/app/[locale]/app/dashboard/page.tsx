import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { SetupStatusCard } from "@/modules/onboarding";
import { requireWorkspace } from "@/modules/workspaces";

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
  const [ctx, t, params] = await Promise.all([requireWorkspace(locale), getTranslations(), searchParams]);
  const { user, workspace } = ctx;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-medium">
          {user.displayName ? t("dashboard.greeting", { name: user.displayName }) : t("dashboard.greetingFallback")}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">{t("dashboard.workspaceLine", { name: workspace.name })}</p>
      </div>
      {params.passwordUpdated ? <Alert tone="success">{t("auth.passwordUpdated")}</Alert> : null}
      {params.setup ? <Alert tone="success">{t("onboarding.availableDone")}</Alert> : null}
      <SetupStatusCard ctx={ctx} />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-96" />
    </div>
  );
}
