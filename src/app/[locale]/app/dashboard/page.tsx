import { getLocale, getTranslations } from "next-intl/server";
import { io } from "next/cache";
import { Suspense } from "react";
import { CalendarPlus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { addDaysToKey, startOfZonedDay, zonedDateKey } from "@/lib/time";
import { SetupStatusCard } from "@/modules/onboarding";
import { AppointmentList, listAppointments } from "@/modules/scheduling";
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
  await io(); // the current time is request data (cacheComponents)
  const { user, workspace } = ctx;
  const today = zonedDateKey(new Date(), workspace.timezone);
  const appointments = await listAppointments(ctx, {
    from: startOfZonedDay(today, workspace.timezone),
    to: startOfZonedDay(addDaysToKey(today, 1), workspace.timezone),
  });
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
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{t("dashboard.todayTitle")}</CardTitle>
          {ctx.canWrite ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/appointments/new?date=${today}`}>
                <CalendarPlus aria-hidden /> {t("scheduling.newAppointment")}
              </Link>
            </Button>
          ) : null}
        </div>
        <AppointmentList
          appointments={appointments}
          locale={locale}
          timeZone={workspace.timezone}
          emptyLabel={t("dashboard.todayEmpty")}
        />
      </Card>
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
