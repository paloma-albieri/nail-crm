import { AUTOMATION_PURPOSE, type AutomationKey } from "./rules";

/**
 * Picks where an automation goes (docs/AUTOMATION_ENGINE.md §5). Candidates are the client's open conversations,
 * most recent first; the first one the Messaging Policy Engine allows wins, so a closed Instagram window falls back
 * to another channel. When none is allowed, the reason of the most recent conversation is reported.
 */
export type Candidate = {
  conversationId: string;
  channel: "whatsapp" | "instagram" | "line" | "sandbox";
  connectionStatus: "pending" | "connected" | "degraded" | "disconnected" | "revoked";
  windowExpiresAt: string | null;
  optedOut: boolean;
};

/** The Messaging Policy Engine (injected so this stays pure and module boundaries hold). */
type PolicyDecision = { allowed: true; mode: "free_form" | "template" | "push" } | { allowed: false; reason: string };
export type PolicyEvaluator = (input: {
  channel: Candidate["channel"];
  purpose: "transactional_proactive" | "followup" | "marketing";
  connectionStatus: Candidate["connectionStatus"];
  windowExpiresAt: Date | null;
  now: Date;
  optedOut: boolean;
  marketingConsent: boolean;
  quotaRemaining: number | null;
  templateAvailable: boolean;
}) => PolicyDecision;

export type ChannelChoice =
  | { ok: true; conversationId: string; channel: Candidate["channel"]; mode: "free_form" | "template" | "push" }
  | { ok: false; reason: string; channel: Candidate["channel"] | null };

export function chooseChannel(
  evaluate: PolicyEvaluator,
  input: {
    key: AutomationKey;
    candidates: Candidate[];
    marketingConsent: boolean;
    /** An approved WhatsApp template exists for this automation in the client's locale. */
    whatsappTemplateApproved: boolean;
    now: Date;
  },
): ChannelChoice {
  let first: PolicyDecision | null = null;
  for (const c of input.candidates) {
    const decision = evaluate({
      channel: c.channel,
      purpose: AUTOMATION_PURPOSE[input.key],
      connectionStatus: c.connectionStatus,
      windowExpiresAt: c.windowExpiresAt ? new Date(c.windowExpiresAt) : null,
      now: input.now,
      optedOut: c.optedOut,
      marketingConsent: input.marketingConsent,
      quotaRemaining: null,
      templateAvailable: input.whatsappTemplateApproved,
    });
    if (decision.allowed)
      return { ok: true, conversationId: c.conversationId, channel: c.channel, mode: decision.mode };
    first ??= decision;
  }
  const head = input.candidates[0];
  return {
    ok: false,
    reason: first && !first.allowed ? first.reason.toLowerCase() : "no_channel",
    channel: head?.channel ?? null,
  };
}
