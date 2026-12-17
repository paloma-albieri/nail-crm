import { CalendarPlus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { ClientForm, getClient, saveClientAction } from "@/modules/clients";
import { AppointmentList, listClientAppointments } from "@/modules/scheduling";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("clients") };
}

type Params = Promise<{ id: string }>;

export default function ClientPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Params }) {
  const locale = await getLocale();
  const [ctx, t, { id }] = await Promise.all([requireWorkspace(locale), getTranslations(), params]);
  const client = await getClient(ctx, id);
  if (!client) notFound();
  const appointments = await listClientAppointments(ctx, client.id);
  return (
    <PageFrame
      title={client.preferredName ?? client.fullName}
      back={{ href: "/app/clients", label: t("nav.clients") }}
      actions={
        ctx.canWrite ? (
          <Button asChild>
            <Link href={`/app/appointments/new?clientId=${client.id}`}>
              <CalendarPlus aria-hidden /> {t("scheduling.newAppointment")}
            </Link>
          </Button>
        ) : undefined
      }
    >
      <Card>
        <ClientForm
          action={saveClientAction.bind(null, client.id)}
          submitLabel={t("clients.save")}
          disabled={!ctx.canWrite}
          defaults={{
            fullName: client.fullName,
            preferredName: client.preferredName ?? "",
            phone: client.phoneE164 ?? "",
            email: client.email ?? "",
            preferredLocale: client.preferredLocale ?? "",
            extraMinutesDefault: client.extraMinutesDefault,
            expectedVersion: client.version,
          }}
        />
      </Card>
      <Card className="space-y-4">
        <CardTitle>{t("clients.appointments")}</CardTitle>
        <AppointmentList
          appointments={appointments}
          locale={locale}
          timeZone={ctx.workspace.timezone}
          emptyLabel={t("clients.noAppointments")}
          showDate
        />
      </Card>
    </PageFrame>
  );
}
