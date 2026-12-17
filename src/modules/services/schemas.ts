import { z } from "zod";

/** Messages are keys in the `validation` namespace. Prices are typed in major units and converted on the server. */
const name = z.string().trim().max(120, "tooLong");
const description = z.string().trim().max(1000, "tooLong");
export const PRICE_PATTERN = /^\d{1,9}([.,]\d{1,2})?$/;
const price = z
  .string()
  .trim()
  .refine((v) => v === "" || PRICE_PATTERN.test(v), "priceFormat");
const int = (min: number, max: number) =>
  z.coerce.number("numberRange").int("numberRange").min(min, "numberRange").max(max, "numberRange");

const atLeastOneName = (v: { namePt: string; nameJa: string }) => v.namePt !== "" || v.nameJa !== "";

export const serviceSchema = z
  .object({
    namePt: name,
    nameJa: name,
    descriptionPt: description,
    descriptionJa: description,
    price,
    requiresManualQuote: z.boolean(),
    durationMinutes: int(5, 600),
    bufferMinutes: int(0, 240),
    maintenanceIntervalDays: z
      .union([z.literal(""), z.null(), int(1, 365)])
      .transform((v) => (v === "" ? null : v)),
    isActive: z.boolean(),
    addonIds: z.array(z.uuid()).max(50),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine(atLeastOneName, { path: ["namePt"], message: "nameRequired" })
  .refine((v) => v.requiresManualQuote || v.price !== "", { path: ["price"], message: "priceRequired" });
export type ServiceInput = z.input<typeof serviceSchema>;

export const addonSchema = z
  .object({
    namePt: name,
    nameJa: name,
    price: price.refine((v) => v !== "", "priceRequired"),
    durationMinutes: int(0, 240),
    isActive: z.boolean(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine(atLeastOneName, { path: ["namePt"], message: "nameRequired" });
export type AddonInput = z.input<typeof addonSchema>;
