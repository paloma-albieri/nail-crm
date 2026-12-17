"use server";

import { fail, ok, type ActionResult } from "@/lib/result";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import { archiveMemory, revealRestricted, reviewMemory, saveMemory } from "./commands";

async function withContext<T>(run: (ctx: WorkspaceContext) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ids = (...values: (string | null)[]) => values.every((v) => v === null || UUID.test(v));

export async function saveMemoryAction(clientId: string, memoryId: string | null, input: unknown) {
  if (!ids(clientId, memoryId)) return fail("NOT_FOUND");
  return withContext(async (ctx) => {
    const r = await saveMemory(ctx, clientId, memoryId, input);
    return r.ok ? ok({ version: r.data.version }) : r;
  });
}

export async function reviewMemoryAction(memoryId: string, approve: boolean) {
  if (!ids(memoryId) || typeof approve !== "boolean") return fail("NOT_FOUND");
  return withContext((ctx) => reviewMemory(ctx, memoryId, approve));
}

export async function archiveMemoryAction(memoryId: string) {
  if (!ids(memoryId)) return fail("NOT_FOUND");
  return withContext((ctx) => archiveMemory(ctx, memoryId));
}

export async function revealRestrictedAction(memoryId: string) {
  if (!ids(memoryId)) return fail("NOT_FOUND");
  return withContext((ctx) => revealRestricted(ctx, memoryId));
}
