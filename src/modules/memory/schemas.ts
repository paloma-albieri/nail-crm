import { z } from "zod";
import { MEMORY_CATEGORIES, MEMORY_VISIBILITIES } from "./domain/types";

/** Rule types offered in the form (preferred_daypart arrives with the AI scheduling assistant). */
export const FORM_RULE_TYPES = [
  "additional_appointment_duration",
  "requires_manual_approval",
  "do_not_contact_proactively",
] as const;

/** Professional memory form. Operational rules are built from simple fields and validated again on the server. */
export const memorySchema = z
  .object({
    category: z.enum(MEMORY_CATEGORIES, "invalidOption"),
    visibility: z.enum(MEMORY_VISIBILITIES, "invalidOption"),
    title: z.string().trim().min(1, "required").max(120, "tooLong"),
    content: z.string().trim().max(2000, "tooLong"),
    ruleType: z.enum(["", ...FORM_RULE_TYPES], "invalidOption"),
    ruleMinutes: z.union([z.literal(""), z.coerce.number().int().min(5, "numberRange").max(240, "numberRange")]),
    ruleServiceIds: z.array(z.uuid()).max(50),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine((v) => v.visibility !== "restricted" || v.content !== "", { path: ["content"], message: "required" })
  .refine((v) => v.category !== "operational_instruction" || v.ruleType !== "", {
    path: ["ruleType"],
    message: "required",
  })
  .refine((v) => v.ruleType !== "additional_appointment_duration" || v.ruleMinutes !== "", {
    path: ["ruleMinutes"],
    message: "required",
  })
  .refine(
    (v) => v.category !== "operational_instruction" || v.visibility === "operational" || v.visibility === "private",
    { path: ["visibility"], message: "invalidOption" },
  );
export type MemoryInput = z.input<typeof memorySchema>;

export function toStructuredValue(v: z.output<typeof memorySchema>): Record<string, unknown> | null {
  if (v.category !== "operational_instruction" || v.ruleType === "") return null;
  const appliesTo = v.ruleServiceIds.length ? { serviceIds: v.ruleServiceIds } : undefined;
  switch (v.ruleType) {
    case "additional_appointment_duration":
      return {
        schemaVersion: 1,
        type: v.ruleType,
        minutes: Number(v.ruleMinutes),
        ...(appliesTo ? { appliesTo } : {}),
      };
    case "requires_manual_approval":
      return { schemaVersion: 1, type: v.ruleType, ...(appliesTo ? { appliesTo } : {}) };
    case "do_not_contact_proactively":
      return { schemaVersion: 1, type: v.ruleType };
  }
}
