"use client";

import { useTranslations } from "next-intl";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { dismissDuplicateAction, mergeClientsAction } from "../application/actions";
import type { DuplicatePair } from "../application/crm";

/** Possible duplicates with "keep this one" merge (reversible for 30 days) or "not the same person". */
export function DuplicatesList(props: { pairs: DuplicatePair[]; canWrite: boolean }) {
  const t = useTranslations();
  if (props.pairs.length === 0) return <p className="text-muted-foreground text-sm">{t("clients.duplicates.empty")}</p>;
  return (
    <ul className="space-y-3">
      {props.pairs.map((p) => (
        <li key={`${p.a.id}-${p.b.id}`} className="border-border space-y-3 rounded-md border p-3">
          <p className="text-muted-foreground text-xs">{t(`clients.duplicates.reasons.${p.reason}`)}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {[p.a, p.b].map((c, i) => {
              const other = i === 0 ? p.b : p.a;
              return (
                <div key={c.id} className="bg-muted/40 space-y-2 rounded-md p-3 text-sm">
                  <p className="font-medium">{c.name}</p>
                  <p className="text-muted-foreground break-all">
                    {[c.phone, c.email].filter(Boolean).join(" · ") || "—"}
                  </p>
                  {props.canWrite ? (
                    <ConfirmActionButton
                      label={t("clients.duplicates.keep")}
                      title={t("clients.duplicates.mergeTitle")}
                      description={t("clients.duplicates.mergeDescription", { keep: c.name, merge: other.name })}
                      confirmLabel={t("clients.duplicates.merge")}
                      action={() => mergeClientsAction(other.id, c.id)}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          {props.canWrite ? (
            <ConfirmActionButton
              variant="ghost"
              label={t("clients.duplicates.dismiss")}
              title={t("clients.duplicates.dismissTitle")}
              description={t("clients.duplicates.dismissDescription")}
              confirmLabel={t("clients.duplicates.dismiss")}
              action={() => dismissDuplicateAction(p.a.id, p.b.id)}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
