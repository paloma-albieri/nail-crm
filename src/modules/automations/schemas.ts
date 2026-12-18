import { z } from "zod";
import { unknownVariables } from "./domain/render";
import { AUTOMATION_KEYS, TIMING_KIND, validateTiming, type AutomationKey, type Timing } from "./domain/rules";

/**
 * Form schemas (same on client and server). No transforms: the server parses the client's output again.
 * Timings are edited in hours and stored in minutes.
 */
export const REMINDER_HOUR_OPTIONS = [1, 2, 3, 6, 12, 24, 48, 72] as const;
export const ATTENDANCE_HOUR_OPTIONS = [2, 3, 6, 12, 24, 48, 72] as const;
export const FOLLOWUP_HOUR_OPTIONS = [2, 6, 12, 24, 48, 72, 168] as const;

/** Hour fields ("" = not used) → stored timing. */
export function toTiming(key: AutomationKey, hours: string[]): Timing {
  const values = hours.filter((h) => h !== "").map((h) => Number(h) * 60);
  switch (TIMING_KIND[key]) {
    case "offsets":
      return { offsets_minutes: values };
    case "offset":
      return values[0] === undefined ? {} : { offset_minutes: values[0] };
    case "delay":
      return values[0] === undefined ? {} : { delay_minutes: values[0] };
    case "none":
      return {};
  }
}

/** Stored timing → hour fields for the form. */
export function toHours(key: AutomationKey, timing: Timing): string[] {
  const h = (m: number | undefined) => (m === undefined ? "" : String(m / 60));
  switch (TIMING_KIND[key]) {
    case "offsets":
      return [0, 1, 2].map((i) => h(timing.offsets_minutes?.[i]));
    case "offset":
      return [h(timing.offset_minutes)];
    case "delay":
      return [h(timing.delay_minutes)];
    case "none":
      return [];
  }
}

export const automationRuleSchema = z
  .object({
    key: z.enum(AUTOMATION_KEYS),
    enabled: z.boolean(),
    hours: z.array(z.string().regex(/^\d{0,3}$/, "invalidTiming")).max(3),
    expectedVersion: z.number().int().min(1),
  })
  .superRefine((v, ctx) => {
    if (validateTiming(v.key, toTiming(v.key, v.hours)))
      ctx.addIssue({ code: "custom", path: ["hours"], message: "invalidTiming" });
  });
export type AutomationRuleInput = z.input<typeof automationRuleSchema>;

export const messageTemplateSchema = z
  .object({
    key: z.enum(AUTOMATION_KEYS),
    locale: z.enum(["pt-BR", "ja-JP"]),
    body: z.string().trim().min(1, "required").max(1000, "tooLong"),
  })
  .superRefine((v, ctx) => {
    if (unknownVariables(v.body).length) ctx.addIssue({ code: "custom", path: ["body"], message: "unknownVariable" });
  });
export type MessageTemplateInput = z.input<typeof messageTemplateSchema>;
