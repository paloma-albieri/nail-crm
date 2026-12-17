import { ChevronLeft, ChevronRight, Lock, Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { io } from "next/cache";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { EmptyState } from "@/components/shared/state-panels";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { addDaysToKey, formatDateKey, parseDateKey, startOfZonedDay, weekdayOfKey, zonedDateKey } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CalendarDay, listAppointments, listCalendarBlocks } from "@/modules/scheduling";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("calendar") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const VIEWS = ["day", "week", "list"] as const;
type View = (typeof VIEWS)[number];
const LIST_DAYS = 30;

export default function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-6xl" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const [ctx, t, params] = await Promise.all([requireWorkspace(locale), getTranslations(), searchParams]);
  await io(); // the current time is request data (cacheComponents)
  const tz = ctx.workspace.timezone;
  const today = zonedDateKey(new Date(), tz);
  const view: View = VIEWS.includes(params.view as View) ? (params.view as View) : "day";
  const date = typeof params.date === "string" && parseDateKey(params.date) ? params.date : today;

  // Week starts on Sunday (weekday 0), like the working-hours editor.
  const first = view === "week" ? addDaysToKey(date, -weekdayOfKey(date)) : date;
  const dayCount = view === "day" ? 1 : view === "week" ? 7 : LIST_DAYS;
  const days = Array.from({ length: dayCount }, (_, i) => addDaysToKey(first, i));
  const range = { from: startOfZonedDay(first, tz), to: startOfZonedDay(addDaysToKey(first, dayCount), tz) };
  const [appointments, blocks] = await Promise.all([listAppointments(ctx, range), listCalendarBlocks(ctx, range)]);

  const byDay = (key: string) => {
    const from = startOfZonedDay(key, tz).toISOString();
    const to = startOfZonedDay(addDaysToKey(key, 1), tz).toISOString();
    return {
      appointments: appointments.filter((a) => a.startAt >= from && a.startAt < to),
      blocks: blocks.filter((b) => b.startAt < to && b.endAt > from),
    };
  };
  const step = view === "day" ? 1 : view === "week" ? 7 : LIST_DAYS;
  const href = (v: View, d: string) => `/app/calendar?view=${v}&date=${d}`;
  const title =
    view === "day"
      ? formatDateKey(date, locale)
      : t("scheduling.rangeTitle", {
          from: formatDateKey(first, locale, "medium"),
          to: formatDateKey(days.at(-1)!, locale, "medium"),
        });

  return (
    <PageFrame
      width="xl"
      title={t("nav.calendar")}
      description={title}
      actions={
        <>
          <Button asChild variant="outline">
            <Link href="/app/calendar/blocks">
              <Lock aria-hidden /> {t("scheduling.blocks")}
            </Link>
          </Button>
          {ctx.canWrite ? (
            <Button asChild>
              <Link href={`/app/appointments/new?date=${date}`}>
                <Plus aria-hidden /> {t("scheduling.newAppointment")}
              </Link>
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("scheduling.views")} className="bg-muted inline-flex gap-1 rounded-md p-1">
          {VIEWS.map((v) => (
            <Link
              key={v}
              href={href(v, date)}
              aria-current={v === view ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center rounded-sm px-3 text-sm",
                v === view ? "bg-surface text-foreground font-medium" : "text-muted-foreground",
              )}
            >
              {t(`scheduling.view.${v}`)}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="icon">
            <Link href={href(view, addDaysToKey(date, -step))} aria-label={t("scheduling.previous")}>
              <ChevronLeft aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={href(view, today)}>{t("scheduling.today")}</Link>
          </Button>
          <Button asChild variant="ghost" size="icon">
            <Link href={href(view, addDaysToKey(date, step))} aria-label={t("scheduling.next")}>
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        </div>
      </div>

      {view === "day" ? (
        <div className="mx-auto max-w-3xl">
          <CalendarDay {...byDay(date)} locale={locale} timeZone={tz} />
        </div>
      ) : view === "week" ? (
        <div className="grid gap-4 lg:grid-cols-7 lg:gap-2">
          {days.map((d) => (
            <section key={d} aria-labelledby={`day-${d}`} className="space-y-2">
              <h2 id={`day-${d}`} className={cn("text-sm font-medium", d === today && "text-primary")}>
                <Link href={href("day", d)} className="inline-flex min-h-11 items-center hover:underline">
                  {formatDateKey(d, locale, "medium")}
                </Link>
              </h2>
              <CalendarDay {...byDay(d)} locale={locale} timeZone={tz} compact />
            </section>
          ))}
        </div>
      ) : (
        <ListView
          days={days.map((d) => ({ key: d, ...byDay(d) }))}
          locale={locale}
          tz={tz}
          emptyLabel={t("scheduling.listEmpty")}
        />
      )}
    </PageFrame>
  );
}

function ListView(props: {
  days: ({ key: string } & Pick<Parameters<typeof CalendarDay>[0], "appointments" | "blocks">)[];
  locale: string;
  tz: string;
  emptyLabel: string;
}) {
  const busy = props.days.filter((d) => d.appointments.length > 0 || d.blocks.length > 0);
  if (busy.length === 0) return <EmptyState title={props.emptyLabel} />;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {busy.map((d) => (
        <section key={d.key} aria-labelledby={`list-${d.key}`} className="space-y-2">
          <h2 id={`list-${d.key}`} className="text-sm font-medium">
            {formatDateKey(d.key, props.locale)}
          </h2>
          <CalendarDay appointments={d.appointments} blocks={d.blocks} locale={props.locale} timeZone={props.tz} />
        </section>
      ))}
    </div>
  );
}
