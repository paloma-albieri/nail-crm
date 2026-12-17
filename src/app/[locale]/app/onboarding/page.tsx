import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getOnboardingProgress, nextStep, toSlug } from "@/modules/onboarding";
import { getWorkspaceContext } from "@/modules/workspaces";

/** Resumes onboarding at the first pending step (or the dashboard when this release's steps are done). */
export default function OnboardingIndex() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-5xl" />}>
      <Resume />
    </Suspense>
  );
}

async function Resume(): Promise<never> {
  const locale = await getLocale();
  const resolved = await getWorkspaceContext();
  if (!resolved) redirect(`/${locale}/login`);
  const step = nextStep(await getOnboardingProgress(resolved.context));
  redirect(step ? `/${locale}/app/onboarding/${toSlug(step)}` : `/${locale}/app/dashboard`);
}
