import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/config/env";

describe("server env", () => {
  it("applies safe defaults", () => {
    const env = parseServerEnv({});
    expect(env.APP_ENV).toBe("development");
    expect(env.MESSAGING_SANDBOX_ENABLED).toBe("false");
  });

  it("forbids the messaging sandbox in production", () => {
    expect(() =>
      parseServerEnv({ APP_ENV: "production", MESSAGING_SANDBOX_ENABLED: "true", AI_PROVIDER: "openai" }),
    ).toThrow(/MESSAGING_SANDBOX_ENABLED/);
  });

  it("forbids the sandbox AI provider in production", () => {
    expect(() => parseServerEnv({ APP_ENV: "production", AI_PROVIDER: "sandbox" })).toThrow(/AI_PROVIDER/);
  });

  it("accepts a valid production config", () => {
    expect(parseServerEnv({ APP_ENV: "production", AI_PROVIDER: "openai" }).APP_ENV).toBe("production");
  });
});
