import { z } from "zod";

/**
 * Operational rules stored in `client_memory.structured_value` (docs/CUSTOMER_MEMORY_ENGINE.md §5).
 * Mirrors `public.is_valid_operational_rule()`; the database is the authority. Services are referenced by id.
 */
const appliesTo = z
  .object({ serviceIds: z.array(z.uuid()).max(50) })
  .partial()
  .nullish();

export const operationalRuleSchema = z.discriminatedUnion("type", [
  z.object({
    schemaVersion: z.literal(1),
    type: z.literal("additional_appointment_duration"),
    minutes: z.number().int().min(5).max(240).multipleOf(5),
    appliesTo,
  }),
  z.object({ schemaVersion: z.literal(1), type: z.literal("requires_manual_approval"), appliesTo }),
  z.object({
    schemaVersion: z.literal(1),
    type: z.literal("preferred_daypart"),
    dayparts: z.array(z.enum(["morning", "afternoon", "evening"])).min(1),
  }),
  z.object({ schemaVersion: z.literal(1), type: z.literal("do_not_contact_proactively") }),
]);
export type OperationalRule = z.infer<typeof operationalRuleSchema>;
export const RULE_TYPES = [
  "additional_appointment_duration",
  "requires_manual_approval",
  "preferred_daypart",
  "do_not_contact_proactively",
] as const;

export function parseRules(values: unknown[]): OperationalRule[] {
  return values.flatMap((v) => {
    const parsed = operationalRuleSchema.safeParse(v);
    return parsed.success ? [parsed.data] : [];
  });
}

function applies(rule: { appliesTo?: { serviceIds?: string[] | undefined } | null | undefined }, serviceIds: string[]) {
  const ids = rule.appliesTo?.serviceIds ?? [];
  return ids.length === 0 || ids.some((id) => serviceIds.includes(id));
}

/** Extra minutes from approved rules for the selected services (mirrors `_book_appointment`, BR-054). */
export function ruleExtraMinutes(rules: OperationalRule[], serviceIds: string[]): number {
  return rules.reduce(
    (sum, r) => (r.type === "additional_appointment_duration" && applies(r, serviceIds) ? sum + r.minutes : sum),
    0,
  );
}

export function ruleRequiresManualApproval(rules: OperationalRule[], serviceIds: string[]): boolean {
  return rules.some((r) => r.type === "requires_manual_approval" && applies(r, serviceIds));
}
