"use server";

import { fail, type ActionResult } from "@/lib/result";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import { markConversationRead, sendMessage, setConversationResolved, simulateInbound } from "./commands";
import { connectLine, connectSandbox, disconnectChannel } from "./connections";

async function withContext<T>(run: (ctx: WorkspaceContext) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const valid = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

export async function sendMessageAction(conversationId: string, input: unknown) {
  if (!valid(conversationId)) return fail("NOT_FOUND");
  return withContext((ctx) => sendMessage(ctx, conversationId, input));
}

export async function markConversationReadAction(conversationId: string) {
  if (!valid(conversationId)) return fail("NOT_FOUND");
  return withContext((ctx) => markConversationRead(ctx, conversationId));
}

export async function setConversationResolvedAction(conversationId: string, resolved: boolean) {
  if (!valid(conversationId) || typeof resolved !== "boolean") return fail("NOT_FOUND");
  return withContext((ctx) => setConversationResolved(ctx, conversationId, resolved));
}

export async function simulateInboundAction(input: unknown) {
  return withContext((ctx) => simulateInbound(ctx, input));
}

export async function connectSandboxAction() {
  return withContext((ctx) => connectSandbox(ctx));
}

export async function connectLineAction(input: unknown) {
  return withContext((ctx) => connectLine(ctx, input));
}

export async function disconnectChannelAction(connectionId: string) {
  if (!valid(connectionId)) return fail("NOT_FOUND");
  return withContext((ctx) => disconnectChannel(ctx, connectionId));
}
