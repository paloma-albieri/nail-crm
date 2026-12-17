import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DuplicatesList, listDuplicates } from "@/modules/clients";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("clients.duplicates");
  return { title: t("title") };
}

export default function DuplicatesPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const [ctx, t] = await Promise.all([requireWorkspace(locale), getTranslations()]);
  const pairs = await listDuplicates(ctx);
  return (
    <PageFrame
      title={t("clients.duplicates.title")}
      description={t("clients.duplicates.description")}
      back={{ href: "/app/clients", label: t("nav.clients") }}
    >
      <Card>
        <DuplicatesList pairs={pairs} canWrite={ctx.canWrite} />
      </Card>
    </PageFrame>
  );
}
