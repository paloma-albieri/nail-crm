import { z } from "zod";

const optional = (max: number) => z.string().trim().max(max, "tooLong");

/** Client record (Phase 3, birth date added in Phase 4). Phone is normalised to E.164 on the server with the workspace country. */
export const clientSchema = z.object({
  fullName: z.string().trim().min(1, "required").max(120, "tooLong"),
  preferredName: optional(60),
  phone: optional(40),
  email: z.union([z.literal(""), z.email("email").max(254, "tooLong")]),
  preferredLocale: z.enum(["", "pt-BR", "ja-JP"], "invalidOption"),
  birthDate: z.union([z.literal(""), z.iso.date("date")]),
  extraMinutesDefault: z.coerce.number("numberRange").int("numberRange").min(0, "numberRange").max(240, "numberRange"),
  expectedVersion: z.number().int().positive().optional(),
});
export type ClientInput = z.input<typeof clientSchema>;

export const CHANNELS = ["whatsapp", "instagram", "line"] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * Manual identity link by the professional (verification `professional_verified`). Channel-verified links are only
 * created by the messaging webhooks (Phase 5); the database refuses them from users.
 */
export const identitySchema = z.object({
  channel: z.enum(CHANNELS, "invalidOption"),
  externalUserId: z.string().trim().min(1, "required").max(200, "tooLong"),
  displayName: optional(120),
});
export type IdentityInput = z.input<typeof identitySchema>;

export const CONSENT_PURPOSES = [
  "messaging_transactional",
  "messaging_marketing",
  "ai_processing",
  "photo_storage",
  "sensitive_data",
  "cross_border_transfer",
] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export const consentSchema = z.object({
  purpose: z.enum(CONSENT_PURPOSES, "invalidOption"),
  granted: z.boolean(),
  note: optional(500),
});
export type ConsentInput = z.input<typeof consentSchema>;
