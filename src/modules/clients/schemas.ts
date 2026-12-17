import { z } from "zod";

const optional = (max: number) => z.string().trim().max(max, "tooLong");

/** Minimal client record (Phase 3). Phone is normalised to E.164 on the server with the workspace country. */
export const clientSchema = z.object({
  fullName: z.string().trim().min(1, "required").max(120, "tooLong"),
  preferredName: optional(60),
  phone: optional(40),
  email: z.union([z.literal(""), z.email("email").max(254, "tooLong")]),
  preferredLocale: z.enum(["", "pt-BR", "ja-JP"], "invalidOption"),
  extraMinutesDefault: z.coerce.number("numberRange").int("numberRange").min(0, "numberRange").max(240, "numberRange"),
  expectedVersion: z.number().int().positive().optional(),
});
export type ClientInput = z.input<typeof clientSchema>;
