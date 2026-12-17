"use client";

import { Bot, Hand, Send, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/lib/result";
import { sendAiDraftAction, setConversationControlAction } from "../application/actions";
import type { ConversationAiState } from "../application/management";

/** Who answers this conversation (AI / professional / paused for her) and the AI draft in draft-only mode. */
export function ConversationAiPanel(props: { conversationId: string; state: ConversationAiState; canWrite: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const { state } = props;
  if (!state.aiEnabled && state.controlMode !== "ai") return null;

  const run = (fn: () => Promise<{ ok: boolean; error?: { code: ErrorCode } }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok && r.error) setError(r.error.code);
      router.refresh();
    });

  const label =
    state.controlMode === "ai"
      ? state.autonomyMode === "draft_only"
        ? "assistant.control.drafting"
        : "assistant.control.ai"
      : state.controlMode === "paused"
        ? "assistant.control.paused"
        : "assistant.control.human";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone={state.controlMode === "paused" ? "warning" : "neutral"}>
          {state.controlMode === "human" ? (
            <UserRound aria-hidden />
          ) : state.controlMode === "paused" ? (
            <Hand aria-hidden />
          ) : (
            <Bot aria-hidden />
          )}
          {t(label)}
        </Badge>
        {props.canWrite ? (
          state.controlMode === "ai" ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => setConversationControlAction(props.conversationId, "human"))}
            >
              <UserRound aria-hidden /> {t("assistant.control.takeOver")}
            </Button>
          ) : state.aiEnabled ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => setConversationControlAction(props.conversationId, "ai"))}
            >
              <Bot aria-hidden /> {t("assistant.control.handBack")}
            </Button>
          ) : null
        ) : null}
      </div>
      {state.lastHandoffReason ? (
        <p className="text-muted-foreground text-sm">
          {t.has(`assistant.handoffReasons.${state.lastHandoffReason}`)
            ? t(`assistant.handoffReasons.${state.lastHandoffReason}`)
            : t("assistant.handoffReasons.other")}
        </p>
      ) : null}
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      {state.draft ? (
        <div className="border-border space-y-2 rounded-md border border-dashed p-3">
          <p className="text-sm font-medium">{t("assistant.control.draftTitle")}</p>
          <p className="text-sm whitespace-pre-wrap">{state.draft.text}</p>
          {props.canWrite ? (
            <Button
              disabled={pending}
              onClick={() =>
                run(() =>
                  sendAiDraftAction(props.conversationId, {
                    body: state.draft!.text,
                    idempotencyKey: crypto.randomUUID(),
                  }),
                )
              }
            >
              <Send aria-hidden /> {t("assistant.control.sendDraft")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
