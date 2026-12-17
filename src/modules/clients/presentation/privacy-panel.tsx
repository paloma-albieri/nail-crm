"use client";

import { Download, Undo2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/lib/result";
import { eraseClientAction, exportClientAction, revertMergeAction } from "../application/actions";

export type MergeHistoryItem = {
  id: string;
  sourceName: string;
  createdAt: string;
  revertedAt: string | null;
  canRevert: boolean;
};

/** Merge history (undo within 30 days), data export (JSON download) and erasure. */
export function PrivacyPanel(props: {
  clientId: string;
  merges: MergeHistoryItem[];
  canWrite: boolean;
  timeZone: string;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const download = () =>
    start(async () => {
      setError(null);
      const r = await exportClientAction(props.clientId);
      if (!r.ok) return setError(r.error.code);
      const url = URL.createObjectURL(new Blob([r.data.json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `client-${props.clientId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  return (
    <div className="space-y-6">
      {props.merges.length ? (
        <section aria-labelledby="merge-history" className="space-y-2">
          <h3 id="merge-history" className="text-sm font-semibold">
            {t("clients.merge.history")}
          </h3>
          <ul className="space-y-2">
            {props.merges.map((m) => (
              <li
                key={m.id}
                className="border-border flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
              >
                <span>
                  {t("clients.merge.mergedFrom", {
                    name: m.sourceName,
                    date: format.dateTime(new Date(m.createdAt), { dateStyle: "medium", timeZone: props.timeZone }),
                  })}
                  {m.revertedAt ? ` · ${t("clients.merge.reverted")}` : ""}
                </span>
                {props.canWrite && m.canRevert ? (
                  <ConfirmActionButton
                    label={
                      <>
                        <Undo2 aria-hidden /> {t("clients.merge.undo")}
                      </>
                    }
                    title={t("clients.merge.undoTitle")}
                    description={t("clients.merge.undoDescription")}
                    confirmLabel={t("clients.merge.undo")}
                    action={() => revertMergeAction(m.id)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="client-privacy" className="space-y-3">
        <h3 id="client-privacy" className="text-sm font-semibold">
          {t("clients.privacy.title")}
        </h3>
        <p className="text-muted-foreground text-xs">{t("clients.privacy.hint")}</p>
        {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={pending} onClick={download}>
            <Download aria-hidden /> {t("clients.privacy.export")}
          </Button>
          {props.canWrite ? (
            <ConfirmActionButton
              label={t("clients.privacy.erase")}
              title={t("clients.privacy.eraseTitle")}
              description={t("clients.privacy.eraseDescription")}
              confirmLabel={t("clients.privacy.eraseConfirm")}
              destructive
              variant="destructive"
              action={() => eraseClientAction(props.clientId)}
            />
          ) : null}
        </div>
      </section>
    </div>
  );
}
