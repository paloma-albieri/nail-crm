import { describe, expect, it } from "vitest";
import ja from "../../messages/ja-JP.json";
import pt from "../../messages/pt-BR.json";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("messages", () => {
  it("pt-BR and ja-JP have the same keys", () => {
    expect(keys(ja).sort()).toEqual(keys(pt).sort());
  });

  it("every error code used by the app has a translation", () => {
    const codes = [
      "INVALID_CREDENTIALS",
      "EMAIL_NOT_CONFIRMED",
      "WEAK_PASSWORD",
      "RATE_LIMITED",
      "VALIDATION_FAILED",
      "SESSION_REQUIRED",
      "INTERNAL",
    ];
    for (const code of codes) {
      expect(pt.errors).toHaveProperty(code);
      expect(ja.errors).toHaveProperty(code);
    }
  });
});
