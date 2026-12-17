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
