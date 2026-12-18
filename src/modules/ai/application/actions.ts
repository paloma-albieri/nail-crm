"use server";

import { fail, type ActionResult } from "@/lib/result";
import { sendMessageAction } from "@/modules/messaging";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import {
  activateAiSettingsVersion,
  decideApproval,
  deleteKnowledge,
  publishAiSettings,
  saveAiSettingsDraft,
  saveKnowledge,
  setConversationControl,
} from "./management";
import { runPlayground } from "./playground";

async function withContext<T>(run: (ctx: WorkspaceContext) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const valid = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

export async function saveAiSettingsAction(input: unknown) {
  return withContext((ctx) => saveAiSettingsDraft(ctx, input));
}

export async function publishAiSettingsAction() {
  return withContext((ctx) => publishAiSettings(ctx));
}

export async function activateAiSettingsVersionAction(versionId: string) {
  if (!valid(versionId)) return fail("NOT_FOUND");
  return withContext((ctx) => activateAiSettingsVersion(ctx, versionId));
}

export async function saveKnowledgeAction(id: string | null, input: unknown) {
  if (id !== null && !valid(id)) return fail("NOT_FOUND");
  return withContext((ctx) => saveKnowledge(ctx, id, input));
}

export async function deleteKnowledgeAction(id: string) {
  if (!valid(id)) return fail("NOT_FOUND");
  return withContext((ctx) => deleteKnowledge(ctx, id));
}

export async function decideApprovalAction(id: string, approve: boolean) {
  if (!valid(id) || typeof approve !== "boolean") return fail("NOT_FOUND");
  return withContext((ctx) => decideApproval(ctx, id, approve));
}

export async function setConversationControlAction(conversationId: string, mode: "ai" | "human") {
  if (!valid(conversationId) || (mode !== "ai" && mode !== "human")) return fail("NOT_FOUND");
  return withContext((ctx) => setConversationControl(ctx, conversationId, mode));
}

/** Sends the AI draft as the professional's own message (same policy checks as a manual reply). */
export async function sendAiDraftAction(conversationId: string, input: unknown) {
  return sendMessageAction(conversationId, input);
}

export async function runPlaygroundAction(input: unknown) {
  return withContext((ctx) => runPlayground(ctx, input));
}
