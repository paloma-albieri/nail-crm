"use client";

import { BadgeCheck, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { addIdentityAction, removeIdentityAction } from "../application/actions";
import type { ClientIdentity } from "../application/crm";
import { CHANNELS, identitySchema } from "../schemas";

/** Channel identities linked to the client. Manual links are vouched for by the professional. */
export function IdentitiesPanel(props: { clientId: string; identities: ClientIdentity[]; canWrite: boolean }) {
  const t = useTranslations();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3">
      {props.identities.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("clients.identities.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {props.identities.map((i) => (
            <li
              key={i.id}
              className="border-border flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t(`clients.channels.${i.channel}`)}</span>
                  <Badge tone={i.verification === "unverified" ? "warning" : "success"}>
                    {i.verification === "unverified" ? null : <BadgeCheck aria-hidden />}
                    {t(`clients.identities.verification.${i.verification}`)}
                  </Badge>
                </div>
                <p className="text-sm break-all">
                  {i.displayName ? `${i.displayName} · ` : ""}
                  {i.externalUserId}
                </p>
              </div>
              {props.canWrite ? (
                <ConfirmActionButton
                  label={t("clients.identities.remove")}
                  title={t("clients.identities.removeTitle")}
                  description={t("clients.identities.removeDescription")}
                  confirmLabel={t("clients.identities.remove")}
                  destructive
                  action={() => removeIdentityAction(i.id)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {props.canWrite ? (
        adding ? (
          <IdentityForm clientId={props.clientId} onClose={() => setAdding(false)} />
        ) : (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> {t("clients.identities.add")}
          </Button>
        )
      ) : null}
    </div>
  );
}

function IdentityForm({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const t = useTranslations("clients");
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: identitySchema,
    defaultValues: { channel: "whatsapp", externalUserId: "", displayName: "" },
    action: async (input) => {
      const r = await addIdentityAction(clientId, input);
      if (r.ok) onClose();
      return r;
    },
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="border-border space-y-4 rounded-md border p-3">
      <FormStatus error={formError} />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id="identity-channel" label={t("identities.channel")} errorKey={errors.channel?.message}>
          {(aria) => (
            <Select {...aria} {...form.register("channel")}>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {t(`channels.${c}`)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          id="identity-external"
          label={t("identities.externalUserId")}
          hint={t("identities.externalUserIdHint")}
          errorKey={errors.externalUserId?.message}
        >
          {(aria) => <Input {...aria} autoComplete="off" {...form.register("externalUserId")} />}
        </FormField>
        <FormField id="identity-display" label={t("identities.displayName")} errorKey={errors.displayName?.message}>
          {(aria) => <Input {...aria} autoComplete="off" {...form.register("displayName")} />}
        </FormField>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {t("identities.add")}
        </Button>
      </div>
    </form>
  );
}
