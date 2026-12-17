import { describe, expect, it } from "vitest";
import { formatMoney, minorUnitDigits, parseMajorToMinor } from "@/lib/money";

describe("money", () => {
  it("uses 0 decimals for JPY and 2 for BRL", () => {
    expect(minorUnitDigits("JPY")).toBe(0);
    expect(minorUnitDigits("BRL")).toBe(2);
  });

  it("parses major units without floating point errors", () => {
    expect(parseMajorToMinor("79.90", "BRL")).toBe(7990);
    expect(parseMajorToMinor("0,1", "BRL")).toBe(10);
    expect(parseMajorToMinor("149", "BRL")).toBe(14900);
    expect(parseMajorToMinor("2980", "JPY")).toBe(2980);
    // 0.1 + 0.2 style trap
    expect(parseMajorToMinor("1234567.89", "BRL")).toBe(123456789);
  });

  it("rejects invalid amounts", () => {
    expect(() => parseMajorToMinor("10.5", "JPY")).toThrow(RangeError);
    expect(() => parseMajorToMinor("1.999", "BRL")).toThrow(RangeError);
    expect(() => parseMajorToMinor("-5", "BRL")).toThrow(RangeError);
    expect(() => parseMajorToMinor("abc", "BRL")).toThrow(RangeError);
  });

  it("formats per viewer locale and currency", () => {
    const normalize = (s: string) => s.replace(/\s/g, " ");
    expect(normalize(formatMoney({ amountMinor: 7900, currency: "BRL" }, "pt-BR"))).toBe("R$ 79,00");
    expect(formatMoney({ amountMinor: 2980, currency: "JPY" }, "ja-JP")).toMatch(/^[￥¥]2,980$/);
    // Brazilian professional in Japan: pt-BR UI, JPY prices (BR-010)
    expect(normalize(formatMoney({ amountMinor: 5980, currency: "JPY" }, "pt-BR"))).toBe("JP¥ 5.980");
  });

  it("rejects non-integer minor units", () => {
    expect(() => formatMoney({ amountMinor: 1.5, currency: "BRL" }, "pt-BR")).toThrow(RangeError);
  });
});
