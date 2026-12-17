import { z } from "zod";
import { locales } from "@/i18n/routing";
import { COUNTRIES, CURRENCIES, isTimezoneForCountry } from "./domain/regional";
import { MAX_INTERVALS_PER_DAY, WEEKDAYS, findOverlap, isTime, toMinutes } from "./domain/working-hours";

/** Messages are keys in the `validation` namespace (same schema on client and server). */
const businessName = z.string().trim().min(1, "businessNameLength").max(120, "businessNameLength");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => (v === "" ? null : v))
    .nullable();

export const businessInfoSchema = z.object({
  name: businessName,
  description: optionalText(1000),
});

export const addressSchema = z.object({
  line1: optionalText(200),
  line2: optionalText(200),
  city: optionalText(100),
  region: optionalText(100),
  postalCode: optionalText(20),
});

export const businessProfileSchema = businessInfoSchema.extend({
  address: addressSchema,
  expectedVersion: z.number().int().positive(),
});

export const regionalSettingsSchema = z
  .object({
    countryCode: z.enum(COUNTRIES, "required"),
    locale: z.enum(locales, "required"),
    currency: z.enum(CURRENCIES, "required"),
    timezone: z.string().min(1, "required"),
  })
  // Currency and language stay independent from country (BR-010); timezone must be one of the country's zones.
  .refine((v) => isTimezoneForCountry(v.countryCode, v.timezone), { path: ["timezone"], message: "timezoneCountry" });

export const MIN_LEAD_OPTIONS = [0, 30, 60, 120, 240, 720, 1440, 2880] as const;
export const GRANULARITY_OPTIONS = [5, 10, 15, 20, 30, 60] as const;
export const HOLD_OPTIONS = [30, 60, 120, 240, 720, 1440] as const;

const oneOf = <T extends readonly number[]>(options: T) =>
  z.coerce.number().refine((v) => (options as readonly number[]).includes(v), "invalidOption");
const hours = z.coerce.number("numberRange").int("numberRange").min(0, "numberRange").max(168, "numberRange");

export const appointmentRulesSchema = z.object({
  minLeadMinutes: oneOf(MIN_LEAD_OPTIONS),
  maxLeadDays: z.coerce.number("numberRange").int("numberRange").min(1, "numberRange").max(365, "numberRange"),
  slotGranularityMinutes: oneOf(GRANULARITY_OPTIONS),
  pendingHoldMinutes: oneOf(HOLD_OPTIONS),
  autoConfirm: z.boolean(),
  cancellationNoticeHours: hours,
  rescheduleNoticeHours: hours,
  expectedVersion: z.number().int().positive(),
});

const intervalSchema = z
  .object({ start: z.string().refine(isTime, "time"), end: z.string().refine(isTime, "time") })
  .refine((iv) => !isTime(iv.start) || !isTime(iv.end) || toMinutes(iv.start) < toMinutes(iv.end), {
    path: ["end"],
    message: "endAfterStart",
  });

const daySchema = z
  .object({
    weekday: z.union(WEEKDAYS.map((d) => z.literal(d))),
    enabled: z.boolean(),
    intervals: z.array(intervalSchema).min(1, "required").max(MAX_INTERVALS_PER_DAY, "tooManyIntervals"),
  })
  .superRefine((day, ctx) => {
    if (!day.enabled) return;
    const overlap = findOverlap(day.intervals);
    if (overlap >= 0) ctx.addIssue({ code: "custom", path: ["intervals", overlap, "start"], message: "overlap" });
  });

export const workingHoursSchema = z
  .object({ days: z.array(daySchema).length(7) })
  .refine((v) => new Set(v.days.map((d) => d.weekday)).size === 7, { path: ["days"], message: "required" });

export const workingHoursSubmitSchema = workingHoursSchema.refine((v) => v.days.some((d) => d.enabled), {
  path: ["days"],
  message: "atLeastOneDay",
});

export type BusinessInfoInput = z.input<typeof businessInfoSchema>;
export type BusinessProfileInput = z.input<typeof businessProfileSchema>;
export type RegionalSettingsInput = z.input<typeof regionalSettingsSchema>;
export type AppointmentRulesInput = z.input<typeof appointmentRulesSchema>;
export type WorkingHoursInput = z.input<typeof workingHoursSchema>;
