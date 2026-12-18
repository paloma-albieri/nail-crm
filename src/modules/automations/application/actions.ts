"use server";

import { fail, type ActionResult } from "@/lib/result";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import { AUTOMATION_KEYS, type AutomationKey } from "../domain/rules";
import { resetMessageTemplate, saveMessageTemplate, updateAutomationRule } from "./management";

async function withContext<T>(run: (ctx: WorkspaceContext) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

export async function updateAutomationRuleAction(input: unknown) {
  return withContext((ctx) => updateAutomationRule(ctx, input));
}

export async function saveMessageTemplateAction(input: unknown) {
  return withContext((ctx) => saveMessageTemplate(ctx, input));
}

export async function resetMessageTemplateAction(key: string, locale: string) {
  if (!(AUTOMATION_KEYS as readonly string[]).includes(key) || (locale !== "pt-BR" && locale !== "ja-JP"))
    return fail("NOT_FOUND");
  return withContext((ctx) => resetMessageTemplate(ctx, key as AutomationKey, locale));
}
