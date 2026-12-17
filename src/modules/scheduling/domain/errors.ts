import type { ErrorCode } from "@/lib/result";

/** Booking-specific reasons raised by the scheduling RPCs as SQLSTATE P0001 + HINT. */
export const SCHEDULING_HINTS = [
  "APPOINTMENTS_IN_PERIOD",
  "BLOCKED",
  "CLIENT_NOT_FOUND",
  "INVALID_ITEMS",
  "INVALID_TRANSITION",
  "LEAD_TIME_VIOLATION",
  "NOT_STARTED",
  "OUTSIDE_WORKING_HOURS",
  "SERVICE_INACTIVE",
  "VERSION_CONFLICT",
] as const;
export type SchedulingHint = (typeof SCHEDULING_HINTS)[number];

export function schedulingErrorCode(error: { code?: string; hint?: string | null }): ErrorCode {
  if (error.code === "23P01") return "SLOT_UNAVAILABLE";
  if (error.code === "P0001") {
    switch (error.hint) {
      case "BLOCKED":
        return "SLOT_UNAVAILABLE";
      case "OUTSIDE_WORKING_HOURS":
        return "OUTSIDE_WORKING_HOURS";
      case "LEAD_TIME_VIOLATION":
        return "LEAD_TIME_VIOLATION";
      case "SERVICE_INACTIVE":
        return "SERVICE_INACTIVE";
      case "APPOINTMENTS_IN_PERIOD":
        return "APPOINTMENTS_IN_PERIOD";
      case "INVALID_TRANSITION":
      case "NOT_STARTED":
        return "INVALID_TRANSITION";
      case "VERSION_CONFLICT":
        return "VERSION_CONFLICT";
      case "CLIENT_NOT_FOUND":
      case "INVALID_ITEMS":
        return "VALIDATION_FAILED";
      case "WORKSPACE_READ_ONLY":
        return "WORKSPACE_READ_ONLY";
      default:
        return "CONFLICT";
    }
  }
  if (error.code === "42501") return "FORBIDDEN";
  if (error.code === "P0002") return "NOT_FOUND";
  if (error.code === "23514" || error.code === "22P02" || error.code === "22023") return "VALIDATION_FAILED";
  return "INTERNAL";
}

/** Errors where the professional may retry with an explicit override (audited). */
export function isOverridable(code: ErrorCode): boolean {
  return code === "OUTSIDE_WORKING_HOURS" || code === "LEAD_TIME_VIOLATION" || code === "SERVICE_INACTIVE";
}
