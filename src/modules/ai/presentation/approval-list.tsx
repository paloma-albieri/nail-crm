"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { EmptyState } from "@/components/shared/state-panels";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { ErrorCode } from "@/lib/result";
import { decideApprovalAction } from "../application/actions";
import type { ApprovalItem } from "../application/management";

function Decide({ item }: { item: ApprovalItem }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const decide = (approve: boolean) =>
    start(async () => {
      setError(null);
      const r = await decideApprovalAction(item.id, approve);
      if (!r.ok) setError(r.error.code);
      router.refresh();
    });
  return (
    <div className="space-y-2">
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => decide(true)} disabled={pending}>
          <Check aria-hidden />{" "}
          {t(item.action === "manual_quote" ? "assistant.approvals.markDone" : "assistant.approvals.approve")}
        </Button>
        {item.action !== "manual_quote" ? (
          <Button variant="outline" onClick={() => decide(false)} disabled={pending}>
            <X aria-hidden /> {t("assistant.approvals.reject")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function ApprovalList(props: { items: ApprovalItem[]; canWrite: boolean; timeZone: string; locale: string }) {
  const t = useTranslations("assistant.approvals");
  if (props.items.length === 0) return <EmptyState title={t("emptyTitle")} description={t("emptyBody")} />;
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(props.locale, { timeZone: props.timeZone, dateStyle: "medium", timeStyle: "short" }).format(
      new Date(iso),
    );
  return (
    <ul className="space-y-3">
      {props.items.map((item) => {
        const expired = item.expired;
        return (
          <li key={item.id} className="border-border space-y-3 rounded-md border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{t(`actions.${item.action}`)}</p>
              <Badge tone={item.status === "pending" && !expired ? "warning" : "neutral"}>
                {t(`statuses.${expired ? "expired" : item.status}`)}
              </Badge>
            </div>
            <p className="text-sm">
              <Link className="underline" href={`/app/clients/${item.clientId}`}>
                {item.clientName}
              </Link>
              {item.appointmentStartAt ? ` · ${fmt(item.appointmentStartAt)}` : null}
            </p>
            <div className="flex flex-wrap gap-3 text-sm">
              {item.conversationId ? (
                <Link className="underline" href={`/app/inbox/${item.conversationId}`}>
                  {t("openConversation")}
                </Link>
              ) : null}
              {item.appointmentId ? (
                <Link className="underline" href={`/app/appointments/${item.appointmentId}`}>
                  {t("openAppointment")}
                </Link>
              ) : null}
            </div>
            {props.canWrite && item.status === "pending" && !expired ? <Decide item={item} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
