import { describe, expect, it } from "vitest";
import { normalizePhone } from "@/modules/clients/domain/phone";
import { clientSchema } from "@/modules/clients/schemas";
import { pickLocalized, toLocalizedText } from "@/modules/services/domain/localized";
import { serviceSchema } from "@/modules/services/schemas";

describe("normalizePhone", () => {
  it("normalises JP and BR national numbers to E.164", () => {
    expect(normalizePhone("090-1234-5678", "JP")).toBe("+819012345678");
    expect(normalizePhone("(11) 91234-5678", "BR")).toBe("+5511912345678");
    expect(normalizePhone("+55 11 91234-5678", "JP")).toBe("+5511912345678");
    expect(normalizePhone("0055 11 91234 5678", "JP")).toBe("+5511912345678");
  });
  it("rejects what it cannot normalise", () => {
    expect(normalizePhone("12345", "BR")).toBeNull();
    expect(normalizePhone("9012345678", "JP")).toBeNull();
    expect(normalizePhone("", "JP")).toBeNull();
  });
});

describe("localized catalog text", () => {
  it("keeps only non-empty locales and falls back to the other one", () => {
    expect(toLocalizedText(" Esmaltação ", "")).toEqual({ "pt-BR": "Esmaltação" });
    expect(pickLocalized({ "pt-BR": "Esmaltação" }, "ja-JP")).toBe("Esmaltação");
    expect(pickLocalized({ "pt-BR": "Esmaltação", "ja-JP": "ネイル" }, "ja-JP")).toBe("ネイル");
    expect(pickLocalized(null, "pt-BR")).toBe("");
  });
});

describe("serviceSchema", () => {
  const base = {
    namePt: "Gel",
    nameJa: "",
    descriptionPt: "",
    descriptionJa: "",
    price: "120,00",
    requiresManualQuote: false,
    durationMinutes: 90,
    bufferMinutes: 15,
    maintenanceIntervalDays: "",
    isActive: true,
    addonIds: [],
  };
  it("accepts a valid service", () => {
    expect(serviceSchema.safeParse(base).success).toBe(true);
  });
  it("needs a name in at least one language and a price unless quoted manually", () => {
    expect(serviceSchema.safeParse({ ...base, namePt: "" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...base, price: "" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...base, price: "", requiresManualQuote: true }).success).toBe(true);
    expect(serviceSchema.safeParse({ ...base, price: "abc" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...base, durationMinutes: 2 }).success).toBe(false);
  });
});

describe("clientSchema", () => {
  it("accepts optional fields as empty strings", () => {
    expect(
      clientSchema.safeParse({
        fullName: "Yui",
        preferredName: "",
        phone: "",
        email: "",
        preferredLocale: "",
        birthDate: "",
        extraMinutesDefault: 0,
      }).success,
    ).toBe(true);
    expect(
      clientSchema.safeParse({
        fullName: "",
        preferredName: "",
        phone: "",
        email: "x",
        preferredLocale: "",
        birthDate: "",
        extraMinutesDefault: 0,
      }).success,
    ).toBe(false);
  });
});
