"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Input } from "@/components/ui/input";
import { addonSchema, type AddonInput } from "../schemas";

export function AddonForm(props: {
  action: FormAction;
  defaults: AddonInput;
  currency: "JPY" | "BRL";
  submitLabel: string;
  disabled?: boolean;
  footer?: ReactNode;
}) {
  const t = useTranslations("services");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: addonSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={props.disabled} className="grid gap-4 sm:grid-cols-2">
        <FormField id="namePt" label={t("namePt")} hint={t("nameHint")} errorKey={errors.namePt?.message}>
          {(aria) => <Input {...aria} autoComplete="off" {...form.register("namePt")} />}
        </FormField>
        <FormField id="nameJa" label={t("nameJa")} errorKey={errors.nameJa?.message}>
          {(aria) => <Input {...aria} lang="ja" autoComplete="off" {...form.register("nameJa")} />}
        </FormField>
        <FormField
          id="price"
          label={t("price", { currency: props.currency })}
          hint={props.currency === "JPY" ? t("priceHintJpy") : t("priceHintBrl")}
          errorKey={errors.price?.message}
        >
          {(aria) => <Input {...aria} inputMode="decimal" {...form.register("price")} />}
        </FormField>
        <FormField
          id="durationMinutes"
          label={t("addonDuration")}
          hint={t("addonDurationHint")}
          errorKey={errors.durationMinutes?.message}
        >
          {(aria) => (
            <Input
              {...aria}
              type="number"
              inputMode="numeric"
              min={0}
              max={240}
              step={5}
              {...form.register("durationMinutes", { valueAsNumber: true })}
            />
          )}
        </FormField>
        <div className="sm:col-span-2">
          <CheckboxField id="isActive" label={t("active")} {...form.register("isActive")} />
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
