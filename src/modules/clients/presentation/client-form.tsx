"use client";

import { useTranslations } from "next-intl";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { clientSchema, type ClientInput } from "../schemas";

export function ClientForm(props: {
  action: FormAction;
  defaults: ClientInput;
  submitLabel: string;
  disabled?: boolean;
}) {
  const t = useTranslations("clients");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: clientSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={props.disabled} className="grid gap-4 sm:grid-cols-2">
        <FormField id="fullName" label={t("fullName")} errorKey={errors.fullName?.message}>
          {(aria) => <Input {...aria} autoComplete="off" {...form.register("fullName")} />}
        </FormField>
        <FormField
          id="preferredName"
          label={t("preferredName")}
          hint={t("preferredNameHint")}
          errorKey={errors.preferredName?.message}
        >
          {(aria) => <Input {...aria} autoComplete="off" {...form.register("preferredName")} />}
        </FormField>
        <FormField id="phone" label={t("phone")} hint={t("phoneHint")} errorKey={errors.phone?.message}>
          {(aria) => <Input {...aria} type="tel" inputMode="tel" autoComplete="off" {...form.register("phone")} />}
        </FormField>
        <FormField id="email" label={t("email")} errorKey={errors.email?.message}>
          {(aria) => <Input {...aria} type="email" autoComplete="off" {...form.register("email")} />}
        </FormField>
        <FormField id="preferredLocale" label={t("preferredLocale")} errorKey={errors.preferredLocale?.message}>
          {(aria) => (
            <Select {...aria} {...form.register("preferredLocale")}>
              <option value="">{t("localeUnknown")}</option>
              <option value="pt-BR">Português (Brasil)</option>
              <option value="ja-JP">日本語</option>
            </Select>
          )}
        </FormField>
        <FormField id="birthDate" label={t("birthDate")} errorKey={errors.birthDate?.message}>
          {(aria) => <Input {...aria} type="date" autoComplete="off" {...form.register("birthDate")} />}
        </FormField>
        <FormField
          id="extraMinutesDefault"
          label={t("extraMinutes")}
          hint={t("extraMinutesHint")}
          errorKey={errors.extraMinutesDefault?.message}
        >
          {(aria) => (
            <Input
              {...aria}
              type="number"
              inputMode="numeric"
              min={0}
              max={240}
              step={5}
              {...form.register("extraMinutesDefault", { valueAsNumber: true })}
            />
          )}
        </FormField>
      </fieldset>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending || props.disabled}>
          {pending ? t("saving") : props.submitLabel}
        </Button>
      </div>
    </form>
  );
}
