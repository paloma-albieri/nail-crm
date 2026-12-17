"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { withLocale, type FormActionData } from "@/components/shared/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, ErrorCode } from "@/lib/result";
import { bookAppointmentAction } from "../application/actions";
import { isOverridable } from "../domain/errors";
import { SlotPicker } from "./slot-picker";

type Option = { id: string; label: string; detail?: string };

export function BookingForm(props: {
  clients: Option[];
  services: Option[];
  addons: (Option & { serviceIds: string[] })[];
  timeZone: string;
  today: string;
  initialDate: string;
  initialClientId: string | null;
  disabled?: boolean;
  /** Injected by the page (clients module action) to keep module boundaries. */
  createClient: (input: unknown) => Promise<ActionResult<{ id: string }>>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  // One key per form instance, created on first submit so retries of the same intent replay (BR-035).
  const keyRef = useRef<string | null>(null);
  const idempotencyKey = () => (keyRef.current ??= crypto.randomUUID());
  const [clients, setClients] = useState(props.clients);
  const [clientId, setClientId] = useState(props.initialClientId ?? "");
  const [newClient, setNewClient] = useState<{ fullName: string; phone: string } | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [date, setDate] = useState(props.initialDate);
  const [startAt, setStartAt] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [missing, setMissing] = useState<string[]>([]);

  const offeredAddons = useMemo(
    () => props.addons.filter((a) => a.serviceIds.some((s) => serviceIds.includes(s))),
    [props.addons, serviceIds],
  );
  const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));

  function createClient() {
    if (!newClient) return;
    setClientError(null);
    start(async () => {
      const result = await props.createClient({
        fullName: newClient.fullName,
        preferredName: "",
        phone: newClient.phone,
        email: "",
        preferredLocale: "",
        birthDate: "",
        extraMinutesDefault: 0,
      });
      if (!result.ok) {
        const field = Object.values(result.error.fieldErrors ?? {})[0]?.[0];
        setClientError(field ? t(`validation.${field}`) : t(`errors.${result.error.code}`));
        return;
      }
      setClients((list) => [...list, { id: result.data.id, label: newClient.fullName.trim() }]);
      setClientId(result.data.id);
      setNewClient(null);
    });
  }

  function submit(override: boolean) {
    const gaps = [!clientId && "client", serviceIds.length === 0 && "services", !startAt && "time"].filter(
      Boolean,
    ) as string[];
    setMissing(gaps);
    if (gaps.length) return;
    setError(null);
    start(async () => {
      const result = await bookAppointmentAction({
        clientId,
        serviceIds,
        addonIds: addonIds.filter((a) => offeredAddons.some((o) => o.id === a)),
        startAt,
        notes,
        override,
        idempotencyKey: idempotencyKey(),
      });
      if (result.ok) {
        const data = result.data as FormActionData;
        if (data?.redirectTo) router.push(withLocale(data.redirectTo, locale));
        return;
      }
      setError(result.error.code);
    });
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-6"
    >
      {error ? (
        <Alert tone={isOverridable(error) ? "warning" : "destructive"}>
          <p>{t(`errors.${error}`)}</p>
          {isOverridable(error) ? (
            <div className="mt-3 space-y-2">
              <p className="text-muted-foreground text-xs">{t("scheduling.overrideHint")}</p>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => submit(true)}>
                {t("scheduling.bookAnyway")}
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : null}
      <fieldset disabled={props.disabled} className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="clientId">{t("scheduling.client")}</Label>
          {newClient ? (
            <div className="border-border space-y-3 rounded-md border p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="newClientName">{t("clients.fullName")}</Label>
                  <Input
                    id="newClientName"
                    value={newClient.fullName}
                    onChange={(e) => setNewClient({ ...newClient, fullName: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="newClientPhone">{t("clients.phone")}</Label>
                  <Input
                    id="newClientPhone"
                    type="tel"
                    inputMode="tel"
                    value={newClient.phone}
                    onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })}
                  />
                </div>
              </div>
              {clientError ? (
                <p className="text-destructive text-sm" role="alert">
                  {clientError}
                </p>
              ) : null}
              <div className="flex gap-2">
                <Button type="button" size="sm" disabled={pending} onClick={createClient}>
                  {t("clients.create")}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setNewClient(null)}>
                  {t("common.cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select
                id="clientId"
                value={clientId}
                aria-invalid={missing.includes("client")}
                onChange={(e) => {
                  setClientId(e.target.value);
                  setStartAt(null);
                }}
              >
                <option value="">{t("scheduling.pickClient")}</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
              <Button type="button" variant="outline" onClick={() => setNewClient({ fullName: "", phone: "" })}>
                {t("scheduling.newClient")}
              </Button>
            </div>
          )}
          {missing.includes("client") ? <p className="text-destructive text-sm">{t("validation.pickClient")}</p> : null}
        </div>

        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">{t("scheduling.services")}</legend>
          {props.services.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("scheduling.noServices")}</p>
          ) : (
            props.services.map((s) => (
              <CheckboxField
                key={s.id}
                id={`svc-${s.id}`}
                label={s.label}
                description={s.detail}
                checked={serviceIds.includes(s.id)}
                onChange={(e) => {
                  setServiceIds(toggle(serviceIds, s.id, e.target.checked));
                  setStartAt(null);
                }}
              />
            ))
          )}
          {missing.includes("services") ? (
            <p className="text-destructive text-sm">{t("validation.pickService")}</p>
          ) : null}
        </fieldset>

        {offeredAddons.length > 0 ? (
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">{t("scheduling.addons")}</legend>
            {offeredAddons.map((a) => (
              <CheckboxField
                key={a.id}
                id={`addon-${a.id}`}
                label={a.label}
                description={a.detail}
                checked={addonIds.includes(a.id)}
                onChange={(e) => {
                  setAddonIds(toggle(addonIds, a.id, e.target.checked));
                  setStartAt(null);
                }}
              />
            ))}
          </fieldset>
        ) : null}

        <SlotPicker
          serviceIds={serviceIds}
          addonIds={addonIds.filter((a) => offeredAddons.some((o) => o.id === a))}
          clientId={clientId || null}
          timeZone={props.timeZone}
          locale={locale}
          today={props.today}
          date={date}
          onDateChange={setDate}
          value={startAt}
          onChange={setStartAt}
        />
        {missing.includes("time") ? <p className="text-destructive text-sm">{t("validation.pickTime")}</p> : null}

        <div className="space-y-1.5">
          <Label htmlFor="notes">{t("scheduling.notes")}</Label>
          <Textarea id="notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <p className="text-muted-foreground text-xs">{t("scheduling.notesHint")}</p>
        </div>
      </fieldset>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending || props.disabled}>
          {pending ? t("scheduling.booking") : t("scheduling.book")}
        </Button>
      </div>
    </form>
  );
}
