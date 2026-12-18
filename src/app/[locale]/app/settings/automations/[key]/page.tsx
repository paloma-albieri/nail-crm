import { io } from "next/cache";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AUTOMATION_KEYS, getTemplates, sampleValues, TemplateEditor, type AutomationKey } from "@/modules/automations";
import { requireWorkspace } from "@/modules/workspaces";
import { SettingsFrame } from "../../settings-page";

type Params = Promise<{ key: string }>;

export async function generateMetadata() {
  const t = await getTranslations("automations.editor");
  return { title: t("title") };
}

export default function AutomationMessagePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[48rem] max-w-3xl" />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Params }) {
  const { key } = await params;
  if (!(AUTOMATION_KEYS as readonly string[]).includes(key)) notFound();
  const automationKey = key as AutomationKey;
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  await io();
  const now = new Date();
  const [t, templates] = await Promise.all([getTranslations(), getTemplates(ctx, automationKey)]);
  return (
    <SettingsFrame
      title={t(`automations.rules.${automationKey}.title`)}
      description={t("automations.editor.description")}
    >
      {templates.map((tpl) => (
        <Card key={tpl.locale}>
          <TemplateEditor
            key={`${tpl.locale}-${tpl.isDefault}-${tpl.body.length}`}
            automationKey={automationKey}
            locale={tpl.locale}
            body={tpl.body}
            isDefault={tpl.isDefault}
            providerStatus={tpl.providerStatus}
            canWrite={ctx.canWrite}
            sample={sampleValues({
              locale: tpl.locale,
              businessName: ctx.workspace.name,
              timezone: ctx.workspace.timezone,
              now,
            })}
          />
        </Card>
      ))}
    </SettingsFrame>
  );
}
