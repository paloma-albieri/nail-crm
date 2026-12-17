"use client";

import { useTranslations } from "next-intl";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { businessProfileSchema } from "../schemas";

type Defaults = {
  name: string;
  description: string;
  address: { line1: string; line2: string; city: string; region: string; postalCode: string };
  expectedVersion: number;
};

/** Settings → Business: name, description and address. */
export function BusinessProfileForm(props: { action: FormAction; defaults: Defaults; disabled?: boolean }) {
  const t = useTranslations("workspace");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: businessProfileSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  const addressErrors = errors.address;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={props.disabled} className="space-y-4">
        <FormField id="name" label={t("businessName")} errorKey={errors.name?.message}>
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
        <fieldset className="space-y-4">
          <legend className="text-foreground mb-2 text-sm font-medium">{t("address")}</legend>
          <FormField id="address.line1" label={t("addressLine1")} errorKey={addressErrors?.line1?.message}>
            {(aria) => <Input {...aria} autoComplete="address-line1" {...form.register("address.line1")} />}
          </FormField>
          <FormField id="address.line2" label={t("addressLine2")} errorKey={addressErrors?.line2?.message}>
            {(aria) => <Input {...aria} autoComplete="address-line2" {...form.register("address.line2")} />}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField id="address.postalCode" label={t("postalCode")} errorKey={addressErrors?.postalCode?.message}>
              {(aria) => <Input {...aria} autoComplete="postal-code" {...form.register("address.postalCode")} />}
            </FormField>
            <FormField id="address.city" label={t("city")} errorKey={addressErrors?.city?.message}>
              {(aria) => <Input {...aria} autoComplete="address-level2" {...form.register("address.city")} />}
            </FormField>
            <FormField id="address.region" label={t("region")} errorKey={addressErrors?.region?.message}>
              {(aria) => <Input {...aria} autoComplete="address-level1" {...form.register("address.region")} />}
            </FormField>
          </div>
        </fieldset>
      </fieldset>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending || props.disabled}>
          {pending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
