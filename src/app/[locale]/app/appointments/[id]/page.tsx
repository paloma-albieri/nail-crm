import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Alert } from "@/components/ui/alert";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { formatInstant, formatTimeOfDay, zonedDateKey } from "@/lib/time";
import { AppointmentActions, StatusBadge, availableActions, getAppointment } from "@/modules/scheduling";
import { pickLocalized } from "@/modules/services";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("scheduling");
  return { title: t("appointment") };
}

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AppointmentPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const locale = await getLocale();
  const [ctx, t, { id }, query] = await Promise.all([
    requireWorkspace(locale),
    getTranslations(),
    params,
    searchParams,
  ]);
  const appt = await getAppointment(ctx, id);
  if (!appt) notFound();
  await io(); // the current time is request data (cacheComponents)
  const tz = ctx.workspace.timezone;
  const now = new Date();
  const date = zonedDateKey(new Date(appt.startAt), tz);
  const actions = ctx.canWrite ? availableActions(appt.status, new Date(appt.startAt), now) : [];
  const money = (minor: number | null) =>
    minor === null
      ? t("scheduling.priceToQuote")
      : formatMoney({ amountMinor: minor, currency: appt.currency }, locale);

  return (
    <PageFrame title={appt.clientName} back={{ href: `/app/calendar?date=${date}`, label: t("nav.calendar") }}>
      {query.created ? <Alert tone="success">{t("scheduling.created")}</Alert> : null}
      {query.rescheduled ? <Alert tone="success">{t("scheduling.rescheduled")}</Alert> : null}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-lg font-medium">
              {formatInstant(appt.startAt, { locale, timeZone: tz, dateStyle: "full" })}
            </p>
            <p className="text-muted-foreground tabular-nums">
              {formatTimeOfDay(appt.startAt, locale, tz)}–{formatTimeOfDay(appt.endAt, locale, tz)} ·{" "}
              {t("services.minutesShort", { count: appt.totalDurationMinutes })}
            </p>
          </div>
          <StatusBadge status={appt.status} />
        </div>
        <ul className="divide-border divide-y text-sm">
          {appt.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-3 py-2">
              <span>
                {i.type === "addon" ? "+ " : ""}
                {pickLocalized(i.name, locale)}
              </span>
              <span className="text-muted-foreground tabular-nums">{money(i.priceMinor)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-3 py-2 font-medium">
            <span>{t("scheduling.total")}</span>
            <span className="tabular-nums">{money(appt.totalPriceMinor)}</span>
          </li>
        </ul>
        {appt.notes ? (
          <div>
            <p className="text-sm font-medium">{t("scheduling.notes")}</p>
            <p className="text-muted-foreground text-sm whitespace-pre-line">{appt.notes}</p>
          </div>
        ) : null}
        {appt.cancelReason ? (
          <p className="text-muted-foreground text-sm">
            {t("scheduling.cancelReason")}:{" "}
            {appt.cancelReason === "rescheduled" ? t("scheduling.reasonRescheduled") : appt.cancelReason}
          </p>
        ) : null}
        {appt.rescheduledFromId ? (
          <Link
            href={`/app/appointments/${appt.rescheduledFromId}`}
            className="text-primary text-sm underline-offset-4 hover:underline"
          >
            {t("scheduling.seePrevious")}
          </Link>
        ) : null}
        <p className="text-sm">
          <Link href={`/app/clients/${appt.clientId}`} className="text-primary underline-offset-4 hover:underline">
            {t("scheduling.openClient")}
          </Link>
        </p>
        <AppointmentActions
          appointmentId={appt.id}
          version={appt.version}
          actions={actions}
          serviceIds={appt.serviceIds}
          addonIds={appt.addonIds}
          clientId={appt.clientId}
          timeZone={tz}
          today={zonedDateKey(now, tz)}
          initialDate={date >= zonedDateKey(now, tz) ? date : zonedDateKey(now, tz)}
        />
      </Card>
      <Card className="space-y-3">
        <CardTitle>{t("scheduling.history")}</CardTitle>
        <ol className="space-y-2 text-sm">
          {appt.history.map((h, n) => (
            <li key={n} className="flex flex-wrap justify-between gap-2">
              <span>
                {t(`scheduling.status.${h.to}`)} · {t(`scheduling.actor.${h.actor}`)}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {formatInstant(h.at, { locale, timeZone: tz, dateStyle: "short", timeStyle: "short" })}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </PageFrame>
  );
}
