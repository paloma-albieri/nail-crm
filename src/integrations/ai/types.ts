/**
 * AI provider contract (docs/AI_ARCHITECTURE.md §2). Providers translate between this neutral shape and the vendor
 * API. They hold no business logic, never log prompts or replies, and never see a workspace id in the prompt.
 */
export type JsonSchema = { type: "object"; properties: Record<string, unknown>; required?: string[] } & Record<
  string,
  unknown
>;

export type AiToolDefinition = { name: string; description: string; parameters: JsonSchema };

export type AiToolCall = { callId: string; name: string; arguments: string };

export type AiMessage =
  | { role: "user" | "assistant"; content: string }
  | { role: "tool_call"; call: AiToolCall }
  | { role: "tool_result"; callId: string; output: string }
  /** Opaque items a provider must get back on the next call of the same turn (e.g. encrypted reasoning). */
  | { role: "provider_state"; provider: string; items: unknown[] };

export type AiGenerateRequest = {
  system: string;
  messages: AiMessage[];
  tools: AiToolDefinition[];
  maxOutputTokens: number;
};

export type AiGenerateResult = {
  text: string | null;
  toolCalls: AiToolCall[];
  usage: { inputTokens: number; outputTokens: number };
  /** Provider items to append to the history before the tool results (see provider_state). */
  state: AiMessage | null;
};

export type AiProviderErrorCode = "AI_TIMEOUT" | "AI_RATE_LIMITED" | "AI_UNAVAILABLE" | "AI_BAD_RESPONSE";

export class AiProviderError extends Error {
  constructor(
    readonly code: AiProviderErrorCode,
    readonly retryable: boolean,
  ) {
    super(code);
    this.name = "AiProviderError";
  }
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  /** False when the provider is an external processor: callers must respect AI_DATA_SCOPE. */
  readonly local: boolean;
  generate(req: AiGenerateRequest): Promise<AiGenerateResult>;
}

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;
