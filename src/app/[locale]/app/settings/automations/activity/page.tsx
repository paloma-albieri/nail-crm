import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ActivityList, listAutomationActivity, listUpcomingJobs } from "@/modules/automations";
import { requireWorkspace } from "@/modules/workspaces";
import { SettingsFrame } from "../../settings-page";

export async function generateMetadata() {
  const t = await getTranslations("automations.activity");
  return { title: t("title") };
}

export default function AutomationActivityPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, upcoming, activity] = await Promise.all([
    getTranslations(),
    listUpcomingJobs(ctx),
    listAutomationActivity(ctx),
  ]);
  return (
    <SettingsFrame title={t("automations.activity.title")} description={t("automations.activity.description")}>
      <Card>
        <ActivityList upcoming={upcoming} activity={activity} timeZone={ctx.workspace.timezone} />
      </Card>
    </SettingsFrame>
  );
}
