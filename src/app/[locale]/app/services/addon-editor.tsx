import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { PageFrame } from "@/components/layouts/page-frame";
import { Card } from "@/components/ui/card";
import {
  AddonForm,
  addonDefaults,
  archiveAddonAction,
  listAddons,
  pickLocalized,
  saveAddonAction,
} from "@/modules/services";
import { requireWorkspace } from "@/modules/workspaces";

export async function AddonEditor({ addonId }: { addonId: string | null }) {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, addons] = await Promise.all([getTranslations(), listAddons(ctx)]);
  const addon = addonId ? (addons.find((a) => a.id === addonId) ?? null) : null;
  if (addonId && !addon) notFound();
  return (
    <PageFrame
      title={addon ? pickLocalized(addon.name, locale) : t("services.newAddon")}
      description={t("services.addonDescription")}
      back={{ href: "/app/services?tab=addons", label: t("services.tabAddons") }}
    >
      <Card>
        <AddonForm
          action={saveAddonAction.bind(null, addonId)}
          defaults={addonDefaults(addon, locale, ctx.workspace.currency)}
          currency={ctx.workspace.currency}
          disabled={!ctx.canWrite}
          submitLabel={addon ? t("services.save") : t("services.create")}
          footer={
            addon && ctx.canWrite ? (
              <ConfirmActionButton
                label={t("services.archive")}
                title={t("services.archiveAddonTitle")}
                description={t("services.archiveAddonBody")}
                confirmLabel={t("services.archive")}
                destructive
                variant="ghost"
                action={archiveAddonAction.bind(null, addon.id)}
              />
            ) : undefined
          }
        />
      </Card>
    </PageFrame>
  );
}
