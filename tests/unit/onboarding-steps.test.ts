import { describe, expect, it } from "vitest";
import {
  AVAILABLE_STEPS,
  ONBOARDING_STEPS,
  SKIPPABLE_STEPS,
  fromSlug,
  nextStep,
  requiresWorkspace,
  stepState,
  summarize,
  toSlug,
} from "@/modules/onboarding/domain/steps";

describe("onboarding steps", () => {
  it("has the 12 steps of the Master Prompt in order", () => {
    expect(ONBOARDING_STEPS).toHaveLength(12);
    expect(ONBOARDING_STEPS[0]).toBe("personal_info");
    expect(ONBOARDING_STEPS[11]).toBe("activation");
  });

  it("round-trips URL slugs and rejects unknown ones", () => {
    for (const step of ONBOARDING_STEPS) expect(fromSlug(toSlug(step))).toBe(step);
    expect(toSlug("working_hours")).toBe("working-hours");
    expect(fromSlug("not-a-step")).toBeNull();
    expect(fromSlug("__proto__")).toBeNull();
  });

  it("never lets mandatory steps be skipped", () => {
    for (const step of ["personal_info", "business_info", "regional_settings", "activation"] as const) {
      expect(SKIPPABLE_STEPS.has(step)).toBe(false);
    }
    expect(SKIPPABLE_STEPS.has("working_hours")).toBe(true);
  });

  it("starts at step 1 when there is no workspace", () => {
    expect(nextStep(null)).toBe("personal_info");
  });

  it("resumes at the first pending available step", () => {
    const progress = { completedSteps: ["personal_info", "business_info"] as const, skippedSteps: [] as const };
    expect(nextStep({ ...progress })).toBe("regional_settings");
    expect(
      nextStep({ completedSteps: ["personal_info", "business_info", "regional_settings"], skippedSteps: [] }),
    ).toBe("services");
    expect(
      nextStep({
        completedSteps: ["personal_info", "business_info", "regional_settings", "services"],
        skippedSteps: ["working_hours"],
      }),
    ).toBe("appointment_rules");
  });

  it("returns null once every available step is completed or skipped", () => {
    expect(
      nextStep({
        completedSteps: ["personal_info", "business_info", "regional_settings", "services", "appointment_rules"],
        skippedSteps: ["working_hours"],
      }),
    ).toBeNull();
  });

  it("reports state per step, and later-phase steps as unavailable (never as configured)", () => {
    const progress = { completedSteps: ["personal_info" as const], skippedSteps: ["working_hours" as const] };
    expect(stepState("personal_info", progress)).toBe("completed");
    expect(stepState("working_hours", progress)).toBe("skipped");
    expect(stepState("business_info", progress)).toBe("pending");
    expect(stepState("channels", progress)).toBe("unavailable");
    expect(stepState("ai_assistant", null)).toBe("unavailable");
    expect(stepState("services", null)).toBe("pending");
  });

  it("summarises progress over available steps only", () => {
    const { done, total, states } = summarize({ completedSteps: ["personal_info", "business_info"], skippedSteps: [] });
    expect(total).toBe(AVAILABLE_STEPS.size);
    expect(done).toBe(2);
    expect(states).toHaveLength(12);
  });

  it("only steps 1-2 are reachable without a workspace", () => {
    expect(requiresWorkspace("personal_info")).toBe(false);
    expect(requiresWorkspace("business_info")).toBe(false);
    expect(requiresWorkspace("regional_settings")).toBe(true);
  });
});
