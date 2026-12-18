import {
  AiProviderError,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiMessage,
  type AiProvider,
  type HttpFetch,
} from "./types";

/**
 * OpenAI Responses API adapter (checked against developers.openai.com on 2026-12-17):
 * POST /v1/responses with `instructions`, `input` items, function `tools`; tool calls come back as `function_call`
 * output items (call_id, name, JSON-string arguments) and results go back as `function_call_output` items.
 * `store: false` keeps nothing on OpenAI's side between calls, so the previous output items (including encrypted
 * reasoning, requested via `include`) are replayed in the same turn through a `provider_state` message.
 * Approved as a data processor for synthetic data only (2026-12-17); the orchestrator enforces AI_DATA_SCOPE.
 */
const ENDPOINT = "https://api.openai.com/v1/responses";

type OutputItem =
  | { type: "function_call"; call_id: string; name: string; arguments: string }
  | { type: "message"; content?: { type: string; text?: string }[] }
  | { type: string; [k: string]: unknown };

function toInput(messages: AiMessage[]): unknown[] {
  const input: unknown[] = [];
  for (const m of messages) {
    if (m.role === "user" || m.role === "assistant") input.push({ role: m.role, content: m.content });
    else if (m.role === "provider_state" && m.provider === "openai") input.push(...m.items);
    else if (m.role === "tool_call") {
      // Already replayed through provider_state when present; plain calls come from history only.
      continue;
    } else if (m.role === "tool_result") {
      input.push({ type: "function_call_output", call_id: m.callId, output: m.output });
    }
  }
  return input;
}

export function createOpenAiProvider(opts: {
  apiKey: string;
  model: string;
  fetch?: HttpFetch;
  timeoutMs?: number;
}): AiProvider {
  const doFetch: HttpFetch = opts.fetch ?? ((url, init) => fetch(url, init));
  return {
    name: "openai",
    model: opts.model,
    local: false,
    async generate(req: AiGenerateRequest): Promise<AiGenerateResult> {
      const body = {
        model: opts.model,
        instructions: req.system,
        input: toInput(req.messages),
        tools: req.tools.map((t) => ({
          type: "function",
          name: t.name,
          description: t.description,
          parameters: t.parameters,
          strict: false,
        })),
        max_output_tokens: req.maxOutputTokens,
        store: false,
        include: ["reasoning.encrypted_content"],
      };
      let res: Response;
      try {
        res = await doFetch(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
        });
      } catch {
        throw new AiProviderError("AI_TIMEOUT", true);
      }
      if (res.status === 429) throw new AiProviderError("AI_RATE_LIMITED", true);
      if (res.status >= 500) throw new AiProviderError("AI_UNAVAILABLE", true);
      if (!res.ok) throw new AiProviderError("AI_BAD_RESPONSE", false);
      let json: { output?: OutputItem[]; usage?: { input_tokens?: number; output_tokens?: number } };
      try {
        json = (await res.json()) as typeof json;
      } catch {
        throw new AiProviderError("AI_BAD_RESPONSE", false);
      }
      const output = Array.isArray(json.output) ? json.output : [];
      const toolCalls = output
        .filter((o): o is Extract<OutputItem, { type: "function_call" }> => o.type === "function_call")
        .map((o) => ({ callId: String(o.call_id), name: String(o.name), arguments: String(o.arguments ?? "{}") }));
      const text = output
        .filter((o): o is Extract<OutputItem, { type: "message" }> => o.type === "message")
        .flatMap((o) => (Array.isArray(o.content) ? o.content : []))
        .filter((c) => c.type === "output_text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("")
        .trim();
      return {
        text: text || null,
        toolCalls,
        usage: { inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0 },
        state: toolCalls.length ? { role: "provider_state", provider: "openai", items: output } : null,
      };
    },
  };
}
