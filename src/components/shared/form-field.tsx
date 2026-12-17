"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";

/** Label + control + hint + translated error, wired with aria attributes. */
export function FormField(props: {
  id: string;
  label: string;
  hint?: string;
  errorKey?: string | undefined;
  children: (aria: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const t = useTranslations("validation");
  const hintId = props.hint ? `${props.id}-hint` : undefined;
  const errorId = props.errorKey ? `${props.id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      {props.children({
        id: props.id,
        "aria-invalid": Boolean(props.errorKey),
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
      })}
      {props.hint ? (
        <p id={hintId} className="text-muted-foreground text-xs">
          {props.hint}
        </p>
      ) : null}
      {props.errorKey ? (
        <p id={errorId} className="text-destructive text-sm">
          {t.has(props.errorKey) ? t(props.errorKey) : t("required")}
        </p>
      ) : null}
    </div>
  );
}
