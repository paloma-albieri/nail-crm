import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/config/env";
import { getServerEnv } from "@/config/server-env";
import type { Database } from "@/types/database";

/**
 * Service-role client: BYPASSES Row Level Security.
 * Only for workers, webhooks and audited platform operations — never for user-initiated reads.
 * The `server-only` import guarantees a build error if this module reaches a client bundle.
 */
export function createSupabaseServiceClient() {
  const secret = getServerEnv().SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not configured");
  return createClient<Database>(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
