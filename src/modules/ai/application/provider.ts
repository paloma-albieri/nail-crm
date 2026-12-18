import "server-only";
import { getServerEnv } from "@/config/server-env";
import { createOpenAiProvider, createSandboxAiProvider, type AiProvider } from "@/integrations/ai";

/** Provider from configuration (AI_PROVIDER). The OpenAI key lives in hosting env vars only. */
export function getAiProvider(): AiProvider {
  const env = getServerEnv();
  if (env.AI_PROVIDER === "openai" && env.OPENAI_API_KEY && env.OPENAI_MODEL_RECEPTIONIST) {
    return createOpenAiProvider({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL_RECEPTIONIST });
  }
  return createSandboxAiProvider();
}

/**
 * Data-scope gate (Paloma's decision 2026-12-17: external AI processor for synthetic data only). With
 * AI_DATA_SCOPE=synthetic an external provider may only see playground runs and sandbox-channel conversations.
 */
export function providerMaySee(provider: AiProvider, source: { playground: boolean; channel: string | null }): boolean {
  if (provider.local) return true;
  if (getServerEnv().AI_DATA_SCOPE === "real") return true;
  return source.playground || source.channel === "sandbox";
}
