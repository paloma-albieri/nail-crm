import { z } from "zod";
import { locales } from "@/i18n/routing";

/**
 * Validation messages are translation keys under the `validation` namespace,
 * so the same schema validates on the client and on the server in both locales.
 */
export const localeSchema = z.enum(locales);

export const emailSchema = z.string().trim().toLowerCase().min(1, "required").max(254, "email").pipe(z.email("email"));

export const passwordSchema = z
  .string()
  .min(10, "passwordLength")
  .max(128, "passwordLength")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "passwordComplexity");

export const signUpSchema = z.object({
  locale: localeSchema,
  displayName: z.string().trim().min(1, "displayNameLength").max(120, "displayNameLength"),
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.literal(true, "acceptTerms"),
});

export const signInSchema = z.object({
  locale: localeSchema,
  email: emailSchema,
  password: z.string().min(1, "required").max(128, "required"),
  next: z.string().optional(),
});

export const forgotPasswordSchema = z.object({ locale: localeSchema, email: emailSchema });

export const resetPasswordSchema = z.object({ locale: localeSchema, password: passwordSchema });

export type SignUpInput = z.input<typeof signUpSchema>;
export type SignInInput = z.input<typeof signInSchema>;
export type ForgotPasswordInput = z.input<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.input<typeof resetPasswordSchema>;

/** Converts a ZodError into `{ field: [messageKey] }`. */
export function toFieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_form");
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/**
 * Only same-site relative paths under a supported locale are accepted as post-login redirects,
 * preventing open redirects (e.g. "//evil.com" or "https://evil.com").
 */
export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  const [, maybeLocale] = next.split("/");
  if (!maybeLocale || !(locales as readonly string[]).includes(maybeLocale)) return fallback;
  return next;
}

export const profileSchema = z.object({
  displayName: z.string().trim().min(1, "displayNameLength").max(120, "displayNameLength"),
  uiLocale: localeSchema,
});
export type ProfileInput = z.input<typeof profileSchema>;
