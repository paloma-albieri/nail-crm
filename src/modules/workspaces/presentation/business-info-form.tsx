"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { businessInfoSchema } from "../schemas";

/** Onboarding step 2: business name and short description. */
export function BusinessInfoForm(props: {
  action: FormAction;
  defaults: { name: string; description: string };
  submitLabel: string;
  footer?: ReactNode;
}) {
  const t = useTranslations("workspace");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: businessInfoSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <FormField id="name" label={t("businessName")} hint={t("businessNameHint")} errorKey={errors.name?.message}>
        {(aria) => <Input {...aria} autoComplete="organization" {...form.register("name")} />}
      </FormField>
      <FormField
        id="description"
        label={t("description")}
        hint={t("descriptionHint")}
        errorKey={errors.description?.message}
      >
        {(aria) => <Textarea {...aria} rows={3} {...form.register("description")} />}
      </FormField>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        {props.footer ?? <span />}
        <Button type="submit" disabled={pending}>
          {pending ? t("saving") : props.submitLabel}
        </Button>
      </div>
    </form>
  );
}
