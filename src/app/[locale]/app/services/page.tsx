import { Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { ServiceCatalog, listAddons, listServices } from "@/modules/services";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("services") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ServicesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const [ctx, t, params] = await Promise.all([requireWorkspace(locale), getTranslations(), searchParams]);
  const tab = params.tab === "addons" ? "addons" : "services";
  const [services, addons] = await Promise.all([listServices(ctx), listAddons(ctx)]);
  return (
    <PageFrame
      title={t("nav.services")}
      description={t("services.description")}
      actions={
        ctx.canWrite ? (
          <Button asChild>
            <Link href={tab === "addons" ? "/app/services/addons/new" : "/app/services/new"}>
              <Plus aria-hidden /> {tab === "addons" ? t("services.newAddon") : t("services.new")}
            </Link>
          </Button>
        ) : undefined
      }
    >
      {ctx.canWrite ? null : <Alert tone="warning">{t("errors.WORKSPACE_READ_ONLY")}</Alert>}
      <ServiceCatalog services={services} addons={addons} locale={locale} tab={tab} canWrite={ctx.canWrite} />
    </PageFrame>
  );
}
