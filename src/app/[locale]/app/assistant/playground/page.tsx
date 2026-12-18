import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Playground } from "@/modules/ai";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("assistant.sections.playground");
  return { title: t("title") };
}

export default function PlaygroundPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const t = await getTranslations();
  return (
    <PageFrame
      title={t("assistant.sections.playground.title")}
      description={t("assistant.sections.playground.description")}
      back={{ href: "/app/assistant", label: t("nav.assistant") }}
    >
      <Card>
        <Playground canWrite={ctx.canWrite} />
      </Card>
    </PageFrame>
  );
}
