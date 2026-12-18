import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Skeleton } from "@/components/ui/skeleton";
import { KnowledgeManager, listKnowledge } from "@/modules/ai";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("assistant.sections.knowledge");
  return { title: t("title") };
}

export default function KnowledgePage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, entries] = await Promise.all([getTranslations(), listKnowledge(ctx)]);
  return (
    <PageFrame
      title={t("assistant.sections.knowledge.title")}
      description={t("assistant.sections.knowledge.description")}
      back={{ href: "/app/assistant", label: t("nav.assistant") }}
    >
      <KnowledgeManager entries={entries} canWrite={ctx.canWrite} />
    </PageFrame>
  );
}
