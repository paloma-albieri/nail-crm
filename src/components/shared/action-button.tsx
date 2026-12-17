"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, type ButtonProps } from "@/components/ui/button";
import type { ActionResult, ErrorCode } from "@/lib/result";
import { ConfirmDialog } from "./confirm-dialog";
import { withLocale, type FormActionData } from "./use-action-form";

/** A button that runs a server action after a confirmation dialog, then redirects or refreshes. */
export function ConfirmActionButton(props: {
  label: ReactNode;
  title: string;
  description: string;
  confirmLabel: string;
  action: () => Promise<ActionResult<FormActionData | unknown>>;
  destructive?: boolean;
  variant?: ButtonProps["variant"];
  disabled?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const locale = useLocale();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  return (
    <div className="space-y-2">
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      <ConfirmDialog
        trigger={
          <Button variant={props.variant ?? "outline"} disabled={pending || props.disabled}>
            {props.label}
          </Button>
        }
        title={props.title}
        description={props.description}
        confirmLabel={props.confirmLabel}
        cancelLabel={t("common.cancel")}
        closeLabel={t("common.close")}
        destructive={props.destructive ?? false}
        onConfirm={() =>
          start(async () => {
            setError(null);
            const result = await props.action();
            if (!result.ok) {
              setError(result.error.code);
              return;
            }
            const data = (result.data ?? null) as FormActionData;
            if (data?.redirectTo) router.push(withLocale(data.redirectTo, locale));
            else router.refresh();
          })
        }
      />
    </div>
  );
}
