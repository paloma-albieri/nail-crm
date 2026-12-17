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
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV === "production") {
      if (env.MESSAGING_SANDBOX_ENABLED === "true") {
        ctx.addIssue({ code: "custom", path: ["MESSAGING_SANDBOX_ENABLED"], message: "must be false in production" });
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
