import { describe, expect, it } from "vitest";
import type { Event } from "@sentry/nextjs";
import { scrubEvent, scrubText } from "@/lib/observability/scrub";
import { sentryOptions } from "@/lib/observability/sentry-options";

describe("Sentry privacy filter", () => {
  it("masks e-mails and phone numbers in free text", () => {
    expect(scrubText("failed for ana@example.com / +55 11 91234-5678")).toBe("failed for [email] / [number]");
  });

  it("drops cookies, headers, bodies, query strings and user details", () => {
    const event: Event = {
      message: "boom ana@example.com",
      request: {
        url: "https://app.test/auth/confirm?token_hash=abc&type=email",
        method: "GET",
        cookies: { sb: "secret" },
        headers: { authorization: "Bearer x", cookie: "sb=1" },
        data: { password: "x" },
        query_string: "token_hash=abc",
      },
      user: { id: "u1", email: "ana@example.com", ip_address: "1.2.3.4" },
      exception: { values: [{ type: "Error", value: "no row for ana@example.com" }] },
      extra: { accessToken: "t", workspaceId: "w1", note: "private", nested: { email: "a@b.co", ok: 1 } },
      breadcrumbs: [
        { category: "fetch", data: { url: "https://x.test/api?key=1", method: "GET" }, message: "to b@c.co" },
      ],
    };
    const out = scrubEvent(event);
    expect(out.request).toEqual({ url: "https://app.test/auth/confirm?[filtered]", method: "GET" });
    expect(out.user).toEqual({ id: "u1" });
    expect(out.message).toBe("boom [email]");
    expect(out.exception?.values?.[0]?.value).toBe("no row for [email]");
    expect(out.extra).toEqual({
      accessToken: "[REDACTED]",
      workspaceId: "w1",
      note: "[REDACTED]",
      nested: { email: "[REDACTED]", ok: 1 },
    });
    expect(out.breadcrumbs?.[0]?.data).toEqual({ url: "https://x.test/api?[filtered]", method: "GET" });
    expect(out.breadcrumbs?.[0]?.message).toBe("to [email]");
  });

  it("is disabled without a DSN and never sends default PII", () => {
    expect(sentryOptions(undefined)).toMatchObject({ enabled: false, sendDefaultPii: false });
    expect(sentryOptions(undefined)).not.toHaveProperty("dsn");
    expect(sentryOptions("https://k@o0.ingest.sentry.io/1")).toMatchObject({ enabled: true });
  });
});
