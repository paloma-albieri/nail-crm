import { UserRound } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { ConversationAiPanel, getConversationAiState } from "@/modules/ai";
import { AutoRefresh, ChannelBadge, ConversationView, getConversation, SandboxSimulator } from "@/modules/messaging";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("inbox") };
}

type Params = Promise<{ id: string }>;

export default function ConversationPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Params }) {
  const locale = await getLocale();
  const [ctx, t, { id }] = await Promise.all([requireWorkspace(locale), getTranslations(), params]);
  await io();
  const [conversation, aiState] = await Promise.all([
    getConversation(ctx, id, new Date()),
    getConversationAiState(ctx, id),
  ]);
  if (!conversation) notFound();
  return (
    <PageFrame
      title={conversation.clientName}
      back={{ href: "/app/inbox", label: t("nav.inbox") }}
      actions={
        <Button asChild variant="outline">
          <Link href={`/app/clients/${conversation.clientId}`}>
            <UserRound aria-hidden /> {t("inbox.openClient")}
          </Link>
        </Button>
      }
    >
      <AutoRefresh />
      <div>
        <ChannelBadge channel={conversation.channel} />
      </div>
      {aiState && (aiState.aiEnabled || aiState.controlMode !== "human") ? (
        <Card>
          <ConversationAiPanel conversationId={conversation.id} state={aiState} canWrite={ctx.canWrite} />
        </Card>
      ) : null}
      <Card>
        <ConversationView conversation={conversation} timeZone={ctx.workspace.timezone} canWrite={ctx.canWrite} />
      </Card>
      {conversation.channel === "sandbox" && ctx.canWrite ? (
        <Card>
          <SandboxSimulator />
        </Card>
      ) : null}
    </PageFrame>
  );
}
