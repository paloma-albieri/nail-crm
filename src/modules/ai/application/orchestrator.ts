import "server-only";
import { createHash } from "node:crypto";
import { AiProviderError, type AiMessage, type AiProvider } from "@/integrations/ai";
import { checkReply } from "../domain/guard";
import { TOOL_DEFINITIONS } from "../domain/tools";
import { executeTool, type RunContext } from "./tools";

/**
 * One receptionist turn (docs/AI_ARCHITECTURE.md §3): provider ↔ tool executor loop, then the output guard.
 * Pure orchestration: persistence of the reply (send, draft, handoff) is done by the caller, which re-checks
 * conversation state in the database.
 */
export type TurnResult = {
  status: "replied" | "handed_off" | "failed";
  reply: string | null;
  handoffReason: string | null;
  errorCode: string | null;
  usage: { inputTokens: number; outputTokens: number };
  toolCalls: number;
  promptHash: string;
  retryable: boolean;
};

export async function runTurn(params: {
  provider: AiProvider;
  ctx: RunContext;
  system: string;
  history: AiMessage[];
  maxToolCalls: number;
  maxOutputTokens: number;
}): Promise<TurnResult> {
  const { provider, ctx } = params;
  const messages: AiMessage[] = [...params.history];
  const usage = { inputTokens: 0, outputTokens: 0 };
  const promptHash = createHash("sha256").update(params.system).digest("hex");
  let toolCalls = 0;
  let failures = 0;
  let handoff: string | null = null;
  let regenerated = false;
  const result = (partial: Partial<TurnResult> & Pick<TurnResult, "status">): TurnResult => ({
    reply: null,
    handoffReason: handoff,
    errorCode: null,
    usage,
    toolCalls,
    promptHash,
    retryable: false,
    ...partial,
  });

  // provider calls ≤ tool calls + 2 (final answer + one guard regeneration)
  for (let step = 0; step < params.maxToolCalls + 3; step++) {
    let res;
    try {
      res = await provider.generate({
        system: params.system,
        messages,
        tools: TOOL_DEFINITIONS,
        maxOutputTokens: params.maxOutputTokens,
      });
    } catch (e) {
      const code = e instanceof AiProviderError ? e.code : "AI_UNAVAILABLE";
      return result({
        status: "failed",
        errorCode: code,
        retryable: e instanceof AiProviderError ? e.retryable : true,
      });
    }
    usage.inputTokens += res.usage.inputTokens;
    usage.outputTokens += res.usage.outputTokens;

    if (res.toolCalls.length) {
      if (res.state) messages.push(res.state);
      for (const call of res.toolCalls) {
        messages.push({ role: "tool_call", call });
        if (toolCalls >= params.maxToolCalls) {
          handoff ??= "tool_limit";
          messages.push({
            role: "tool_result",
            callId: call.callId,
            output: JSON.stringify({ kind: "error", code: "TOOL_LIMIT" }),
          });
          continue;
        }
        const outcome = await executeTool(ctx, call, toolCalls++);
        if (outcome.handoff) handoff ??= outcome.handoff;
        if (outcome.output.kind === "error" && outcome.decision === "failed") failures++;
        if (outcome.resultCode === "RUN_NOT_ACTIVE") {
          return result({ status: "failed", errorCode: "RUN_NOT_ACTIVE" });
        }
        messages.push({ role: "tool_result", callId: call.callId, output: JSON.stringify(outcome.output) });
      }
      if (failures >= 2) handoff ??= "tool_failures";
      if (toolCalls >= params.maxToolCalls && !handoff) handoff = "tool_limit";
      continue;
    }

    const text = (res.text ?? "").trim();
    const violations = checkReply(text, ctx.evidence);
    if (violations.length === 0) {
      return result({ status: handoff ? "handed_off" : "replied", reply: text });
    }
    if (!regenerated && !violations.includes("empty")) {
      regenerated = true;
      messages.push({ role: "assistant", content: text });
      messages.push({
        role: "user",
        content:
          "[system check, not from the client] Your last reply mentioned a price, time or booking status that no tool returned in this turn. Rewrite it using only tool results, or call handoff_to_human.",
      });
      continue;
    }
    handoff ??= "guard";
    return result({ status: "handed_off", reply: null, errorCode: `GUARD_${violations[0]!.toUpperCase()}` });
  }
  handoff ??= "tool_limit";
  return result({ status: "handed_off" });
}
