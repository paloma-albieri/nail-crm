import type { ErrorCode } from "@/lib/result";

/** Maps Supabase Auth error codes to stable application error codes (no provider details leak to UI). */
export function mapAuthError(error: { code?: string | undefined; status?: number | undefined } | null): ErrorCode {
  switch (error?.code) {
    case "invalid_credentials":
      return "INVALID_CREDENTIALS";
    case "email_not_confirmed":
      return "EMAIL_NOT_CONFIRMED";
    case "weak_password":
      return "WEAK_PASSWORD";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "RATE_LIMITED";
    case "session_not_found":
    case "session_expired":
      return "SESSION_REQUIRED";
    default:
      return error?.status === 429 ? "RATE_LIMITED" : "INTERNAL";
  }
}
