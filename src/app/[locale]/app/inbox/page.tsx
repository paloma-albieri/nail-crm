import { Settings2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { EmptyState } from "@/components/shared/state-panels";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import {
  AutoRefresh,
  ConversationList,
  listConnections,
  listConversations,
  SandboxSimulator,
  type InboxFilter,
} from "@/modules/messaging";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("inbox") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const FILTERS: InboxFilter[] = ["active", "unread", "resolved"];

export default function InboxPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const [ctx, t, params] = await Promise.all([requireWorkspace(locale), getTranslations(), searchParams]);
  const filter = FILTERS.find((f) => f === params.filter) ?? "active";
  const [conversations, connections] = await Promise.all([listConversations(ctx, filter), listConnections(ctx)]);
  const hasSandbox = connections.some((c) => c.channel === "sandbox" && c.status === "connected");
  return (
    <PageFrame
      title={t("nav.inbox")}
      description={t("inbox.description")}
      actions={
        <Button asChild variant="outline">
          <Link href="/app/settings/channels">
            <Settings2 aria-hidden /> {t("inbox.manageChannels")}
          </Link>
        </Button>
      }
    >
      <AutoRefresh />
      <nav aria-label={t("inbox.filters")} className="flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "active" ? "/app/inbox" : `/app/inbox?filter=${f}`}
            aria-current={f === filter ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
              f === filter ? "border-primary bg-secondary text-primary font-medium" : "border-border",
            )}
          >
            {t(`inbox.filter.${f}`)}
          </Link>
        ))}
      </nav>
      {connections.length === 0 ? (
        <EmptyState title={t("inbox.noChannelsTitle")} description={t("inbox.noChannelsBody")} />
      ) : (
        <ConversationList
          conversations={conversations}
          timeZone={ctx.workspace.timezone}
          emptyLabel={t("inbox.empty")}
        />
      )}
      {hasSandbox && ctx.canWrite ? (
        <Card>
          <SandboxSimulator />
        </Card>
      ) : null}
    </PageFrame>
  );
}
