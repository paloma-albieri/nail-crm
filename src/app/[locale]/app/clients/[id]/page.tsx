import { CalendarPlus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { io } from "next/cache";
import {
  canRevertMerge,
  ClientForm,
  ConsentsPanel,
  getClient,
  IdentitiesPanel,
  listCurrentConsents,
  listIdentities,
  listMergeEvents,
  PrivacyPanel,
  saveClientAction,
} from "@/modules/clients";
import { listClientMemory, MemoryPanel } from "@/modules/memory";
import { ConversationList, listClientConversations } from "@/modules/messaging";
import { listServices, pickLocalized } from "@/modules/services";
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
  const [appointments, memories, identities, consents, merges, services, conversations] = await Promise.all([
    listClientAppointments(ctx, client.id),
    listClientMemory(ctx, client.id),
    listIdentities(ctx, client.id),
    listCurrentConsents(ctx, client.id),
    listMergeEvents(ctx, client.id),
    listServices(ctx),
    listClientConversations(ctx, client.id),
  ]);
  await io();
  const now = new Date();
  const hasSensitiveConsent = consents.some((c) => c.purpose === "sensitive_data" && c.granted);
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
            birthDate: client.birthDate ?? "",
            extraMinutesDefault: client.extraMinutesDefault,
            expectedVersion: client.version,
          }}
        />
      </Card>
      <Card className="space-y-4" aria-labelledby="client-memory-title">
        <CardTitle id="client-memory-title">{t("memory.title")}</CardTitle>
        <CardDescription>{t("memory.description")}</CardDescription>
        <MemoryPanel
          clientId={client.id}
          memories={memories}
          services={services.filter((s) => s.isActive).map((s) => ({ id: s.id, name: pickLocalized(s.name, locale) }))}
          canWrite={ctx.canWrite}
          hasSensitiveConsent={hasSensitiveConsent}
        />
      </Card>
      <Card className="space-y-4" aria-labelledby="client-conversations-title">
        <CardTitle id="client-conversations-title">{t("inbox.clientConversations")}</CardTitle>
        <ConversationList
          conversations={conversations}
          timeZone={ctx.workspace.timezone}
          emptyLabel={t("inbox.clientNoConversations")}
        />
      </Card>
      <Card className="space-y-4" aria-labelledby="client-identities-title">
        <CardTitle id="client-identities-title">{t("clients.identities.title")}</CardTitle>
        <IdentitiesPanel clientId={client.id} identities={identities} canWrite={ctx.canWrite} />
      </Card>
      <Card className="space-y-4" aria-labelledby="client-consents-title">
        <CardTitle id="client-consents-title">{t("clients.consents.title")}</CardTitle>
        <ConsentsPanel
          clientId={client.id}
          consents={consents}
          canWrite={ctx.canWrite}
          timeZone={ctx.workspace.timezone}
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
      <Card className="space-y-4" aria-labelledby="client-data-title">
        <CardTitle id="client-data-title">{t("clients.privacy.section")}</CardTitle>
        <PrivacyPanel
          clientId={client.id}
          merges={merges.map((m) => ({
            id: m.id,
            sourceName: m.sourceName,
            createdAt: m.createdAt,
            revertedAt: m.revertedAt,
            canRevert: canRevertMerge(m, now),
          }))}
          canWrite={ctx.canWrite}
          timeZone={ctx.workspace.timezone}
        />
      </Card>
    </PageFrame>
  );
}
