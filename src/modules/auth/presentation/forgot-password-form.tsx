"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import type { AppLocale } from "@/i18n/routing";
import { requestPasswordResetAction } from "../application/actions";
import { forgotPasswordSchema } from "../schemas";
import { useAuthForm } from "./use-auth-form";

export function ForgotPasswordForm({ locale }: { locale: AppLocale }) {
  const t = useTranslations();
  const { form, onSubmit, pending, formError } = useAuthForm({
    schema: forgotPasswordSchema,
    defaultValues: { locale, email: "" },
    action: requestPasswordResetAction,
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError ? <Alert tone="destructive">{t(`errors.${formError}`)}</Alert> : null}
      <FormField id="email" label={t("auth.email")} errorKey={form.formState.errors.email?.message}>
        {(aria) => <Input {...aria} type="email" autoComplete="email" inputMode="email" {...form.register("email")} />}
      </FormField>
      <Button type="submit" fullWidth disabled={pending}>
        {pending ? t("common.loading") : t("auth.submitForgot")}
      </Button>
    </form>
  );
}
