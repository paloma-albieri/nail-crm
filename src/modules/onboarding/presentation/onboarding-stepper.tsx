import { Check, Circle, CircleDashed, CornerDownRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import {
  ONBOARDING_STEPS,
  requiresWorkspace,
  stepState,
  toSlug,
  type OnboardingProgress,
  type OnboardingStep,
} from "../domain/steps";

/** Vertical list of the 12 steps with their configuration state (Master Prompt §7: show each feature's state). */
export async function OnboardingStepper(props: {
  current: OnboardingStep | null;
  progress: OnboardingProgress | null;
  hasWorkspace: boolean;
}) {
  const t = await getTranslations("onboarding");
  return (
    <ol className="space-y-1" aria-label={t("stepsLabel")}>
      {ONBOARDING_STEPS.map((step, index) => {
        const state = stepState(step, props.progress);
        const isCurrent = step === props.current;
        const reachable = state !== "unavailable" && (props.hasWorkspace || !requiresWorkspace(step));
        const Icon =
          state === "completed"
            ? Check
            : state === "skipped"
              ? CornerDownRight
              : state === "unavailable"
                ? CircleDashed
                : Circle;
        const content = (
          <>
            <Icon aria-hidden className={cn("size-4 shrink-0", state === "completed" && "text-success")} />
            <span className="flex-1">
              {index + 1}. {t(`steps.${step}.title`)}
            </span>
            <Badge tone={state === "completed" ? "success" : "neutral"}>{t(`state.${state}`)}</Badge>
          </>
        );
        const className = cn(
          "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm",
          isCurrent ? "bg-muted text-foreground font-medium" : "text-muted-foreground",
        );
        return (
          <li key={step}>
            {reachable ? (
              <Link
                href={`/app/onboarding/${toSlug(step)}`}
                className={cn(className, "hover:bg-muted")}
                aria-current={isCurrent ? "step" : undefined}
              >
                {content}
              </Link>
            ) : (
              <span className={className} aria-current={isCurrent ? "step" : undefined}>
                {content}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
