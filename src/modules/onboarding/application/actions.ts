"use server";

import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateProfile } from "@/modules/auth";
import { saveService } from "@/modules/services";
import {
  createWorkspace,
  getWorkspaceContext,
  mapDbError,
  saveWorkingHours,
  updateAppointmentRules,
  updateBusinessInfo,
  updateRegionalSettings,
  type WorkspaceContext,
} from "@/modules/workspaces";
import { SKIPPABLE_STEPS, nextStep, toSlug, type OnboardingStep } from "../domain/steps";

const log = logger.child({ module: "onboarding" });
type StepResult = ActionResult<{ redirectTo: string }>;

/** Locale-less path to the next pending step, or the dashboard when this release's steps are done. */
function nextPath(progress: { completed_steps: string[]; skipped_steps: string[] }): string {
  const step = nextStep({
    completedSteps: progress.completed_steps as OnboardingStep[],
    skippedSteps: progress.skipped_steps as OnboardingStep[],
  });
  return step ? `/app/onboarding/${toSlug(step)}` : "/app/dashboard?setup=1";
}

async function complete(ctx: WorkspaceContext, step: OnboardingStep, skip = false): Promise<StepResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("complete_onboarding_step", {
    p_workspace_id: ctx.workspace.id,
    p_step: step,
    p_skip: skip,
  });
  if (error || !data) {
    const code = error ? mapDbError(error) : "INTERNAL";
    if (code === "INTERNAL") log.error({ code: error?.code, step }, "complete_onboarding_step failed");
    return fail(code);
  }
  return ok({ redirectTo: nextPath(data) });
}

async function requireContext(): Promise<WorkspaceContext | ActionResult<never>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return resolved.context;
}
const isFailure = (v: WorkspaceContext | ActionResult<never>): v is ActionResult<never> => "ok" in v;

/** Step 1: name + interface language. Moves to step 2 in the chosen language. */
export async function savePersonalInfoStep(input: unknown): Promise<StepResult> {
  const result = await updateProfile(input);
  if (!result.ok) return result;
  return ok({ redirectTo: `/${result.data.uiLocale}/app/onboarding/business-info` });
}

/** Step 2: creates the workspace on first submit, updates it afterwards. */
export async function saveBusinessInfoStep(input: unknown): Promise<StepResult> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) {
    const created = await createWorkspace(resolved.user.uiLocale, input);
    if (!created.ok) return created;
    return ok({ redirectTo: "/app/onboarding/regional-settings" });
  }
  const updated = await updateBusinessInfo(resolved.context, input);
  if (!updated.ok) return updated;
  return ok({ redirectTo: "/app/onboarding/regional-settings" });
}

export async function saveRegionalSettingsStep(input: unknown): Promise<StepResult> {
  const ctx = await requireContext();
  if (isFailure(ctx)) return ctx;
  const saved = await updateRegionalSettings(ctx, input);
  if (!saved.ok) return saved;
  return complete(ctx, "regional_settings");
}

export async function saveWorkingHoursStep(input: unknown): Promise<StepResult> {
  const ctx = await requireContext();
  if (isFailure(ctx)) return ctx;
  const saved = await saveWorkingHours(ctx, input);
  if (!saved.ok) return saved;
  return complete(ctx, "working_hours");
}

export async function saveAppointmentRulesStep(input: unknown): Promise<StepResult> {
  const ctx = await requireContext();
  if (isFailure(ctx)) return ctx;
  const saved = await updateAppointmentRules(ctx, input);
  if (!saved.ok) return saved;
  return complete(ctx, "appointment_rules");
}

/** Step 4: creates a service, then completes the step (the database requires one active service). */
export async function saveServiceStep(input: unknown): Promise<StepResult> {
  const ctx = await requireContext();
  if (isFailure(ctx)) return ctx;
  const saved = await saveService(ctx, null, input);
  if (!saved.ok) return saved;
  return complete(ctx, "services");
}

/** Step 4 when services already exist. */
export async function continueServicesStep(): Promise<StepResult> {
  const ctx = await requireContext();
  if (isFailure(ctx)) return ctx;
  return complete(ctx, "services");
}

/** "Do this later": only optional steps; they stay editable in Settings. */
export async function skipStepAction(step: string): Promise<StepResult> {
  if (!SKIPPABLE_STEPS.has(step as OnboardingStep)) return fail("VALIDATION_FAILED");
  const ctx = await requireContext();
  if (isFailure(ctx)) return ctx;
  return complete(ctx, step as OnboardingStep, true);
}
