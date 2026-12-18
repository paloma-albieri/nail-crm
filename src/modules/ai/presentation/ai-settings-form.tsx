"use client";

import { useTranslations } from "next-intl";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveAiSettingsAction } from "../application/actions";
import { AI_ACTIONS, AUTONOMY_MODES, MODE_CEILING, MODE_DEFAULTS, PERMISSIONS } from "../domain/permissions";
import { aiSettingsSchema, type AiSettingsInput } from "../schemas";

const RANK = { denied: 0, requires_approval: 1, allowed: 2 } as const;

/** Edits the draft version. Publishing is a separate, confirmed step (immutable versions, rollback by pointer). */
export function AiSettingsForm({ defaults, canWrite }: { defaults: AiSettingsInput; canWrite: boolean }) {
  const t = useTranslations("assistant.settings");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: aiSettingsSchema,
    defaultValues: defaults,
    action: saveAiSettingsAction,
  });
  const errors = form.formState.errors;
  const mode = form.watch("autonomyMode");
  const permissions = form.watch("permissions") ?? {};

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={!canWrite} className="space-y-6">
        <section className="space-y-4">
          <h2 className="font-medium">{t("modeTitle")}</h2>
          <FormField
            id="ai-mode"
            label={t("mode")}
            hint={t(`modeHints.${mode}`)}
            errorKey={errors.autonomyMode?.message}
          >
            {(aria) => (
              <Select {...aria} {...form.register("autonomyMode")}>
                {AUTONOMY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(`modes.${m}`)}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </section>

        <section className="space-y-4">
          <h2 className="font-medium">{t("personalityTitle")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="ai-name" label={t("assistantName")} errorKey={errors.assistantName?.message}>
              {(aria) => <Input {...aria} autoComplete="off" {...form.register("assistantName")} />}
            </FormField>
            <FormField id="ai-tone" label={t("tone")}>
              {(aria) => (
                <Select {...aria} {...form.register("tonePreset")}>
                  {(["friendly", "elegant", "professional", "casual"] as const).map((v) => (
                    <option key={v} value={v}>
                      {t(`tones.${v}`)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField id="ai-formality" label={t("formality")} hint={t("formalityHint")}>
              {(aria) => (
                <Select {...aria} {...form.register("formalityLevel")}>
                  {(["casual", "polite", "formal"] as const).map((v) => (
                    <option key={v} value={v}>
                      {t(`formalities.${v}`)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField id="ai-emoji" label={t("emoji")}>
              {(aria) => (
                <Select {...aria} {...form.register("emojiFrequency")}>
                  {(["none", "low", "medium"] as const).map((v) => (
                    <option key={v} value={v}>
                      {t(`emojis.${v}`)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField id="ai-length" label={t("length")}>
              {(aria) => (
                <Select {...aria} {...form.register("responseLength")}>
                  {(["short", "medium"] as const).map((v) => (
                    <option key={v} value={v}>
                      {t(`lengths.${v}`)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="ai-greeting-pt" label={t("greetingPt")} errorKey={errors.greetingPt?.message}>
              {(aria) => <Textarea {...aria} rows={2} {...form.register("greetingPt")} />}
            </FormField>
            <FormField id="ai-greeting-ja" label={t("greetingJa")} errorKey={errors.greetingJa?.message}>
              {(aria) => <Textarea {...aria} rows={2} lang="ja" {...form.register("greetingJa")} />}
            </FormField>
            <FormField
              id="ai-desc-pt"
              label={t("descriptionPt")}
              hint={t("descriptionHint")}
              errorKey={errors.descriptionPt?.message}
            >
              {(aria) => <Textarea {...aria} rows={3} {...form.register("descriptionPt")} />}
            </FormField>
            <FormField id="ai-desc-ja" label={t("descriptionJa")} errorKey={errors.descriptionJa?.message}>
              {(aria) => <Textarea {...aria} rows={3} lang="ja" {...form.register("descriptionJa")} />}
            </FormField>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-medium">{t("permissionsTitle")}</h2>
          <p className="text-muted-foreground text-sm">{t("permissionsHint")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {AI_ACTIONS.map((a) => {
              const ceiling = MODE_CEILING[mode][a];
              const current = permissions[a] ?? MODE_DEFAULTS[mode][a];
              return (
                <FormField key={a} id={`ai-perm-${a}`} label={t(`actions.${a}`)}>
                  {(aria) => (
                    <Select
                      {...aria}
                      value={RANK[current] > RANK[ceiling] ? ceiling : current}
                      onChange={(e) =>
                        form.setValue(
                          "permissions",
                          { ...permissions, [a]: e.target.value as typeof current },
                          {
                            shouldDirty: true,
                          },
                        )
                      }
                    >
                      {PERMISSIONS.filter((p) => RANK[p] <= RANK[ceiling]).map((p) => (
                        <option key={p} value={p}>
                          {t(`permissions.${p}`)}
                        </option>
                      ))}
                    </Select>
                  )}
                </FormField>
              );
            })}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="font-medium">{t("handoffTitle")}</h2>
          <CheckboxField
            id="ai-handoff-human"
            label={t("handoff.client_asks_human")}
            {...form.register("handoffRules.client_asks_human")}
          />
          <CheckboxField
            id="ai-handoff-complaint"
            label={t("handoff.complaint")}
            {...form.register("handoffRules.complaint")}
          />
          <CheckboxField
            id="ai-handoff-health"
            label={t("handoff.health_topic")}
            description={t("handoff.healthFixed")}
            checked
            disabled
            readOnly
          />
        </section>
      </fieldset>
      {canWrite ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? t("saving") : t("saveDraft")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
