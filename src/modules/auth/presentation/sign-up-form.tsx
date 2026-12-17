"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { signUpAction } from "../application/actions";
import { signUpSchema } from "../schemas";
import { useAuthForm } from "./use-auth-form";

export function SignUpForm({ locale }: { locale: AppLocale }) {
  const t = useTranslations();
  const { form, onSubmit, pending, formError } = useAuthForm({
    schema: signUpSchema,
    defaultValues: { locale, displayName: "", email: "", password: "" },
    action: signUpAction,
  });
  const errors = form.formState.errors;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError ? <Alert tone="destructive">{t(`errors.${formError}`)}</Alert> : null}
      <FormField id="displayName" label={t("auth.displayName")} errorKey={errors.displayName?.message}>
        {(aria) => <Input {...aria} autoComplete="name" {...form.register("displayName")} />}
      </FormField>
      <FormField id="email" label={t("auth.email")} errorKey={errors.email?.message}>
        {(aria) => <Input {...aria} type="email" autoComplete="email" inputMode="email" {...form.register("email")} />}
      </FormField>
      <FormField
        id="password"
        label={t("auth.password")}
        hint={t("auth.passwordHint")}
        errorKey={errors.password?.message}
      >
        {(aria) => <Input {...aria} type="password" autoComplete="new-password" {...form.register("password")} />}
      </FormField>
      <div className="space-y-1.5">
        <div className="flex items-start gap-3">
          <input
            id="acceptTerms"
            type="checkbox"
            className="accent-primary mt-1 size-5"
            aria-invalid={Boolean(errors.acceptTerms)}
            aria-describedby={errors.acceptTerms ? "acceptTerms-error" : undefined}
            {...form.register("acceptTerms")}
          />
          <label htmlFor="acceptTerms" className="text-foreground text-sm">
            {t.rich("legal.acceptLabel", {
              terms: (chunks) => (
                <Link href="/terms" target="_blank" className="text-primary underline">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privacy" target="_blank" className="text-primary underline">
                  {chunks}
                </Link>
              ),
            })}
          </label>
        </div>
        {errors.acceptTerms ? (
          <p id="acceptTerms-error" className="text-destructive text-sm">
            {t("validation.acceptTerms")}
          </p>
        ) : null}
      </div>
      <Button type="submit" fullWidth disabled={pending}>
        {pending ? t("common.loading") : t("auth.submitRegister")}
      </Button>
    </form>
  );
}
