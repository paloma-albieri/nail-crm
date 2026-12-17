import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import type { WorkspaceContext } from "@/modules/workspaces";
import { getOnboardingProgress } from "../application/state";
import { nextStep, summarize, toSlug } from "../domain/steps";
import { OnboardingStepper } from "./onboarding-stepper";

/** Dashboard card: configuration state of every feature, and where to continue. */
export async function SetupStatusCard({ ctx }: { ctx: WorkspaceContext }) {
  const [t, progress] = await Promise.all([getTranslations("onboarding"), getOnboardingProgress(ctx)]);
  const next = nextStep(progress);
  const { done, total } = summarize(progress);
  return (
    <Card>
      <CardTitle>{t("statusTitle")}</CardTitle>
      <CardDescription>{t("statusProgress", { done, total })}</CardDescription>
      {next ? (
        <Button asChild className="mt-4">
          <Link href={`/app/onboarding/${toSlug(next)}`}>{t("continue")}</Link>
        </Button>
      ) : (
        <p className="text-muted-foreground mt-4 text-sm">{t("availableDone")}</p>
      )}
      <div className="mt-6">
        <OnboardingStepper current={null} progress={progress} hasWorkspace />
      </div>
    </Card>
  );
}
