/**
 * Server-side AI permissions (docs/AI_ARCHITECTURE.md §6). The model never decides its own permissions: every tool
 * call goes through resolveAiPermission(), which reads only database settings and business facts.
 * effective = min(modeCeiling, workspaceSetting ?? modeDefault, businessRuleGate); denied < requires_approval < allowed.
 */
export const AI_ACTIONS = [
  "answer_faq",
  "recommend_service",
  "consult_availability",
  "calculate_quote",
  "create_appointment",
  "cancel_appointment",
  "suggest_memory",
  "request_manual_quote",
] as const;
export type AiAction = (typeof AI_ACTIONS)[number];

export const AUTONOMY_MODES = ["disabled", "draft_only", "supervised", "autonomous"] as const;
export type AutonomyMode = (typeof AUTONOMY_MODES)[number];

export const PERMISSIONS = ["denied", "requires_approval", "allowed"] as const;
export type Permission = (typeof PERMISSIONS)[number];

const RANK: Record<Permission, number> = { denied: 0, requires_approval: 1, allowed: 2 };
export const minPermission = (...ps: Permission[]): Permission =>
  ps.reduce((a, b) => (RANK[b] < RANK[a] ? b : a), "allowed" as Permission);

const READS: AiAction[] = ["answer_faq", "recommend_service", "consult_availability", "calculate_quote"];

function table(fill: (a: AiAction) => Permission): Record<AiAction, Permission> {
  return Object.fromEntries(AI_ACTIONS.map((a) => [a, fill(a)])) as Record<AiAction, Permission>;
}

/** Defaults per mode (§6.1). In draft_only nothing is sent, so read tools may run to prepare the draft. */
export const MODE_DEFAULTS: Record<AutonomyMode, Record<AiAction, Permission>> = {
  disabled: table(() => "denied"),
  draft_only: table((a) => (READS.includes(a) || a === "suggest_memory" ? "allowed" : "denied")),
  supervised: table((a) =>
    a === "create_appointment" || a === "cancel_appointment" ? "requires_approval" : "allowed",
  ),
  autonomous: table((a) => (a === "cancel_appointment" ? "requires_approval" : "allowed")),
};

/** Highest permission a workspace may configure in each mode. */
export const MODE_CEILING: Record<AutonomyMode, Record<AiAction, Permission>> = {
  disabled: MODE_DEFAULTS.disabled,
  draft_only: MODE_DEFAULTS.draft_only,
  supervised: table((a) =>
    a === "create_appointment" || a === "cancel_appointment" ? "requires_approval" : "allowed",
  ),
  autonomous: table(() => "allowed"),
};

/** Business facts that can only tighten a permission (§6.2). */
export type BusinessGate = {
  /** Subscription/usage quota exhausted. */
  quotaExceeded?: boolean;
  /** Client has an approved memory rule `requires_manual_approval` (BR-054). */
  clientRequiresManualApproval?: boolean;
  /** Client has restricted memory (health/allergy): bookings need the professional (D-10). */
  requiresProfessionalHandling?: boolean;
  /** Cancellation inside the late-cancellation window. */
  insideCancellationWindow?: boolean;
};

export function businessRuleGate(action: AiAction, gate: BusinessGate): Permission {
  if (gate.quotaExceeded) return "denied";
  if (action === "create_appointment" && (gate.clientRequiresManualApproval || gate.requiresProfessionalHandling)) {
    return "requires_approval";
  }
  if (action === "cancel_appointment" && gate.insideCancellationWindow) return "requires_approval";
  return "allowed";
}

export function resolveAiPermission(input: {
  mode: AutonomyMode;
  action: AiAction;
  settings: Partial<Record<string, unknown>>;
  gate?: BusinessGate;
}): Permission {
  const raw = input.settings[input.action];
  const configured = (PERMISSIONS as readonly unknown[]).includes(raw)
    ? (raw as Permission)
    : MODE_DEFAULTS[input.mode][input.action];
  return minPermission(
    MODE_CEILING[input.mode][input.action],
    configured,
    businessRuleGate(input.action, input.gate ?? {}),
  );
}
