import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ClientForm, saveClientAction } from "@/modules/clients";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("clients");
  return { title: t("new") };
}

export default function NewClientPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const [ctx, t] = await Promise.all([requireWorkspace(locale), getTranslations()]);
  return (
    <PageFrame title={t("clients.new")} back={{ href: "/app/clients", label: t("nav.clients") }}>
      <Card>
        <ClientForm
          action={saveClientAction.bind(null, null)}
          submitLabel={t("clients.create")}
          disabled={!ctx.canWrite}
          defaults={{
            fullName: "",
            preferredName: "",
            phone: "",
            email: "",
            preferredLocale: "",
            birthDate: "",
            extraMinutesDefault: 0,
          }}
        />
      </Card>
    </PageFrame>
  );
}
