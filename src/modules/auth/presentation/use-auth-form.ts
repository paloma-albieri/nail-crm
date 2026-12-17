"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path } from "react-hook-form";
import type { z } from "zod";
import type { ActionResult, ErrorCode } from "@/lib/result";

/**
 * Shared client logic: client-side Zod validation (same schema as the server), server action call,
 * field errors from the server, and navigation on success.
 */
export function useAuthForm<TSchema extends z.ZodType<FieldValues, FieldValues>>(options: {
  schema: TSchema;
  defaultValues: DefaultValues<z.input<TSchema>>;
  action: (input: unknown) => Promise<ActionResult<{ redirectTo: string }>>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<ErrorCode | null>(null);
  const form = useForm<z.input<TSchema>, unknown, z.output<TSchema>>({
    resolver: zodResolver(options.schema),
    defaultValues: options.defaultValues,
    mode: "onTouched",
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await options.action(values);
      if (result.ok) {
        router.push(result.data.redirectTo);
        router.refresh();
        return;
      }
      for (const [field, messages] of Object.entries(result.error.fieldErrors ?? {})) {
        form.setError(field as Path<z.input<TSchema>>, { message: messages[0] ?? "required" });
      }
      setFormError(result.error.code);
    });
  });

  return { form, onSubmit, pending, formError };
}
