"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path } from "react-hook-form";
import type { z } from "zod";
import { isAppLocale } from "@/i18n/routing";
import type { ActionResult, ErrorCode } from "@/lib/result";

export type FormActionData = { redirectTo?: string; version?: number } | null;
export type FormAction = (input: unknown) => Promise<ActionResult<FormActionData | unknown>>;

/**
 * Client form logic shared by settings and onboarding forms: Zod validation (same schema as the server),
 * server action call, server field errors, optimistic-concurrency version refresh, redirect or "saved" state.
 */
export function useActionForm<TSchema extends z.ZodType<FieldValues, FieldValues>>(options: {
  schema: TSchema;
  defaultValues: DefaultValues<z.input<TSchema>>;
  action: FormAction;
}) {
  const router = useRouter();
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<ErrorCode | null>(null);
  const [saved, setSaved] = useState(false);
  const form = useForm<z.input<TSchema>, unknown, z.output<TSchema>>({
    resolver: zodResolver(options.schema),
    defaultValues: options.defaultValues,
    mode: "onTouched",
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await options.action(values);
      if (result.ok) {
        const data = (result.data ?? null) as FormActionData;
        if (data?.redirectTo) {
          router.push(withLocale(data.redirectTo, locale));
          return;
        }
        if (typeof data?.version === "number") {
          form.setValue("expectedVersion" as Path<z.input<TSchema>>, data.version as never);
        }
        setSaved(true);
        router.refresh();
        return;
      }
      for (const [field, messages] of Object.entries(result.error.fieldErrors ?? {})) {
        form.setError(field as Path<z.input<TSchema>>, { message: messages[0] ?? "required" });
      }
      setFormError(result.error.code);
    });
  });

  return { form, onSubmit, pending, formError, saved };
}

/** Server actions cannot read the route locale, so they may return locale-less paths ("/app/..."). */
export function withLocale(path: string, locale: string): string {
  const first = path.split("/")[1];
  return isAppLocale(first) ? path : `/${locale}${path}`;
}
