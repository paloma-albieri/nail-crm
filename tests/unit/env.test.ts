import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/config/env";

const openai = { AI_PROVIDER: "openai", OPENAI_API_KEY: "x".repeat(24), OPENAI_MODEL_RECEPTIONIST: "m" };

describe("server env", () => {
  it("applies safe defaults", () => {
    const env = parseServerEnv({});
    expect(env.APP_ENV).toBe("development");
    expect(env.MESSAGING_SANDBOX_ENABLED).toBe("false");
    expect(env.AI_PROVIDER).toBe("sandbox");
    expect(env.AI_DATA_SCOPE).toBe("synthetic");
  });

  it("requires the OpenAI key and model when the OpenAI provider is selected", () => {
    expect(() => parseServerEnv({ AI_PROVIDER: "openai" })).toThrow(/OPENAI_API_KEY/);
  });

  it("forbids the messaging sandbox in production", () => {
    expect(() => parseServerEnv({ APP_ENV: "production", MESSAGING_SANDBOX_ENABLED: "true", ...openai })).toThrow(
      /MESSAGING_SANDBOX_ENABLED/,
    );
  });

  it("forbids the sandbox AI provider in production", () => {
    expect(() => parseServerEnv({ APP_ENV: "production", AI_PROVIDER: "sandbox" })).toThrow(/AI_PROVIDER/);
  });

  it("accepts a valid production config", () => {
    const key = Buffer.alloc(32, 7).toString("base64");
    expect(parseServerEnv({ APP_ENV: "production", ...openai, CREDENTIALS_ENCRYPTION_KEY: key }).APP_ENV).toBe(
      "production",
    );
  });
  it("requires the credentials encryption key in production", () => {
    expect(() => parseServerEnv({ APP_ENV: "production", ...openai })).toThrow(/CREDENTIALS_ENCRYPTION_KEY/);
  });
});
