export const MEMORY_CATEGORIES = [
  "aesthetic_preference",
  "color_preference",
  "shape_preference",
  "service_preference",
  "schedule_preference",
  "communication_preference",
  "product_restriction",
  "operational_instruction",
  "commercial_preference",
  "personal_preference",
  "administrative_note",
  "other",
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export const MEMORY_VISIBILITIES = ["personalization", "operational", "private", "restricted"] as const;
export type MemoryVisibility = (typeof MEMORY_VISIBILITIES)[number];

/** The only visibilities that may ever be selected for AI context (docs/CUSTOMER_MEMORY_ENGINE.md §6 step 3). */
export const AI_ALLOWED_VISIBILITIES = [
  "personalization",
  "operational",
] as const satisfies readonly MemoryVisibility[];

export type MemoryRow = {
  id: string;
  category: MemoryCategory;
  visibility: MemoryVisibility;
  source: "professional" | "client" | "ai_suggestion" | "appointment_history";
  approvalStatus: "pending" | "approved" | "rejected" | "archived";
  title: string;
  content: string | null;
  structuredValue: unknown;
  confidence: number | null;
  expiresAt: string | null;
  updatedAt: string;
  version: number;
};
