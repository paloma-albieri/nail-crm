import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AppointmentRulesForm,
  getBusinessSettings,
  requireWorkspace,
  updateAppointmentRulesAction,
} from "@/modules/workspaces";
import { SettingsFrame } from "../settings-page";

export async function generateMetadata() {
  const t = await getTranslations("settings.policies");
  return { title: t("title") };
}

export default function PoliciesSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, s] = await Promise.all([getTranslations(), getBusinessSettings(ctx)]);
  return (
    <SettingsFrame title={t("settings.policies.title")} description={t("settings.policies.description")}>
      <Card>
        <AppointmentRulesForm
          action={updateAppointmentRulesAction}
          submitLabel={t("workspace.save")}
          disabled={!ctx.canWrite}
          defaults={{
            minLeadMinutes: s.minLeadMinutes,
            maxLeadDays: s.maxLeadDays,
            slotGranularityMinutes: s.slotGranularityMinutes,
            pendingHoldMinutes: s.pendingHoldMinutes,
            autoConfirm: s.autoConfirm,
            cancellationNoticeHours: s.cancellationNoticeHours,
            rescheduleNoticeHours: s.rescheduleNoticeHours,
            expectedVersion: s.version,
          }}
        />
      </Card>
    </SettingsFrame>
  );
}
