import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  activateAiSettingsVersionAction,
  AiSettingsForm,
  getAiSettings,
  publishAiSettingsAction,
  type AiSettingsInput,
  type AiSettingsVersion,
} from "@/modules/ai";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("assistant.sections.settings");
  return { title: t("title") };
}

function toInput(v: AiSettingsVersion | null): AiSettingsInput {
  const text = (value: unknown, key: "pt-BR" | "ja-JP") => ((value ?? {}) as Record<string, string>)[key] ?? "";
  const rules = (v?.handoff_rules ?? {}) as Record<string, boolean>;
  return {
    assistantName: v?.assistant_name ?? "Assistente",
    tonePreset: (v?.tone_preset ?? "friendly") as AiSettingsInput["tonePreset"],
    formalityLevel: (v?.formality_level ?? "polite") as AiSettingsInput["formalityLevel"],
    emojiFrequency: (v?.emoji_frequency ?? "low") as AiSettingsInput["emojiFrequency"],
    responseLength: (v?.response_length ?? "short") as AiSettingsInput["responseLength"],
    greetingPt: text(v?.greeting_message, "pt-BR"),
    greetingJa: text(v?.greeting_message, "ja-JP"),
    descriptionPt: text(v?.business_description, "pt-BR"),
    descriptionJa: text(v?.business_description, "ja-JP"),
    autonomyMode: v?.autonomy_mode ?? "draft_only",
    permissions: (v?.permissions ?? {}) as AiSettingsInput["permissions"],
    handoffRules: { client_asks_human: rules.client_asks_human !== false, complaint: rules.complaint !== false },
  };
}

export default function AiSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[48rem] max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, settings] = await Promise.all([getTranslations(), getAiSettings(ctx)]);
  const editing = settings.draft ?? settings.active;
  return (
    <PageFrame
      title={t("assistant.sections.settings.title")}
      description={t("assistant.sections.settings.description")}
      back={{ href: "/app/assistant", label: t("nav.assistant") }}
    >
      <Card className="space-y-3">
        <p className="text-sm">
          {settings.draft
            ? t("assistant.settings.editingDraft", { n: settings.draft.version_number })
            : settings.active
              ? t("assistant.settings.editingActive", { n: settings.active.version_number })
              : t("assistant.settings.firstSetup")}
        </p>
        {settings.draft && ctx.canWrite ? (
          <ConfirmActionButton
            variant="primary"
            label={t("assistant.settings.publish")}
            title={t("assistant.settings.publishTitle")}
            description={t("assistant.settings.publishBody")}
            confirmLabel={t("assistant.settings.publish")}
            action={publishAiSettingsAction}
          />
        ) : null}
      </Card>
      <Card>
        <AiSettingsForm key={editing?.id ?? "new"} defaults={toInput(editing)} canWrite={ctx.canWrite} />
      </Card>
      {settings.versions.length > 0 ? (
        <Card className="space-y-3">
          <CardTitle>{t("assistant.settings.versionsTitle")}</CardTitle>
          <ul className="divide-border divide-y text-sm">
            {settings.versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="font-medium">{t("assistant.settings.versionLabel", { n: v.version_number })}</span>
                <span className="text-muted-foreground">{t(`assistant.settings.modes.${v.autonomy_mode}`)}</span>
                {settings.active?.id === v.id ? (
                  <span className="text-success ml-auto">{t("assistant.settings.activeNow")}</span>
                ) : ctx.canWrite ? (
                  <span className="ml-auto">
                    <ConfirmActionButton
                      label={t("assistant.settings.activate")}
                      title={t("assistant.settings.activateTitle", { n: v.version_number })}
                      description={t("assistant.settings.activateBody")}
                      confirmLabel={t("assistant.settings.activate")}
                      action={activateAiSettingsVersionAction.bind(null, v.id)}
                    />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </PageFrame>
  );
}
