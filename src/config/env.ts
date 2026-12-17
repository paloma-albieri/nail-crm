import { z } from "zod";

/**
 * Public env (safe for the browser). NEXT_PUBLIC_* values are inlined at build time,
 * so they must be referenced literally.
 */
const publicSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(10),
});

export type PublicEnv = z.infer<typeof publicSchema>;

export function getPublicEnv(): PublicEnv {
  return publicSchema.parse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

export const serverSchema = z
  .object({
    APP_ENV: z.enum(["development", "test", "preview", "staging", "production"]).default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    SUPABASE_SECRET_KEY: z.string().min(10).optional(),
    MESSAGING_SANDBOX_ENABLED: z.enum(["true", "false"]).default("false"),
    AI_PROVIDER: z.enum(["openai", "sandbox"]).default("sandbox"),
    // Envelope key for provider credentials (ADR-0008): base64 of 32 random bytes + an id for rotation.
    CREDENTIALS_ENCRYPTION_KEY: z.string().min(40).optional(),
    CREDENTIALS_ENCRYPTION_KEY_ID: z.string().min(1).max(40).default("dev-1"),
    // Bearer secret for the worker endpoint (cron / pg_net). Unset = endpoint disabled.
    WORKER_SHARED_SECRET: z.string().min(16).optional(),
    META_APP_SECRET: z.string().min(8).optional(),
    META_WEBHOOK_VERIFY_TOKEN: z.string().min(8).optional(),
    INSTAGRAM_APP_SECRET: z.string().min(8).optional(),
    META_GRAPH_API_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .default("v26.0"),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV === "production") {
      if (env.MESSAGING_SANDBOX_ENABLED === "true") {
        ctx.addIssue({ code: "custom", path: ["MESSAGING_SANDBOX_ENABLED"], message: "must be false in production" });
      }
      if (!env.CREDENTIALS_ENCRYPTION_KEY) {
        ctx.addIssue({ code: "custom", path: ["CREDENTIALS_ENCRYPTION_KEY"], message: "required in production" });
      }
      if (env.AI_PROVIDER === "sandbox") {
        ctx.addIssue({
          code: "custom",
          path: ["AI_PROVIDER"],
          message: "sandbox provider is not allowed in production",
        });
      }
    }
  });

export type ServerEnv = z.infer<typeof serverSchema>;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  return serverSchema.parse(source);
}
