import { describe, expect, it } from "vitest";
import { mapAuthError } from "@/modules/auth/application/auth-errors";
import { safeNextPath, signInSchema, signUpSchema, toFieldErrors } from "@/modules/auth/schemas";

const valid = {
  locale: "pt-BR",
  displayName: "Ana",
  email: " Ana@Example.COM ",
  password: "manicure2026",
  acceptTerms: true,
};

describe("signUpSchema", () => {
  it("accepts valid input and normalises the e-mail", () => {
    const parsed = signUpSchema.parse(valid);
    expect(parsed.email).toBe("ana@example.com");
  });

  it.each([
    [{ password: "short1" }, "password", "passwordLength"],
    [{ password: "onlyletterslong" }, "password", "passwordComplexity"],
    [{ email: "not-an-email" }, "email", "email"],
    [{ acceptTerms: false }, "acceptTerms", "acceptTerms"],
    [{ displayName: "" }, "displayName", "displayNameLength"],
    [{ locale: "en-US" }, "locale", undefined],
  ])("rejects %o", (override, field, messageKey) => {
    const result = signUpSchema.safeParse({ ...valid, ...override });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = toFieldErrors(result.error);
      expect(errors[field]).toBeDefined();
      if (messageKey) expect(errors[field]).toContain(messageKey);
    }
  });
});

describe("signInSchema", () => {
  it("requires a password", () => {
    expect(signInSchema.safeParse({ locale: "ja-JP", email: "a@b.co", password: "" }).success).toBe(false);
  });
});

describe("safeNextPath (open redirect protection)", () => {
  const fallback = "/pt-BR/app/dashboard";
  it.each([
    ["/ja-JP/app/dashboard", "/ja-JP/app/dashboard"],
    ["/pt-BR/admin", "/pt-BR/admin"],
    ["//evil.example/pt-BR", fallback],
    ["https://evil.example", fallback],
    ["/\\evil.example", fallback],
    ["/en/app", fallback],
    ["", fallback],
    [undefined, fallback],
  ])("%s -> %s", (input, expected) => {
    expect(safeNextPath(input, fallback)).toBe(expected);
  });
});

describe("mapAuthError", () => {
  it("maps provider codes to stable app codes", () => {
    expect(mapAuthError({ code: "invalid_credentials" })).toBe("INVALID_CREDENTIALS");
    expect(mapAuthError({ code: "email_not_confirmed" })).toBe("EMAIL_NOT_CONFIRMED");
    expect(mapAuthError({ code: "weak_password" })).toBe("WEAK_PASSWORD");
    expect(mapAuthError({ status: 429 })).toBe("RATE_LIMITED");
    expect(mapAuthError({ code: "something_new" })).toBe("INTERNAL");
  });
});
