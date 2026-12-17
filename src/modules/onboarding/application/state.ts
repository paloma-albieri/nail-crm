import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/modules/workspaces";
import type { OnboardingProgress, OnboardingStep } from "../domain/steps";

export async function getOnboardingProgress(ctx: WorkspaceContext | null): Promise<OnboardingProgress | null> {
  if (!ctx) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("onboarding_progress")
    .select("completed_steps, skipped_steps")
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (error) throw new Error(`failed to load onboarding progress: ${error.code}`);
  if (!data) return { completedSteps: [], skippedSteps: [] };
  return {
    completedSteps: data.completed_steps as OnboardingStep[],
    skippedSteps: data.skipped_steps as OnboardingStep[],
  };
}
