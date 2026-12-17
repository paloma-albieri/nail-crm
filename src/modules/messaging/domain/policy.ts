/**
 * Messaging Policy Engine (docs/MESSAGING_INTEGRATIONS.md §3). Pure: every outbound message is evaluated here before
 * it is queued, and the database re-checks connection and window. Phase 5 covers replies by the professional; proactive
 * purposes (reminders, follow-ups, marketing) are evaluated the same way and become sendable with templates/automations
 * in Phase 7.
 */
export type PolicyChannel = "whatsapp" | "instagram" | "line" | "sandbox";
export type PolicyPurpose = "reply" | "transactional_proactive" | "followup" | "marketing";

export type PolicyInput = {
  channel: PolicyChannel;
  purpose: PolicyPurpose;
  connectionStatus: "pending" | "connected" | "degraded" | "disconnected" | "revoked";
  windowExpiresAt: Date | null;
  now: Date;
  /** Client unfollowed (LINE) or asked to stop. */
  optedOut: boolean;
  /** Client consent for marketing messages. */
  marketingConsent: boolean;
  /** LINE push quota left this month (null = unknown). */
  quotaRemaining: number | null;
  /** Approved template available for the purpose (Phase 7). */
  templateAvailable?: boolean;
};

export type PolicyBlockReason =
  | "CHANNEL_NOT_CONNECTED"
  | "OPTED_OUT"
  | "WINDOW_CLOSED"
  | "NO_PROACTIVE_ON_CHANNEL"
  | "TEMPLATE_REQUIRED"
  | "CONSENT_REQUIRED"
  | "QUOTA_EXCEEDED";

export type PolicyDecision =
  { allowed: true; mode: "free_form" | "template" | "push" } | { allowed: false; reason: PolicyBlockReason };

const WINDOW_CHANNELS = new Set<PolicyChannel>(["whatsapp", "instagram"]);

export function windowOpen(input: Pick<PolicyInput, "channel" | "windowExpiresAt" | "now">): boolean {
  if (!WINDOW_CHANNELS.has(input.channel)) return true;
  return input.windowExpiresAt !== null && input.windowExpiresAt.getTime() > input.now.getTime();
}

export function evaluateMessagingPolicy(input: PolicyInput): PolicyDecision {
  if (input.connectionStatus !== "connected") return { allowed: false, reason: "CHANNEL_NOT_CONNECTED" };
  if (input.optedOut) return { allowed: false, reason: "OPTED_OUT" };
  if (input.purpose === "marketing" && !input.marketingConsent) return { allowed: false, reason: "CONSENT_REQUIRED" };

  const open = windowOpen(input);
  switch (input.channel) {
    case "sandbox":
      return { allowed: true, mode: "free_form" };
    case "line":
      // Replies and pushes are both allowed; pushes consume the professional's monthly quota.
      if (input.quotaRemaining !== null && input.quotaRemaining <= 0)
        return { allowed: false, reason: "QUOTA_EXCEEDED" };
      return { allowed: true, mode: "push" };
    case "instagram":
      // Only answers inside the window; nothing proactive (the 7-day human agent tag is for human replies only).
      if (!open)
        return { allowed: false, reason: input.purpose === "reply" ? "WINDOW_CLOSED" : "NO_PROACTIVE_ON_CHANNEL" };
      return { allowed: true, mode: "free_form" };
    case "whatsapp":
      if (open) return { allowed: true, mode: "free_form" };
      if (input.templateAvailable) return { allowed: true, mode: "template" };
      return { allowed: false, reason: input.purpose === "reply" ? "WINDOW_CLOSED" : "TEMPLATE_REQUIRED" };
  }
}
