"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  GRANULARITY_OPTIONS,
  HOLD_OPTIONS,
  MIN_LEAD_OPTIONS,
  appointmentRulesSchema,
  type AppointmentRulesInput,
} from "../schemas";

/** Onboarding step 6 and Settings → Policies. */
export function AppointmentRulesForm(props: {
  action: FormAction;
  defaults: AppointmentRulesInput;
  submitLabel: string;
  disabled?: boolean;
  footer?: ReactNode;
}) {
  const t = useTranslations("workspace");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: appointmentRulesSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  const duration = (minutes: number) =>
    minutes === 0
      ? t("noMinimum")
      : minutes < 60
        ? t("minutes", { count: minutes })
        : t("hours", { count: minutes / 60 });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={props.disabled} className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="minLeadMinutes"
          label={t("minLead")}
          hint={t("minLeadHint")}
          errorKey={errors.minLeadMinutes?.message}
        >
          {(aria) => (
            <Select {...aria} {...form.register("minLeadMinutes", { valueAsNumber: true })}>
              {MIN_LEAD_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {duration(m)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField id="maxLeadDays" label={t("maxLead")} hint={t("maxLeadHint")} errorKey={errors.maxLeadDays?.message}>
          {(aria) => (
            <Input
              {...aria}
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              {...form.register("maxLeadDays", { valueAsNumber: true })}
            />
          )}
        </FormField>
        <FormField
          id="slotGranularityMinutes"
          label={t("granularity")}
          hint={t("granularityHint")}
          errorKey={errors.slotGranularityMinutes?.message}
        >
          {(aria) => (
            <Select {...aria} {...form.register("slotGranularityMinutes", { valueAsNumber: true })}>
              {GRANULARITY_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {t("minutes", { count: m })}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          id="pendingHoldMinutes"
          label={t("hold")}
          hint={t("holdHint")}
          errorKey={errors.pendingHoldMinutes?.message}
        >
          {(aria) => (
            <Select {...aria} {...form.register("pendingHoldMinutes", { valueAsNumber: true })}>
              {HOLD_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {duration(m)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          id="cancellationNoticeHours"
          label={t("cancellationNotice")}
          hint={t("noticeHint")}
          errorKey={errors.cancellationNoticeHours?.message}
        >
          {(aria) => (
            <Input
              {...aria}
              type="number"
              inputMode="numeric"
              min={0}
              max={168}
              {...form.register("cancellationNoticeHours", { valueAsNumber: true })}
            />
          )}
        </FormField>
        <FormField
          id="rescheduleNoticeHours"
          label={t("rescheduleNotice")}
          hint={t("noticeHint")}
          errorKey={errors.rescheduleNoticeHours?.message}
        >
          {(aria) => (
            <Input
              {...aria}
              type="number"
              inputMode="numeric"
              min={0}
              max={168}
              {...form.register("rescheduleNoticeHours", { valueAsNumber: true })}
            />
          )}
        </FormField>
        <div className="sm:col-span-2">
          <CheckboxField
            id="autoConfirm"
            label={t("autoConfirm")}
            description={t("autoConfirmHint")}
            {...form.register("autoConfirm")}
          />
        </div>
      </fieldset>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        {props.footer ?? <span />}
        <Button type="submit" disabled={pending || props.disabled}>
          {pending ? t("saving") : props.submitLabel}
        </Button>
      </div>
    </form>
  );
}
