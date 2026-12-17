import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type PendingAccountDeletion = { id: string; dueAt: string; requestedAt: string };

/** The signed-in user's open account-deletion request (RLS: own requests only). */
export const getPendingAccountDeletion = cache(async (): Promise<PendingAccountDeletion | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("privacy_requests")
    .select("id, due_at, created_at")
    .eq("subject_type", "account")
    .eq("type", "deletion")
    .eq("status", "in_progress")
    .maybeSingle();
  if (error) throw new Error(`failed to load deletion request: ${error.code}`);
  if (!data?.due_at) return null;
  return { id: data.id, dueAt: data.due_at, requestedAt: data.created_at };
});
