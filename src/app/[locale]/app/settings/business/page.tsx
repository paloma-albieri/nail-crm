import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BusinessProfileForm,
  RegionalSettingsForm,
  getBusinessSettings,
  requireWorkspace,
  updateBusinessProfileAction,
  updateRegionalSettingsAction,
} from "@/modules/workspaces";
import { SettingsFrame } from "../settings-page";

export async function generateMetadata() {
  const t = await getTranslations("settings.business");
  return { title: t("title") };
}

export default function BusinessSettingsPage() {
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
  const w = ctx.workspace;
  return (
    <SettingsFrame title={t("settings.business.title")} description={t("settings.business.description")}>
      <Card>
        <CardTitle>{t("settings.business.profileTitle")}</CardTitle>
        <div className="mt-4">
          <BusinessProfileForm
            action={updateBusinessProfileAction}
            disabled={!ctx.canWrite}
            defaults={{
              name: w.name,
              description: s.description ?? "",
              address: {
                line1: s.address.line1 ?? "",
                line2: s.address.line2 ?? "",
                city: s.address.city ?? "",
                region: s.address.region ?? "",
                postalCode: s.address.postalCode ?? "",
              },
              expectedVersion: s.version,
            }}
          />
        </div>
      </Card>
      <Card>
        <CardTitle>{t("settings.business.regionalTitle")}</CardTitle>
        <CardDescription>{t("settings.business.regionalDescription")}</CardDescription>
        <div className="mt-4">
          <RegionalSettingsForm
            action={updateRegionalSettingsAction}
            submitLabel={t("workspace.save")}
            disabled={!ctx.canWrite}
            defaults={{ countryCode: w.countryCode, locale: w.locale, currency: w.currency, timezone: w.timezone }}
          />
        </div>
      </Card>
    </SettingsFrame>
  );
}
