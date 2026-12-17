import { z } from "zod";
import { AI_ACTIONS, AUTONOMY_MODES, PERMISSIONS } from "./domain/permissions";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => (v === "" ? null : v))
    // The client submits the parsed output (null for empty) and the server parses it again.
    .nullable();

export const aiSettingsSchema = z.object({
  assistantName: z.string().trim().min(1, "required").max(40, "tooLong"),
  tonePreset: z.enum(["friendly", "elegant", "professional", "casual"]),
  formalityLevel: z.enum(["casual", "polite", "formal"]),
  emojiFrequency: z.enum(["none", "low", "medium"]),
  responseLength: z.enum(["short", "medium"]),
  greetingPt: optionalText(300),
  greetingJa: optionalText(300),
  descriptionPt: optionalText(1000),
  descriptionJa: optionalText(1000),
  autonomyMode: z.enum(AUTONOMY_MODES),
  permissions: z.partialRecord(z.enum(AI_ACTIONS), z.enum(PERMISSIONS)).default({}),
  handoffRules: z
    .object({
      client_asks_human: z.boolean(),
      complaint: z.boolean(),
      health_topic: z.literal(true), // health topics are always handed off (D-10)
    })
    .partial()
    .default({}),
});
export type AiSettingsInput = z.input<typeof aiSettingsSchema>;

export const knowledgeSchema = z.object({
  locale: z.enum(["pt-BR", "ja-JP"]),
  question: z.string().trim().min(3, "tooShort").max(300, "tooLong"),
  answer: z.string().trim().min(1, "required").max(2000, "tooLong"),
  // Comma-separated text from the form; the already-parsed array when the server parses the client output again.
  tags: z
    .union([
      z.array(z.string().trim().min(1).max(40, "tooLong")).max(10, "tooLong"),
      z
        .string()
        .trim()
        .max(200, "tooLong")
        .transform((v) =>
          v
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 10),
        ),
    ])
    .default([]),
  isActive: z.boolean().default(true),
});
export type KnowledgeInput = z.input<typeof knowledgeSchema>;

export const playgroundSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(1000) }))
    .min(1)
    .max(20)
    .refine((m) => m.at(-1)?.role === "user", "lastMustBeClient"),
});
export type PlaygroundInput = z.input<typeof playgroundSchema>;
