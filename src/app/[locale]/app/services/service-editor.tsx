import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { PageFrame } from "@/components/layouts/page-frame";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";
import {
  ServiceForm,
  archiveServiceAction,
  getService,
  listAddons,
  pickLocalized,
  saveServiceAction,
  serviceDefaults,
} from "@/modules/services";
import { requireWorkspace } from "@/modules/workspaces";

/** Shared by /services/new and /services/[id]. */
export async function ServiceEditor({ serviceId }: { serviceId: string | null }) {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, addons, service] = await Promise.all([
    getTranslations(),
    listAddons(ctx),
    serviceId ? getService(ctx, serviceId) : Promise.resolve(null),
  ]);
  if (serviceId && (!service || service.archived)) notFound();
  const currency = ctx.workspace.currency;
  return (
    <PageFrame
      title={service ? pickLocalized(service.name, locale) : t("services.new")}
      back={{ href: "/app/services", label: t("nav.services") }}
    >
      <Card>
        <ServiceForm
          action={saveServiceAction.bind(null, serviceId)}
          defaults={serviceDefaults(service, locale, currency)}
          currency={currency}
          disabled={!ctx.canWrite}
          submitLabel={service ? t("services.save") : t("services.create")}
          addons={addons.map((a) => ({
            id: a.id,
            label: pickLocalized(a.name, locale),
            detail: `+${formatMoney({ amountMinor: a.priceMinor, currency: a.currency }, locale)}${
              a.durationMinutes ? ` · ${t("services.plusMinutes", { count: a.durationMinutes })}` : ""
            }`,
          }))}
          footer={
            service && ctx.canWrite ? (
              <ConfirmActionButton
                label={t("services.archive")}
                title={t("services.archiveTitle")}
                description={t("services.archiveBody")}
                confirmLabel={t("services.archive")}
                destructive
                variant="ghost"
                action={archiveServiceAction.bind(null, service.id)}
              />
            ) : undefined
          }
        />
      </Card>
    </PageFrame>
  );
}
