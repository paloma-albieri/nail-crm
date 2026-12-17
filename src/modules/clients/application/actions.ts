"use server";

import { fail, ok, type ActionResult } from "@/lib/result";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import { saveClient } from "./commands";
import {
  addIdentity,
  dismissDuplicate,
  eraseClient,
  exportClient,
  mergeClients,
  recordConsent,
  removeIdentity,
  revertMerge,
} from "./crm";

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

const ids = (...values: string[]) => values.every((v) => typeof v === "string" && UUID.test(v));

export async function addIdentityAction(clientId: string, input: unknown) {
  if (!ids(clientId)) return fail("NOT_FOUND");
  return withContext((ctx) => addIdentity(ctx, clientId, input));
}

export async function removeIdentityAction(identityId: string) {
  if (!ids(identityId)) return fail("NOT_FOUND");
  return withContext((ctx) => removeIdentity(ctx, identityId));
}

export async function recordConsentAction(clientId: string, input: unknown) {
  if (!ids(clientId)) return fail("NOT_FOUND");
  return withContext((ctx) => recordConsent(ctx, clientId, input));
}

export async function dismissDuplicateAction(a: string, b: string) {
  if (!ids(a, b)) return fail("NOT_FOUND");
  return withContext((ctx) => dismissDuplicate(ctx, a, b));
}

/** Moves everything from `sourceId` into `targetId`; reversible for 30 days. */
export async function mergeClientsAction(sourceId: string, targetId: string) {
  if (!ids(sourceId, targetId)) return fail("NOT_FOUND");
  return withContext((ctx) => mergeClients(ctx, sourceId, targetId));
}

export async function revertMergeAction(eventId: string) {
  if (!ids(eventId)) return fail("NOT_FOUND");
  return withContext((ctx) => revertMerge(ctx, eventId));
}

export async function exportClientAction(clientId: string) {
  if (!ids(clientId)) return fail("NOT_FOUND");
  return withContext((ctx) => exportClient(ctx, clientId));
}

export async function eraseClientAction(clientId: string) {
  if (!ids(clientId)) return fail("NOT_FOUND");
  return withContext((ctx) => eraseClient(ctx, clientId));
}
