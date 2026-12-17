"use client";

import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useFieldArray, type Control, type UseFormRegister, type FieldErrors } from "react-hook-form";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_INTERVALS_PER_DAY, type DaySchedule } from "../domain/working-hours";
import { workingHoursSubmitSchema, type WorkingHoursInput } from "../schemas";
import { weekdayName } from "./intl-labels";

/** Onboarding step 5 and Settings → Availability: weekly hours in the workspace timezone. */
export function WorkingHoursForm(props: {
  action: FormAction;
  days: DaySchedule[];
  timezoneLabel: string;
  submitLabel: string;
  disabled?: boolean;
  footer?: ReactNode;
}) {
  const t = useTranslations("workspace");
  const tv = useTranslations("validation");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: workingHoursSubmitSchema,
    defaultValues: { days: props.days },
    action: props.action,
  });
  const daysError = form.formState.errors.days?.message ?? form.formState.errors.days?.root?.message;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <p className="text-muted-foreground text-sm">{t("hoursTimezone", { timezone: props.timezoneLabel })}</p>
      {daysError ? (
        <p role="alert" className="text-destructive text-sm">
          {tv.has(daysError) ? tv(daysError) : tv("required")}
        </p>
      ) : null}
      <fieldset disabled={props.disabled} className="divide-border border-border divide-y rounded-lg border">
        <legend className="sr-only">{t("workingHours")}</legend>
        {props.days.map((day, index) => (
          <DayRow
            key={day.weekday}
            index={index}
            weekday={day.weekday}
            control={form.control}
            register={form.register}
            errors={form.formState.errors}
            enabled={Boolean(form.watch(`days.${index}.enabled`))}
          />
        ))}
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

function DayRow(props: {
  index: number;
  weekday: number;
  control: Control<WorkingHoursInput>;
  register: UseFormRegister<WorkingHoursInput>;
  errors: FieldErrors<WorkingHoursInput>;
  enabled: boolean;
}) {
  const t = useTranslations("workspace");
  const tv = useTranslations("validation");
  const locale = useLocale();
  const name = weekdayName(locale, props.weekday);
  const { fields, append, remove } = useFieldArray({ control: props.control, name: `days.${props.index}.intervals` });
  const dayErrors = props.errors.days?.[props.index]?.intervals;
  const toggleId = `day-${props.weekday}-enabled`;

  return (
    <div className="space-y-3 p-4 sm:flex sm:items-start sm:gap-4 sm:space-y-0">
      <div className="flex min-h-11 items-center gap-3 sm:w-40">
        <input
          id={toggleId}
          type="checkbox"
          className="accent-primary size-5"
          {...props.register(`days.${props.index}.enabled`)}
        />
        <label htmlFor={toggleId} className="text-sm font-medium">
          {name}
        </label>
      </div>
      {props.enabled ? (
        <div className="flex-1 space-y-2">
          {fields.map((field, i) => {
            const err = dayErrors?.[i];
            const message = err?.start?.message ?? err?.end?.message;
            const errorId = message ? `day-${props.weekday}-${i}-error` : undefined;
            return (
              <div key={field.id} className="space-y-1">
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    step={300}
                    aria-label={t("intervalStart", { day: name, n: i + 1 })}
                    aria-invalid={Boolean(err?.start)}
                    aria-describedby={errorId}
                    className="min-w-0 flex-1 sm:max-w-40"
                    {...props.register(`days.${props.index}.intervals.${i}.start`)}
                  />
                  <span aria-hidden>–</span>
                  <Input
                    type="time"
                    step={300}
                    aria-label={t("intervalEnd", { day: name, n: i + 1 })}
                    aria-invalid={Boolean(err?.end)}
                    aria-describedby={errorId}
                    className="min-w-0 flex-1 sm:max-w-40"
                    {...props.register(`days.${props.index}.intervals.${i}.end`)}
                  />
                  {fields.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("removeInterval", { day: name, n: i + 1 })}
                      onClick={() => remove(i)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
                {message ? (
                  <p id={errorId} className="text-destructive text-sm">
                    {tv.has(message) ? tv(message) : tv("required")}
                  </p>
                ) : null}
              </div>
            );
          })}
          {fields.length < MAX_INTERVALS_PER_DAY ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => append({ start: "14:00", end: "18:00" })}
              aria-label={t("addIntervalFor", { day: name })}
            >
              <Plus aria-hidden /> {t("addInterval")}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-muted-foreground flex min-h-11 items-center text-sm">{t("closed")}</p>
      )}
    </div>
  );
}
