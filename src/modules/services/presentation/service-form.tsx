"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { serviceSchema, type ServiceInput } from "../schemas";

/** Create / edit a service. The price is typed in major units of the workspace currency. */
export function ServiceForm(props: {
  action: FormAction;
  defaults: ServiceInput;
  addons: { id: string; label: string; detail: string }[];
  currency: "JPY" | "BRL";
  submitLabel: string;
  disabled?: boolean;
  footer?: ReactNode;
}) {
  const t = useTranslations("services");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: serviceSchema,
    defaultValues: props.defaults,
    action: props.action,
  });
  const errors = form.formState.errors;
  const manual = form.watch("requiresManualQuote");

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <FormStatus error={formError} saved={saved} />
      <fieldset disabled={props.disabled} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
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
            {(aria) => <Input {...aria} inputMode="decimal" disabled={manual} {...form.register("price")} />}
          </FormField>
          <div className="sm:pt-7">
            <CheckboxField
              id="requiresManualQuote"
              label={t("manualQuote")}
              description={t("manualQuoteHint")}
              {...form.register("requiresManualQuote")}
            />
          </div>
          <FormField
            id="durationMinutes"
            label={t("duration")}
            hint={t("durationHint")}
            errorKey={errors.durationMinutes?.message}
          >
            {(aria) => (
              <Input
                {...aria}
                type="number"
                inputMode="numeric"
                min={5}
                max={600}
                step={5}
                {...form.register("durationMinutes", { valueAsNumber: true })}
              />
            )}
          </FormField>
          <FormField
            id="bufferMinutes"
            label={t("buffer")}
            hint={t("bufferHint")}
            errorKey={errors.bufferMinutes?.message}
          >
            {(aria) => (
              <Input
                {...aria}
                type="number"
                inputMode="numeric"
                min={0}
                max={240}
                step={5}
                {...form.register("bufferMinutes", { valueAsNumber: true })}
              />
            )}
          </FormField>
          <FormField
            id="maintenanceIntervalDays"
            label={t("maintenance")}
            hint={t("maintenanceHint")}
            errorKey={errors.maintenanceIntervalDays?.message}
          >
            {(aria) => (
              <Input
                {...aria}
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                {...form.register("maintenanceIntervalDays")}
              />
            )}
          </FormField>
          <div className="sm:pt-7">
            <CheckboxField
              id="isActive"
              label={t("active")}
              description={t("activeHint")}
              {...form.register("isActive")}
            />
          </div>
          <FormField id="descriptionPt" label={t("descriptionPt")} errorKey={errors.descriptionPt?.message}>
            {(aria) => <Textarea {...aria} rows={3} {...form.register("descriptionPt")} />}
          </FormField>
          <FormField id="descriptionJa" label={t("descriptionJa")} errorKey={errors.descriptionJa?.message}>
            {(aria) => <Textarea {...aria} lang="ja" rows={3} {...form.register("descriptionJa")} />}
          </FormField>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("addonsOffered")}</legend>
          {props.addons.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("noAddonsYet")}</p>
          ) : (
            <div className="grid gap-1 sm:grid-cols-2">
              {props.addons.map((a) => (
                <CheckboxField
                  key={a.id}
                  id={`addon-${a.id}`}
                  value={a.id}
                  label={a.label}
                  description={a.detail}
                  {...form.register("addonIds")}
                />
              ))}
            </div>
          )}
        </fieldset>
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
