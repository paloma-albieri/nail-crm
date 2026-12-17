import { Clock, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/shared/state-panels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import type { Addon, Service } from "../application/queries";
import { pickLocalized } from "../domain/localized";

/** Catalog lists (server component). Prices are formatted with the viewer locale and the workspace currency. */
export async function ServiceCatalog(props: {
  services: Service[];
  addons: Addon[];
  locale: string;
  tab: "services" | "addons";
  canWrite: boolean;
}) {
  const t = await getTranslations("services");
  const price = (minor: number | null, currency: "JPY" | "BRL") =>
    minor === null ? t("quoteOnRequest") : formatMoney({ amountMinor: minor, currency }, props.locale);

  return (
    <div className="space-y-4">
      <nav aria-label={t("catalogTabs")} className="bg-muted inline-flex gap-1 rounded-md p-1">
        {(["services", "addons"] as const).map((tab) => (
          <Link
            key={tab}
            href={tab === "services" ? "/app/services" : "/app/services?tab=addons"}
            aria-current={props.tab === tab ? "page" : undefined}
            className={
              props.tab === tab
                ? "bg-surface text-foreground inline-flex min-h-9 items-center rounded-sm px-3 text-sm font-medium"
                : "text-muted-foreground inline-flex min-h-9 items-center rounded-sm px-3 text-sm"
            }
          >
            {t(tab === "services" ? "tabServices" : "tabAddons")}
          </Link>
        ))}
      </nav>

      {props.tab === "services" ? (
        props.services.length === 0 ? (
          <EmptyState
            title={t("emptyTitle")}
            description={t("emptyBody")}
            action={
              props.canWrite ? (
                <Button asChild>
                  <Link href="/app/services/new">
                    <Plus aria-hidden /> {t("new")}
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-border border-border bg-surface divide-y rounded-lg border">
            {props.services.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/app/services/${s.id}`}
                  className="hover:bg-muted flex min-h-16 items-center justify-between gap-4 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{pickLocalized(s.name, props.locale)}</p>
                    <p className="text-muted-foreground flex items-center gap-1 text-sm">
                      <Clock aria-hidden className="size-3.5" />
                      {t("minutesShort", { count: s.durationMinutes })}
                      {s.bufferMinutes > 0 ? ` · ${t("bufferShort", { count: s.bufferMinutes })}` : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-medium tabular-nums">{price(s.priceMinor, s.currency)}</span>
                    {s.isActive ? null : <Badge tone="warning">{t("inactive")}</Badge>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : props.addons.length === 0 ? (
        <EmptyState
          title={t("addonsEmptyTitle")}
          description={t("addonsEmptyBody")}
          action={
            props.canWrite ? (
              <Button asChild>
                <Link href="/app/services/addons/new">
                  <Plus aria-hidden /> {t("newAddon")}
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-border border-border bg-surface divide-y rounded-lg border">
          {props.addons.map((a) => (
            <li key={a.id}>
              <Link
                href={`/app/services/addons/${a.id}`}
                className="hover:bg-muted flex min-h-16 items-center justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{pickLocalized(a.name, props.locale)}</p>
                  <p className="text-muted-foreground text-sm">
                    {a.durationMinutes > 0 ? t("plusMinutes", { count: a.durationMinutes }) : t("noExtraTime")}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-medium tabular-nums">+{price(a.priceMinor, a.currency)}</span>
                  {a.isActive ? null : <Badge tone="warning">{t("inactive")}</Badge>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
