import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatTimeOfDay } from "@/lib/time";
import { pickLocalized } from "@/modules/services";
import type { AppointmentListItem, CalendarBlock } from "../application/queries";
import { StatusBadge } from "./status-badge";

type Entry =
  { kind: "appointment"; at: string; a: AppointmentListItem } | { kind: "block"; at: string; b: CalendarBlock };

/** One day of the agenda: appointments and blocks merged in time order (workspace timezone). */
export function CalendarDay(props: {
  appointments: AppointmentListItem[];
  blocks: CalendarBlock[];
  locale: string;
  timeZone: string;
  compact?: boolean;
}) {
  const t = useTranslations("scheduling");
  const entries: Entry[] = [
    ...props.appointments.map((a) => ({ kind: "appointment" as const, at: a.startAt, a })),
    ...props.blocks.map((b) => ({ kind: "block" as const, at: b.startAt, b })),
  ].sort((x, y) => x.at.localeCompare(y.at));
  const time = (iso: string) => formatTimeOfDay(iso, props.locale, props.timeZone);

  if (entries.length === 0) return <p className="text-muted-foreground px-1 py-2 text-sm">{t("dayFree")}</p>;
  return (
    <ul className="space-y-2">
      {entries.map((e) =>
        e.kind === "appointment" ? (
          <li key={e.a.id}>
            <Link
              href={`/app/appointments/${e.a.id}`}
              className="border-border bg-surface hover:bg-muted border-l-primary flex min-h-14 items-start justify-between gap-2 rounded-md border border-l-4 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium tabular-nums">
                  {time(e.a.startAt)}–{time(e.a.endAt)}
                </p>
                <p className="truncate text-sm font-medium">{e.a.clientName}</p>
                {props.compact ? null : (
                  <p className="text-muted-foreground truncate text-sm">
                    {e.a.itemNames.map((n) => pickLocalized(n, props.locale)).join(" + ")}
                  </p>
                )}
              </div>
              <StatusBadge status={e.a.status} />
            </Link>
          </li>
        ) : (
          <li
            key={e.b.id}
            className="border-border bg-muted text-muted-foreground flex min-h-11 items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm"
          >
            <Lock aria-hidden className="size-4 shrink-0" />
            <span className="tabular-nums">
              {time(e.b.startAt)}–{time(e.b.endAt)}
            </span>
            <span className="truncate">
              {t(`blockKinds.${e.b.kind}`)}
              {e.b.reason ? ` · ${e.b.reason}` : ""}
            </span>
          </li>
        ),
      )}
    </ul>
  );
}
