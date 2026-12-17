"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { signInAction } from "../application/actions";
import { signInSchema } from "../schemas";
import { useAuthForm } from "./use-auth-form";

export function SignInForm({ locale, next }: { locale: AppLocale; next?: string | undefined }) {
  const t = useTranslations();
  const { form, onSubmit, pending, formError } = useAuthForm({
    schema: signInSchema,
    defaultValues: { locale, email: "", password: "", ...(next ? { next } : {}) },
    action: signInAction,
  });
  const errors = form.formState.errors;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError ? <Alert tone="destructive">{t(`errors.${formError}`)}</Alert> : null}
      <FormField id="email" label={t("auth.email")} errorKey={errors.email?.message}>
        {(aria) => <Input {...aria} type="email" autoComplete="email" inputMode="email" {...form.register("email")} />}
      </FormField>
      <FormField id="password" label={t("auth.password")} errorKey={errors.password?.message}>
        {(aria) => <Input {...aria} type="password" autoComplete="current-password" {...form.register("password")} />}
      </FormField>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-primary text-sm underline-offset-4 hover:underline">
          {t("auth.forgotLink")}
        </Link>
      </div>
      <Button type="submit" fullWidth disabled={pending}>
        {pending ? t("common.loading") : t("auth.submitLogin")}
      </Button>
    </form>
  );
}
