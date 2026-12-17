"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import type { ErrorCode } from "@/lib/result";

/** Shows the translated form-level error, or a "saved" confirmation. */
export function FormStatus({ error, saved }: { error: ErrorCode | null; saved?: boolean }) {
  const t = useTranslations();
  if (error) return <Alert tone="destructive">{t(`errors.${error}`)}</Alert>;
  if (saved) return <Alert tone="success">{t("common.saved")}</Alert>;
  return null;
}
