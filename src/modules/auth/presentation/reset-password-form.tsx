"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import type { AppLocale } from "@/i18n/routing";
import { updatePasswordAction } from "../application/actions";
import { resetPasswordSchema } from "../schemas";
import { useAuthForm } from "./use-auth-form";

export function ResetPasswordForm({ locale }: { locale: AppLocale }) {
  const t = useTranslations();
  const { form, onSubmit, pending, formError } = useAuthForm({
    schema: resetPasswordSchema,
    defaultValues: { locale, password: "" },
    action: updatePasswordAction,
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError ? <Alert tone="destructive">{t(`errors.${formError}`)}</Alert> : null}
      <FormField
        id="password"
        label={t("auth.newPassword")}
        hint={t("auth.passwordHint")}
        errorKey={form.formState.errors.password?.message}
      >
        {(aria) => <Input {...aria} type="password" autoComplete="new-password" {...form.register("password")} />}
      </FormField>
      <Button type="submit" fullWidth disabled={pending}>
        {pending ? t("common.loading") : t("auth.submitReset")}
      </Button>
    </form>
  );
}
