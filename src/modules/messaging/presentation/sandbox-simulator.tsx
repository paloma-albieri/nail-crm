"use client";

import { FlaskConical } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { simulateInboundAction } from "../application/actions";
import { simulateInboundSchema } from "../schemas";

/** Sandbox only: write as a test client. Clearly labelled; it never reaches a real person. */
export function SandboxSimulator() {
  const t = useTranslations("inbox.sandbox");
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: simulateInboundSchema,
    defaultValues: { text: "", persona: "1" },
    action: simulateInboundAction,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <FlaskConical aria-hidden className="size-4" /> {t("title")}
      </p>
      <p className="text-muted-foreground text-xs">{t("hint")}</p>
      <FormStatus error={formError} />
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <FormField id="sandbox-persona" label={t("persona")} errorKey={errors.persona?.message}>
          {(aria) => (
            <Select {...aria} {...form.register("persona")}>
              {(["1", "2", "3"] as const).map((p) => (
                <option key={p} value={p}>
                  {t("personaName", { n: p })}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField id="sandbox-text" label={t("message")} errorKey={errors.text?.message}>
          {(aria) => <Textarea {...aria} rows={2} {...form.register("text")} />}
        </FormField>
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="outline" disabled={pending}>
          {t("send")}
        </Button>
      </div>
    </form>
  );
}
