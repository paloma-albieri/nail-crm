"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatTimeOfDay, parseDateKey, zonedWallTimeToUtc } from "@/lib/time";
import { cn } from "@/lib/utils";
import { findSlotsAction } from "../application/actions";

type Props = {
  serviceIds: string[];
  addonIds: string[];
  clientId: string | null;
  excludeAppointmentId?: string | null;
  timeZone: string;
  locale: string;
  today: string;
  date: string;
  onDateChange: (date: string) => void;
  value: string | null;
  onChange: (startAt: string | null) => void;
};

/**
 * Date + free start times. Times come from the server (same rules as the database);
 * "another time" lets the professional type any time, which the database still validates.
 */
export function SlotPicker(props: Props) {
  const t = useTranslations("scheduling");
  const id = useId();
  const [state, setState] = useState<{ key: string; slots: string[]; error: boolean } | null>(null);
  const [manual, setManual] = useState(false);
  const [manualTime, setManualTime] = useState("");
  const { serviceIds, addonIds, clientId, date, onChange } = props;
  const excludeId = props.excludeAppointmentId ?? null;
  const key = JSON.stringify([date, serviceIds, addonIds, clientId, excludeId]);
  const ready = serviceIds.length > 0 && parseDateKey(date) !== null;

  useEffect(() => {
    if (!ready) return;
    let active = true;
    findSlotsAction({ date, serviceIds, addonIds, clientId, excludeAppointmentId: excludeId }).then((r) => {
      if (!active) return;
      setState({ key, slots: r.ok ? r.data.slots : [], error: !r.ok });
    });
    return () => {
      active = false;
    };
    // `key` captures every input of the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  const loading = ready && state?.key !== key;
  const slots = state?.key === key ? state.slots : [];

  function applyManual(value: string) {
    setManualTime(value);
    const d = parseDateKey(date);
    const m = /^(\d{2}):(\d{2})$/.exec(value);
    if (!d || !m) return onChange(null);
    onChange(zonedWallTimeToUtc({ ...d, hour: Number(m[1]), minute: Number(m[2]) }, props.timeZone).toISOString());
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-date`}>{t("date")}</Label>
        <Input
          id={`${id}-date`}
          type="date"
          min={props.today}
          value={date}
          onChange={(e) => {
            props.onDateChange(e.target.value);
            onChange(null);
            setManualTime("");
          }}
          className="sm:max-w-56"
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("time")}</legend>
        {!ready ? (
          <p className="text-muted-foreground text-sm">{t("pickServiceFirst")}</p>
        ) : loading ? (
          <p className="text-muted-foreground text-sm" role="status">
            {t("loadingSlots")}
          </p>
        ) : state?.error ? (
          <p className="text-destructive text-sm" role="alert">
            {t("slotsError")}
          </p>
        ) : slots.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noSlots")}</p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {slots.map((s) => {
              const selected = !manual && props.value === s;
              return (
                <label
                  key={s}
                  className={cn(
                    "border-input flex min-h-11 cursor-pointer items-center justify-center rounded-md border text-sm tabular-nums",
                    selected ? "border-primary bg-primary text-primary-foreground" : "bg-surface hover:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-slot`}
                    value={s}
                    checked={selected}
                    onChange={() => {
                      setManual(false);
                      onChange(s);
                    }}
                    className="sr-only"
                  />
                  {formatTimeOfDay(s, props.locale, props.timeZone)}
                </label>
              );
            })}
          </div>
        )}
        <div className="pt-1">
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-primary size-5"
              checked={manual}
              onChange={(e) => {
                setManual(e.target.checked);
                onChange(null);
                setManualTime("");
              }}
            />
            {t("otherTime")}
          </label>
          {manual ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-manual`}>{t("manualTime")}</Label>
              <Input
                id={`${id}-manual`}
                type="time"
                step={300}
                value={manualTime}
                onChange={(e) => applyManual(e.target.value)}
                className="sm:max-w-40"
              />
              <p className="text-muted-foreground text-xs">{t("manualTimeHint")}</p>
            </div>
          ) : null}
        </div>
      </fieldset>
    </div>
  );
}
