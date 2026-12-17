"use client";

import { FlaskConical, RotateCcw, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ErrorCode } from "@/lib/result";
import { runPlaygroundAction } from "../application/actions";
import type { PlaygroundReply } from "../application/playground";

type Line = { role: "user" | "assistant"; content: string; meta?: Pick<PlaygroundReply, "tools" | "handoffReason"> };

/** Chat with the assistant as a fictional client. Bookings are simulated; nothing is sent to anyone. */
export function Playground({ canWrite }: { canWrite: boolean }) {
  const t = useTranslations();
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();

  const send = () => {
    const content = text.trim();
    if (!content) return;
    const next: Line[] = [...lines, { role: "user", content }];
    setLines(next);
    setText("");
    setError(null);
    start(async () => {
      const r = await runPlaygroundAction({
        messages: next.slice(-20).map(({ role, content: c }) => ({ role, content: c })),
      });
      if (!r.ok) {
        setError(r.error.code);
        return;
      }
      const reply =
        r.data.reply ??
        (r.data.handoffReason ? t("assistant.playground.handedOff") : t("assistant.playground.noReply"));
      setLines([
        ...next,
        { role: "assistant", content: reply, meta: { tools: r.data.tools, handoffReason: r.data.handoffReason } },
      ]);
    });
  };

  return (
    <div className="space-y-4">
      <Alert tone="info">
        <span className="inline-flex items-center gap-2">
          <FlaskConical aria-hidden className="size-4" /> {t("assistant.playground.notice")}
        </span>
      </Alert>
      <ol aria-label={t("assistant.playground.transcript")} className="space-y-3">
        {lines.map((l, i) => (
          <li key={i} className={l.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={`max-w-[85%] space-y-2 rounded-lg px-3 py-2 text-sm ${l.role === "user" ? "bg-secondary" : "bg-muted"}`}
            >
              <p className="text-muted-foreground text-xs font-medium">
                {t(l.role === "user" ? "assistant.playground.you" : "assistant.playground.assistant")}
              </p>
              <p className="whitespace-pre-wrap">{l.content}</p>
              {l.meta ? (
                <div className="flex flex-wrap gap-1">
                  {l.meta.tools.map((tool, j) => (
                    <Badge key={j} tone={tool.decision === "executed" ? "neutral" : "warning"}>
                      {t.has(`assistant.tools.${tool.name}`) ? t(`assistant.tools.${tool.name}`) : tool.name}
                      {" · "}
                      {t(`assistant.decisions.${tool.decision as "executed"}`)}
                    </Badge>
                  ))}
                  {l.meta.handoffReason ? (
                    <Badge tone="warning">
                      {t.has(`assistant.handoffReasons.${l.meta.handoffReason}`)
                        ? t(`assistant.handoffReasons.${l.meta.handoffReason}`)
                        : t("assistant.handoffReasons.other")}
                    </Badge>
                  ) : null}
                </div>
              ) : null}
            </div>
          </li>
        ))}
        {pending ? (
          <li className="text-muted-foreground text-sm" aria-live="polite">
            {t("assistant.playground.thinking")}
          </li>
        ) : null}
      </ol>
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      {canWrite ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <Label htmlFor="playground-text">{t("assistant.playground.message")}</Label>
          <Textarea
            id="playground-text"
            rows={2}
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("assistant.playground.placeholder")}
          />
          <div className="flex justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines([])}
              disabled={pending || lines.length === 0}
            >
              <RotateCcw aria-hidden /> {t("assistant.playground.reset")}
            </Button>
            <Button type="submit" disabled={pending || !text.trim()}>
              <Send aria-hidden /> {t("assistant.playground.send")}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
