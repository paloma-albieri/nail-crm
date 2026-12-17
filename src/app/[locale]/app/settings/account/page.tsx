import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInstant } from "@/lib/time";
import { ProfileForm, updateProfileAction } from "@/modules/auth";
import { AccountDeletionCard, getPendingAccountDeletion } from "@/modules/privacy";
import { requireWorkspace } from "@/modules/workspaces";
import { SettingsFrame } from "../settings-page";

export async function generateMetadata() {
  const t = await getTranslations("settings.account");
  return { title: t("title") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AccountSettingsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  const [t, pending, params] = await Promise.all([getTranslations(), getPendingAccountDeletion(), searchParams]);
  const { user } = ctx;
  return (
    <SettingsFrame title={t("settings.account.title")} description={t("settings.account.description")}>
      {params.saved ? <Alert tone="success">{t("common.saved")}</Alert> : null}
      <Card>
        <CardTitle>{t("account.profileTitle")}</CardTitle>
        {user.email ? (
          <p className="text-muted-foreground mt-1 text-sm">{t("dashboard.signedInAs", { email: user.email })}</p>
        ) : null}
        <div className="mt-4">
          <ProfileForm
            action={updateProfileAction}
            submitLabel={t("workspace.save")}
            defaults={{ displayName: user.displayName ?? "", uiLocale: user.uiLocale === "ja-JP" ? "ja-JP" : "pt-BR" }}
          />
        </div>
      </Card>
      <AccountDeletionCard
        pendingDueDate={
          pending ? formatInstant(pending.dueAt, { locale, timeZone: ctx.workspace.timezone, dateStyle: "long" }) : null
        }
      />
    </SettingsFrame>
  );
}
