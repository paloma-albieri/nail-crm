import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  WorkingHoursForm,
  defaultWeek,
  fromAvailabilityRules,
  getAvailabilityRules,
  requireWorkspace,
  saveWorkingHoursAction,
  timezoneLabel,
} from "@/modules/workspaces";
import { SettingsFrame } from "../settings-page";

export async function generateMetadata() {
  const t = await getTranslations("settings.availability");
  return { title: t("title") };
}

export default function AvailabilitySettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, rules] = await Promise.all([getTranslations(), getAvailabilityRules(ctx)]);
  return (
    <SettingsFrame title={t("settings.availability.title")} description={t("settings.availability.description")}>
      <Card>
        <WorkingHoursForm
          action={saveWorkingHoursAction}
          submitLabel={t("workspace.save")}
          disabled={!ctx.canWrite}
          days={rules.length ? fromAvailabilityRules(rules) : defaultWeek()}
          timezoneLabel={timezoneLabel(locale, ctx.workspace.timezone)}
        />
      </Card>
    </SettingsFrame>
  );
}
