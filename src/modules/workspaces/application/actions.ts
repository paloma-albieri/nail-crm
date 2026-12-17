"use server";

import { fail, type ActionResult } from "@/lib/result";
import {
  saveWorkingHours,
  switchActiveWorkspace,
  updateAppointmentRules,
  updateBusinessProfile,
  updateRegionalSettings,
} from "./commands";
import { getWorkspaceContext } from "./context";

/** Settings server actions. The workspace is always resolved server-side from the session (never an argument). */
async function withContext<T>(
  run: (
    ctx: NonNullable<NonNullable<Awaited<ReturnType<typeof getWorkspaceContext>>>["context"]>,
  ) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

export async function updateBusinessProfileAction(input: unknown) {
  return withContext((ctx) => updateBusinessProfile(ctx, input));
}

export async function updateRegionalSettingsAction(input: unknown) {
  return withContext((ctx) => updateRegionalSettings(ctx, input));
}

export async function updateAppointmentRulesAction(input: unknown) {
  return withContext((ctx) => updateAppointmentRules(ctx, input));
}

export async function saveWorkingHoursAction(input: unknown) {
  return withContext((ctx) => saveWorkingHours(ctx, input));
}

export async function switchWorkspaceAction(workspaceId: string) {
  return withContext((ctx) => switchActiveWorkspace(ctx, workspaceId));
}
