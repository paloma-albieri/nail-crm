"use server";

import { fail, ok, type ActionResult } from "@/lib/result";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import { saveClient } from "./commands";

async function withContext<T>(run: (ctx: WorkspaceContext) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveClientAction(clientId: string | null, input: unknown) {
  if (clientId !== null && !UUID.test(clientId)) return fail("NOT_FOUND");
  return withContext<{ redirectTo?: string; version?: number; id?: string }>(async (ctx) => {
    const result = await saveClient(ctx, clientId, input);
    if (!result.ok) return result;
    return clientId === null
      ? ok({ redirectTo: "/app/clients", id: result.data.id })
      : ok({ version: result.data.version });
  });
}

/** Quick create from the booking form: returns the id instead of redirecting. */
export async function quickCreateClientAction(input: unknown) {
  return withContext((ctx) => saveClient(ctx, null, input));
}
