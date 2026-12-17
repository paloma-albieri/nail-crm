"use client";

import { useTranslations } from "next-intl";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { createCalendarBlockAction } from "../application/actions";
import { BLOCK_KINDS, blockSchema } from "../schemas";

/** Times are wall-clock times in the workspace timezone. */
export function BlockForm(props: { today: string; timeZoneLabel: string; disabled?: boolean }) {
  const t = useTranslations("scheduling");
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: blockSchema,
    defaultValues: {
      kind: "break",
      startDate: props.today,
      startTime: "12:00",
      endDate: props.today,
      endTime: "13:00",
      reason: "",
    },
    action: createCalendarBlockAction,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} />
      <fieldset disabled={props.disabled} className="grid gap-4 sm:grid-cols-2">
        <FormField id="kind" label={t("blockKind")} errorKey={errors.kind?.message}>
          {(aria) => (
            <Select {...aria} {...form.register("kind")}>
              {BLOCK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`blockKinds.${k}`)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField id="reason" label={t("blockReason")} hint={t("blockReasonHint")} errorKey={errors.reason?.message}>
          {(aria) => <Input {...aria} {...form.register("reason")} />}
        </FormField>
        <FormField id="startDate" label={t("blockStartDate")} errorKey={errors.startDate?.message}>
          {(aria) => <Input {...aria} type="date" min={props.today} {...form.register("startDate")} />}
        </FormField>
        <FormField
          id="startTime"
          label={t("blockStartTime")}
          hint={props.timeZoneLabel}
          errorKey={errors.startTime?.message}
        >
          {(aria) => <Input {...aria} type="time" step={300} {...form.register("startTime")} />}
        </FormField>
        <FormField id="endDate" label={t("blockEndDate")} errorKey={errors.endDate?.message}>
          {(aria) => <Input {...aria} type="date" min={props.today} {...form.register("endDate")} />}
        </FormField>
        <FormField id="endTime" label={t("blockEndTime")} errorKey={errors.endTime?.message}>
          {(aria) => <Input {...aria} type="time" step={300} {...form.register("endTime")} />}
        </FormField>
      </fieldset>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending || props.disabled}>
          {pending ? t("saving") : t("createBlock")}
        </Button>
      </div>
    </form>
  );
}
