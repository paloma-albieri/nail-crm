"use client";

import { Copy, FlaskConical } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ErrorCode } from "@/lib/result";
import { connectLineAction, connectSandboxAction, disconnectChannelAction } from "../application/actions";
import type { ChannelConnection } from "../application/connections";
import { lineConnectSchema } from "../schemas";

type Channel = ChannelConnection["channel"];

/**
 * Channel settings. WhatsApp and Instagram need Nail CRM's Meta app approval (Tech Provider + App Review) before
 * professionals can connect; until then they are shown as "awaiting approval", never as connected.
 */
export function ChannelsPanel(props: {
  connections: ChannelConnection[];
  canWrite: boolean;
  sandboxEnabled: boolean;
  metaReady: { whatsapp: boolean; instagram: boolean };
}) {
  const t = useTranslations();
  const byChannel = new Map(props.connections.map((c) => [c.channel, c]));
  const channels: Channel[] = [
    "whatsapp",
    "instagram",
    "line",
    ...(props.sandboxEnabled ? (["sandbox"] as const) : []),
  ];
  return (
    <ul className="space-y-4">
      {channels.map((channel) => {
        const conn = byChannel.get(channel);
        return (
          <li key={channel} className="border-border bg-surface space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {channel === "sandbox" ? <FlaskConical aria-hidden className="size-4" /> : null}
                <h2 className="font-medium">{t(`inbox.channels.${channel}`)}</h2>
                <StatusBadge conn={conn} channel={channel} metaReady={props.metaReady} />
              </div>
              {conn && props.canWrite ? (
                <ConfirmActionButton
                  label={t("channels.disconnect")}
                  title={t("channels.disconnectTitle")}
                  description={t("channels.disconnectDescription")}
                  confirmLabel={t("channels.disconnect")}
                  destructive
                  action={() => disconnectChannelAction(conn.id)}
                />
              ) : null}
            </div>
            <p className="text-muted-foreground text-sm">{t(`channels.descriptions.${channel}`)}</p>
            {conn ? <ConnectedDetails conn={conn} /> : null}
            {!conn && props.canWrite && channel === "line" ? <LineConnectForm /> : null}
            {!conn && props.canWrite && channel === "sandbox" ? <SandboxConnect /> : null}
            {!conn && (channel === "whatsapp" || channel === "instagram") && !props.metaReady[channel] ? (
              <p className="text-muted-foreground text-xs">{t("channels.metaPending")}</p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function StatusBadge(props: {
  conn: ChannelConnection | undefined;
  channel: Channel;
  metaReady: { whatsapp: boolean; instagram: boolean };
}) {
  const t = useTranslations("channels.status");
  if (props.conn) {
    const tone =
      props.conn.status === "connected" ? "success" : props.conn.status === "pending" ? "neutral" : "warning";
    return <Badge tone={tone}>{t(props.conn.status)}</Badge>;
  }
  if ((props.channel === "whatsapp" || props.channel === "instagram") && !props.metaReady[props.channel]) {
    return <Badge tone="neutral">{t("awaitingApproval")}</Badge>;
  }
  return <Badge tone="neutral">{t("notConnected")}</Badge>;
}

function ConnectedDetails({ conn }: { conn: ChannelConnection }) {
  const t = useTranslations("channels");
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2 text-sm">
      {conn.displayHandle ? <p>{conn.displayHandle}</p> : null}
      {conn.monthlyQuota !== null ? (
        <p className="text-muted-foreground">{t("quota", { used: conn.quotaUsed ?? 0, total: conn.monthlyQuota })}</p>
      ) : null}
      {conn.webhookUrl ? (
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">{t("webhookUrl")}</p>
          <div className="flex gap-2">
            <Input readOnly value={conn.webhookUrl} aria-label={t("webhookUrl")} className="font-mono text-xs" />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={copied ? t("copied") : t("copy")}
              onClick={() => void navigator.clipboard.writeText(conn.webhookUrl ?? "").then(() => setCopied(true))}
            >
              <Copy aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LineConnectForm() {
  const t = useTranslations("channels.line");
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: lineConnectSchema,
    defaultValues: { channelSecret: "", channelAccessToken: "" },
    action: connectLineAction,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <FormStatus error={formError} />
      <p className="text-muted-foreground text-xs">{t("hint")}</p>
      <FormField id="line-secret" label={t("channelSecret")} errorKey={errors.channelSecret?.message}>
        {(aria) => <Input {...aria} type="password" autoComplete="off" {...form.register("channelSecret")} />}
      </FormField>
      <FormField id="line-token" label={t("channelAccessToken")} errorKey={errors.channelAccessToken?.message}>
        {(aria) => <Input {...aria} type="password" autoComplete="off" {...form.register("channelAccessToken")} />}
      </FormField>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {t("connect")}
        </Button>
      </div>
    </form>
  );
}

function SandboxConnect() {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  return (
    <div className="space-y-2">
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await connectSandboxAction();
            if (r.ok) router.refresh();
            else setError(r.error.code);
          })
        }
      >
        {t("channels.sandbox.connect")}
      </Button>
    </div>
  );
}
