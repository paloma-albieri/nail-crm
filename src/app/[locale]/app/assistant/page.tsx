import { BookOpen, ChevronRight, ClipboardCheck, FlaskConical, SlidersHorizontal } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { io } from "next/cache";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { countPendingApprovals, getAiSettings, listRecentRuns, RunStatusBadge } from "@/modules/ai";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("assistant") };
}

export default function AssistantPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const locale = await getLocale();
  const ctx = await requireWorkspace(locale);
  await io();
  const [t, settings, pending, runs] = await Promise.all([
    getTranslations(),
    getAiSettings(ctx),
    countPendingApprovals(ctx),
    listRecentRuns(ctx),
  ]);
  const mode = settings.active?.autonomy_mode ?? "disabled";
  const links = [
    { href: "/app/assistant/settings", icon: SlidersHorizontal, key: "settings" },
    { href: "/app/assistant/knowledge", icon: BookOpen, key: "knowledge" },
    { href: "/app/assistant/playground", icon: FlaskConical, key: "playground" },
    { href: "/app/assistant/approvals", icon: ClipboardCheck, key: "approvals" },
  ] as const;
  const fmt = new Intl.DateTimeFormat(locale, {
    timeZone: ctx.workspace.timezone,
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <PageFrame title={t("nav.assistant")} description={t("assistant.description")}>
      <Card className="space-y-2">
        <CardTitle>{t("assistant.statusTitle")}</CardTitle>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={mode === "disabled" ? "neutral" : "success"}>{t(`assistant.settings.modes.${mode}`)}</Badge>
          {settings.active
            ? t("assistant.activeVersion", { n: settings.active.version_number })
            : t("assistant.notConfigured")}
        </p>
        {settings.draft ? <p className="text-muted-foreground text-sm">{t("assistant.draftPending")}</p> : null}
        <p className="text-muted-foreground text-xs">{t("assistant.privacyNote")}</p>
      </Card>
      <ul className="border-border bg-surface divide-border divide-y rounded-lg border">
        {links.map(({ href, icon: Icon, key }) => (
          <li key={key}>
            <Link href={href} className="hover:bg-muted flex min-h-16 items-center gap-4 px-4 py-3">
              <Icon aria-hidden className="text-primary size-5" />
              <span className="flex-1">
                <span className="block font-medium">{t(`assistant.sections.${key}.title`)}</span>
                <span className="text-muted-foreground block text-sm">
                  {t(`assistant.sections.${key}.description`)}
                </span>
              </span>
              {key === "approvals" && pending > 0 ? (
                <Badge tone="warning">{t("assistant.pendingCount", { count: pending })}</Badge>
              ) : null}
              <ChevronRight aria-hidden className="text-muted-foreground size-4" />
            </Link>
          </li>
        ))}
      </ul>
      <Card className="space-y-3">
        <CardTitle>{t("assistant.recentTitle")}</CardTitle>
        {runs.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("assistant.recentEmpty")}</p>
        ) : (
          <ul className="divide-border divide-y text-sm">
            {runs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="text-muted-foreground w-32">{fmt.format(new Date(r.created_at))}</span>
                <RunStatusBadge status={r.status} />
                {r.mode === "playground" ? <Badge>{t("assistant.playgroundBadge")}</Badge> : null}
                {r.handoff_reason ? (
                  <span className="text-muted-foreground">
                    {t.has(`assistant.handoffReasons.${r.handoff_reason}`)
                      ? t(`assistant.handoffReasons.${r.handoff_reason}`)
                      : t("assistant.handoffReasons.other")}
                  </span>
                ) : null}
                {r.conversation_id ? (
                  <Link className="ml-auto underline" href={`/app/inbox/${r.conversation_id}`}>
                    {t("assistant.openConversation")}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </PageFrame>
  );
}
