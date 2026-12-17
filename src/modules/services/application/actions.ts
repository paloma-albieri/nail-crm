"use server";

import { fail, ok, type ActionResult } from "@/lib/result";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import { archiveAddon, archiveService, saveAddon, saveService } from "./commands";

async function withContext<T>(run: (ctx: WorkspaceContext) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

const isId = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Create (serviceId null) returns a redirect to the list; edit returns the new version. */
export async function saveServiceAction(serviceId: string | null, input: unknown) {
  if (serviceId !== null && !isId(serviceId)) return fail("NOT_FOUND");
  return withContext<{ redirectTo?: string; version?: number; id?: string }>(async (ctx) => {
    const result = await saveService(ctx, serviceId, input);
    if (!result.ok) return result;
    return serviceId === null ? ok({ redirectTo: "/app/services" }) : ok({ version: result.data.version });
  });
}

export async function archiveServiceAction(serviceId: string) {
  if (!isId(serviceId)) return fail("NOT_FOUND");
  return withContext(async (ctx) => {
    const result = await archiveService(ctx, serviceId);
    return result.ok ? ok({ redirectTo: "/app/services" }) : result;
  });
}

export async function saveAddonAction(addonId: string | null, input: unknown) {
  if (addonId !== null && !isId(addonId)) return fail("NOT_FOUND");
  return withContext<{ redirectTo?: string; version?: number; id?: string }>(async (ctx) => {
    const result = await saveAddon(ctx, addonId, input);
    if (!result.ok) return result;
    return addonId === null ? ok({ redirectTo: "/app/services?tab=addons" }) : ok({ version: result.data.version });
  });
}

export async function archiveAddonAction(addonId: string) {
  if (!isId(addonId)) return fail("NOT_FOUND");
  return withContext(async (ctx) => {
    const result = await archiveAddon(ctx, addonId);
    return result.ok ? ok({ redirectTo: "/app/services?tab=addons" }) : result;
  });
}
