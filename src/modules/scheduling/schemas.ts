import { z } from "zod";
import { APPOINTMENT_STATUSES } from "./domain/status";

const uuid = z.uuid("required");
const idempotencyKey = z.string().min(8).max(200);
const instant = z.iso.datetime({ offset: true, message: "required" });
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time");

export const bookingSchema = z.object({
  clientId: uuid,
  serviceIds: z.array(uuid).min(1, "pickService").max(10),
  addonIds: z.array(uuid).max(20),
  startAt: instant,
  notes: z.string().trim().max(2000, "tooLong"),
  override: z.boolean(),
  idempotencyKey,
});
export type BookingInput = z.input<typeof bookingSchema>;

export const transitionSchema = z.object({
  appointmentId: uuid,
  to: z.enum(APPOINTMENT_STATUSES),
  expectedVersion: z.number().int().positive(),
  reason: z.string().trim().max(500, "tooLong"),
});

export const rescheduleSchema = z.object({
  appointmentId: uuid,
  startAt: instant,
  expectedVersion: z.number().int().positive(),
  override: z.boolean(),
  idempotencyKey,
});

export const slotQuerySchema = z.object({
  date: dateKey,
  serviceIds: z.array(uuid).min(1).max(10),
  addonIds: z.array(uuid).max(20),
  clientId: uuid.nullable(),
  excludeAppointmentId: uuid.nullable(),
});
export type SlotQueryInput = z.input<typeof slotQuerySchema>;

export const BLOCK_KINDS = ["break", "day_off", "holiday", "manual"] as const;

export const blockSchema = z
  .object({
    kind: z.enum(BLOCK_KINDS, "invalidOption"),
    startDate: dateKey,
    startTime: time,
    endDate: dateKey,
    endTime: time,
    reason: z.string().trim().max(200, "tooLong"),
  })
  .refine((v) => `${v.endDate}T${v.endTime}` > `${v.startDate}T${v.startTime}`, {
    path: ["endTime"],
    message: "endAfterStart",
  });
export type BlockInput = z.input<typeof blockSchema>;
