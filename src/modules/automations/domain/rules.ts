/**
 * Automation catalogue (docs/AUTOMATION_ENGINE.md §1). Timings are validated here (forms) and again by the database
 * (`is_valid_automation_timing`). Purposes feed the Messaging Policy Engine: maintenance is treated as marketing.
 */
export const AUTOMATION_KEYS = [
  "appointment_confirmation",
  "appointment_reminder",
  "attendance_confirmation",
  "appointment_rescheduled",
  "appointment_cancelled",
  "post_appointment_followup",
  "maintenance_reminder",
] as const;
export type AutomationKey = (typeof AUTOMATION_KEYS)[number];

export type AutomationPurpose = "transactional_proactive" | "followup" | "marketing";

export const AUTOMATION_PURPOSE: Record<AutomationKey, AutomationPurpose> = {
  appointment_confirmation: "transactional_proactive",
  appointment_reminder: "transactional_proactive",
  attendance_confirmation: "transactional_proactive",
  appointment_rescheduled: "transactional_proactive",
  appointment_cancelled: "transactional_proactive",
  post_appointment_followup: "followup",
  maintenance_reminder: "marketing",
};

export type TimingKind = "none" | "offsets" | "offset" | "delay";
export const TIMING_KIND: Record<AutomationKey, TimingKind> = {
  appointment_confirmation: "none",
  appointment_reminder: "offsets",
  attendance_confirmation: "offset",
  appointment_rescheduled: "none",
  appointment_cancelled: "none",
  post_appointment_followup: "delay",
  maintenance_reminder: "none",
};

export const TIMING_LIMITS = {
  offsets: { min: 30, max: 10080, maxCount: 3 },
  offset: { min: 60, max: 10080 },
  delay: { min: 60, max: 20160 },
} as const;

export type Timing = { offsets_minutes?: number[]; offset_minutes?: number; delay_minutes?: number };

const int = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Same rules as the database check; returns null when valid, else an error code for the form. */
export function validateTiming(key: AutomationKey, timing: Timing): "invalidTiming" | null {
  const kind = TIMING_KIND[key];
  const keys = Object.keys(timing);
  switch (kind) {
    case "none":
      return keys.length === 0 ? null : "invalidTiming";
    case "offsets": {
      const o = timing.offsets_minutes;
      const { min, max, maxCount } = TIMING_LIMITS.offsets;
      if (keys.length !== 1 || !Array.isArray(o) || o.length < 1 || o.length > maxCount) return "invalidTiming";
      if (!o.every((v) => int(v) && v >= min && v <= max)) return "invalidTiming";
      return new Set(o).size === o.length ? null : "invalidTiming";
    }
    case "offset": {
      const v = timing.offset_minutes;
      return keys.length === 1 && int(v) && v >= TIMING_LIMITS.offset.min && v <= TIMING_LIMITS.offset.max
        ? null
        : "invalidTiming";
    }
    case "delay": {
      const v = timing.delay_minutes;
      return keys.length === 1 && int(v) && v >= TIMING_LIMITS.delay.min && v <= TIMING_LIMITS.delay.max
        ? null
        : "invalidTiming";
    }
  }
}
