"use client";

import { AlertCircle, Check, CheckCheck, Clock, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ErrorCode } from "@/lib/result";
import { cn } from "@/lib/utils";
import { markConversationReadAction, sendMessageAction, setConversationResolvedAction } from "../application/actions";
import type { ConversationDetail, ThreadMessage } from "../application/inbox";

/** Message thread + composer. The composer follows the policy decision computed on the server. */
export function ConversationView(props: { conversation: ConversationDetail; timeZone: string; canWrite: boolean }) {
  const t = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const c = props.conversation;
  const [body, setBody] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  const keyRef = useRef<string | null>(null);
  const endRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (c.unread > 0) void markConversationReadAction(c.id);
  }, [c.id, c.unread]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [c.messages.length]);

  const send = () =>
    start(async () => {
      setError(null);
      // One key per typed message so a retried submit never sends twice.
      keyRef.current ??= crypto.randomUUID();
      const r = await sendMessageAction(c.id, { body, idempotencyKey: keyRef.current });
      if (!r.ok) return setError(r.error.code);
      keyRef.current = null;
      setBody("");
      router.refresh();
    });

  const toggleResolved = () =>
    start(async () => {
      setError(null);
      const r = await setConversationResolvedAction(c.id, c.status !== "resolved");
      if (!r.ok) setError(r.error.code);
      else router.refresh();
    });

  const blocked = c.policy.allowed ? null : c.policy.reason;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {c.windowExpiresAt && c.channel !== "line" && c.channel !== "sandbox"
            ? t(new Date(c.windowExpiresAt) > new Date() ? "inbox.windowOpenUntil" : "inbox.windowClosedAt", {
                time: format.dateTime(new Date(c.windowExpiresAt), {
                  dateStyle: "short",
                  timeStyle: "short",
                  timeZone: props.timeZone,
                }),
              })
            : null}
        </p>
        {props.canWrite ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={toggleResolved}>
            {t(c.status === "resolved" ? "inbox.reopen" : "inbox.resolve")}
          </Button>
        ) : null}
      </div>

      <ol
        aria-label={t("inbox.messages")}
        className="bg-muted/40 max-h-[60vh] space-y-2 overflow-y-auto rounded-lg p-3"
      >
        {c.messages.length === 0 ? <li className="text-muted-foreground text-sm">{t("inbox.noMessages")}</li> : null}
        {c.messages.map((m) => (
          <MessageBubble key={m.id} message={m} timeZone={props.timeZone} />
        ))}
        <li ref={endRef} aria-hidden className="h-0" />
      </ol>

      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      {blocked ? <Alert tone="warning">{t(`inbox.blocked.${blocked}`)}</Alert> : null}
      {props.canWrite ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) send();
          }}
        >
          <label htmlFor="composer" className="sr-only">
            {t("inbox.composerLabel")}
          </label>
          <Textarea
            id="composer"
            rows={3}
            value={body}
            maxLength={c.channel === "instagram" ? 1000 : 4096}
            disabled={Boolean(blocked) || pending}
            placeholder={t("inbox.composerPlaceholder")}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={Boolean(blocked) || pending || body.trim() === ""}>
              <Send aria-hidden /> {t("inbox.send")}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function MessageBubble({ message: m, timeZone }: { message: ThreadMessage; timeZone: string }) {
  const t = useTranslations("inbox");
  const format = useFormatter();
  const outbound = m.direction === "outbound";
  const StatusIcon =
    m.deliveryStatus === "failed"
      ? AlertCircle
      : m.deliveryStatus === "read" || m.deliveryStatus === "delivered"
        ? CheckCheck
        : m.deliveryStatus === "sent"
          ? Check
          : Clock;
  return (
    <li className={cn("flex", outbound ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] space-y-1 rounded-lg px-3 py-2 text-sm shadow-sm",
          outbound ? "bg-primary text-primary-foreground" : "bg-surface text-foreground",
        )}
      >
        <p className="break-words whitespace-pre-wrap">
          {m.contentType === "text" || m.contentType === "template" ? m.body : t(`contentTypes.${m.contentType}`)}
        </p>
        <p
          className={cn(
            "flex items-center justify-end gap-1 text-xs",
            outbound ? "opacity-90" : "text-muted-foreground",
          )}
        >
          {m.author === "ai" ? <span>{t("authorAi")} ·</span> : null}
          {m.author === "system" ? <span>{t("authorAutomation")} ·</span> : null}
          <time dateTime={m.createdAt}>{format.dateTime(new Date(m.createdAt), { timeStyle: "short", timeZone })}</time>
          {outbound && m.deliveryStatus ? (
            <>
              <StatusIcon aria-hidden className="size-3" />
              <span className="sr-only sm:not-sr-only">{t(`delivery.${m.deliveryStatus}`)}</span>
            </>
          ) : null}
        </p>
      </div>
    </li>
  );
}
