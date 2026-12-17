"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { locales } from "@/i18n/routing";
import { profileSchema, type ProfileInput } from "../schemas";

/** Onboarding step 1 and Settings → Account: the professional's name and interface language. */
export function ProfileForm(props: {
  action: FormAction;
  defaults: ProfileInput;
  submitLabel: string;
  footer?: ReactNode;
}) {
  const t = useTranslations();
  const uiLocale = useLocale();
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: profileSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <FormField id="displayName" label={t("auth.displayName")} errorKey={errors.displayName?.message}>
        {(aria) => <Input {...aria} autoComplete="name" {...form.register("displayName")} />}
      </FormField>
      <FormField
        id="uiLocale"
        label={t("account.uiLanguage")}
        hint={t("account.uiLanguageHint")}
        errorKey={errors.uiLocale?.message}
      >
        {(aria) => (
          <Select {...aria} {...form.register("uiLocale")}>
            {locales.map((l) => (
              <option key={l} value={l}>
                {new Intl.DisplayNames([uiLocale], { type: "language" }).of(l) ?? l}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        {props.footer ?? <span />}
        <Button type="submit" disabled={pending}>
          {pending ? t("workspace.saving") : props.submitLabel}
        </Button>
      </div>
    </form>
  );
}
