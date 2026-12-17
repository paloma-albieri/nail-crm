import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ChannelsPanel, listConnections, sandboxEnabled } from "@/modules/messaging";
import { requireWorkspace } from "@/modules/workspaces";
import { SettingsFrame } from "../settings-page";

export async function generateMetadata() {
  const t = await getTranslations("settings.channels");
  return { title: t("title") };
}

export default function ChannelsSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, connections] = await Promise.all([getTranslations(), listConnections(ctx)]);
  return (
    <SettingsFrame title={t("settings.channels.title")} description={t("settings.channels.description")}>
      <ChannelsPanel
        connections={connections}
        canWrite={ctx.canWrite}
        sandboxEnabled={sandboxEnabled()}
        // WhatsApp Embedded Signup and Instagram Login need Nail CRM's Meta app approval first (D-06).
        metaReady={{ whatsapp: false, instagram: false }}
      />
    </SettingsFrame>
  );
}
