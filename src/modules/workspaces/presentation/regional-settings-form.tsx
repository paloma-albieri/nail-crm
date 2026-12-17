"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { locales } from "@/i18n/routing";
import { COUNTRIES, COUNTRY_DEFAULTS, CURRENCIES, TIMEZONES_BY_COUNTRY, type CountryCode } from "../domain/regional";
import { regionalSettingsSchema, type RegionalSettingsInput } from "../schemas";
import { countryName, currencyName, languageName, timezoneLabel } from "./intl-labels";

/** Onboarding step 3 and Settings → Business: country, client-facing language, currency and timezone. */
export function RegionalSettingsForm(props: {
  action: FormAction;
  defaults: RegionalSettingsInput;
  submitLabel: string;
  disabled?: boolean;
  footer?: ReactNode;
}) {
  const t = useTranslations("workspace");
  const uiLocale = useLocale();
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: regionalSettingsSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  const country = form.watch("countryCode") as CountryCode;
  const countryField = form.register("countryCode", {
    onChange: (event: { target: { value: string } }) => {
      const next = event.target.value as CountryCode;
      // Suggest the country's defaults; the professional can still change them (BR-010).
      form.setValue("timezone", COUNTRY_DEFAULTS[next].timezone, { shouldValidate: true });
      form.setValue("currency", COUNTRY_DEFAULTS[next].currency);
    },
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={props.disabled} className="grid gap-4 sm:grid-cols-2">
        <FormField id="countryCode" label={t("country")} errorKey={errors.countryCode?.message}>
          {(aria) => (
            <Select {...aria} {...countryField}>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {countryName(uiLocale, c)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField id="timezone" label={t("timezone")} errorKey={errors.timezone?.message}>
          {(aria) => (
            <Select {...aria} {...form.register("timezone")}>
              {TIMEZONES_BY_COUNTRY[country].map((tz) => (
                <option key={tz} value={tz}>
                  {timezoneLabel(uiLocale, tz)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField id="currency" label={t("currency")} hint={t("currencyHint")} errorKey={errors.currency?.message}>
          {(aria) => (
            <Select {...aria} {...form.register("currency")}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {currencyName(uiLocale, c)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          id="locale"
          label={t("clientLanguage")}
          hint={t("clientLanguageHint")}
          errorKey={errors.locale?.message}
        >
          {(aria) => (
            <Select {...aria} {...form.register("locale")}>
              {locales.map((l) => (
                <option key={l} value={l}>
                  {languageName(uiLocale, l)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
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
