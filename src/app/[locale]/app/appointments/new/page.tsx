import { getLocale, getTranslations } from "next-intl/server";
import { io } from "next/cache";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { EmptyState } from "@/components/shared/state-panels";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { parseDateKey, zonedDateKey } from "@/lib/time";
import { quickCreateClientAction, searchClients } from "@/modules/clients";
import { BookingForm } from "@/modules/scheduling";
import { listAddons, listServices, pickLocalized } from "@/modules/services";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("scheduling");
  return { title: t("newAppointment") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function NewAppointmentPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const [ctx, t, params] = await Promise.all([requireWorkspace(locale), getTranslations(), searchParams]);
  await io(); // the current time is request data (cacheComponents)
  const [clients, services, addons] = await Promise.all([
    searchClients(ctx, "", 500),
    listServices(ctx),
    listAddons(ctx),
  ]);
  const today = zonedDateKey(new Date(), ctx.workspace.timezone);
  const date =
    typeof params.date === "string" && parseDateKey(params.date) && params.date >= today ? params.date : today;
  const clientId =
    typeof params.clientId === "string" && clients.some((c) => c.id === params.clientId) ? params.clientId : null;
  const active = services.filter((s) => s.isActive);
  const money = (minor: number | null, currency: "JPY" | "BRL") =>
    minor === null ? t("services.quoteOnRequest") : formatMoney({ amountMinor: minor, currency }, locale);

  return (
    <PageFrame
      title={t("scheduling.newAppointment")}
      back={{ href: `/app/calendar?date=${date}`, label: t("nav.calendar") }}
    >
      {active.length === 0 ? (
        <EmptyState
          title={t("scheduling.noServices")}
          description={t("scheduling.noServicesBody")}
          action={
            <Button asChild>
              <Link href="/app/services/new">{t("services.new")}</Link>
            </Button>
          }
        />
      ) : (
        <Card>
          <BookingForm
            disabled={!ctx.canWrite}
            timeZone={ctx.workspace.timezone}
            today={today}
            initialDate={date}
            initialClientId={clientId}
            createClient={quickCreateClientAction}
            clients={clients.map((c) => ({
              id: c.id,
              label: c.preferredName ? `${c.fullName} (${c.preferredName})` : c.fullName,
            }))}
            services={active.map((s) => ({
              id: s.id,
              label: pickLocalized(s.name, locale),
              detail: `${t("services.minutesShort", { count: s.durationMinutes })} · ${money(s.priceMinor, s.currency)}`,
            }))}
            addons={addons
              .filter((a) => a.isActive)
              .map((a) => ({
                id: a.id,
                label: pickLocalized(a.name, locale),
                detail: `+${money(a.priceMinor, a.currency)}${a.durationMinutes ? ` · ${t("services.plusMinutes", { count: a.durationMinutes })}` : ""}`,
                serviceIds: active.filter((s) => s.addonIds.includes(a.id)).map((s) => s.id),
              }))}
          />
        </Card>
      )}
    </PageFrame>
  );
}
