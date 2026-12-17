import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "@/lib/logger";

function capture() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk));
      cb();
    },
  });
  return { lines, logger: createLogger({ level: "info", destination }) };
}

describe("logger redaction", () => {
  it("never writes secrets, tokens, message bodies or contact data", () => {
    const { lines, logger } = capture();
    logger.info(
      {
        password: "hunter2-secret",
        token: "tok_live_123",
        headers: { authorization: "Bearer abc.def", cookie: "sb=xyz" },
        message: { body: "Prefiro unhas almond", content: "private note" },
        client: { email: "cliente@example.com", phone: "+5511999999999" },
        workspaceId: "ws_1",
      },
      "test",
    );
    const out = lines.join("");
    for (const secret of [
      "hunter2-secret",
      "tok_live_123",
      "Bearer abc.def",
      "sb=xyz",
      "Prefiro unhas almond",
      "private note",
      "cliente@example.com",
      "+5511999999999",
    ]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain("ws_1");
    expect(out).toContain("[REDACTED]");
  });
});
