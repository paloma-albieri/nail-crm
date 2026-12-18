"use client";

import { useTranslations } from "next-intl";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { resetMessageTemplateAction, saveMessageTemplateAction } from "../application/actions";
import { renderTemplate, TEMPLATE_VARIABLES, type TemplateVariable } from "../domain/render";
import type { AutomationKey } from "../domain/rules";
import { messageTemplateSchema } from "../schemas";

/** Edits one automation text for one locale, with a live preview filled with example values. */
export function TemplateEditor(props: {
  automationKey: AutomationKey;
  locale: "pt-BR" | "ja-JP";
  body: string;
  isDefault: boolean;
  sample: Record<TemplateVariable, string>;
  providerStatus: "not_submitted" | "pending" | "approved" | "rejected";
  canWrite: boolean;
}) {
  const t = useTranslations("automations.editor");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: messageTemplateSchema,
    defaultValues: { key: props.automationKey, locale: props.locale, body: props.body },
    action: saveMessageTemplateAction,
  });
  const body = form.watch("body") ?? "";
  const id = `tpl-${props.locale}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-medium">{t(`locale.${props.locale}`)}</h2>
        <Badge tone={props.isDefault ? "neutral" : "primary"}>{props.isDefault ? t("default") : t("custom")}</Badge>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-3">
        <FormStatus error={formError} saved={saved} />
        <fieldset disabled={!props.canWrite} className="space-y-3">
          <FormField id={id} label={t("text")} hint={t("variablesHint")} errorKey={form.formState.errors.body?.message}>
            {(aria) => (
              <Textarea
                {...aria}
                rows={6}
                {...(props.locale === "ja-JP" ? { lang: "ja" } : {})}
                {...form.register("body")}
              />
            )}
          </FormField>
          <ul className="flex flex-wrap gap-1.5" aria-label={t("variables")}>
            {TEMPLATE_VARIABLES.map((v) => (
              <li key={v}>
                <code className="bg-muted rounded px-1.5 py-0.5 text-xs">{`{${v}}`}</code>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? t("saving") : t("save")}
            </Button>
          </div>
        </fieldset>
      </form>
      {!props.isDefault && props.canWrite ? (
        <ConfirmActionButton
          label={t("reset")}
          title={t("resetTitle")}
          description={t("resetBody")}
          confirmLabel={t("reset")}
          action={() => resetMessageTemplateAction(props.automationKey, props.locale)}
        />
      ) : null}
      <section aria-labelledby={`${id}-preview`} className="space-y-1">
        <h3 id={`${id}-preview`} className="text-muted-foreground text-xs font-medium">
          {t("preview")}
        </h3>
        <p
          className="bg-secondary rounded-lg px-3 py-2 text-sm whitespace-pre-wrap"
          {...(props.locale === "ja-JP" ? { lang: "ja" } : {})}
        >
          {renderTemplate(body, props.sample)}
        </p>
      </section>
      <p className="text-muted-foreground text-xs">
        {t("whatsappStatus", { status: t(`providerStatus.${props.providerStatus}`) })}
      </p>
    </div>
  );
}
