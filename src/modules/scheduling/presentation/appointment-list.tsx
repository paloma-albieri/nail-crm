import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/shared/state-panels";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { formatInstant, formatTimeOfDay } from "@/lib/time";
import { pickLocalized } from "@/modules/services";
import type { AppointmentListItem } from "../application/queries";
import { StatusBadge } from "./status-badge";

/** Time-ordered agenda rows. Times are rendered in the workspace timezone (BR-032). */
export function AppointmentList(props: {
  appointments: AppointmentListItem[];
  locale: string;
  timeZone: string;
  emptyLabel: string;
  showDate?: boolean;
}) {
  const t = useTranslations("scheduling");
  if (props.appointments.length === 0) return <EmptyState title={props.emptyLabel} />;
  return (
    <ul className="divide-border border-border bg-surface divide-y rounded-lg border">
      {props.appointments.map((a) => (
        <li key={a.id}>
          <Link
            href={`/app/appointments/${a.id}`}
            className="hover:bg-muted flex min-h-16 items-start justify-between gap-3 px-4 py-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium tabular-nums">
                {props.showDate
                  ? formatInstant(a.startAt, { locale: props.locale, timeZone: props.timeZone, dateStyle: "medium" }) +
                    " · "
                  : null}
                {formatTimeOfDay(a.startAt, props.locale, props.timeZone)}–
                {formatTimeOfDay(a.endAt, props.locale, props.timeZone)}
              </p>
              <p className="truncate font-medium">{a.clientName}</p>
              <p className="text-muted-foreground truncate text-sm">
                {a.itemNames.map((n) => pickLocalized(n, props.locale)).join(" + ")}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <StatusBadge status={a.status} />
              <span className="text-muted-foreground text-sm tabular-nums">
                {a.totalPriceMinor === null
                  ? t("priceToQuote")
                  : formatMoney({ amountMinor: a.totalPriceMinor, currency: a.currency }, props.locale)}
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
