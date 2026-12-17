import { describe, expect, it } from "vitest";
import { formatInstant, isValidTimeZone, zonedWallTimeToUtc } from "@/lib/time";

describe("time", () => {
  it("validates IANA time zones", () => {
    expect(isValidTimeZone("Asia/Tokyo")).toBe(true);
    expect(isValidTimeZone("America/Sao_Paulo")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
  });

  it("converts Tokyo wall time to UTC", () => {
    const utc = zonedWallTimeToUtc({ year: 2026, month: 12, day: 20, hour: 14, minute: 0 }, "Asia/Tokyo");
    expect(utc.toISOString()).toBe("2026-12-20T05:00:00.000Z");
  });

  it("converts São Paulo wall time to UTC", () => {
    const utc = zonedWallTimeToUtc({ year: 2026, month: 12, day: 20, hour: 14, minute: 0 }, "America/Sao_Paulo");
    expect(utc.toISOString()).toBe("2026-12-20T17:00:00.000Z");
  });

  it("handles historic Brazilian DST", () => {
    // Brazil observed DST (UTC-2) in January 2018.
    const utc = zonedWallTimeToUtc({ year: 2018, month: 1, day: 10, hour: 10, minute: 0 }, "America/Sao_Paulo");
    expect(utc.toISOString()).toBe("2018-01-10T12:00:00.000Z");
  });

  it("formats a UTC instant in the workspace zone, independent of the viewer locale", () => {
    const instant = "2026-12-20T15:30:00.000Z"; // 00:30 next day in Tokyo
    expect(
      formatInstant(instant, { locale: "ja-JP", timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" }),
    ).toBe("2026/12/21 0:30");
    expect(
      formatInstant(instant, { locale: "pt-BR", timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" }),
    ).toMatch(/^21\/12\/2026,? 00:30$/);
  });

  it("rejects invalid input", () => {
    expect(() => formatInstant("not a date", { locale: "pt-BR", timeZone: "Asia/Tokyo" })).toThrow(RangeError);
    expect(() => formatInstant(new Date(), { locale: "pt-BR", timeZone: "Nowhere/Zone" })).toThrow(RangeError);
  });
});
