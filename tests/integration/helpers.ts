import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const SECRET_KEY = process.env.SUPABASE_SECRET_KEY ?? "";

export function serviceClient(): SupabaseClient<Database> {
  if (!SECRET_KEY) throw new Error("SUPABASE_SECRET_KEY missing — run `supabase start` and load .env.local");
  return createClient<Database>(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function anonClient(): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
export const PASSWORD = "manicure2026x";

/** Creates a confirmed user (admin API) and returns a client signed in as that user. */
export async function signedInUser(tag: string, metadata: Record<string, unknown> = {}) {
  const email = uniqueEmail(tag);
  const admin = serviceClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInError) throw signInError;
  return { client, userId: data.user.id, email };
}
