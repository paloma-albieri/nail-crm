"use client";

import { useTranslations } from "next-intl";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Select } from "@/components/ui/select";
import { updateAutomationRuleAction } from "../application/actions";
import { TIMING_KIND, type AutomationKey } from "../domain/rules";
import {
  ATTENDANCE_HOUR_OPTIONS,
  FOLLOWUP_HOUR_OPTIONS,
  REMINDER_HOUR_OPTIONS,
  automationRuleSchema,
  type AutomationRuleInput,
} from "../schemas";

/** One automation: on/off and timing (hours). Saving re-plans pending messages on the server. */
export function RuleForm({ defaults, canWrite }: { defaults: AutomationRuleInput; canWrite: boolean }) {
  const t = useTranslations("automations");
  const key = defaults.key as AutomationKey;
  const kind = TIMING_KIND[key];
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: automationRuleSchema,
    defaultValues: defaults,
    action: updateAutomationRuleAction,
  });
  const hoursError = form.formState.errors.hours?.message ?? form.formState.errors.hours?.root?.message;
  const hourLabel = (h: number) => (h >= 24 && h % 24 === 0 ? t("days", { n: h / 24 }) : t("hours", { n: h }));
  const options =
    kind === "offsets" ? REMINDER_HOUR_OPTIONS : kind === "offset" ? ATTENDANCE_HOUR_OPTIONS : FOLLOWUP_HOUR_OPTIONS;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={!canWrite} className="space-y-4">
        <CheckboxField
          id={`rule-${key}-enabled`}
          label={t("enabled")}
          description={t(`rules.${key}.when`)}
          {...form.register("enabled")}
        />
        {kind !== "none" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            {(kind === "offsets" ? [0, 1, 2] : [0]).map((i) => (
              <FormField
                key={i}
                id={`rule-${key}-h${i}`}
                label={kind === "offsets" ? t("reminderN", { n: i + 1 }) : t(`timingLabel.${kind}`)}
                errorKey={i === 0 ? hoursError : undefined}
              >
                {(aria) => (
                  <Select {...aria} {...form.register(`hours.${i}`)}>
                    {kind === "offsets" && i > 0 ? <option value="">{t("none")}</option> : null}
                    {options.map((h) => (
                      <option key={h} value={String(h)}>
                        {hourLabel(h)}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
            ))}
          </div>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
      </fieldset>
    </form>
  );
}
