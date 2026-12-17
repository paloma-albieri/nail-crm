import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";

/** Browser client. Only ever uses the publishable key; RLS protects every table. */
export function createSupabaseBrowserClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
