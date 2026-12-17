import { z } from "zod";
import type { AiAction } from "./permissions";

/**
 * Tool catalogue (docs/AI_ARCHITECTURE.md §7). Arguments never carry a workspace or client id: both come from the
 * run context on the server. Every argument is validated with Zod before anything runs.
 */
const uuid = z.uuid();
const serviceIds = z.array(uuid).min(1).max(5);

export const TOOL_ARGS = {
  get_business_information: z.object({}).strict(),
  search_knowledge: z.object({ query: z.string().trim().min(1).max(200) }).strict(),
  get_available_services: z.object({}).strict(),
  check_availability: z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      serviceIds,
      around: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .optional(),
    })
    .strict(),
  calculate_appointment_quote: z.object({ serviceIds }).strict(),
  create_appointment: z.object({ serviceIds, startAt: z.iso.datetime({ offset: true }) }).strict(),
  list_my_appointments: z.object({}).strict(),
  cancel_appointment: z.object({ appointmentId: uuid }).strict(),
  suggest_client_memory: z
    .object({
      category: z.enum([
        "aesthetic_preference",
        "color_preference",
        "shape_preference",
        "service_preference",
        "schedule_preference",
        "communication_preference",
        "product_restriction",
        "personal_preference",
        "other",
      ]),
      title: z.string().trim().min(1).max(120),
      content: z.string().trim().max(500).default(""),
    })
    .strict(),
  request_manual_quote: z.object({ serviceIds: z.array(uuid).max(5).default([]) }).strict(),
  handoff_to_human: z
    .object({
      reason: z.enum([
        "client_asks_human",
        "complaint",
        "health_topic",
        "out_of_scope",
        "low_confidence",
        "tool_failures",
      ]),
    })
    .strict(),
} as const;

export type ToolName = keyof typeof TOOL_ARGS;
export const TOOL_NAMES = Object.keys(TOOL_ARGS) as ToolName[];

/** Permission action checked for each tool; null = always allowed (handoff). */
export const TOOL_ACTION: Record<ToolName, AiAction | null> = {
  get_business_information: "answer_faq",
  search_knowledge: "answer_faq",
  get_available_services: "recommend_service",
  check_availability: "consult_availability",
  calculate_appointment_quote: "calculate_quote",
  create_appointment: "create_appointment",
  list_my_appointments: "consult_availability",
  cancel_appointment: "cancel_appointment",
  suggest_client_memory: "suggest_memory",
  request_manual_quote: "request_manual_quote",
  handoff_to_human: null,
};

export const WRITE_TOOLS: ToolName[] = [
  "create_appointment",
  "cancel_appointment",
  "suggest_client_memory",
  "request_manual_quote",
  "handoff_to_human",
];

const DESCRIPTIONS: Record<ToolName, string> = {
  get_business_information: "Business name, address, opening hours and cancellation/reschedule policies.",
  search_knowledge:
    "Search the professional's FAQ entries. Use for questions about the business not covered by other tools.",
  get_available_services: "Active services with duration and price (or manual quote). Returns service ids.",
  check_availability:
    "Free start times on a local date (YYYY-MM-DD) for the given service ids. Max 5 slots; pass `around` (HH:MM) to get the ones closest to the client's preferred time.",
  calculate_appointment_quote:
    "Total price and duration for the given service ids. No price for manual-quote services.",
  create_appointment:
    "Book the given services at a startAt returned by check_availability. Only tell the client it is booked if this returns status confirmed.",
  list_my_appointments: "Upcoming appointments of the client in this conversation.",
  cancel_appointment: "Cancel one of the client's upcoming appointments (id from list_my_appointments).",
  suggest_client_memory:
    "Suggest a preference the client stated (e.g. favourite colour). The professional reviews it. Never health data.",
  request_manual_quote: "Ask the professional for a custom quote/design. The professional answers the client.",
  handoff_to_human:
    "Hand the conversation to the professional: client asks for a person, complaint, health/allergy topic, out of scope, or you are unsure.",
};

function jsonSchema(schema: z.ZodType) {
  const json = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  delete json.$schema;
  return { type: "object" as const, properties: {}, ...json } as {
    type: "object";
    properties: Record<string, unknown>;
  } & Record<string, unknown>;
}

export const TOOL_DEFINITIONS = TOOL_NAMES.map((name) => ({
  name,
  description: DESCRIPTIONS[name],
  parameters: jsonSchema(TOOL_ARGS[name]),
}));

/** Arguments safe to store in ai_actions: ids, dates and enums only (no free text). */
export function redactArguments(name: ToolName, args: Record<string, unknown>): Record<string, unknown> {
  switch (name) {
    case "search_knowledge":
      return { queryLength: String(args.query ?? "").length };
    case "suggest_client_memory":
      return { category: args.category };
    default:
      return args;
  }
}
