import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { OnboardingStepView, fromSlug } from "@/modules/onboarding";

type Params = Promise<{ step: string }>;

export async function generateMetadata() {
  const t = await getTranslations("onboarding");
  return { title: t("title") };
}

export default function OnboardingStepPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-5xl" />}>
      <Step params={params} />
    </Suspense>
  );
}

async function Step({ params }: { params: Params }) {
  const step = fromSlug((await params).step);
  if (!step) notFound();
  return <OnboardingStepView step={step} />;
}
