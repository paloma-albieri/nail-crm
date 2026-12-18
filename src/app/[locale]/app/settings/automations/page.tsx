import { io } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { AUTOMATION_PURPOSE, countSetupWarnings, listAutomationRules, RuleForm, toHours } from "@/modules/automations";
import { requireWorkspace } from "@/modules/workspaces";
import { SettingsFrame } from "../settings-page";

export async function generateMetadata() {
  const t = await getTranslations("settings.automations");
  return { title: t("title") };
}

export default function AutomationsSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[48rem] max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  await io(); // the warning window depends on the current time (request data with cacheComponents)
  const [t, rules, warnings] = await Promise.all([
    getTranslations(),
    listAutomationRules(ctx),
    countSetupWarnings(ctx, 7),
  ]);
  return (
    <SettingsFrame title={t("settings.automations.title")} description={t("settings.automations.description")}>
      <p className="text-sm">{t("automations.intro")}</p>
      {warnings > 0 ? (
        <Alert tone="warning">
          {t("automations.setupWarning", { n: warnings })}{" "}
          <Link href="/app/settings/automations/activity" className="text-primary underline">
            {t("automations.seeActivity")}
          </Link>
        </Alert>
      ) : null}
      <Link
        href="/app/settings/automations/activity"
        className="text-primary inline-flex min-h-11 items-center text-sm"
      >
        {t("automations.activityLink")}
      </Link>
      {rules.map((rule) => (
        <Card key={rule.key} className="space-y-3" role="region" aria-labelledby={`rule-${rule.key}-title`}>
          <div className="space-y-1">
            <CardTitle id={`rule-${rule.key}-title`}>{t(`automations.rules.${rule.key}.title`)}</CardTitle>
            <p className="text-muted-foreground text-sm">{t(`automations.rules.${rule.key}.description`)}</p>
            {AUTOMATION_PURPOSE[rule.key] === "marketing" ? (
              <p className="text-muted-foreground text-xs">{t("automations.marketingNote")}</p>
            ) : null}
          </div>
          <RuleForm
            canWrite={ctx.canWrite}
            defaults={{
              key: rule.key,
              enabled: rule.enabled,
              hours: toHours(rule.key, rule.timing),
              expectedVersion: rule.version,
            }}
          />
          <Link
            href={`/app/settings/automations/${rule.key}`}
            className="text-primary inline-flex min-h-11 items-center text-sm"
          >
            {t("automations.editMessage")}
          </Link>
        </Card>
      ))}
    </SettingsFrame>
  );
}
