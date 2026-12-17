import { AI_ALLOWED_VISIBILITIES, type MemoryCategory, type MemoryRow } from "./types";
import { parseRules, ruleExtraMinutes, ruleRequiresManualApproval } from "./rules";

/**
 * Authorised client context for the AI (docs/CUSTOMER_MEMORY_ENGINE.md §6). Pure part: the server query already
 * selects only allowed rows; this function filters again (defence in depth), ranks, caps and maps to a typed DTO.
 * Private memory never appears; restricted memory only as `requiresProfessionalHandling` (BR-052, T-MEM-01/02).
 */
export type ContextPurpose = "reply_generation" | "booking" | "memory_suggestion" | "playground";

export type AuthorizedClientContext = {
  client: {
    displayName: string;
    preferredLocale: "pt-BR" | "ja-JP" | null;
    isReturning: boolean;
    lastVisitOn: string | null;
  };
  preferences: { id: string; category: MemoryCategory; text: string }[];
  operationalFlags: {
    extraMinutes: number;
    requiresManualApproval: boolean;
    requiresProfessionalHandling: boolean;
    doNotContactProactively: boolean;
  };
  recentServices: { service: string; on: string }[];
  includedMemoryIds: string[];
};

export type ContextInput = {
  purpose: ContextPurpose;
  client: { fullName: string; preferredName: string | null; preferredLocale: "pt-BR" | "ja-JP" | null };
  rows: MemoryRow[];
  hasRestricted: boolean;
  aiProcessingConsent: boolean;
  recentServices: { service: string; on: string }[];
  serviceIds?: string[];
  now: Date;
  maxItems?: number;
  maxTokens?: number;
};

const PURPOSE_WEIGHT: Record<ContextPurpose, Partial<Record<MemoryCategory, number>>> = {
  reply_generation: { communication_preference: 3, aesthetic_preference: 2, color_preference: 2, shape_preference: 2 },
  booking: { schedule_preference: 3, service_preference: 3, product_restriction: 2 },
  memory_suggestion: {},
  playground: {},
};

/** Rough token estimate (chars / 3 keeps CJK text on the safe side). */
const tokens = (text: string) => Math.ceil(text.length / 3);

export function buildContextFromRows(input: ContextInput): AuthorizedClientContext {
  const now = input.now.getTime();
  const usable = input.rows.filter(
    (r) =>
      (AI_ALLOWED_VISIBILITIES as readonly string[]).includes(r.visibility) &&
      r.approvalStatus === "approved" &&
      (r.expiresAt === null || new Date(r.expiresAt).getTime() > now),
  );
  const rules = parseRules(
    usable.filter((r) => r.category === "operational_instruction").map((r) => r.structuredValue),
  );
  const serviceIds = input.serviceIds ?? [];

  const maxItems = input.maxItems ?? 15;
  const maxTokens = input.maxTokens ?? 800;
  const weights = PURPOSE_WEIGHT[input.purpose];
  const preferences: AuthorizedClientContext["preferences"] = [];
  let budget = maxTokens;
  if (input.aiProcessingConsent) {
    const ranked = usable
      // Rules become flags; every other allowed row (personalization or operational text) is a preference.
      .filter((r) => r.category !== "operational_instruction")
      .sort(
        (a, b) => (weights[b.category] ?? 1) - (weights[a.category] ?? 1) || b.updatedAt.localeCompare(a.updatedAt),
      );
    for (const r of ranked) {
      if (preferences.length >= maxItems) break;
      const text = r.content ? `${r.title}: ${r.content}` : r.title;
      if (tokens(text) > budget) continue;
      budget -= tokens(text);
      preferences.push({ id: r.id, category: r.category, text });
    }
  }
  const lastVisitOn = input.recentServices[0]?.on ?? null;
  return {
    client: {
      displayName: input.client.preferredName || input.client.fullName,
      preferredLocale: input.client.preferredLocale,
      isReturning: input.recentServices.length > 0,
      lastVisitOn,
    },
    preferences,
    operationalFlags: {
      extraMinutes: ruleExtraMinutes(rules, serviceIds),
      requiresManualApproval: ruleRequiresManualApproval(rules, serviceIds),
      requiresProfessionalHandling: input.hasRestricted,
      doNotContactProactively: rules.some((r) => r.type === "do_not_contact_proactively"),
    },
    recentServices: input.recentServices.slice(0, 5),
    includedMemoryIds: preferences.map((p) => p.id),
  };
}

/** The only way context text reaches a prompt (Phase 6 uses it). Serialises the DTO, never raw rows. */
export function renderContextForPrompt(ctx: AuthorizedClientContext): string {
  const lines = [
    `Client: ${ctx.client.displayName}${ctx.client.isReturning ? " (returning)" : ""}`,
    ...ctx.preferences.map((p) => `- ${p.text}`),
  ];
  if (ctx.operationalFlags.requiresProfessionalHandling) lines.push("Requires professional handling.");
  if (ctx.operationalFlags.requiresManualApproval) lines.push("Bookings need the professional's approval.");
  return lines.join("\n");
}
