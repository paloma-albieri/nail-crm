import { Lock } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { io } from "next/cache";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/state-panels";
import { Alert } from "@/components/ui/alert";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInstant, zonedDateKey } from "@/lib/time";
import { BlockForm, deleteCalendarBlockAction, listCalendarBlocks } from "@/modules/scheduling";
import { requireWorkspace, timezoneLabel } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("scheduling");
  return { title: t("blocks") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BlocksPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const [ctx, t, params] = await Promise.all([requireWorkspace(locale), getTranslations(), searchParams]);
  await io(); // the current time is request data (cacheComponents)
  const tz = ctx.workspace.timezone;
  const now = new Date();
  const blocks = await listCalendarBlocks(ctx, { from: now, to: new Date(now.getTime() + 366 * 86_400_000) });
  const fmt = (iso: string) => formatInstant(iso, { locale, timeZone: tz, dateStyle: "medium", timeStyle: "short" });
  return (
    <PageFrame
      title={t("scheduling.blocks")}
      description={t("scheduling.blocksDescription")}
      back={{ href: "/app/calendar", label: t("nav.calendar") }}
    >
      {params.created ? <Alert tone="success">{t("scheduling.blockCreated")}</Alert> : null}
      <Card className="space-y-4">
        <CardTitle>{t("scheduling.newBlock")}</CardTitle>
        <BlockForm today={zonedDateKey(now, tz)} timeZoneLabel={timezoneLabel(locale, tz)} disabled={!ctx.canWrite} />
      </Card>
      <section className="space-y-3" aria-labelledby="upcoming-blocks">
        <h2 id="upcoming-blocks" className="font-display text-xl font-medium">
          {t("scheduling.upcomingBlocks")}
        </h2>
        {blocks.length === 0 ? (
          <EmptyState title={t("scheduling.noBlocks")} />
        ) : (
          <ul className="divide-border border-border bg-surface divide-y rounded-lg border">
            {blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-start gap-2">
                  <Lock aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {t(`scheduling.blockKinds.${b.kind}`)}
                      {b.reason ? ` · ${b.reason}` : ""}
                    </p>
                    <p className="text-muted-foreground text-sm tabular-nums">
                      {fmt(b.startAt)} – {fmt(b.endAt)}
                    </p>
                  </div>
                </div>
                {ctx.canWrite ? (
                  <ConfirmActionButton
                    label={t("scheduling.deleteBlock")}
                    title={t("scheduling.deleteBlockTitle")}
                    description={t("scheduling.deleteBlockBody")}
                    confirmLabel={t("scheduling.deleteBlock")}
                    destructive
                    variant="ghost"
                    action={deleteCalendarBlockAction.bind(null, b.id)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageFrame>
  );
}
