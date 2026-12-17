"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { withLocale } from "@/components/shared/use-action-form";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/lib/result";
import { skipStepAction } from "../application/actions";

export function SkipStepButton({ step }: { step: string }) {
  const t = useTranslations();
  const router = useRouter();
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await skipStepAction(step);
            if (result.ok) router.push(withLocale(result.data.redirectTo, locale));
            else setError(result.error.code);
          })
        }
      >
        {t("onboarding.skip")}
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {t(`errors.${error}`)}
        </p>
      ) : null}
    </div>
  );
}
