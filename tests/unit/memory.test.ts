import { describe, expect, it } from "vitest";
import { buildContextFromRows, renderContextForPrompt, type ContextInput } from "@/modules/memory/domain/context";
import { parseRules, ruleExtraMinutes, ruleRequiresManualApproval } from "@/modules/memory/domain/rules";
import { MEMORY_CATEGORIES, MEMORY_VISIBILITIES, type MemoryRow } from "@/modules/memory/domain/types";
import { memorySchema, toStructuredValue } from "@/modules/memory/schemas";

const SVC_A = "11111111-1111-4111-8111-111111111111";
const SVC_B = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-17T03:00:00Z");

let seq = 0;
function row(partial: Partial<MemoryRow>): MemoryRow {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    category: "aesthetic_preference",
    visibility: "personalization",
    source: "professional",
    approvalStatus: "approved",
    title: `title ${seq}`,
    content: `content ${seq}`,
    structuredValue: null,
    confidence: null,
    expiresAt: null,
    updatedAt: "2026-12-01T00:00:00Z",
    version: 1,
    ...partial,
  };
}

const base = (rows: MemoryRow[], extra: Partial<ContextInput> = {}): ContextInput => ({
  purpose: "reply_generation",
  client: { fullName: "Cliente Teste", preferredName: null, preferredLocale: "pt-BR" },
  rows,
  hasRestricted: false,
  aiProcessingConsent: true,
  recentServices: [],
  now: NOW,
  ...extra,
});

/** Small deterministic PRNG (mulberry32) so the property test is reproducible. */
function prng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("T-MEM-01: private and restricted memory never reach the AI context", () => {
  it("holds for 500 random memory sets (seeded)", () => {
    const rand = prng(20261217);
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
    for (let run = 0; run < 500; run++) {
      const secrets: string[] = [];
      const rows: MemoryRow[] = [];
      const n = 1 + Math.floor(rand() * 25);
      for (let i = 0; i < n; i++) {
        const visibility = pick(MEMORY_VISIBILITIES);
        const marker = `SECRET-${run}-${i}`;
        const hidden = visibility === "private" || visibility === "restricted";
        if (hidden) secrets.push(marker);
        rows.push(
          row({
            visibility,
            category: pick(MEMORY_CATEGORIES.filter((c) => c !== "operational_instruction")),
            approvalStatus: pick(["approved", "approved", "pending", "rejected", "archived"] as const),
            title: hidden ? `t ${marker}` : `visible ${run}-${i}`,
            content: hidden ? `c ${marker}` : `ok ${run}-${i}`,
          }),
        );
      }
      const ctx = buildContextFromRows(base(rows, { hasRestricted: rows.some((r) => r.visibility === "restricted") }));
      const dto = JSON.stringify(ctx);
      const prompt = renderContextForPrompt(ctx);
      for (const s of secrets) {
        expect(dto).not.toContain(s);
        expect(prompt).not.toContain(s);
      }
      // Only approved rows are ever included.
      const included = new Set(ctx.includedMemoryIds);
      for (const r of rows) if (included.has(r.id)) expect(r.approvalStatus).toBe("approved");
    }
  });
});

describe("T-MEM-02: restricted memory becomes a flag only", () => {
  it("sets requiresProfessionalHandling without any text", () => {
    const ctx = buildContextFromRows(base([row({})], { hasRestricted: true }));
    expect(ctx.operationalFlags.requiresProfessionalHandling).toBe(true);
    expect(renderContextForPrompt(ctx)).toContain("Requires professional handling.");
  });
});

