"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/lib/result";
import { recordConsentAction } from "../application/actions";
import type { CurrentConsent } from "../application/crm";
import { CONSENT_PURPOSES, type ConsentPurpose } from "../schemas";

/**
 * Consent per purpose (latest decision wins; history is append-only). The professional attests what the client
 * agreed to. Withdrawing `ai_processing` removes preferences from the AI context immediately.
 */
export function ConsentsPanel(props: {
  clientId: string;
  consents: CurrentConsent[];
  canWrite: boolean;
  timeZone: string;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const byPurpose = new Map(props.consents.map((c) => [c.purpose, c]));
  const record = (purpose: ConsentPurpose, granted: boolean) =>
    start(async () => {
      setError(null);
      const r = await recordConsentAction(props.clientId, { purpose, granted, note: "" });
      if (r.ok) router.refresh();
      else setError(r.error.code);
    });
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-xs">{t("clients.consents.attestedHint")}</p>
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      <ul className="divide-border divide-y">
        {CONSENT_PURPOSES.map((purpose) => {
          const current = byPurpose.get(purpose);
          const granted = current?.granted === true;
          return (
            <li key={purpose} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">{t(`clients.consents.purposes.${purpose}`)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={granted ? "success" : current ? "destructive" : "neutral"}>
                    {t(
                      granted
                        ? "clients.consents.granted"
                        : current
                          ? "clients.consents.withdrawn"
                          : "clients.consents.none",
                    )}
                  </Badge>
                  {current ? (
                    <span className="text-muted-foreground text-xs">
                      {format.dateTime(new Date(current.recordedAt), { dateStyle: "medium", timeZone: props.timeZone })}
                    </span>
                  ) : null}
                </div>
              </div>
              {props.canWrite ? (
                granted ? (
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="outline" disabled={pending}>
                        {t("clients.consents.withdraw")}
                      </Button>
                    }
                    title={t("clients.consents.withdrawTitle")}
                    description={t("clients.consents.withdrawDescription")}
                    confirmLabel={t("clients.consents.withdraw")}
                    cancelLabel={t("common.cancel")}
                    closeLabel={t("common.close")}
                    destructive
                    onConfirm={() => record(purpose, false)}
                  />
                ) : (
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => record(purpose, true)}>
                    {t("clients.consents.grant")}
                  </Button>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
