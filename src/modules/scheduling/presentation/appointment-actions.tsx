"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { withLocale, type FormActionData } from "@/components/shared/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/lib/result";
import { rescheduleAppointmentAction, transitionAppointmentAction } from "../application/actions";
import { isOverridable } from "../domain/errors";
import type { AppointmentStatus } from "../domain/status";
import { SlotPicker } from "./slot-picker";

type Action = "confirm" | "reject" | "cancel" | "complete" | "no_show" | "reschedule";

const TARGET: Record<Exclude<Action, "reschedule">, AppointmentStatus> = {
  confirm: "confirmed",
  reject: "rejected",
  cancel: "cancelled",
  complete: "completed",
  no_show: "no_show",
};

/** Status changes and reschedule. The server re-checks the transition and the version (optimistic concurrency). */
export function AppointmentActions(props: {
  appointmentId: string;
  version: number;
  actions: Action[];
  serviceIds: string[];
  addonIds: string[];
  clientId: string;
  timeZone: string;
  today: string;
  initialDate: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const [rescheduling, setRescheduling] = useState(false);
  const [date, setDate] = useState(props.initialDate);
  const [startAt, setStartAt] = useState<string | null>(null);
  // One key per form instance, created on first submit so retries of the same intent replay (BR-035).
  const keyRef = useRef<string | null>(null);
  const idempotencyKey = () => (keyRef.current ??= crypto.randomUUID());

  const run = (to: AppointmentStatus) =>
    start(async () => {
      setError(null);
      const r = await transitionAppointmentAction({
        appointmentId: props.appointmentId,
        to,
        expectedVersion: props.version,
        reason: "",
      });
      if (!r.ok) setError(r.error.code);
      else router.refresh();
    });

  const reschedule = (override: boolean) =>
    start(async () => {
      if (!startAt) return;
      setError(null);
      const r = await rescheduleAppointmentAction({
        appointmentId: props.appointmentId,
        startAt,
        expectedVersion: props.version,
        override,
        idempotencyKey: idempotencyKey(),
      });
      if (!r.ok) return setError(r.error.code);
      const data = r.data as FormActionData;
      if (data?.redirectTo) router.push(withLocale(data.redirectTo, locale));
    });

  if (props.actions.length === 0) return null;
  const destructive = (a: Action) => a === "cancel" || a === "reject" || a === "no_show";

  return (
    <div className="space-y-4">
      {error ? (
        <Alert tone={isOverridable(error) ? "warning" : "destructive"}>
          <p>{t(`errors.${error}`)}</p>
          {rescheduling && isOverridable(error) ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              disabled={pending}
              onClick={() => reschedule(true)}
            >
              {t("scheduling.rescheduleAnyway")}
            </Button>
          ) : null}
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {props.actions.map((a) =>
          a === "reschedule" ? (
            <Button
              key={a}
              variant="outline"
              disabled={pending}
              onClick={() => setRescheduling((v) => !v)}
              aria-expanded={rescheduling}
            >
              {t("scheduling.actions.reschedule")}
            </Button>
          ) : a === "confirm" || a === "complete" ? (
            <Button key={a} disabled={pending} onClick={() => run(TARGET[a])}>
              {t(`scheduling.actions.${a}`)}
            </Button>
          ) : (
            <ConfirmDialog
              key={a}
              trigger={
                <Button variant={destructive(a) ? "outline" : "primary"} disabled={pending}>
                  {t(`scheduling.actions.${a}`)}
                </Button>
              }
              title={t(`scheduling.confirm.${a}Title`)}
              description={t(`scheduling.confirm.${a}Body`)}
              confirmLabel={t(`scheduling.actions.${a}`)}
              cancelLabel={t("common.cancel")}
              closeLabel={t("common.close")}
              destructive={destructive(a)}
              onConfirm={() => run(TARGET[a])}
            />
          ),
        )}
      </div>
      {rescheduling ? (
        <div className="border-border space-y-4 rounded-md border p-4">
          <SlotPicker
            serviceIds={props.serviceIds}
            addonIds={props.addonIds}
            clientId={props.clientId}
            excludeAppointmentId={props.appointmentId}
            timeZone={props.timeZone}
            locale={locale}
            today={props.today}
            date={date}
            onDateChange={setDate}
            value={startAt}
            onChange={setStartAt}
          />
          <Button disabled={pending || !startAt} onClick={() => reschedule(false)}>
            {t("scheduling.confirmReschedule")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