describe("context builder", () => {
  it("drops preferences when ai_processing consent is withdrawn, but keeps operational flags", () => {
    const rule = row({
      category: "operational_instruction",
      visibility: "operational",
      structuredValue: { schemaVersion: 1, type: "additional_appointment_duration", minutes: 20 },
    });
    const ctx = buildContextFromRows(base([row({}), rule], { aiProcessingConsent: false }));
    expect(ctx.preferences).toEqual([]);
    expect(ctx.operationalFlags.extraMinutes).toBe(20);
  });

  it("ignores expired rows", () => {
    const ctx = buildContextFromRows(base([row({ expiresAt: "2026-12-01T00:00:00Z" }), row({ title: "fresh" })]));
    expect(ctx.preferences.map((p) => p.text)).toEqual([expect.stringContaining("fresh")]);
  });

  it("caps items and tokens", () => {
    const many = Array.from({ length: 40 }, () => row({}));
    expect(buildContextFromRows(base(many)).preferences).toHaveLength(15);
    const long = Array.from({ length: 5 }, () => row({ content: "x".repeat(900) }));
    expect(buildContextFromRows(base(long)).preferences.length).toBeLessThanOrEqual(2);
  });

  it("ranks by purpose then recency", () => {
    const rows = [
      row({ category: "other", title: "other", updatedAt: "2026-12-10T00:00:00Z" }),
      row({ category: "communication_preference", title: "comm", updatedAt: "2026-01-01T00:00:00Z" }),
    ];
    expect(buildContextFromRows(base(rows)).preferences[0]!.text).toContain("comm");
  });

  it("uses the preferred name and marks returning clients", () => {
    const ctx = buildContextFromRows(
      base([], {
        client: { fullName: "Ana Souza", preferredName: "Aninha", preferredLocale: "pt-BR" },
        recentServices: [{ service: "Gel", on: "2026-11-20" }],
      }),
    );
    expect(ctx.client).toEqual({
      displayName: "Aninha",
      preferredLocale: "pt-BR",
      isReturning: true,
      lastVisitOn: "2026-11-20",
    });
  });
});

describe("operational rules", () => {
  const rules = parseRules([
    { schemaVersion: 1, type: "additional_appointment_duration", minutes: 20, appliesTo: { serviceIds: [SVC_A] } },
    { schemaVersion: 1, type: "additional_appointment_duration", minutes: 10 },
    { schemaVersion: 1, type: "requires_manual_approval", appliesTo: { serviceIds: [SVC_B] } },
    { schemaVersion: 2, type: "future_rule" },
    { schemaVersion: 1, type: "additional_appointment_duration", minutes: 7 },
  ]);
  it("drops unknown or invalid rules", () => {
    expect(rules).toHaveLength(3);
  });
  it("sums minutes only for matching services (T-SCH-05)", () => {
    expect(ruleExtraMinutes(rules, [SVC_A])).toBe(30);
    expect(ruleExtraMinutes(rules, [SVC_B])).toBe(10);
  });
  it("manual approval only for listed services", () => {
    expect(ruleRequiresManualApproval(rules, [SVC_A])).toBe(false);
    expect(ruleRequiresManualApproval(rules, [SVC_A, SVC_B])).toBe(true);
  });
});

describe("memorySchema", () => {
  const ok = {
    category: "operational_instruction",
    visibility: "operational",
    title: "Leva mais tempo",
    content: "",
    ruleType: "additional_appointment_duration",
    ruleMinutes: "20",
    ruleServiceIds: [SVC_A],
  };
  it("builds the structured rule", () => {
    const parsed = memorySchema.parse(ok);
    expect(toStructuredValue(parsed)).toEqual({
      schemaVersion: 1,
      type: "additional_appointment_duration",
      minutes: 20,
      appliesTo: { serviceIds: [SVC_A] },
    });
  });
  it("requires text for restricted memory and a rule for operational instructions", () => {
    expect(memorySchema.safeParse({ ...ok, category: "other", visibility: "restricted", ruleType: "" }).success).toBe(
      false,
    );
    expect(memorySchema.safeParse({ ...ok, ruleType: "" }).success).toBe(false);
    expect(memorySchema.safeParse({ ...ok, visibility: "personalization" }).success).toBe(false);
  });
  it("returns no structured value for plain memories", () => {
    const parsed = memorySchema.parse({
      ...ok,
      category: "color_preference",
      visibility: "personalization",
      ruleType: "",
    });
    expect(toStructuredValue(parsed)).toBeNull();
  });
});
