import { getLocale, getTranslations } from "next-intl/server";
import { io } from "next/cache";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Skeleton } from "@/components/ui/skeleton";
import { ApprovalList, listApprovals } from "@/modules/ai";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("assistant.sections.approvals");
  return { title: t("title") };
}

export default function ApprovalsPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  await io();
  const [t, items] = await Promise.all([getTranslations(), listApprovals(ctx)]);
  return (
    <PageFrame
      title={t("assistant.sections.approvals.title")}
      description={t("assistant.sections.approvals.description")}
      back={{ href: "/app/assistant", label: t("nav.assistant") }}
    >
      <ApprovalList items={items} canWrite={ctx.canWrite} timeZone={ctx.workspace.timezone} locale={locale} />
    </PageFrame>
  );
}
