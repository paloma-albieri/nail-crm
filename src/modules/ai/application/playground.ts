import "server-only";
import { getServerEnv } from "@/config/server-env";
import type { AiMessage } from "@/integrations/ai";
import { fail, ok, type ActionResult } from "@/lib/result";
// eslint-disable-next-line no-restricted-imports -- playground runs use the worker path (ai_runs/ai_actions are service-role writes); workspace comes from the verified session context
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { toFieldErrors } from "@/lib/validation";
import { zonedDateKey } from "@/lib/time";
import type { WorkspaceContext } from "@/modules/workspaces";
import { emptyEvidence } from "../domain/guard";
import { preCheckHandoff } from "../domain/handoff";
import { buildSystemPrompt, detectLocale } from "../domain/prompt";
import { playgroundSchema } from "../schemas";
import { runTurn } from "./orchestrator";
import { getAiProvider } from "./provider";
import { monthlyTokens, profileFromVersion } from "./runner";

/**
 * AI Playground (docs/AI_ARCHITECTURE.md §10): the professional chats as a fictional client with the draft (or
 * active) settings. Real catalogue and availability, simulated writes, no outbound messages, no CRM changes.
 * Fictional data only, so an external provider is allowed (approved 2026-12-17).
 */
export type PlaygroundReply = {
  reply: string | null;
  handoffReason: string | null;
  tools: { name: string; decision: string; code: string | null }[];
  versionNumber: number;
};

export async function runPlayground(ctx: WorkspaceContext, input: unknown): Promise<ActionResult<PlaygroundReply>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = playgroundSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const db = createSupabaseServiceClient();
  const env = getServerEnv();
  const now = new Date();

  const pointers = await db
    .from("ai_settings")
    .select("active_version_id, draft_version_id")
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  const versionId = pointers.data?.draft_version_id ?? pointers.data?.active_version_id;
  if (!versionId) return fail("AI_SETTINGS_REQUIRED");
  const version = await db.from("ai_setting_versions").select("*").eq("id", versionId).single();
  if (version.error) return fail("INTERNAL");
  if (version.data.autonomy_mode === "disabled") return fail("AI_DISABLED");

  const recent = await db
    .from("ai_runs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id)
    .eq("mode", "playground")
    .gt("created_at", new Date(now.getTime() - 3_600_000).toISOString());
  if ((recent.count ?? 0) >= 60) return fail("RATE_LIMITED");
  if ((await monthlyTokens(db, ctx.workspace.id, now)) >= env.AI_MONTHLY_TOKEN_LIMIT) return fail("QUOTA_EXCEEDED");

  const provider = getAiProvider();
  const begin = await db.rpc("ai_begin_playground_run", {
    p_workspace_id: ctx.workspace.id,
    p_settings_version_id: versionId,
    p_provider: provider.name,
    p_model: provider.model,
  });
  const run = begin.data as { id: string } | null;
  if (begin.error || !run?.id) return fail("INTERNAL");

  const messages = parsed.data.messages;
  const lastClient = messages.at(-1)!.content;
  const locale = detectLocale(null, lastClient, ctx.workspace.locale);
  const started = Date.now();
  const finish = async (
    status: "replied" | "handed_off" | "failed",
    usage = { inputTokens: 0, outputTokens: 0 },
    tools = 0,
    code: string | null = null,
    hash: string | null = null,
  ) =>
    db.rpc("ai_finish_run", {
      p_run_id: run.id,
      p_status: status,
      p_input_tokens: usage.inputTokens,
      p_output_tokens: usage.outputTokens,
      p_tool_calls: tools,
      p_latency_ms: Date.now() - started,
      p_error_code: code as string,
      p_prompt_hash: hash as string,
      p_memory_ids: [],
      p_job_id: null as unknown as string,
      p_job_ok: true,
    });

  const pre = preCheckHandoff(lastClient, version.data.handoff_rules as Record<string, boolean>);
  if (pre) {
    await finish("handed_off");
    return ok({ reply: null, handoffReason: pre, tools: [], versionNumber: version.data.version_number });
  }

  const turn = await runTurn({
    provider,
    ctx: {
      db,
      runId: run.id,
      playground: true,
      workspace: {
        id: ctx.workspace.id,
        name: ctx.workspace.name,
        timezone: ctx.workspace.timezone,
        currency: ctx.workspace.currency,
        locale: ctx.workspace.locale,
      },
      clientId: null,
      locale,
      mode: version.data.autonomy_mode,
      permissions: version.data.permissions as Record<string, unknown>,
      gate: {},
      evidence: emptyEvidence(),
      now,
    },
    system: buildSystemPrompt({
      profile: profileFromVersion(version.data, locale),
      businessName: ctx.workspace.name,
      locale,
      timezone: ctx.workspace.timezone,
      today: zonedDateKey(now, ctx.workspace.timezone),
      clientContext: null,
      playground: true,
    }),
    history: messages.map((m): AiMessage => ({ role: m.role, content: m.content })),
    maxToolCalls: env.AI_MAX_TOOL_CALLS_PER_TURN,
    maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
  });
  await finish(turn.status, turn.usage, turn.toolCalls, turn.errorCode, turn.promptHash);
  if (turn.status === "failed") return fail("INTERNAL", { retryable: turn.retryable });

  const actions = await db
    .from("ai_actions")
    .select("tool_name, decision, result_code")
    .eq("ai_run_id", run.id)
    .order("created_at");
  return ok({
    reply: turn.reply,
    handoffReason: turn.handoffReason,
    tools: (actions.data ?? []).map((a) => ({ name: a.tool_name, decision: a.decision, code: a.result_code })),
    versionNumber: version.data.version_number,
  });
}
