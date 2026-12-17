/** The 12 onboarding steps (Master Prompt §7), in order. Mirrors the `onboarding_step` enum. */
export const ONBOARDING_STEPS = [
  "personal_info",
  "business_info",
  "regional_settings",
  "services",
  "working_hours",
  "appointment_rules",
  "ai_assistant",
  "channels",
  "automations",
  "subscription",
  "test_conversation",
  "activation",
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Steps whose module exists in this release. Others attach when their phase lands (PHASE0_REVIEW C-11). */
export const AVAILABLE_STEPS: ReadonlySet<OnboardingStep> = new Set([
  "personal_info",
  "business_info",
  "regional_settings",
  "services",
  "working_hours",
  "appointment_rules",
]);

/** Steps 1–3 and activation are mandatory; the rest can be done later from Settings. */
export const SKIPPABLE_STEPS: ReadonlySet<OnboardingStep> = new Set(
  ONBOARDING_STEPS.filter((s) => !["personal_info", "business_info", "regional_settings", "activation"].includes(s)),
);

export type StepState = "completed" | "skipped" | "pending" | "unavailable";

export type OnboardingProgress = {
  completedSteps: readonly OnboardingStep[];
  skippedSteps: readonly OnboardingStep[];
};

export function toSlug(step: OnboardingStep): string {
  return step.replaceAll("_", "-");
}

export function fromSlug(slug: string): OnboardingStep | null {
  const step = slug.replaceAll("-", "_");
  return (ONBOARDING_STEPS as readonly string[]).includes(step) ? (step as OnboardingStep) : null;
}

export function stepState(step: OnboardingStep, progress: OnboardingProgress | null): StepState {
  if (progress?.completedSteps.includes(step)) return "completed";
  if (progress?.skippedSteps.includes(step)) return "skipped";
  if (!AVAILABLE_STEPS.has(step)) return "unavailable";
  return "pending";
}

/**
 * Where to resume. Without a workspace the professional always starts at step 1.
 * Returns null when every step available in this release is completed or skipped.
 */
export function nextStep(progress: OnboardingProgress | null): OnboardingStep | null {
  if (!progress) return "personal_info";
  return ONBOARDING_STEPS.find((s) => stepState(s, progress) === "pending") ?? null;
}

/** Steps 1–2 can be shown without a workspace; everything else needs one. */
export function requiresWorkspace(step: OnboardingStep): boolean {
  return step !== "personal_info" && step !== "business_info";
}

export function summarize(progress: OnboardingProgress | null) {
  const states = ONBOARDING_STEPS.map((step) => ({ step, state: stepState(step, progress) }));
  const available = states.filter((s) => s.state !== "unavailable");
  const done = available.filter((s) => s.state === "completed").length;
  return { states, done, total: available.length };
}
