import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import type { ActivityEntry, UpcomingJob } from "../application/management";

const TONE = {
  sent: "success",
  skipped: "warning",
  cancelled: "neutral",
  failed: "warning",
  dead_letter: "destructive",
} as const;

/** Upcoming automation messages and the recent outcome log (codes translated; never message text). */
export async function ActivityList({
  upcoming,
  activity,
  timeZone,
}: {
  upcoming: UpcomingJob[];
  activity: ActivityEntry[];
  timeZone: string;
}) {
  const [t, format] = await Promise.all([getTranslations("automations"), getFormatter()]);
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone });
  return (
    <div className="space-y-8">
      <section aria-labelledby="upcoming-title" className="space-y-3">
        <h2 id="upcoming-title" className="font-medium">
          {t("activity.upcoming")}
        </h2>
        {upcoming.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("activity.noUpcoming")}</p>
        ) : (
          <ul className="divide-border divide-y text-sm">
            {upcoming.map((j) => (
              <li key={j.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                <span className="font-medium">{t(`rules.${j.ruleKey}.title`)}</span>
                <span>{j.clientName}</span>
                <span className="text-muted-foreground">{t("activity.sendsAt", { when: when(j.runAt) })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="log-title" className="space-y-3">
        <h2 id="log-title" className="font-medium">
          {t("activity.recent")}
        </h2>
        {activity.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("activity.noActivity")}</p>
        ) : (
          <ul className="divide-border divide-y text-sm">
            {activity.map((a) => (
              <li key={a.id} className="space-y-1 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={TONE[a.outcome]}>{t(`outcome.${a.outcome}`)}</Badge>
                  <span className="font-medium">{t(`rules.${a.ruleKey}.title`)}</span>
                  <span>{a.clientName}</span>
                </div>
                <p className="text-muted-foreground text-xs">
                  {when(a.createdAt)}
                  {a.reason ? ` · ${t.has(`reasons.${a.reason}`) ? t(`reasons.${a.reason}`) : t("reasons.other")}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
