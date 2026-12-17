export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "CONFLICT"
  | "VERSION_CONFLICT"
  | "RATE_LIMITED"
  | "INVALID_CREDENTIALS"
  | "EMAIL_NOT_CONFIRMED"
  | "WEAK_PASSWORD"
  | "SESSION_REQUIRED"
  | "WORKSPACE_LIMIT"
  | "WORKSPACE_READ_ONLY"
  | "OVERLAPPING_HOURS"
  | "SLOT_UNAVAILABLE"
  | "OUTSIDE_WORKING_HOURS"
  | "LEAD_TIME_VIOLATION"
  | "SERVICE_INACTIVE"
  | "APPOINTMENTS_IN_PERIOD"
  | "INVALID_TRANSITION"
  | "CURRENCY_LOCKED"
  | "CONSENT_REQUIRED"
  | "MERGE_NOT_REVERTIBLE"
  | "CLIENT_HAS_UPCOMING"
  | "CHANNEL_NOT_CONNECTED"
  | "WINDOW_CLOSED"
  | "OPTED_OUT"
  | "QUOTA_EXCEEDED"
  | "TEMPLATE_REQUIRED"
  | "NO_PROACTIVE_ON_CHANNEL"
  | "ACCOUNT_IN_USE"
  | "PROVIDER_REJECTED"
  | "SANDBOX_DISABLED"
  | "AI_DISABLED"
  | "AI_SETTINGS_REQUIRED"
  | "APPROVAL_EXPIRED"
  | "INTERNAL";

export type ActionError = {
  code: ErrorCode;
  fieldErrors?: Record<string, string[]>;
  retryable: boolean;
};

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

export const ok = <T>(data: T): ActionResult<T> => ({ ok: true, data });

export const fail = (
  code: ErrorCode,
  options: { fieldErrors?: Record<string, string[]>; retryable?: boolean } = {},
): ActionResult<never> => ({
  ok: false,
  error: {
    code,
    retryable: options.retryable ?? false,
    ...(options.fieldErrors ? { fieldErrors: options.fieldErrors } : {}),
  },
});
