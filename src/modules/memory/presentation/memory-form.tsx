"use client";

import { useTranslations } from "next-intl";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm, type FormAction } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MEMORY_CATEGORIES, MEMORY_VISIBILITIES } from "../domain/types";
import { FORM_RULE_TYPES, memorySchema, type MemoryInput } from "../schemas";

/** Add or edit one memory item. Operational instructions get a small rule builder (validated again by the DB). */
export function MemoryForm(props: {
  idPrefix: string;
  action: FormAction;
  defaults: MemoryInput;
  services: { id: string; name: string }[];
  submitLabel: string;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const t = useTranslations("memory");
  const { form, onSubmit, pending, formError, saved } = useActionForm({
    schema: memorySchema,
    defaultValues: props.defaults,
    action: async (input) => {
      const r = await props.action(input);
      if (r.ok) props.onDone?.();
      return r;
    },
  });
  const errors = form.formState.errors;
  const category = form.watch("category");
  const visibility = form.watch("visibility");
  const ruleType = form.watch("ruleType");
  const selected = form.watch("ruleServiceIds") ?? [];
  const id = (name: string) => `${props.idPrefix}-${name}`;
  const isRule = category === "operational_instruction";

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormStatus error={formError} saved={saved} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id={id("category")} label={t("category")} errorKey={errors.category?.message}>
          {(aria) => (
            <Select {...aria} {...form.register("category")}>
              {MEMORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`categories.${c}`)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          id={id("visibility")}
          label={t("visibility")}
          hint={t(`visibilityHints.${visibility}`)}
          errorKey={errors.visibility?.message}
        >
          {(aria) => (
            <Select {...aria} {...form.register("visibility")}>
              {MEMORY_VISIBILITIES.map((v) => (
                <option key={v} value={v}>
                  {t(`visibilities.${v}`)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </div>
      <FormField id={id("title")} label={t("itemTitle")} errorKey={errors.title?.message}>
        {(aria) => <Input {...aria} autoComplete="off" {...form.register("title")} />}
      </FormField>
      <FormField
        id={id("content")}
        label={t("content")}
        {...(visibility === "restricted" ? { hint: t("restrictedHint") } : {})}
        errorKey={errors.content?.message}
      >
        {(aria) => <Textarea {...aria} rows={3} {...form.register("content")} />}
      </FormField>

      {isRule ? (
        <fieldset className="border-border space-y-4 rounded-md border p-4">
          <legend className="px-1 text-sm font-medium">{t("rule")}</legend>
          <FormField id={id("ruleType")} label={t("ruleType")} errorKey={errors.ruleType?.message}>
            {(aria) => (
              <Select {...aria} {...form.register("ruleType")}>
                <option value="">{t("ruleNone")}</option>
                {FORM_RULE_TYPES.map((r) => (
                  <option key={r} value={r}>
                    {t(`ruleTypes.${r}`)}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          {ruleType === "additional_appointment_duration" ? (
            <FormField id={id("ruleMinutes")} label={t("ruleMinutes")} errorKey={errors.ruleMinutes?.message}>
              {(aria) => (
                <Input
                  {...aria}
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={240}
                  step={5}
                  {...form.register("ruleMinutes")}
                />
              )}
            </FormField>
          ) : null}
          {ruleType === "additional_appointment_duration" || ruleType === "requires_manual_approval" ? (
            <div className="space-y-1">
              <p className="text-sm font-medium">{t("ruleServices")}</p>
              <p className="text-muted-foreground text-xs">{t("ruleServicesHint")}</p>
              {props.services.map((s) => (
                <CheckboxField
                  key={s.id}
                  id={id(`svc-${s.id}`)}
                  label={s.name}
                  checked={selected.includes(s.id)}
                  onChange={(e) =>
                    form.setValue(
                      "ruleServiceIds",
                      e.target.checked ? [...selected, s.id] : selected.filter((x) => x !== s.id),
                    )
                  }
                />
              ))}
            </div>
          ) : null}
        </fieldset>
      ) : null}

      <div className="flex justify-end gap-2">
        {props.onCancel ? (
          <Button type="button" variant="outline" onClick={props.onCancel}>
            {t("cancel")}
          </Button>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? t("saving") : props.submitLabel}
        </Button>
      </div>
    </form>
  );
}
