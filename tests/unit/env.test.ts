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
    const key = Buffer.alloc(32, 7).toString("base64");
    expect(
      parseServerEnv({ APP_ENV: "production", AI_PROVIDER: "openai", CREDENTIALS_ENCRYPTION_KEY: key }).APP_ENV,
    ).toBe("production");
  });
  it("requires the credentials encryption key in production", () => {
    expect(() => parseServerEnv({ APP_ENV: "production", AI_PROVIDER: "openai" })).toThrow(
      /CREDENTIALS_ENCRYPTION_KEY/,
    );
  });
});
