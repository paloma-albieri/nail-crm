"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { withLocale } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/lib/result";
import { continueServicesStep, skipStepAction } from "../application/actions";

export function SkipStepButton({ step, mode = "skip" }: { step: string; mode?: "skip" | "continue" }) {
  const t = useTranslations();
  const router = useRouter();
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant={mode === "continue" ? "primary" : "ghost"}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = mode === "continue" ? await continueServicesStep() : await skipStepAction(step);
            if (result.ok) router.push(withLocale(result.data.redirectTo, locale));
            else setError(result.error.code);
          })
        }
      >
        {mode === "continue" ? t("onboarding.saveAndContinue") : t("onboarding.skip")}
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {t(`errors.${error}`)}
        </p>
      ) : null}
    </div>
  );
}
